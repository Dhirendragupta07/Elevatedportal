import { sql, one, transaction } from '../config/database.js';
import { options, approvalStates, roles } from '../config/options.js';
import { check, choice, id, found, text, phone, email, like, web } from '../services/validation.js';
import { csv, paged, log } from '../models/common.js';
import { updateContact } from '../models/profiles.js';
import { enqueue } from '../services/mail.js';
import { analytics } from './dashboardController.js';
import { unsubscribeLink } from './publicController.js';

export async function users(req, res) {
  const q = req.query,
    filters = ['1=1'],
    values = [];
  const s = text(q, 'q', 100, false);
  if (s) {
    filters.push("(COALESCE(c.name,u.name) LIKE ? ESCAPE '=' OR u.email LIKE ? ESCAPE '=')");
    values.push(like(s), like(s));
  }
  if (q.role) {
    filters.push('u.role=?');
    values.push(choice(q.role, roles, 'role'));
  }
  if (q.status) {
    filters.push('u.status=?');
    values.push(choice(q.status, ['active', 'blocked'], 'status'));
  }
  res.json(
    await paged({
      select: `u.id,u.role,u.email,u.phone,u.status,u.created_at,p.location,c.id company_id,COALESCE(c.name,u.name) name,COALESCE(p.avatar,c.logo) avatar`,
      from: `FROM users u LEFT JOIN job_seekers p ON p.user_id=u.id LEFT JOIN employers em ON em.user_id=u.id LEFT JOIN companies c ON c.id=em.company_id WHERE ${filters.join(' AND ')}`,
      values,
      order: 'u.id DESC',
      query: q,
    })
  );
}
async function managedUser(conn, uid) {
  const u = found(await one('SELECT id,role,status FROM users WHERE id=? FOR UPDATE', [uid], conn), 'User');
  check(u.role !== 'admin', 'Administrator accounts are protected.', 403);
  return u;
}
export async function editUser(req, res) {
  const uid = id(req.params.id),
    b = req.body;
  await transaction(async (conn) => {
    const u = await managedUser(conn, uid);
    check(u.role === 'seeker', 'Use the company profile to edit an employer.');
    await updateContact(conn, uid, { name: text(b, 'name', 120), email: email(b), phone: phone(b) });
    await sql('UPDATE job_seekers SET location=? WHERE user_id=?', [text(b, 'location', 120), uid], conn);
    await log(conn, req.user.id, `Edited user #${uid}`);
  });
  res.json({ ok: true });
}
export async function userStatus(req, res) {
  const uid = id(req.params.id),
    status = choice(req.body?.status, ['active', 'blocked'], 'status');
  await transaction(async (conn) => {
    await managedUser(conn, uid);
    await sql('UPDATE users SET status=?,session_version=session_version+1 WHERE id=?', [status, uid], conn);
    await sql('DELETE FROM password_resets WHERE user_id=?', [uid], conn);
    if (status === 'blocked')
      await sql("DELETE FROM email_outbox WHERE user_id=? AND state IN('pending','failed')", [uid], conn);
    await log(conn, req.user.id, `Changed user #${uid} to ${status}`);
  });
  res.json({ ok: true });
}
export async function deleteUser(req, res) {
  const uid = id(req.params.id);
  await transaction(async (conn) => {
    await managedUser(conn, uid);
    const company = await one('SELECT company_id FROM employers WHERE user_id=?', [uid], conn);
    await sql('DELETE FROM users WHERE id=?', [uid], conn);
    if (company) await sql('DELETE FROM companies WHERE id=?', [company.company_id], conn);
    await log(conn, req.user.id, `Removed user #${uid}`);
  });
  res.json({ ok: true });
}
export async function employers(req, res) {
  const q = req.query,
    term = text(q, 'q', 100, false),
    values = [],
    filters = ['1=1'];
  if (term) {
    filters.push("(c.name LIKE ? ESCAPE '=' OR u.email LIKE ? ESCAPE '=' OR c.industry LIKE ? ESCAPE '=')");
    values.push(...Array(3).fill(like(term)));
  }
  if (q.status) {
    filters.push('c.approval_status=?');
    values.push(choice(q.status, approvalStates, 'status'));
  }
  res.json(
    await paged({
      select: 'c.*,u.email,u.phone,u.id user_id,u.status',
      from: `FROM companies c JOIN employers em ON em.company_id=c.id JOIN users u ON u.id=em.user_id WHERE ${filters.join(' AND ')}`,
      values,
      order: 'c.id DESC',
      query: q,
    })
  );
}
export async function reports(req, res) {
  const monthly = await analytics();
  if (req.path.endsWith('.csv'))
    return csv(
      res,
      'monthly-report',
      {
        Month: 'month_key',
        Registrations: 'registrations',
        'Job postings': 'jobs',
        Applications: 'applications',
        'Successful placements': 'placements',
      },
      monthly
    );
  res.json({ monthly });
}
// Content CRUD maps only explicit fields and tables; identifiers are never supplied by clients.
const contentTypes = {
  categories: {
    table: 'job_categories',
    fields: ['name', 'icon'],
    parse: (b) => [text(b, 'name', 90), choice(b.icon, options.icons, 'icon')],
  },
  testimonials: {
    table: 'testimonials',
    fields: ['name', 'role', 'quote'],
    parse: (b) => [text(b, 'name', 120), text(b, 'role', 140), text(b, 'quote', 600)],
  },
  articles: {
    table: 'articles',
    fields: ['title', 'topic', 'summary', 'image', 'body'],
    parse: (b) => [
      text(b, 'title', 170),
      text(b, 'topic', 80),
      text(b, 'summary', 400),
      choice(b.image, options.covers, 'image'),
      text(b, 'body', 14000),
    ],
  },
};
export async function content(req, res) {
  const type = choice(req.params.type, Object.keys(contentTypes), 'content type');
  const { table, fields, parse } = contentTypes[type],
    key = req.params.id ? id(req.params.id) : null;
  if (req.method === 'GET')
    return res.json(
      await paged({
        select: '*',
        from: `FROM ${table}`,
        order: type === 'categories' ? 'id' : 'id DESC',
        query: req.query,
        size: 12,
      })
    );
  await transaction(async (conn) => {
    if (key) found(await one(`SELECT id FROM ${table} WHERE id=? FOR UPDATE`, [key], conn));
    if (req.method === 'DELETE') {
      if (type === 'categories') {
        const used = await one('SELECT COUNT(*) n FROM jobs WHERE category_id=?', [key], conn);
        check(!used.n, 'Reassign jobs in this category before deleting it.', 409);
      }
      await sql(`DELETE FROM ${table} WHERE id=?`, [key], conn);
    } else {
      const values = parse(req.body || {});
      if (key)
        await sql(
          `UPDATE ${table} SET ${fields.map((f) => f + '=?').join(',')} WHERE id=?`,
          [...values, key],
          conn
        );
      else
        await sql(
          `INSERT INTO ${table} (${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')})`,
          values,
          conn
        );
    }
    await log(
      conn,
      req.user.id,
      `${req.method === 'DELETE' ? 'Removed' : key ? 'Edited' : 'Added'} site content: ${type}${key ? ' #' + key : ''}`
    );
  });
  res.json({ ok: true });
}
export async function site(req, res) {
  const b = req.body;
  const values = {
    hero_subtitle: text(b, 'hero_subtitle', 220),
    about: text(b, 'about', 3000),
    privacy: text(b, 'privacy', 14000),
    terms: text(b, 'terms', 14000),
    email: email(b),
    phone: phone(b),
    address: text(b, 'address', 190),
  };
  for (const key of ['twitter', 'linkedin', 'facebook', 'instagram']) values[key] = web(b, key, false);
  await transaction(async (conn) => {
    for (const [key, value] of Object.entries(values))
      await sql('UPDATE site_content SET content_value=? WHERE content_key=?', [value, key], conn);
    await log(conn, req.user.id, 'Updated website copy and contact details');
  });
  res.json({ ok: true });
}
export async function inquiries(req, res) {
  const filter =
    req.query.status === 'pending'
      ? ' WHERE replied_at IS NULL'
      : req.query.status === 'replied'
        ? ' WHERE replied_at IS NOT NULL'
        : '';
  res.json(await paged({ select: '*', from: 'FROM inquiries' + filter, order: 'id DESC', query: req.query }));
}
export async function reply(req, res) {
  const key = id(req.params.id),
    msg = text(req.body, 'reply', 4000);
  await transaction(async (conn) => {
    const row = found(await one('SELECT * FROM inquiries WHERE id=? FOR UPDATE', [key], conn), 'Inquiry');
    check(!row.reply, 'This inquiry has already been answered.', 409);
    await enqueue(conn, row.email, `Re: ${row.subject}`, msg + '\n\nElevate Workforce Solutions');
    await sql(
      'UPDATE inquiries SET reply=?,replied_at=UTC_TIMESTAMP(),replied_by=? WHERE id=?',
      [msg, req.user.id, key],
      conn
    );
    await log(conn, req.user.id, `Responded to contact inquiry #${key}`);
  });
  res.json({ ok: true });
}
export async function subscribers(req, res) {
  const s = text(req.query, 'q', 100, false);
  const from = `FROM newsletter_subscribers${s ? " WHERE email LIKE ? ESCAPE '='" : ''}`,
    values = s ? [like(s)] : [];
  if (req.path.endsWith('.csv'))
    return csv(
      res,
      'newsletter-subscribers',
      { Email: 'email', Subscribed: 'created_at' },
      await sql(`SELECT email,created_at ${from} ORDER BY id DESC`, values)
    );
  res.json(
    await paged({ select: 'id,email,created_at', from, values, order: 'id DESC', query: req.query, size: 15 })
  );
}
export async function removeSubscriber(req, res) {
  await sql('DELETE FROM newsletter_subscribers WHERE id=?', [id(req.params.id)]);
  res.json({ ok: true });
}
export async function sendNewsletter(req, res) {
  const subject = text(req.body, 'subject', 180),
    body = text(req.body, 'message', 6000);
  const n = await transaction(async (conn) => {
    const result = await sql(
      `INSERT INTO email_outbox(recipient,subject,body,subscriber_id)
      SELECT email,?,CONCAT(CONVERT(? USING utf8mb4),CONVERT(unsubscribe_key USING utf8mb4)),id FROM newsletter_subscribers`,
      [subject, body + '\n\nElevate Workforce Solutions\nUnsubscribe: ' + unsubscribeLink('')],
      conn
    );
    await log(conn, req.user.id, `Queued newsletter for ${result.affectedRows} subscribers`);
    return result.affectedRows;
  });
  res.json({ queued: n });
}
