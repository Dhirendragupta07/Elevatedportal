import { one, sql, transaction } from '../config/database.js';
import { bool, check, found, id, integer, person, text, list, skills } from '../services/validation.js';
import { validateResume, addResume, processImage, saveImage } from '../services/files.js';
import { seeker, resumes, updateContact } from '../models/profiles.js';
import { savedJobs } from '../models/catalog.js';
import { paged, setSkills, ensureCategory } from '../models/common.js';

export async function getProfile(req, res) {
  res.json(await seeker(req.user.id, true));
}
function month(val) {
  check(typeof val === 'string' && /^(19|20)\d{2}-(0[1-9]|1[012])$/.test(val), 'Enter a valid month.');
  return val;
}
export async function editProfile(req, res) {
  const uid = req.user.id,
    b = req.body,
    p = person(b),
    year = new Date().getUTCFullYear();
  const edu = list(b.education, 'qualifications').map((v) => [
    uid,
    text(v, 'degree'),
    text(v, 'institution'),
    integer(v.graduation_year, 'graduation_year', 1940, year + 15),
  ]);
  const cert = list(b.certifications, 'certifications').map((v) => [
    uid,
    text(v, 'name'),
    text(v, 'issuer'),
    integer(v.award_year, 'award_year', 1940, year),
  ]);
  const exp = list(b.experience, 'experiences').map((v) => {
    const start = month(v?.start_month),
      end = v.end_month ? month(v.end_month) : null;
    check(!end || end >= start, 'Work experience must end on or after the start date.');
    return [uid, text(v, 'title'), text(v, 'company'), start, end, text(v, 'description', 1800, false)];
  });
  const names = skills(b.skills),
    interests = new Set(list(b.interests, 'interests', 50).map(id));
  await transaction(async (conn) => {
    await updateContact(conn, uid, p);
    await sql(
      'UPDATE job_seekers SET gender=?,location=?,headline=?,objective=? WHERE user_id=?',
      [p.gender, p.location, text(b, 'headline', 150, false), text(b, 'objective', 2500, false), uid],
      conn
    );
    // Replace editable sub-records together, never leaving a half-written profile.
    for (const table of ['education', 'experience', 'certifications', 'seeker_interests'])
      await sql(`DELETE FROM ${table} WHERE seeker_id=?`, [uid], conn);
    for (const row of edu)
      await sql(
        'INSERT INTO education(seeker_id,degree,institution,graduation_year) VALUES(?,?,?,?)',
        row,
        conn
      );
    for (const row of cert)
      await sql('INSERT INTO certifications(seeker_id,name,issuer,award_year) VALUES(?,?,?,?)', row, conn);
    for (const row of exp)
      await sql(
        'INSERT INTO experience(seeker_id,title,company,start_month,end_month,description) VALUES(?,?,?,?,?,?)',
        row,
        conn
      );
    for (const key of interests) {
      await ensureCategory(conn, key);
      await sql('INSERT INTO seeker_interests(seeker_id,category_id) VALUES(?,?)', [uid, key], conn);
    }
    await setSkills(conn, 'seeker', uid, names);
  });
  res.json({ ok: true });
}
export async function profileUploads(req, res) {
  const uid = req.user.id,
    avatar = req.files?.avatar?.[0],
    file = req.files?.resume?.[0];
  check(avatar || file, 'Choose a photo or a résumé to upload.');
  const image = avatar ? await processImage(avatar) : null,
    pdf = file ? await validateResume(file) : null;
  await transaction(async (conn) => {
    if (image) {
      const url = await saveImage(conn, uid, image);
      await sql('UPDATE job_seekers SET avatar=? WHERE user_id=?', [url, uid], conn);
    }
    if (pdf) await addResume(conn, uid, pdf);
  });
  res.status(201).json({ ok: true });
}
export async function listResumes(req, res) {
  res.json({ items: await resumes(req.user.id) });
}
export async function downloadResume(req, res) {
  const docId = id(req.params.id),
    u = req.user;
  const doc = found(
    await one(
      `SELECT r.file_name,r.file_data FROM resumes r WHERE r.id=? AND
     (?='admin' OR r.seeker_id=? OR (?='approved' AND EXISTS(SELECT 1 FROM applications a JOIN jobs j ON a.job_id=j.id WHERE j.employer_id=? AND a.resume_id=r.id)))`,
      [docId, u.role, u.id, u.company_status || '', u.id]
    ),
    'Résumé'
  );
  res
    .attachment(doc.file_name)
    .type('application/pdf')
    .set('Cache-Control', 'private, no-store')
    .send(doc.file_data);
}
export async function image(req, res) {
  const owner = id(req.params.id),
    u = req.user;
  const row = found(
    await one(
      `SELECT img.image_data FROM profile_images img JOIN users u ON img.owner_id=u.id
    LEFT JOIN employers em ON em.user_id=img.owner_id LEFT JOIN companies c ON c.id=em.company_id
    WHERE img.owner_id=? AND (img.owner_id=? OR ?='admin' OR (c.approval_status='approved' AND u.status='active') OR
      (?='approved' AND EXISTS(SELECT 1 FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.seeker_id=img.owner_id AND j.employer_id=?)))`,
      [owner, u?.id || 0, u?.role || '', u?.company_status || '', u?.id || 0]
    ),
    'Photo'
  );
  res.type('image/webp').send(row.image_data);
}
export async function saved(req, res) {
  res.json(await savedJobs(req.user.id, req.query));
}
export async function save(req, res) {
  const jobId = id(req.params.id),
    uid = req.user.id,
    want = bool(req.body?.saved, 'saved');
  if (want) {
    found(await one('SELECT id FROM job_catalog WHERE id=? AND available=1', [jobId]), 'Job');
    await sql('INSERT IGNORE INTO saved_jobs(seeker_id,job_id) VALUES (?,?)', [uid, jobId]);
  } else await sql('DELETE FROM saved_jobs WHERE seeker_id=? AND job_id=?', [uid, jobId]);
  res.json({ saved: want });
}
export async function notifications(req, res) {
  res.json(
    await paged({
      select: 'id,kind,title,message,link,read_at,created_at',
      from: 'FROM notifications WHERE user_id=?',
      values: [req.user.id],
      query: req.query,
      order: 'id DESC',
      size: 12,
    })
  );
}
export async function read(req, res) {
  if (req.body?.id)
    await sql('UPDATE notifications SET read_at=COALESCE(read_at,UTC_TIMESTAMP()) WHERE user_id=? AND id=?', [
      req.user.id,
      id(req.body.id),
    ]);
  else
    await sql('UPDATE notifications SET read_at=UTC_TIMESTAMP() WHERE user_id=? AND read_at IS NULL', [
      req.user.id,
    ]);
  res.json({ ok: true });
}
