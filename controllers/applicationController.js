import { db, sql, one, transaction } from '../config/database.js';
import { options } from '../config/options.js';
import { check, choice, found, id, like, text } from '../services/validation.js';
import { validateResume, addResume } from '../services/files.js';
import { notify } from '../services/mail.js';
import { seeker, allowedEmployer } from '../models/profiles.js';
import { csv, paged, log } from '../models/common.js';

const link = (appId) => `/dashboard/applications?view=${appId}`;
export async function apply(req, res) {
  const uid = req.user.id,
    jobId = id(req.body?.job_id),
    cover = text(req.body, 'cover_letter', 5000, false);
  const pdf = req.file ? await validateResume(req.file) : null;
  const result = await transaction(async (conn) => {
    const job = found(
      await one(
        'SELECT id,title,company_name,employer_id,available FROM job_catalog WHERE id=? FOR SHARE',
        [jobId],
        conn
      ),
      'Job'
    );
    check(job.available, 'This position is no longer accepting applications.', 409);
    const previous = await one(
      'SELECT id FROM applications WHERE job_id=? AND seeker_id=?',
      [jobId, uid],
      conn
    );
    check(!previous, 'You have already applied for this job.', 409);
    let resumeId;
    if (pdf) resumeId = await addResume(conn, uid, pdf);
    else {
      check(req.body.resume_id, 'Select an existing résumé or upload a PDF.');
      resumeId = id(req.body.resume_id);
      check(
        await one('SELECT id FROM resumes WHERE id=? AND seeker_id=?', [resumeId, uid], conn),
        'Select your own saved résumé.'
      );
    }
    let created;
    try {
      created = await sql(
        'INSERT INTO applications(job_id,seeker_id,resume_id,cover_letter) VALUES(?,?,?,?)',
        [jobId, uid, resumeId, cover],
        conn
      );
    } catch (err) {
      check(err.code !== 'ER_DUP_ENTRY', 'You have already applied for this job.', 409);
      throw err;
    }
    const app = created.insertId;
    await notify(
      conn,
      uid,
      'application',
      'Application submitted',
      `Your application for ${job.title} at ${job.company_name} was sent successfully.`,
      link(app)
    );
    await notify(
      conn,
      job.employer_id,
      'application',
      'New application',
      `${req.user.name} applied for ${job.title}.`,
      link(app)
    );
    await log(conn, uid, `Applied for ${job.title} at ${job.company_name}`);
    return { id: app, status: 'Pending' };
  });
  res.status(201).json(result);
}
const columns = `a.id,a.seeker_id,a.job_id,a.status,a.created_at,a.updated_at,a.selected_at,j.title,j.location,j.company_name,j.logo,j.company_id,j.available,u.name seeker_name,u.email seeker_email,p.avatar`;
const source = `FROM applications a JOIN job_catalog j ON a.job_id=j.id JOIN users u ON a.seeker_id=u.id JOIN job_seekers p ON p.user_id=u.id`;
function applicantScope(user, q = {}) {
  allowedEmployer(user);
  const clauses = ['1=1'],
    values = [];
  if (user.role === 'seeker') {
    clauses.push('a.seeker_id=?');
    values.push(user.id);
  }
  if (user.role === 'employer') {
    clauses.push('j.employer_id=?');
    values.push(user.id);
  }
  if (q.status) {
    clauses.push('a.status=?');
    values.push(choice(q.status, options.statuses, 'status'));
  }
  if (q.job) {
    clauses.push('a.job_id=?');
    values.push(id(q.job));
  }
  const term = text(q, 'q', 100, false);
  if (term) {
    clauses.push(
      "(j.title LIKE ? ESCAPE '=' OR u.name LIKE ? ESCAPE '=' OR j.company_name LIKE ? ESCAPE '=')"
    );
    values.push(...Array(3).fill(like(term)));
  }
  return { where: clauses.join(' AND '), values };
}
export async function applicationList(user, q = {}, size = 10) {
  const { where, values } = applicantScope(user, q);
  return paged({
    select: columns,
    from: `${source} WHERE ${where}`,
    values,
    order: 'a.created_at DESC,a.id DESC',
    query: q,
    size,
  });
}
export async function list(req, res) {
  res.json(await applicationList(req.user, req.query));
}
export async function report(req, res) {
  const { where, values } = applicantScope(req.user, req.query);
  const rows = await sql(
    `SELECT ${columns} ${source} WHERE ${where} ORDER BY a.created_at DESC,a.id DESC`,
    values
  );
  csv(
    res,
    'application-report',
    {
      'Application ID': 'id',
      Job: 'title',
      Company: 'company_name',
      Candidate: 'seeker_name',
      Email: 'seeker_email',
      Status: 'status',
      Applied: 'created_at',
      Updated: 'updated_at',
      Selected: 'selected_at',
    },
    rows
  );
}
async function findApp(user, appId, conn = db, lock = false) {
  const { where, values } = applicantScope(user);
  return found(
    await one(
      `SELECT ${columns},a.cover_letter,a.resume_id,r.file_name ${source} JOIN resumes r ON r.id=a.resume_id WHERE a.id=? AND ${where} ${lock ? 'FOR UPDATE' : ''}`,
      [appId, ...values],
      conn
    ),
    'Application'
  );
}
export async function detail(req, res) {
  const a = await findApp(req.user, id(req.params.id));
  const interview = await one('SELECT scheduled_at,location,notes FROM interviews WHERE application_id=?', [
    a.id,
  ]);
  const candidate = req.user.role === 'seeker' ? null : await seeker(a.seeker_id);
  res.json({ application: a, interview: interview || null, candidate });
}
export async function changeStatus(req, res) {
  const b = req.body,
    status = choice(b?.status, options.statuses, 'status');
  await transaction(async (conn) => {
    const a = await findApp(req.user, id(req.params.id), conn, true);
    let extra = '';
    const scheduled = status === 'Interview Scheduled';
    if (scheduled) {
      const when = new Date(text(b, 'scheduled_at', 40)),
        where = text(b, 'location', 350),
        notes = text(b, 'notes', 3000, false);
      check(
        Number.isFinite(when.valueOf()) && when > Date.now() && when.getUTCFullYear() < 2100,
        'Choose an interview date and time in the future.',
        422,
        'scheduled_at'
      );
      await sql(
        `INSERT INTO interviews(application_id,scheduled_at,location,notes) VALUES(?,?,?,?)
        ON DUPLICATE KEY UPDATE scheduled_at=?,location=?,notes=?`,
        [a.id, when, where, notes, when, where, notes],
        conn
      );
      extra = `\n\nWhen: ${when.toUTCString()}\nWhere: ${where}\n${notes}`;
    } else {
      check(status !== a.status, 'Choose a different status to send an update.');
      if (a.status === 'Interview Scheduled')
        await sql('DELETE FROM interviews WHERE application_id=?', [a.id], conn);
    }
    await sql(
      "UPDATE applications SET status=?, selected_at=IF(?='Selected',UTC_TIMESTAMP(),NULL),updated_at=UTC_TIMESTAMP() WHERE id=?",
      [status, status, a.id],
      conn
    );
    await notify(
      conn,
      a.seeker_id,
      scheduled ? 'interview' : 'status',
      scheduled ? 'Interview invitation' : `Application ${status.toLowerCase()}`,
      `${a.company_name} updated your application for ${a.title}.\nStatus: ${status}${extra}`,
      link(a.id)
    );
    await log(conn, req.user.id, `Updated application #${a.id} to ${status}`);
  });
  res.json({ ok: true });
}
export async function message(req, res) {
  const message = text(req.body, 'message', 3000);
  await transaction(async (conn) => {
    const a = await findApp(req.user, id(req.params.id), conn);
    await notify(
      conn,
      a.seeker_id,
      'message',
      'Message from ' + a.company_name,
      `${a.title}\n\n${message}\n\nReply to: ${req.user.email}`,
      link(a.id)
    );
  });
  res.json({ ok: true });
}
