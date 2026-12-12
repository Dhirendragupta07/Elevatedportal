import { sql, one } from '../config/database.js';
import { seeker, completion } from '../models/profiles.js';
import { recommended } from '../models/catalog.js';
import { managedJobs } from './employerController.js';
import { applicationList } from './applicationController.js';

export async function analytics() {
  // Keep zero-valued months on the x axis too. All event times are UTC.
  return sql(`WITH RECURSIVE months AS (
      SELECT DATE_SUB(CAST(DATE_FORMAT(UTC_DATE(),'%Y-%m-01') AS DATE),INTERVAL 5 MONTH) m
      UNION ALL SELECT m+INTERVAL 1 MONTH FROM months WHERE m+INTERVAL 1 MONTH<=UTC_DATE()
    ) SELECT DATE_FORMAT(m,'%b') label,DATE_FORMAT(m,'%Y-%m') month_key,
    (SELECT COUNT(*) FROM users WHERE created_at>=m AND created_at<m+INTERVAL 1 MONTH) registrations,
    (SELECT COUNT(*) FROM jobs WHERE created_at>=m AND created_at<m+INTERVAL 1 MONTH) jobs,
    (SELECT COUNT(*) FROM applications WHERE created_at>=m AND created_at<m+INTERVAL 1 MONTH) applications,
    (SELECT COUNT(*) FROM applications WHERE selected_at>=m AND selected_at<m+INTERVAL 1 MONTH) placements
    FROM months ORDER BY m`);
}
export async function dashboard(req, res) {
  const user = req.user,
    uid = user.id;
  if (user.role === 'seeker') {
    const [stats, profile, jobs, apps] = await Promise.all([
      one(
        `SELECT COUNT(*) total,COUNT(IF(status='Pending',1,NULL)) pending,COUNT(IF(status='Shortlisted',1,NULL)) shortlisted,
        COUNT(IF(status='Rejected',1,NULL)) rejected,COUNT(IF(status='Interview Scheduled',1,NULL)) interviews,
        (SELECT COUNT(*) FROM saved_jobs WHERE seeker_id=?) saved FROM applications WHERE seeker_id=?`,
        [uid, uid]
      ),
      seeker(uid, true),
      recommended(uid),
      applicationList(user, {}, 4),
    ]);
    return res.json({ stats, completion: completion(profile), recommended: jobs, applications: apps.items });
  }
  if (user.role === 'employer') {
    const stats = await one(
      `SELECT (SELECT COUNT(*) FROM jobs WHERE employer_id=?) total,
      (SELECT COUNT(*) FROM job_catalog WHERE employer_id=? AND available=1) active,
      COUNT(*) applicants,COUNT(IF(a.status='Pending',1,NULL)) pending,COUNT(IF(a.status='Shortlisted',1,NULL)) shortlisted,
      COUNT(IF(a.status='Selected',1,NULL)) selected FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.employer_id=?`,
      [uid, uid, uid]
    );
    const jobs = await managedJobs(user, {}, 5);
    const applications = user.company_status === 'approved' ? (await applicationList(user, {}, 5)).items : [];
    return res.json({ stats, jobs: jobs.items, applications });
  }
  const [stats, monthly, activity] = await Promise.all([
    one(`SELECT (SELECT COUNT(*) FROM users) users,(SELECT COUNT(*) FROM employers) employers,
     (SELECT COUNT(*) FROM job_seekers) seekers,(SELECT COALESCE(SUM(vacancies),0) FROM jobs) vacancies,
     (SELECT COUNT(*) FROM applications) applications,(SELECT COUNT(*) FROM job_catalog WHERE available=1) active,
     (SELECT COUNT(*) FROM jobs WHERE approval_status='pending') pending_jobs,
     (SELECT COUNT(*) FROM companies WHERE approval_status='pending') pending_companies,
     (SELECT COUNT(*) FROM inquiries WHERE replied_at IS NULL) inquiries,
     (SELECT COUNT(*) FROM email_outbox WHERE state='failed') failed_mail`),
    analytics(),
    sql(
      `SELECT l.id,l.description,l.created_at,COALESCE(c.name,u.name,'Removed account') actor FROM activity_log l LEFT JOIN users u ON l.actor_id=u.id LEFT JOIN employers em ON l.actor_id=em.user_id LEFT JOIN companies c ON c.id=em.company_id ORDER BY l.id DESC LIMIT 10`
    ),
  ]);
  res.json({ stats, monthly, activity });
}
