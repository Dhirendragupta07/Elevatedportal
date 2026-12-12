import { randomBytes, randomInt } from 'node:crypto';
import bcrypt from 'bcrypt';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { db, one, sql, transaction } from '../config/database.js';
import { options } from '../config/options.js';
import { setSkills } from '../models/common.js';
import { companies, families, design, data, featured, names, roleGroups } from './demoData.js';
import { articles } from './articles.js';

const days = (age) => new Date(Date.now() - age * 86400000);
const phone = (n) => `+1 (415) 555-01${String(n % 100).padStart(2, '0')}`;
const wordmarks = ['google', 'microsoft', 'amazon', 'slack', 'spotify', 'airbnb'];
const helpers = [
  'Flexible hours and a structured onboarding plan are available from day one.',
  'Your manager will agree on clear first-month goals and regular check-ins.',
  'We offer professional development support and time to learn from colleagues.',
];
async function resume(name, email, role, skills) {
  const doc = await PDFDocument.create(),
    page = doc.addPage([595, 842]);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold),
    font = await doc.embedFont(StandardFonts.Helvetica);
  function line(txt, y, size = 12, strong = false) {
    page.drawText(txt, {
      x: 46,
      y,
      size,
      font: strong ? bold : font,
      color: strong ? rgb(0.08, 0.23, 0.55) : rgb(0.15, 0.2, 0.28),
      maxWidth: 500,
      lineHeight: 18,
    });
  }
  line(name, 754, 28, true);
  line(`${role}  |  ${email}`, 716, 13);
  line('PROFESSIONAL PROFILE', 646, 14, true);
  line(
    'Collaborative professional focused on clear communication, customer outcomes and measurable improvements. Experience working on projects across teams and time zones.',
    612
  );
  line('SKILLS', 534, 14, true);
  line(skills, 504);
  line('EXPERIENCE', 442, 14, true);
  line(`${role}  |  Northwind Studio  |  2022 - Present`, 412, 12, true);
  line(
    'Coordinated projects with operations, product and client teams. Introduced a weekly review process that cut turnaround time by 15%. Mentored two new team members.',
    379
  );
  line('EDUCATION', 296, 14, true);
  line('University of Washington  |  Bachelor of Science  |  2021', 265);
  line('Elevate Workforce Solutions - Fictional sample candidate', 65, 9);
  return Buffer.from(await doc.save());
}
function jobData() {
  const rows = featured.map((j, i) => ({ fields: j, age: (i + 2) / 24, featured: true }));
  roleGroups.forEach(([titles, brands, pay], k) => {
    titles.forEach((title, i) => {
      const firm = brands[i % brands.length],
        city = companies[firm][2];
      const workplace = [3, 7, 8].includes(k) ? 'On-site' : ['Hybrid', 'Remote', 'On-site'][i % 3];
      const lead = /Manager|Lead|Head/.test(title),
        junior = /Intern|Assistant|Associate/.test(title);
      const level = lead ? 3 : junior ? 0 : (i + 1) % 3;
      const base = city.includes('Nepal') ? 8 + level * 5 : pay - 10 + level * 12;
      const more = /UI\/UX|Product Design|UX Research|Design Systems|UX Designer/.test(title)
        ? design
        : /Data (Analyst|Scientist|Engineer)|Business Analyst/.test(title)
          ? data
          : null;
      rows.push({
        fields: [
          title,
          firm,
          k,
          city,
          workplace,
          base,
          base + (city.includes('Nepal') ? 8 : 25),
          level,
          more,
        ],
        age: rows.length < 12 ? rows.length - 5 : 8 + ((rows.length * 37) % 147),
      });
    });
  });
  rows.push({
    fields: ['Junior Web Developer', 24, 0, 'Lalitpur, Nepal', 'Hybrid', 8, 15, 0],
    age: 1,
    pending: true,
  });
  rows.push({
    fields: ['UX Design Intern', 0, 0, 'Mountain View, CA', 'On-site', 42, 53, 0, design],
    age: 2,
    pending: true,
  });
  rows.push({
    fields: ['Senior Data Analyst', 0, 0, 'San Diego, CA', 'Remote', 90, 130, 2, data],
    age: 162,
    expired: true,
  });
  return rows;
}
// Demo passwords are randomized on each fresh install, shown once and never put in source or a cleartext column.
function demoPassword() {
  const a = ['Bright', 'Vivid', 'Rising', 'Azure', 'Sunny', 'Amber', 'Blue', 'Silver'];
  return a[randomInt(a.length)] + '!' + randomBytes(5).toString('hex') + randomInt(10, 99);
}
async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo data is disabled in production.');
  if ((await one('SELECT COUNT(*) n FROM users')).n)
    throw new Error('Use an empty, initialized development database. No records have been changed.');
  const categories = await sql('SELECT id FROM job_categories ORDER BY id');
  if (categories.length < 10) throw new Error('Run npm run db:init first.');
  const creds = ['seeker', 'employer', 'admin'].map((role) => ({
    role,
    email: `${role}@elevate.example`,
    password: demoPassword(),
  }));
  const [seekerHash, employerHash, adminHash, unassigned] = await Promise.all(
    [...creds.map((x) => x.password), randomBytes(32).toString('hex')].map((p) => bcrypt.hash(p, 12))
  );
  const employers = [],
    jobs = [],
    people = [];
  await transaction(async (conn) => {
    const exec = (s, v = []) => sql(s, v, conn);
    async function user(role, name, email, contact, hash, age) {
      return (
        await exec('INSERT INTO users(role,name,email,phone,password_hash,created_at) VALUES(?,?,?,?,?,?)', [
          role,
          name,
          email,
          contact,
          hash,
          days(age),
        ])
      ).insertId;
    }
    const admin = await user('admin', 'Alex Morgan', creds[2].email, phone(0), adminHash, 185);
    for (const [i, [name, industry, address, website, logo, description]] of companies.entries()) {
      const pending = i === companies.length - 1;
      const uid = await user(
        'employer',
        null,
        i ? `hiring${i}@elevate.example` : creds[1].email,
        phone(1 + i),
        i ? unassigned : employerHash,
        pending ? 2 : 163 + (i % 18)
      );
      const company = await exec(
        'INSERT INTO companies(name,industry,address,website,logo,description,wordmark,approval_status,verified,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        [
          name,
          industry,
          address,
          'https://' + website,
          `/images/brands/${logo}.svg`,
          description,
          wordmarks[i] || null,
          pending ? 'pending' : 'approved',
          !pending && i < 21,
          days(pending ? 2 : 163 + (i % 18)),
        ]
      );
      await exec('INSERT INTO employers(user_id,company_id) VALUES(?,?)', [uid, company.insertId]);
      employers.push(uid);
    }
    for (const [i, row] of jobData().entries()) {
      const [title, index, k, location, work, low, high, level, override] = row.fields;
      const organization = companies[index][0];
      const [skills, focus, responsibilities, qualifications] = override || families[k];
      const internship = title.includes('Intern');
      const type = internship
        ? 'Internship'
        : i < 6
          ? 'Full-time'
          : i % 11 === 0
            ? 'Temporary'
            : i % 7 === 0
              ? 'Contract'
              : i % 5 === 0
                ? 'Part-time'
                : 'Full-time';
      const education = internship
        ? 'High school'
        : k === 3
          ? options.education[4 + (i % 3)]
          : i < 6
            ? options.education[i === 0 ? 0 : 4]
            : options.education[(i + k) % 6];
      const description = `Join ${organization} as a ${title} and help our team deliver ${focus}. You’ll work with colleagues in ${location} to set priorities, solve problems and measure the impact of your work.\n\n${companies[index][5]}\n\n${helpers[i % 3]} This is a ${type.toLowerCase()}, ${work.toLowerCase()} position. Annual pay is quoted in US dollars.`;
      const more =
        level === 0
          ? 'Early-career candidates and recent graduates are welcome.'
          : level === 1
            ? 'At least two years of relevant professional experience.'
            : level === 2
              ? 'Five or more years of experience in a similar role.'
              : 'Experience leading a team and developing colleagues.';
      const key = (
        await exec(
          `INSERT INTO jobs(employer_id,category_id,title,location,employment_type,workplace,salary_min,salary_max,experience_level,education_level,vacancies,description,responsibilities,qualifications,deadline,approval_status,featured,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [
            employers[index],
            categories[k].id,
            title,
            location,
            type,
            work,
            low * 1000,
            high * 1000,
            options.levels[level],
            education,
            1 + (i % 5),
            description,
            responsibilities,
            qualifications + '\n' + more,
            days(row.expired ? 3 : -(15 + (i % 48)))
              .toISOString()
              .slice(0, 10),
            row.pending ? 'pending' : 'approved',
            !!row.featured,
            days(row.age),
          ]
        )
      ).insertId;
      await setSkills(conn, 'job', key, skills.split(', '));
      if (!row.pending && !row.expired) jobs.push({ id: key, firm: index, title, age: row.age });
    }
    for (const [i, name] of names.entries()) {
      const k = i % families.length,
        headline = i ? roleGroups[k][0][i % roleGroups[k][0].length] : 'Product Designer';
      const age = i === 0 ? 161 : 3 + ((i * 47) % 178);
      const email = i ? `candidate${i}@elevate.example` : creds[0].email;
      const uid = await user('seeker', name, email, phone(28 + i), i ? unassigned : seekerHash, age);
      const skills = i ? families[k][0] : design[0] + ', HTML, CSS';
      const location = i === 0 ? 'San Francisco, CA' : companies[(i * 7) % companies.length][2];
      await exec(`INSERT INTO job_seekers(user_id,headline,location,objective,avatar) VALUES(?,?,?,?,?)`, [
        uid,
        headline,
        location,
        i
          ? 'I enjoy working with customers and supporting a team through complex projects.'
          : 'I’m looking for a product team where I can use design systems and thoughtful research to simplify everyday workflows.',
        i === 0 ? '/images/people/candidate.webp' : null,
      ]);
      await setSkills(conn, 'seeker', uid, skills.split(', '));
      await exec('INSERT INTO seeker_interests(seeker_id,category_id) VALUES(?,?)', [uid, categories[k].id]);
      await exec('INSERT INTO education(seeker_id,degree,institution,graduation_year) VALUES(?,?,?,?)', [
        uid,
        'Bachelor of Science',
        'University of Washington',
        2021,
      ]);
      await exec(
        `INSERT INTO experience(seeker_id,title,company,start_month,description) VALUES(?,?,?,?,?)`,
        [
          uid,
          headline,
          'Northwind Studio',
          '2022-04',
          'Led weekly project reviews, mentored new team members and reduced turnaround time by 15%.',
        ]
      );
      if (!i)
        await exec('INSERT INTO certifications(seeker_id,name,issuer,award_year) VALUES(?,?,?,?)', [
          uid,
          'UX Design Professional Certificate',
          'Google',
          2023,
        ]);
      const bytes = await resume(name, email, headline, skills);
      const doc = await exec('INSERT INTO resumes(seeker_id,file_name,file_data,byte_size) VALUES(?,?,?,?)', [
        uid,
        name.replaceAll(' ', '_') + '_Resume.pdf',
        bytes,
        bytes.length,
      ]);
      people.push({ uid, doc: doc.insertId, age });
    }
    let total = 0;
    for (const [i, p] of people.entries()) {
      const list =
        i === 0
          ? [14, 19, 24, 30, 20]
          : i <= 7
            ? [0, 6 + i, 33 + i]
            : [
                (i * 5) % jobs.length,
                (i * 5 + 13) % jobs.length,
                (i * 5 + 45) % jobs.length,
                (i * 5 + 80) % jobs.length,
              ];
      for (const [n, idx] of list.entries()) {
        const job = jobs[idx];
        const status =
          i === 0
            ? ['Shortlisted', 'Under Review', 'Pending', 'Interview Scheduled', 'Rejected'][n]
            : options.statuses[(i + n) % 6];
        const age = Math.min(p.age, job.age) * (0.45 + 0.12 * n);
        const letter = `Hello ${companies[job.firm][0]} team,\n\nI am applying for the ${job.title} position. I enjoyed reading about your team’s focus on collaboration. In my current role, I helped simplify a review process and cut turnaround time by 15%. I’d love to bring that same attention to detail to this role.\n\nThank you,\n${names[i]}`;
        const a = await exec(
          'INSERT INTO applications(job_id,seeker_id,resume_id,cover_letter,status,created_at,selected_at) VALUES(?,?,?,?,?,?,?)',
          [job.id, p.uid, p.doc, letter, status, days(age), status === 'Selected' ? days(age * 0.82) : null]
        );
        total++;
        if (status === 'Interview Scheduled')
          await exec('INSERT INTO interviews(application_id,scheduled_at,location,notes) VALUES(?,?,?,?)', [
            a.insertId,
            days(-4),
            'Phone call',
            'We’ll call the number on your profile. Please bring one project example.',
          ]);
        if (i === 0 || (i < 5 && n === 0))
          await exec(
            'INSERT INTO notifications(user_id,kind,title,message,link,created_at) VALUES(?,?,?,?,?,?)',
            [
              i ? employers[0] : p.uid,
              i ? 'application' : 'status',
              i ? 'New application' : status,
              `${names[i]} · ${job.title} at ${companies[job.firm][0]}: ${status}.`,
              `/dashboard/applications?view=${a.insertId}`,
              days(age * 0.9),
            ]
          );
      }
    }
    for (const idx of [7, 10, 18])
      await exec('INSERT INTO saved_jobs(seeker_id,job_id) VALUES(?,?)', [people[0].uid, jobs[idx].id]);
    await exec('INSERT INTO notifications(user_id,kind,title,message,link) VALUES(?,?,?,?,?)', [
      admin,
      'activity',
      'Company approval requested',
      'Brightfield Partners is awaiting review.',
      '/admin/employers?status=pending',
    ]);
    for (const record of [...articles].reverse())
      await exec('INSERT INTO articles(title,topic,summary,image,body) VALUES (?,?,?,?,?)', record);
    for (const [name, role, quote, pic] of [
      [
        'Nia Williams',
        'Customer Success Lead',
        'The salary and work arrangement filters helped me narrow a long list down to three roles I was genuinely excited about.',
        'seeker',
      ],
      [
        'Daniel Foster',
        'Talent Acquisition Manager',
        'Our whole hiring process is easier to follow. I can review a candidate’s experience, send a note and set up an interview in one place.',
        'engineer',
      ],
      [
        'Emma Collins',
        'Product Designer',
        'I saved the roles I liked and used my profile to apply after work. The interview invitation arrived in my dashboard the next morning.',
        'recruiter',
      ],
    ])
      await exec('INSERT INTO testimonials(name,role,quote,avatar) VALUES (?,?,?,?)', [
        name,
        role,
        quote,
        `/images/people/${pic}.webp`,
      ]);
    for (let n = 1; n < 8; n++)
      await exec('INSERT INTO newsletter_subscribers(email,unsubscribe_key,created_at) VALUES(?,?,?)', [
        `reader${n}@elevate.example`,
        randomBytes(32).toString('hex'),
        days(n),
      ]);
    await exec('INSERT INTO inquiries(name,email,subject,message) VALUES(?,?,?,?)', [
      'Jordan Lee',
      'jordan@elevate.example',
      'Recruitment agency registration',
      'We recruit for several offices. Can we register an agency and set a different location for each job?',
    ]);
    await exec('INSERT INTO activity_log(actor_id,description) VALUES(?,?)', [
      admin,
      `Added ${jobs.length} open roles and ${total} sample applications`,
    ]);
  });
  console.log(
    'Demo installed. Save these one-time credentials securely. Passwords are not recoverable from the database.'
  );
  console.table(creds);
}
try {
  await seed();
} catch (err) {
  console.error(
    err.code || err.message,
    err.stack
      ?.split('\n')
      .filter((l) => l.includes('seed.js'))
      .slice(0, 2)
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
