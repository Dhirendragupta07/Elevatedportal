import { options } from '../config/options.js';
import { one, sql, transaction } from '../config/database.js';
import { paged } from '../models/common.js';
import * as catalog from '../models/catalog.js';
import { token } from '../middleware/security.js';
import { email, found, id, text, check } from '../services/validation.js';
import { adminNote, enqueue, origin } from '../services/mail.js';

const uid = (req) => req.user?.id || 0;
export async function sessionInfo(req, res) {
  if (!req.session.csrf) req.session.csrf = token();
  const [site, categories] = await Promise.all([catalog.siteContent(), catalog.categories()]);
  if (req.user)
    req.user.unread = (
      await one('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read_at IS NULL', [uid(req)])
    ).n;
  res.json({ site, categories, options, user: req.user || null, csrf: req.session.csrf });
}
export async function home(req, res) {
  res.json(await catalog.homepage(uid(req)));
}
export async function jobs(req, res) {
  res.json(await catalog.findJobs(req.query, uid(req)));
}
export async function job(req, res) {
  res.json(await catalog.jobDetails(id(req.params.id), uid(req)));
}
export async function suggestions(req, res) {
  res.json({ items: await catalog.suggestions(req.query) });
}
export async function companies(req, res) {
  res.json(await catalog.companies(req.query));
}
export async function company(req, res) {
  res.json(await catalog.companyView(id(req.params.id), req.query, uid(req)));
}
export async function articles(req, res) {
  res.json(
    await paged({
      select: 'id,title,image,topic,summary,created_at',
      from: 'FROM articles',
      order: 'id DESC',
      query: req.query,
      size: 9,
    })
  );
}
export async function article(req, res) {
  res.json(found(await one('SELECT * FROM articles WHERE id=?', [id(req.params.id)]), 'Article'));
}
export function unsubscribeLink(key) {
  return `${origin()}/unsubscribe?key=${key}`;
}
export async function newsletter(req, res) {
  const address = email(req.body),
    key = token();
  await transaction(async (conn) => {
    const result = await sql(
      'INSERT IGNORE INTO newsletter_subscribers (email,unsubscribe_key) VALUES (?,?)',
      [address, key],
      conn
    );
    if (result.affectedRows)
      await enqueue(
        conn,
        address,
        'Welcome to the Elevate newsletter',
        `You’re subscribed to job and career updates from Elevate.\nBrowse jobs: ${origin()}/jobs\n\nUnsubscribe: ${unsubscribeLink(key)}`,
        null,
        result.insertId
      );
  });
  res.json({ ok: true });
}
export async function unsubscribe(req, res) {
  const key = text(req.body, 'key', 64);
  check(/^[a-f0-9]{64}$/.test(key), 'Invalid unsubscribe link.');
  await sql('DELETE FROM newsletter_subscribers WHERE unsubscribe_key=?', [key]);
  res.json({ ok: true });
}
export async function contact(req, res) {
  const b = req.body,
    subject = text(b, 'subject', 150),
    name = text(b, 'name', 120);
  await transaction(async (conn) => {
    await sql(
      'INSERT INTO inquiries(name,email,subject,message) VALUES(?,?,?,?)',
      [name, email(b), subject, text(b, 'message', 4000)],
      conn
    );
    await adminNote(conn, 'New contact inquiry', `${name}: ${subject}`, '/admin/inquiries');
  });
  res.status(201).json({ ok: true });
}
