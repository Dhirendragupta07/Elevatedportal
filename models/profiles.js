import { db, one, sql } from '../config/database.js';
import { found, check } from '../services/validation.js';
import { getSkills } from './common.js';

export function resumes(uid) {
  return sql('SELECT id,file_name,byte_size,created_at FROM resumes WHERE seeker_id=? ORDER BY id DESC', [
    uid,
  ]);
}
export async function seeker(uid, privateView = false) {
  const profile = found(
    await one(
      `SELECT u.id,u.name,u.email,u.phone,u.created_at,p.location,p.gender,p.objective,p.headline,p.avatar
    FROM users u JOIN job_seekers p ON p.user_id=u.id WHERE u.id=?`,
      [uid]
    ),
    'Job seeker'
  );
  const [education, experience, certifications, skills] = await Promise.all([
    sql(
      'SELECT degree,institution,graduation_year FROM education WHERE seeker_id=? ORDER BY graduation_year DESC',
      [uid]
    ),
    sql(
      'SELECT title,company,start_month,end_month,description FROM experience WHERE seeker_id=? ORDER BY start_month DESC',
      [uid]
    ),
    sql('SELECT name,issuer,award_year FROM certifications WHERE seeker_id=? ORDER BY award_year DESC', [
      uid,
    ]),
    getSkills(db, 'seeker', uid),
  ]);
  const result = { profile, education, experience, certifications, skills };
  // Recruiters can see the submitted file only, not the candidate's résumé library.
  if (!privateView) {
    delete profile.gender;
    return result;
  }
  result.interests = (await sql('SELECT category_id FROM seeker_interests WHERE seeker_id=?', [uid])).map(
    (r) => r.category_id
  );
  result.resumes = await resumes(uid);
  return result;
}
export function completion(data) {
  const { profile: p } = data;
  return (
    20 +
    (p.headline ? 10 : 0) +
    (p.objective ? 10 : 0) +
    (p.avatar ? 5 : 0) +
    (data.education.length ? 10 : 0) +
    (data.experience.length ? 10 : 0) +
    (data.skills.length ? 15 : 0) +
    (data.resumes.length ? 15 : 0) +
    (data.interests.length ? 5 : 0)
  );
}
export function employer(uid, conn = db) {
  return one(
    `SELECT c.*,u.email,u.phone,u.status,u.id user_id FROM companies c JOIN employers e ON e.company_id=c.id JOIN users u ON u.id=e.user_id WHERE e.user_id=?`,
    [uid],
    conn
  );
}
export async function updateContact(conn, uid, values) {
  const user = found(await one('SELECT id,email FROM users WHERE id=? FOR UPDATE', [uid], conn), 'Account');
  if (values.email !== user.email) {
    await sql('DELETE FROM password_resets WHERE user_id=?', [uid], conn);
    await sql("DELETE FROM email_outbox WHERE user_id=? AND state IN ('pending','failed')", [uid], conn);
  }
  await sql(
    'UPDATE users SET name=?,email=?,phone=? WHERE id=?',
    [values.name || null, values.email, values.phone, uid],
    conn
  );
}
export function allowedEmployer(user) {
  if (user.role === 'employer')
    check(user.company_status === 'approved', 'Company approval is required to access applicants.', 403);
}
