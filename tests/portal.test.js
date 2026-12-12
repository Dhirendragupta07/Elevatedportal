// Runs against an explicitly isolated MySQL schema. No real SMTP delivery.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { once } from 'node:events';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import sharp from 'sharp';
import { PDFDocument } from 'pdf-lib';

dotenv.config({ quiet: true });
const testDb = process.env.TEST_DB_NAME;
const skip = testDb ? false : 'Set TEST_DB_NAME to a dedicated, initialized database ending in _test.';

test('Elevate: complete MySQL hiring workflow', { skip, timeout: 90000 }, async (t) => {
  assert.match(testDb, /^[a-zA-Z0-9_]+_test$/);
  assert.notEqual(process.env.NODE_ENV, 'production');
  process.env.NODE_ENV = 'test';
  process.env.DB_NAME = testDb;
  process.env.SESSION_SECRET = randomBytes(40).toString('hex');
  process.env.MAIL_MODE = 'file';
  process.env.COOKIE_SECURE = 'auto';
  process.env.ALLOW_EMBED = 'false';
  const { db, sql, one } = await import('../config/database.js');
  const { createApp } = await import('../app.js');
  const { flushMail } = await import('../services/mail.js');
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await db.end();
  });
  const tag = 'qa' + randomUUID().slice(0, 8),
    secret = 'Example7!' + randomUUID();
  const email = (type) => `${tag}.${type}@demo.example`;
  const adminEmail = email('admin'),
    contact = '+1 415 555 0123';
  const adminUser = await sql(
    "INSERT INTO users(name,email,phone,role,password_hash) VALUES(?,?,?,'admin',?)",
    ['Test Administrator', adminEmail, contact, await bcrypt.hash(secret, 10)]
  );
  async function browser() {
    let cookie = '',
      csrf = '';
    async function request(path, { method = 'GET', body, expected = 200, binary = false } = {}) {
      const headers = {};
      if (cookie) headers.Cookie = cookie;
      if (csrf) headers['X-CSRF-Token'] = csrf;
      if (body && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
      }
      const r = await fetch(base + path, { method, headers, body });
      if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      const data = binary ? Buffer.from(await r.arrayBuffer()) : await r.json();
      assert.equal(r.status, expected, `${method} ${path}: ${r.status} ${data.error || ''}`);
      if (data.csrf) csrf = data.csrf;
      return data;
    }
    const session = await request('/session');
    assert.equal(session.user, null);
    return {
      request,
      session,
      post: (path, body, expected) => request(path, { method: 'POST', body, expected }),
      put: (path, body, expected) => request(path, { method: 'PUT', body, expected }),
      patch: (path, body, expected) => request(path, { method: 'PATCH', body, expected }),
      del: (path) => request(path, { method: 'DELETE' }),
    };
  }
  const anon = await browser(),
    admin = await browser(),
    seeker = await browser(),
    employer = await browser(),
    other = await browser();
  const candidate = {
    name: 'Avery Miller',
    email: email('seeker'),
    phone: contact,
    role: 'seeker',
    location: 'Kathmandu, Nepal',
    password: secret,
    confirm: secret,
  };
  const company = {
    name: tag + ' Creative',
    email: email('employer'),
    phone: contact,
    role: 'employer',
    address: 'Kathmandu, Nepal',
    industry: 'Design',
    website: 'https://creative.example',
    description: 'We design inclusive products.',
    password: secret,
    confirm: secret,
  };
  let seekerId, employerId, companyId, jobId, appId, catId, docId, otherId;
  let pdfBytes;
  const photo = await sharp({ create: { width: 60, height: 60, channels: 3, background: '#2462ed' } })
    .png()
    .toBuffer();
  const today = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  const job = {
    title: tag + ' Interaction Designer',
    location: 'Kathmandu, Nepal',
    employment_type: 'Full-time',
    workplace: 'Remote',
    salary_min: 55000,
    salary_max: 85000,
    experience_level: 'Mid level',
    education_level: 'No degree required',
    vacancies: 2,
    description: 'Design for a growing product team.',
    responsibilities: 'Build prototypes.\nLead reviews.',
    qualifications: 'Portfolio and 3 years of experience.',
    deadline: today,
    skills: 'Prototyping, Figma',
  };
  const checks = async (name, fn) => {
    let finished = false;
    await t.test(name, async () => {
      await fn();
      finished = true;
    });
    assert.ok(finished, 'Workflow stopped at ' + name);
  };
  await checks('public pages, session and role-specific registration', async () => {
    assert.ok((await fetch(base.replace('/api', '/'))).ok);
    assert.ok(anon.session.categories.length >= 10);
    await anon.request('/dashboard', { expected: 401 });
    await admin.post('/auth/login', { email: adminEmail, password: secret, role: 'admin' });
    await anon.post('/auth/register', { ...candidate, confirm: 'different' }, 422);
    const a = await seeker.post('/auth/register', candidate, 201);
    seekerId = a.user.id;
    const b = await employer.post('/auth/register', company, 201);
    employerId = b.user.id;
    const c = await other.post(
      '/auth/register',
      { ...candidate, name: 'Second Person', email: email('other') },
      201
    );
    otherId = c.user.id;
    assert.equal((await seeker.request('/session')).user.name, candidate.name);
    assert.ok(
      (await one('SELECT password_hash FROM users WHERE id=?', [seekerId])).password_hash.startsWith('$2')
    );
    await seeker.request('/admin/users', { expected: 403 });
    await employer.request('/profile', { expected: 403 });
    await anon.post('/auth/login', { email: candidate.email, password: secret, role: 'employer' }, 401);
  });
  await checks('candidate education, experience, skills, interests, photo and PDF', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText('Test resume');
    pdfBytes = await pdf.save();
    await admin.post('/admin/content/categories', { name: tag, icon: 'briefcase' });
    catId = (await admin.request('/session')).categories.find((k) => k.name === tag).id;
    job.category_id = catId;
    await seeker.put('/profile', {
      ...candidate,
      headline: 'Designer',
      objective: 'Build accessible products',
      skills: 'Figma, CSS',
      interests: [catId],
      education: [{ degree: 'BA', institution: 'Test College', graduation_year: 2020 }],
      experience: [{ title: 'Designer', company: 'Acme', start_month: '2020-02', end_month: '' }],
      certifications: [{ name: 'UX', issuer: 'College', award_year: 2023 }],
    });
    const invalid = new FormData();
    invalid.append('resume', new Blob(['Not a PDF'], { type: 'application/pdf' }), 'invalid.pdf');
    await seeker.post('/profile/uploads', invalid, 422);
    const files = new FormData();
    files.append('resume', new Blob([pdfBytes], { type: 'application/pdf' }), 'resume.pdf');
    files.append('avatar', new Blob([photo], { type: 'image/png' }), 'profile.png');
    await seeker.post('/profile/uploads', files, 201);
    const profile = await seeker.request('/profile');
    docId = profile.resumes[0].id;
    assert.equal(profile.education[0].institution, 'Test College');
    assert.equal(profile.experience[0].title, 'Designer');
    assert.equal(profile.certifications.length, 1);
    assert.equal((await seeker.request('/dashboard')).completion, 100);
    await other.request('/resumes/' + docId, { expected: 404 });
    await anon.request('/images/' + seekerId, { expected: 404 });
    assert.ok((await seeker.request('/images/' + seekerId, { binary: true })).length);
  });
  await checks('registration review, company logo, posting, job moderation and revision', async () => {
    const profile = await employer.request('/manage/company');
    companyId = profile.id;
    assert.equal(profile.approval_status, 'pending');
    const form = new FormData();
    for (const k of ['email', 'name', 'description', 'industry', 'website', 'phone', 'address'])
      form.append(k, profile[k]);
    form.append('logo', new Blob([photo], { type: 'image/png' }), 'logo.png');
    await employer.put('/manage/company', form);
    await employer.post('/manage/jobs', { ...job, salary_max: 40000 }, 422);
    jobId = (await employer.post('/manage/jobs', job, 201)).id;
    await anon.request('/jobs/' + jobId, { expected: 404 });
    await admin.patch('/manage/companies/' + companyId, { approval_status: 'rejected', verified: false });
    await employer.put('/manage/company', form);
    await admin.patch('/manage/companies/' + companyId, { approval_status: 'approved', verified: true });
    assert.equal((await anon.request('/companies/' + companyId)).company.verified, 1);
    assert.ok((await anon.request('/images/' + employerId, { binary: true })).length);
    await admin.patch('/manage/jobs/' + jobId, { approval_status: 'rejected' });
    await employer.put('/manage/jobs/' + jobId, job);
    assert.equal((await admin.request('/manage/jobs/' + jobId)).approval_status, 'pending');
    await admin.patch('/manage/jobs/' + jobId, { approval_status: 'approved', featured: true });
    await employer.patch('/manage/jobs/' + jobId, { active: false });
    await anon.request('/jobs/' + jobId, { expected: 404 });
    await employer.patch('/manage/jobs/' + jobId, { active: true });
    await admin.put('/manage/jobs/' + jobId, job);
    assert.equal((await anon.request('/jobs/' + jobId)).job.title, job.title);
  });
  await checks(
    'advanced search, salary overlap, pagination, suggestions, job matches and bookmarking',
    async () => {
      const filters = new URLSearchParams({
        q: tag,
        category: catId,
        company: companyId,
        location: 'Kathmandu',
        type: job.employment_type,
        level: job.experience_level,
        education: job.education_level,
        workplace: 'Remote',
        days: 7,
        min: 80000,
        max: 90000,
        sort: 'salary',
        page: 1,
      });
      assert.equal((await seeker.request('/jobs?' + filters)).total, 1);
      filters.set('min', '89000');
      assert.equal((await seeker.request('/jobs?' + filters)).total, 0);
      assert.ok((await seeker.request('/suggestions?q=' + tag)).items.includes(job.title));
      assert.ok(
        (await seeker.request('/suggestions?field=location&q=Kathmandu')).items.includes(job.location)
      );
      assert.ok((await seeker.request('/dashboard')).recommended.some((j) => j.id === jobId && j.score >= 7));
      await seeker.put('/saved/' + jobId, { saved: true });
      assert.equal((await seeker.request('/saved')).total, 1);
      await seeker.put('/saved/' + jobId, { saved: false });
      assert.equal((await seeker.request('/saved')).total, 0);
      assert.ok((await anon.request('/home')).stats.vacancies >= 2);
    }
  );
  await checks(
    'application, attachment isolation, duplicate prevention and saved résumé versions',
    async () => {
      const app = new FormData();
      app.append('job_id', jobId);
      app.append('resume_id', docId);
      app.append('cover_letter', 'I design thoughtful software.');
      await other.post('/applications', app, 422);
      appId = (await seeker.post('/applications', app, 201)).id;
      await seeker.post('/applications', app, 409);
      const app2 = new FormData();
      app2.append('job_id', jobId);
      app2.append('resume', new Blob([pdfBytes], { type: 'application/pdf' }), 'other.pdf');
      await other.post('/applications', app2, 201);
      assert.equal((await employer.request('/applications?job=' + jobId)).total, 2);
      const detail = await employer.request('/applications/' + appId);
      assert.equal(detail.candidate.profile.name, candidate.name);
      assert.match(detail.application.cover_letter, /thoughtful/);
      await other.request('/applications/' + appId, { expected: 404 });
      assert.ok(
        (await employer.request('/resumes/' + docId, { binary: true })).equals(Buffer.from(pdfBytes))
      );
      const next = new FormData();
      next.append('resume', new Blob([pdfBytes], { type: 'application/pdf' }), 'latest.pdf');
      await seeker.post('/profile/uploads', next, 201);
      const latest = (await seeker.request('/resumes')).items[0].id;
      assert.notEqual(latest, docId);
      await employer.request('/resumes/' + latest, { expected: 404 });
      assert.ok(!(await seeker.request('/dashboard')).recommended.some((j) => j.id === jobId));
    }
  );
  await checks('review, shortlist, interview, employer message, selection and reporting', async () => {
    const url = '/applications/' + appId;
    for (const status of ['Under Review', 'Shortlisted']) await employer.patch(url, { status });
    const scheduled_at = new Date(Date.now() + 86400000).toISOString();
    await employer.patch(url, {
      status: 'Interview Scheduled',
      scheduled_at,
      location: 'Video call',
      notes: 'Bring portfolio.',
    });
    const details = await seeker.request(url);
    assert.equal(details.interview.location, 'Video call');
    assert.equal(details.application.status, 'Interview Scheduled');
    await employer.post(url + '/message', { message: 'Looking forward to meeting.' });
    assert.equal((await seeker.request('/notifications')).items[0].kind, 'message');
    await seeker.patch('/notifications/read', {});
    assert.equal((await seeker.request('/session')).user.unread, 0);
    await employer.patch(url, { status: 'Rejected' });
    await employer.patch(url, { status: 'Selected' });
    assert.equal((await seeker.request(url)).application.status, 'Selected');
    assert.equal((await employer.request('/dashboard')).stats.selected, 1);
    assert.equal((await admin.request('/admin/reports')).monthly.length, 6);
    assert.ok(
      (await admin.request('/admin/reports.csv', { binary: true }))
        .toString()
        .includes('Successful placements')
    );
    assert.ok(
      (await admin.request('/applications/report.csv?job=' + jobId, { binary: true }))
        .toString()
        .includes(job.title)
    );
    assert.equal((await admin.request('/dashboard')).monthly.length, 6);
  });
  await checks('administration, user updates, blocking, session invalidation, expiration', async () => {
    assert.equal((await admin.request('/admin/users?q=' + tag)).total, 4);
    assert.equal((await admin.request('/admin/employers?q=' + tag)).total, 1);
    await admin.put('/admin/users/' + seekerId, { ...candidate, name: 'Avery Williams' });
    await admin.patch('/admin/users/' + seekerId, { status: 'blocked' });
    await seeker.request('/profile', { expected: 401 });
    await admin.patch('/admin/users/' + seekerId, { status: 'active' });
    await seeker.request('/session');
    await seeker.post('/auth/login', { role: 'seeker', email: candidate.email, password: secret });
    assert.equal((await seeker.request('/profile')).profile.name, 'Avery Williams');
    await sql('UPDATE jobs SET deadline=UTC_DATE()-INTERVAL 1 DAY WHERE id=?', [jobId]);
    await anon.request('/jobs/' + jobId, { expected: 404 });
    assert.equal((await employer.request('/manage/jobs?status=expired')).total, 1);
  });
  await checks(
    'site editing, articles, testimonials, inquiries, subscriptions and queued email',
    async () => {
      const { site } = await admin.request('/session');
      await admin.put('/admin/site', site);
      await admin.put('/admin/content/categories/' + catId, { name: tag + ' revised', icon: 'book' });
      for (const [type, data, key] of [
        [
          'articles',
          { title: tag, topic: 'Job search', summary: 'Sample', body: 'First steps', image: 'career' },
          'title',
        ],
        ['testimonials', { name: tag, role: 'Designer', quote: 'Excellent' }, 'name'],
      ]) {
        const url = '/admin/content/' + type;
        await admin.post(url, data);
        const row = (await admin.request(url)).items.find((r) => r[key] === tag);
        assert.ok(row);
        await admin.put(url + '/' + row.id, { ...data, [key]: tag + ' reviewed' });
        if (type === 'articles')
          assert.equal((await anon.request('/articles/' + row.id)).title, tag + ' reviewed');
        await admin.del(url + '/' + row.id);
      }
      await anon.post(
        '/contact',
        { name: 'Avery', email: email('contact'), subject: tag, message: 'Can you assist?' },
        201
      );
      const msg = (await admin.request('/admin/inquiries')).items.find((i) => i.subject === tag);
      await admin.post('/admin/inquiries/' + msg.id + '/reply', { reply: 'Of course.' });
      for (let n = 0; n < 2; n++) await anon.post('/newsletter', { email: email('news') });
      assert.equal((await admin.request('/admin/subscribers?q=' + tag)).total, 1);
      assert.ok(
        (await admin.request('/admin/subscribers.csv', { binary: true })).toString().includes(email('news'))
      );
      await admin.post('/admin/newsletter', { subject: 'Weekly news', message: 'New roles are open.' });
      await flushMail();
      assert.ok(
        (await one("SELECT COUNT(*) n FROM email_outbox WHERE state='sent' AND recipient=?", [email('news')]))
          .n >= 2
      );
      const key = (
        await one('SELECT unsubscribe_key FROM newsletter_subscribers WHERE email=?', [email('news')])
      ).unsubscribe_key;
      await anon.post('/unsubscribe', { key });
      assert.equal((await admin.request('/admin/subscribers?q=' + tag)).total, 0);
    }
  );
  await checks('preferences, password change, password recovery and logout', async () => {
    await seeker.put('/auth/preferences', { receive_email: false });
    assert.equal((await seeker.request('/session')).user.receive_email, 0);
    await seeker.put('/auth/password', { current: secret, password: secret + 'b', confirm: secret + 'b' });
    await anon.post('/auth/forgot', { email: candidate.email });
    const folder = new URL('../storage/test-mail/', import.meta.url);
    let token;
    for (let attempt = 0; attempt < 8 && !token; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      for (const file of (await readdir(folder)).sort().reverse().slice(0, 5)) {
        const raw = (await readFile(new URL(file, folder), 'utf8'))
          .replace(/=\r?\n/g, '')
          .replaceAll('=3D', '=');
        if (raw.includes(candidate.email)) token = raw.match(/reset\?token=([a-f0-9]{64})/)?.[1];
        if (token) break;
      }
    }
    assert.ok(token);
    await anon.post('/auth/reset', { token, password: secret, confirm: secret });
    await seeker.request('/profile', { expected: 401 });
    await anon.post('/auth/login', { role: 'seeker', email: candidate.email, password: secret });
    await anon.post('/auth/logout', {});
    await anon.request('/profile', { expected: 401 });
  });
  await checks('deletion and cascading cleanup', async () => {
    await employer.del('/manage/jobs/' + jobId);
    assert.equal((await employer.request('/applications')).total, 0);
    await admin.del('/admin/content/categories/' + catId);
    for (const uid of [employerId, seekerId, otherId]) await admin.del('/admin/users/' + uid);
    assert.equal((await one('SELECT COUNT(*) n FROM resumes WHERE seeker_id=?', [seekerId])).n, 0);
    assert.equal((await one('SELECT COUNT(*) n FROM companies WHERE id=?', [companyId])).n, 0);
    await sql('DELETE FROM users WHERE id=?', [adminUser.insertId]);
    await sql('DELETE FROM inquiries WHERE email=?', [email('contact')]);
  });
});
