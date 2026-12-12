import { one, sql, db } from '../config/database.js';
import { options } from '../config/options.js';
import { paged, getSkills } from './common.js';
import { choice, check, id, integer, like, text, found } from '../services/validation.js';

// All anonymous discovery paths read the same effective-publication view.
const cardColumns = `j.id,j.title,j.category_id,j.category_name,j.company_id,j.company_name,j.logo,j.verified,
  j.employment_type,j.experience_level,j.education_level,j.workplace,j.salary_min,j.salary_max,
  j.location,j.created_at,j.deadline,j.available,j.vacancies,
  EXISTS(SELECT 1 FROM saved_jobs sj WHERE sj.job_id=j.id AND sj.seeker_id=?) is_saved,
  EXISTS(SELECT 1 FROM applications a WHERE a.job_id=j.id AND a.seeker_id=?) applied`;
export const companyColumns = `c.id,c.name,c.industry,c.address,c.logo,c.verified,
  (SELECT COUNT(*) FROM job_catalog j WHERE j.company_id=c.id AND j.available=1) jobs_count`;
export const publicCompanies = `FROM companies c JOIN employers em ON em.company_id=c.id JOIN users u ON u.id=em.user_id
  WHERE c.approval_status='approved' AND u.status='active'`;
export async function categories() {
  return sql(
    `SELECT k.id,k.name,k.icon,COUNT(j.id) count FROM job_categories k LEFT JOIN job_catalog j ON j.category_id=k.id AND j.available=1 GROUP BY k.id ORDER BY k.id`
  );
}
export async function siteContent() {
  const data = await sql('SELECT * FROM site_content');
  return Object.fromEntries(data.map((row) => [row.content_key, row.content_value]));
}
export async function homepage(uid) {
  const [stats, featured, companies, brands, testimonials] = await Promise.all([
    one(`SELECT (SELECT COUNT(*) FROM job_seekers) seekers,(SELECT COUNT(*) FROM companies) companies,
      (SELECT COALESCE(SUM(vacancies),0) FROM job_catalog WHERE available=1) vacancies,
      (SELECT COUNT(*) FROM applications WHERE status='Selected') placements,
      (SELECT COUNT(*) FROM job_catalog WHERE available=1 AND created_at>=UTC_TIMESTAMP()-INTERVAL 7 DAY) recent`),
    sql(
      `SELECT ${cardColumns} FROM job_catalog j WHERE j.available=1 ORDER BY j.featured DESC,j.created_at DESC,j.id DESC LIMIT 6`,
      [uid, uid]
    ),
    sql(`SELECT ${companyColumns} ${publicCompanies} ORDER BY c.verified DESC,jobs_count DESC,c.id LIMIT 4`),
    sql(`SELECT c.id,c.name,c.wordmark ${publicCompanies} AND c.wordmark IS NOT NULL ORDER BY c.id LIMIT 6`),
    sql('SELECT id,name,role,quote,avatar FROM testimonials ORDER BY id DESC LIMIT 6'),
  ]);
  return { stats, featured, companies, brands, testimonials };
}
export async function findJobs(q, uid) {
  const filters = ['j.available=1'],
    values = [];
  const term = text(q, 'q', 100, false),
    where = text(q, 'location', 100, false);
  if (term) {
    const keyword = like(term);
    filters.push(`(j.title LIKE ? ESCAPE '=' OR j.company_name LIKE ? ESCAPE '=' OR j.category_name LIKE ? ESCAPE '=' OR
       EXISTS(SELECT 1 FROM job_skills x JOIN skills s ON s.id=x.skill_id WHERE x.job_id=j.id AND s.name LIKE ? ESCAPE '='))`);
    values.push(keyword, keyword, keyword, keyword);
  }
  if (where) {
    filters.push("j.location LIKE ? ESCAPE '='");
    values.push(like(where));
  }
  for (const [param, field, choices] of [
    ['workplace', 'workplace', options.workplaces],
    ['type', 'employment_type', options.types],
    ['level', 'experience_level', options.levels],
    ['education', 'education_level', options.education],
  ]) {
    if (q[param]) {
      filters.push(`j.${field}=?`);
      values.push(choice(q[param], choices, param));
    }
  }
  if (q.category) {
    filters.push('j.category_id=?');
    values.push(id(q.category));
  }
  let company_name;
  if (q.company) {
    const company = id(q.company);
    filters.push('j.company_id=?');
    values.push(company);
    company_name = found(await one(`SELECT c.name ${publicCompanies} AND c.id=?`, [company]), 'Company').name;
  }
  // Salary ranges match when the intervals overlap, including their endpoints.
  if (q.min) {
    filters.push('j.salary_max>=?');
    values.push(integer(q.min, 'min', 0, 100000000));
  }
  if (q.max) {
    filters.push('j.salary_min<=?');
    values.push(integer(q.max, 'max', 0, 100000000));
  }
  if (q.min && q.max) check(Number(q.min) <= Number(q.max), 'The minimum salary exceeds the maximum.');
  if (q.days) {
    filters.push('j.created_at>=DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)');
    values.push(integer(q.days, 'days', 1, 365));
  }
  const order = q.sort === 'salary' ? 'j.salary_max DESC,' : q.sort === 'deadline' ? 'j.deadline ASC,' : '';
  const result = await paged({
    select: cardColumns,
    selectValues: [uid, uid],
    from: `FROM job_catalog j WHERE ${filters.join(' AND ')}`,
    values,
    order: order + 'j.created_at DESC,j.id DESC',
    query: q,
    size: 10,
  });
  return { ...result, company_name };
}
export async function jobDetails(jobId, uid) {
  const job = found(
    await one(
      `SELECT ${cardColumns},j.description,j.responsibilities,j.qualifications,c.description company_description,c.industry,c.website
    FROM job_catalog j JOIN companies c ON j.company_id=c.id WHERE j.id=? AND j.available=1`,
      [uid, uid, jobId]
    ),
    'Job'
  );
  job.skills = await getSkills(db, 'job', jobId);
  const related = await sql(
    `SELECT ${cardColumns} FROM job_catalog j WHERE j.available=1 AND j.category_id=? AND j.id<>? ORDER BY j.created_at DESC LIMIT 3`,
    [uid, uid, job.category_id, jobId]
  );
  return { job, related };
}
export async function suggestions(q) {
  const term = text(q, 'q', 100, false);
  if (!term) return [];
  const pattern = like(term),
    isLocation = q.field === 'location';
  const rows = isLocation
    ? await sql(
        `SELECT DISTINCT location AS val FROM job_catalog WHERE available=1 AND location LIKE ? ESCAPE '=' ORDER BY val LIMIT 7`,
        [pattern]
      )
    : await sql(
        `SELECT val FROM (
      SELECT DISTINCT title val,1 priority FROM job_catalog WHERE available=1 AND title LIKE ? ESCAPE '='
      UNION ALL SELECT DISTINCT company_name,2 FROM job_catalog WHERE available=1 AND company_name LIKE ? ESCAPE '='
      UNION ALL SELECT DISTINCT s.name,3 FROM skills s JOIN job_skills js ON s.id=js.skill_id JOIN job_catalog j ON js.job_id=j.id WHERE j.available=1 AND s.name LIKE ? ESCAPE '='
    ) suggestions GROUP BY val ORDER BY MIN(priority),val LIMIT 8`,
        [pattern, pattern, pattern]
      );
  return rows.map((row) => row.val);
}
export async function companies(q) {
  const term = text(q, 'q', 100, false),
    industry = text(q, 'industry', 100, false);
  let from = publicCompanies;
  const values = [];
  if (term) {
    from += " AND (c.name LIKE ? ESCAPE '=' OR c.address LIKE ? ESCAPE '=')";
    values.push(like(term), like(term));
  }
  if (industry) {
    from += ' AND c.industry=?';
    values.push(industry);
  }
  const result = await paged({
    select: companyColumns,
    from,
    values,
    order: 'c.verified DESC,jobs_count DESC,c.name',
    size: 12,
    query: q,
  });
  const rows = await sql(`SELECT DISTINCT c.industry ${publicCompanies} ORDER BY c.industry`);
  return { ...result, industries: rows.map((r) => r.industry) };
}
export async function companyView(companyId, q, uid) {
  const company = found(
    await one(`SELECT ${companyColumns},c.description,c.website ${publicCompanies} AND c.id=?`, [companyId]),
    'Company'
  );
  const jobs = await paged({
    select: cardColumns,
    selectValues: [uid, uid],
    from: 'FROM job_catalog j WHERE j.available=1 AND j.company_id=?',
    values: [companyId],
    order: 'j.created_at DESC,j.id DESC',
    size: 9,
    query: q,
  });
  return { company, jobs };
}
export async function savedJobs(uid, q) {
  return paged({
    select: cardColumns,
    selectValues: [uid, uid],
    from: 'FROM job_catalog j JOIN saved_jobs sj ON sj.job_id=j.id WHERE sj.seeker_id=?',
    values: [uid],
    order: 'sj.created_at DESC,j.id DESC',
    size: 8,
    query: q,
  });
}
export async function recommended(uid) {
  // Each common skill adds 4 points; a preferred category adds 3. Never recommend
  // a job already applied for. Vacancies break ties by recency for cold starts.
  return sql(
    `SELECT ${cardColumns},
    (4*(SELECT COUNT(*) FROM job_skills r JOIN seeker_skills s ON s.skill_id=r.skill_id WHERE s.seeker_id=? AND r.job_id=j.id)
    +3*EXISTS(SELECT 1 FROM seeker_interests x WHERE x.category_id=j.category_id AND x.seeker_id=?)) AS score
    FROM job_catalog j WHERE j.available=1 AND NOT EXISTS(SELECT 1 FROM applications a WHERE a.job_id=j.id AND a.seeker_id=?)
    ORDER BY score DESC,j.created_at DESC,j.id DESC LIMIT 4`,
    [uid, uid, uid, uid, uid]
  );
}
