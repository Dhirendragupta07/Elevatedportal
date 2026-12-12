-- Elevate Workforce Solutions | MySQL 8.0.19+ (InnoDB, utf8mb4, UTC)
-- Safe on a populated database: no existing accounts, listings or content are dropped.
CREATE DATABASE IF NOT EXISTS `elevate_portal` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE `elevate_portal`;
SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role ENUM('seeker','employer','admin') NOT NULL,
  name VARCHAR(120) NULL COMMENT 'Company accounts use the legal name from companies',
  email VARCHAR(190) NOT NULL UNIQUE,
  phone VARCHAR(32) NOT NULL,
  password_hash CHAR(60) CHARACTER SET ascii NOT NULL,
  status ENUM('active','blocked') NOT NULL DEFAULT 'active',
  receive_email BOOLEAN NOT NULL DEFAULT TRUE,
  session_version INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role_status (role, status), INDEX idx_users_date(created_at),
  CHECK (role = 'employer' OR name IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS job_seekers (
  user_id INT UNSIGNED PRIMARY KEY,
  gender VARCHAR(32), location VARCHAR(120) NOT NULL,
  headline VARCHAR(150), objective TEXT, avatar VARCHAR(255),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS companies (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL UNIQUE, address VARCHAR(190) NOT NULL,
  industry VARCHAR(100) NOT NULL, website VARCHAR(255) NOT NULL, description TEXT NOT NULL,
  logo VARCHAR(255), wordmark VARCHAR(32) COMMENT 'Curated homepage logo asset',
  approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_employers_listing (approval_status,verified,industry), INDEX idx_company_address(address),
  CHECK (verified = 0 OR approval_status = 'approved')
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS employers (
  user_id INT UNSIGNED PRIMARY KEY,
  company_id INT UNSIGNED NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Re-encoded WebP bytes. One current photo/logo per account, removed with it.
CREATE TABLE IF NOT EXISTS profile_images (
  owner_id INT UNSIGNED PRIMARY KEY,
  image_data MEDIUMBLOB NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Versioned PDF bytes never enter a public static directory. An existing application
-- always references the original PDF rather than the latest profile upload.
CREATE TABLE IF NOT EXISTS resumes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, seeker_id INT UNSIGNED NOT NULL,
  file_name VARCHAR(180) NOT NULL, file_data MEDIUMBLOB NOT NULL, byte_size INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_resume_owner(id,seeker_id), INDEX idx_resume_version(seeker_id,id),
  FOREIGN KEY (seeker_id) REFERENCES job_seekers(user_id) ON DELETE CASCADE,
  CHECK (byte_size <= 5242880)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS education (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, seeker_id INT UNSIGNED NOT NULL,
  degree VARCHAR(150) NOT NULL, institution VARCHAR(150) NOT NULL, graduation_year SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (seeker_id) REFERENCES job_seekers(user_id) ON DELETE CASCADE,
  INDEX idx_edu_seeker(seeker_id,graduation_year)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS experience (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, seeker_id INT UNSIGNED NOT NULL,
  title VARCHAR(150) NOT NULL, company VARCHAR(150) NOT NULL,
  start_month CHAR(7) NOT NULL, end_month CHAR(7), description TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (seeker_id) REFERENCES job_seekers(user_id) ON DELETE CASCADE,
  INDEX idx_exp_seeker(seeker_id,start_month), CHECK (end_month IS NULL OR end_month >= start_month)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS certifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, seeker_id INT UNSIGNED NOT NULL,
  name VARCHAR(150) NOT NULL, issuer VARCHAR(150) NOT NULL, award_year SMALLINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (seeker_id) REFERENCES job_seekers(user_id) ON DELETE CASCADE,
  INDEX idx_cert_seeker(seeker_id,award_year)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS job_categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(90) NOT NULL UNIQUE,
  icon VARCHAR(35) NOT NULL DEFAULT 'briefcase',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS skills (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(70) NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS seeker_skills (
  seeker_id INT UNSIGNED NOT NULL, skill_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (seeker_id,skill_id),
  FOREIGN KEY (seeker_id) REFERENCES job_seekers(user_id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS seeker_interests (
  seeker_id INT UNSIGNED NOT NULL, category_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (seeker_id,category_id),
  FOREIGN KEY (seeker_id) REFERENCES job_seekers(user_id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES job_categories(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS jobs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  employer_id INT UNSIGNED NOT NULL, category_id INT UNSIGNED NOT NULL,
  title VARCHAR(150) NOT NULL, location VARCHAR(120) NOT NULL,
  employment_type ENUM('Full-time','Part-time','Contract','Internship','Temporary') NOT NULL,
  workplace ENUM('On-site','Hybrid','Remote') NOT NULL,
  salary_min INT UNSIGNED NOT NULL COMMENT 'USD per year', salary_max INT UNSIGNED NOT NULL,
  experience_level ENUM('Entry level','Mid level','Senior level','Lead / Manager','Executive') NOT NULL,
  education_level ENUM('No degree required','High school','Diploma','Associate degree','Bachelor’s degree','Master’s degree','Doctorate') NOT NULL,
  vacancies SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  description TEXT NOT NULL, responsibilities TEXT NOT NULL, qualifications TEXT NOT NULL,
  deadline DATE NOT NULL COMMENT 'Inclusive UTC calendar day',
  approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  active BOOLEAN NOT NULL DEFAULT TRUE, featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (employer_id) REFERENCES employers(user_id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES job_categories(id) ON DELETE RESTRICT,
  INDEX idx_jobs_public (approval_status,active,deadline,created_at),
  INDEX idx_jobs_category (category_id,created_at), INDEX idx_jobs_title(title),
  INDEX idx_jobs_company (employer_id,created_at), INDEX idx_jobs_salary (salary_max),
  INDEX idx_jobs_workplace(workplace,employment_type), INDEX idx_jobs_date(created_at),
  CHECK (salary_min<=salary_max), CHECK (vacancies>0)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS job_skills (
  job_id INT UNSIGNED NOT NULL, skill_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (job_id,skill_id),
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS saved_jobs (
  seeker_id INT UNSIGNED NOT NULL, job_id INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (seeker_id,job_id), INDEX idx_saved_date (seeker_id,created_at),
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (seeker_id) REFERENCES job_seekers(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS applications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_id INT UNSIGNED NOT NULL, seeker_id INT UNSIGNED NOT NULL, resume_id INT UNSIGNED NOT NULL,
  cover_letter TEXT,
  status ENUM('Pending','Under Review','Shortlisted','Interview Scheduled','Selected','Rejected') NOT NULL DEFAULT 'Pending',
  selected_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_applicant(job_id,seeker_id),
  FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY (seeker_id) REFERENCES job_seekers(user_id) ON DELETE CASCADE,
  FOREIGN KEY (resume_id,seeker_id) REFERENCES resumes(id,seeker_id) ON DELETE CASCADE,
  INDEX idx_candidate_status (seeker_id,status,created_at), INDEX idx_job_status (job_id,status),
  INDEX idx_application_date (created_at), INDEX idx_placements (selected_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS interviews (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, application_id INT UNSIGNED NOT NULL UNIQUE,
  scheduled_at DATETIME NOT NULL, location VARCHAR(350) NOT NULL, notes TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  INDEX idx_interview_date (scheduled_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL,
  kind VARCHAR(32) NOT NULL, title VARCHAR(220) NOT NULL,
  message TEXT NOT NULL, link VARCHAR(255), read_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notifications_unread (user_id,read_at), INDEX idx_notifications_list (user_id,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE,
  unsubscribe_key CHAR(64) CHARACTER SET ascii NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
-- Transactional outbox: domain change and queued mail commit together.
CREATE TABLE IF NOT EXISTS email_outbox (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  recipient VARCHAR(190) NOT NULL, subject VARCHAR(240) NOT NULL, body TEXT NOT NULL,
  user_id INT UNSIGNED, subscriber_id INT UNSIGNED,
  state ENUM('pending','sending','sent','failed') DEFAULT 'pending' NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0, next_attempt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at DATETIME, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (subscriber_id) REFERENCES newsletter_subscribers(id) ON DELETE CASCADE,
  INDEX idx_outbox_worker(state,next_attempt)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS testimonials (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL,
  role VARCHAR(140) NOT NULL, quote TEXT NOT NULL, avatar VARCHAR(255),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS site_content (
  content_key VARCHAR(45) PRIMARY KEY, content_value TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS articles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(170) NOT NULL, topic VARCHAR(80) NOT NULL, summary VARCHAR(400) NOT NULL,
  image VARCHAR(32) NOT NULL, body TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_articles_date(created_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS inquiries (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL, subject VARCHAR(150) NOT NULL, message TEXT NOT NULL,
  reply TEXT, replied_by INT UNSIGNED, replied_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (replied_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_inquiry_queue(replied_at,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS activity_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, actor_id INT UNSIGNED, description VARCHAR(550) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_log_date(created_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS sessions (
  sid CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY COMMENT 'SHA-256 of session ID',
  data JSON NOT NULL, expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_expiration(expires_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS password_resets (
  user_id INT UNSIGNED PRIMARY KEY, token_hash CHAR(64) CHARACTER SET ascii UNIQUE NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, INDEX idx_reset_expiry(expires_at)
) ENGINE=InnoDB;

-- Every public query, count, and submission checks the same effective visibility.
-- UTC_DATE is evaluated on each read, so expired jobs disappear without cron lag.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW job_catalog AS
 SELECT j.*, c.id AS company_id, c.name AS company_name, c.logo, c.verified,
        c.approval_status AS company_status, jc.name AS category_name,
        (j.approval_status='approved' AND j.active=1 AND j.deadline>=UTC_DATE()
          AND c.approval_status='approved' AND u.status='active') AS available
 FROM jobs j JOIN employers em ON j.employer_id=em.user_id
 JOIN users u ON u.id=em.user_id JOIN companies c ON c.id=em.company_id
 JOIN job_categories jc ON jc.id=j.category_id;

INSERT IGNORE INTO job_categories (name,icon) VALUES
 ('Information Technology','laptop-code'),('Engineering','gear'),('Accounting & Finance','chart-column'),
 ('Healthcare','heart-pulse'),('Marketing','bullhorn'),('Education','graduation-cap'),('Hospitality','hotel'),
 ('Human Resources','users'),('Construction','helmet-safety'),('Customer Service','headset');

INSERT IGNORE INTO site_content(content_key,content_value) VALUES
 ('hero_subtitle','Discover thousands of opportunities, connect with leading employers, and take the next step in your career.'),
 ('about','Elevate Workforce Solutions brings job seekers, recruiting agencies and employers together. We built Elevate so you can understand a role before applying, keep track of every conversation and know where you stand in the hiring process.\n\nOur team reviews company registrations and job postings. Employers can share their culture, manage a shortlist and coordinate interviews in one place.'),
 ('email','hello@elevate.example'),('phone','+1 (415) 555-0148'),('address','101 Market Street, San Francisco, CA'),
 ('linkedin',''),('twitter',''),('facebook',''),('instagram',''),
 ('privacy','## Information you share\n\nWe store the contact and professional information you submit, account preferences, uploaded files, applications and communications. We use a session cookie to keep you signed in.\n\n## How information is used\n\nWe use your profile to recommend jobs. When you apply, the recruiting organization can review your profile, cover letter and the résumé you chose. Authorized administrators may access this information for support and moderation. Public company profiles are visible to visitors.\n\n## Your choices\n\nEdit your profile and notification preferences in your dashboard. Use the unsubscribe link in a newsletter to stop it. To request access, correction or deletion of account records, contact our team. Applications and uploaded files are retained with the account unless removed during moderation. Sent emails may remain in recipient mailboxes.'),
 ('terms','## Using Elevate\n\nProvide accurate information, protect your login and use the platform only for legitimate employment or recruiting. Never request payment, passwords or sensitive financial details as part of recruitment.\n\n## Employers and agencies\n\nOnly post positions you are authorized to recruit for. Describe the work, location, pay and deadline accurately. Treat all candidate data as confidential and comply with applicable employment and privacy laws.\n\n## Applications and moderation\n\nSubmitting an application does not guarantee an interview or offer. A verification badge records our review, not a guarantee of conduct. Elevate may reject postings or suspend accounts that misuse the service. Contact our team to report a concern or request a review.');
