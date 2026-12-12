import { one, sql, transaction, db } from '../config/database.js';
import { approvalStates, options } from '../config/options.js';
import {
  id,
  bool,
  choice,
  check,
  found,
  company,
  integer,
  validDay,
  text,
  skills,
  like,
} from '../services/validation.js';
import { log, paged, setSkills, getSkills, ensureCategory } from '../models/common.js';
import { employer, updateContact } from '../models/profiles.js';
import { processImage, saveImage } from '../services/files.js';
import { notify, adminNote } from '../services/mail.js';

// Company edits share validation, but only an administrator can approve or verify.
async function targetCompany(req, conn = db) {
  if (req.user.role === 'employer') return found(await employer(req.user.id, conn), 'Company');
  const row = found(
    await one('SELECT user_id FROM employers WHERE company_id=?', [id(req.params.id)], conn),
    'Company'
  );
  return found(await employer(row.user_id, conn), 'Company');
}
export async function getCompany(req, res) {
  res.json(await targetCompany(req));
}
export async function updateCompany(req, res) {
  const data = company(req.body),
    image = req.file ? await processImage(req.file) : null;
  const review = await transaction(async (conn) => {
    const old = await targetCompany(req, conn);
    const identityChanged =
      old.name !== data.name || old.email !== data.email || old.website !== data.website;
    const review = req.user.role === 'employer' && (identityChanged || old.approval_status === 'rejected');
    await updateContact(conn, old.user_id, { ...data, name: null });
    const logo = image ? await saveImage(conn, old.user_id, image) : old.logo;
    await sql(
      `UPDATE companies SET name=?,address=?,industry=?,website=?,description=?,logo=?,approval_status=?,verified=?,wordmark=? WHERE id=?`,
      [
        data.name,
        data.address,
        data.industry,
        data.website,
        data.description,
        logo,
        review ? 'pending' : old.approval_status,
        review ? 0 : old.verified,
        identityChanged || image ? null : old.wordmark,
        old.id,
      ],
      conn
    );
    if (review)
      await adminNote(
        conn,
        'Review company changes',
        `${data.name} has submitted company details for approval.`,
        '/admin/employers'
      );
    await log(conn, req.user.id, `Updated company information for ${data.name}`);
    return review;
  });
  res.json({ ok: true, review });
}
export async function moderateCompany(req, res) {
  const approval = choice(req.body?.approval_status, approvalStates, 'approval_status'),
    verified = bool(req.body.verified, 'verified');
  check(!verified || approval === 'approved', 'Approve the company before verifying it.');
  await transaction(async (conn) => {
    const c = await targetCompany(req, conn);
    await sql(
      'UPDATE companies SET approval_status=?,verified=? WHERE id=?',
      [approval, verified, c.id],
      conn
    );
    await notify(
      conn,
      c.user_id,
      'moderation',
      'Company review updated',
      `${c.name}: ${approval}${verified ? ' and verified' : ''}. ${approval === 'rejected' ? 'Update your company details and resubmit for review.' : ''}`,
      '/dashboard/profile'
    );
    await log(conn, req.user.id, `Changed ${c.name} to ${approval}${verified ? ' (verified)' : ''}`);
  });
  res.json({ ok: true });
}
export function managedJobs(user, q = {}, size = 10) {
  const conditions = ['1=1'],
    values = [];
  if (user.role === 'employer') {
    conditions.push('j.employer_id=?');
    values.push(user.id);
  }
  const term = text(q, 'q', 100, false);
  if (term) {
    conditions.push("(j.title LIKE ? ESCAPE '=' OR j.company_name LIKE ? ESCAPE '=')");
    values.push(like(term), like(term));
  }
  if (q.status) {
    if (q.status === 'active') conditions.push('j.available=1');
    else if (q.status === 'expired') conditions.push('j.deadline<UTC_DATE()');
    else if (q.status === 'inactive') conditions.push('j.active=0');
    else {
      conditions.push('j.approval_status=?');
      values.push(choice(q.status, approvalStates, 'status'));
    }
  }
  return paged({
    select: `j.id,j.title,j.company_name,j.company_id,j.logo,j.location,j.created_at,j.deadline,j.available,j.active,j.featured,
    j.approval_status,j.company_status,(j.deadline<UTC_DATE()) expired,(SELECT COUNT(*) FROM applications a WHERE a.job_id=j.id) applicants`,
    from: `FROM job_catalog j WHERE ${conditions.join(' AND ')}`,
    values,
    order: 'j.created_at DESC,j.id DESC',
    query: q,
    size,
  });
}
export async function jobs(req, res) {
  res.json(await managedJobs(req.user, req.query));
}
async function ownedJob(user, key, conn = db, lock = false) {
  const admin = user.role === 'admin';
  return found(
    await one(
      `SELECT * FROM job_catalog WHERE id=? ${admin ? '' : 'AND employer_id=?'} ${lock ? 'FOR UPDATE' : ''}`,
      [id(key), ...(admin ? [] : [user.id])],
      conn
    ),
    'Job'
  );
}
export async function job(req, res) {
  const j = await ownedJob(req.user, req.params.id);
  j.skills = await getSkills(db, 'job', j.id);
  res.json(j);
}
function jobInputs(b) {
  const min = integer(b?.salary_min, 'salary_min', 0, 100000000),
    max = integer(b.salary_max, 'salary_max', 0, 100000000);
  check(max >= min, 'Maximum salary must be equal to or above the minimum.', 422, 'salary_max');
  const deadline = validDay(b.deadline, 'deadline');
  check(
    deadline >= new Date().toISOString().slice(0, 10),
    'Choose today or a later deadline.',
    422,
    'deadline'
  );
  return [
    text(b, 'title', 150),
    id(b.category_id),
    text(b, 'location', 120),
    choice(b.employment_type, options.types, 'employment_type'),
    choice(b.workplace, options.workplaces, 'workplace'),
    min,
    max,
    choice(b.experience_level, options.levels, 'experience_level'),
    choice(b.education_level, options.education, 'education_level'),
    integer(b.vacancies, 'vacancies', 1, 10000),
    text(b, 'description', 8000),
    text(b, 'responsibilities', 5000),
    text(b, 'qualifications', 5000),
    deadline,
  ];
}
export async function writeJob(req, res) {
  const u = req.user,
    admin = u.role === 'admin',
    data = jobInputs(req.body),
    names = skills(req.body.skills, true),
    edit = Boolean(req.params.id);
  check(
    admin || u.company_status !== 'rejected',
    'Please update your company profile and request another review first.',
    403
  );
  const jobId = await transaction(async (conn) => {
    await ensureCategory(conn, data[1]);
    let key;
    if (edit) {
      const old = await ownedJob(u, req.params.id, conn, true);
      key = old.id;
      await sql(
        `UPDATE jobs SET title=?,category_id=?,location=?,employment_type=?,workplace=?,salary_min=?,salary_max=?,experience_level=?,education_level=?,vacancies=?,description=?,responsibilities=?,qualifications=?,deadline=?,approval_status=? WHERE id=?`,
        [...data, admin ? old.approval_status : 'pending', key],
        conn
      );
    } else {
      const row = await sql(
        `INSERT INTO jobs(title,category_id,location,employment_type,workplace,salary_min,salary_max,experience_level,education_level,vacancies,description,responsibilities,qualifications,deadline,employer_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [...data, u.id],
        conn
      );
      key = row.insertId;
    }
    await setSkills(conn, 'job', key, names);
    if (!admin)
      await adminNote(
        conn,
        'Job awaiting review',
        `${u.name} submitted ${data[0]} for review.`,
        '/admin/jobs?status=pending'
      );
    await log(conn, u.id, `${edit ? 'Edited' : 'Posted'} ${data[0]} (#${key})`);
    return key;
  });
  res.status(edit ? 200 : 201).json({ id: jobId });
}
export async function patchJob(req, res) {
  const b = req.body || {},
    u = req.user;
  await transaction(async (conn) => {
    const job = await ownedJob(u, req.params.id, conn, true);
    let approval = job.approval_status,
      featured = job.featured,
      active = job.active;
    if ('active' in b) active = bool(b.active, 'active');
    if ('approval_status' in b || 'featured' in b) {
      check(u.role === 'admin', 'Administrator access required.', 403);
      if ('approval_status' in b) {
        approval = choice(b.approval_status, approvalStates, 'approval_status');
        check(
          approval !== 'approved' || job.company_status === 'approved',
          'Approve the company before approving this job.'
        );
        check(
          approval !== 'approved' || job.deadline >= new Date().toISOString().slice(0, 10),
          'Update the expired deadline first.'
        );
        await notify(
          conn,
          job.employer_id,
          'moderation',
          `Job ${approval}`,
          `Your listing for ${job.title} is ${approval}.`,
          '/dashboard/jobs'
        );
      }
      if ('featured' in b) featured = bool(b.featured, 'featured');
    }
    await sql(
      'UPDATE jobs SET active=?,approval_status=?,featured=? WHERE id=?',
      [active, approval, featured, job.id],
      conn
    );
    await log(
      conn,
      u.id,
      `Job #${job.id} (${job.title}): ${approval}, ${active ? 'enabled' : 'paused'}${featured ? ', featured' : ''}`
    );
  });
  res.json({ ok: true });
}
export async function removeJob(req, res) {
  await transaction(async (conn) => {
    const job = await ownedJob(req.user, req.params.id, conn, true);
    const candidates = await sql('SELECT seeker_id FROM applications WHERE job_id=?', [job.id], conn);
    for (const c of candidates)
      await notify(
        conn,
        c.seeker_id,
        'application',
        'Job listing removed',
        `The ${job.title} listing at ${job.company_name} and associated applications have been removed.`
      );
    await sql('DELETE FROM jobs WHERE id=?', [job.id], conn);
    await log(conn, req.user.id, `Deleted job #${job.id} (${job.title})`);
  });
  res.json({ ok: true });
}
