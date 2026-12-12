/* global document, innerWidth -- evaluated inside the Playwright page */
// Optional Chromium smoke test: a real employer, admin and seeker in separate
// browser contexts, using live forms, private PDF downloads and a MySQL test DB.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';

dotenv.config({ quiet: true });
assert.match(process.env.TEST_DB_NAME || '', /^[A-Za-z0-9_]+_test$/, 'Provide TEST_DB_NAME ending in _test.');
assert.notEqual(process.env.NODE_ENV, 'production');
Object.assign(process.env, {
  NODE_ENV: 'test',
  DB_NAME: process.env.TEST_DB_NAME,
  MAIL_MODE: 'file',
  COOKIE_SECURE: 'auto',
  TRUST_PROXY: '0',
  ALLOW_EMBED: 'false',
  SESSION_SECRET: randomBytes(40).toString('hex'),
});
const { createApp } = await import('../app.js');
const { sql, db } = await import('../config/database.js');
const browser = await chromium.launch({
  args: ['--disable-gpu', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'],
});
const server = createApp().listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
const tag = 'browser' + randomUUID().slice(0, 7),
  errors = [],
  pages = [];
const email = (role) => `${role}.${tag}@demo.example`;
const company = tag + ' Design Studio',
  title = tag + ' Product Designer',
  password = randomUUID() + 'T9!';
const user = { phone: '+1 415 555 0142', password, confirm: password };
async function page(width = 1350) {
  const page = await browser.newPage({
    baseURL: base,
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
    timezoneId: 'Asia/Kathmandu',
  });
  pages.push(page);
  page.setDefaultTimeout(30000);
  if (process.env.QA_VERBOSE) {
    page.on('domcontentloaded', () =>
      console.log(new Date().toISOString().slice(11, 23), 'dom', new URL(page.url()).pathname)
    );
    page.on('requestfailed', (r) => console.log('FAILED', r.url(), r.failure()));
    page.on('response', (r) => {
      if (['document', 'fetch'].includes(r.request().resourceType()))
        console.log(new Date().toISOString().slice(11, 23), r.status(), new URL(r.url()).pathname);
    });
  }
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('Page console', m.text().slice(0, 110));
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  return page;
}
async function goto(p, url, selector) {
  await p.goto(url);
  await p.waitForSelector(selector);
  await p.waitForSelector('main .loader', { state: 'detached' });
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'Unexpected page overflow: ' + url
  );
}
async function fill(p, form, fields) {
  for (const [key, value] of Object.entries(fields)) {
    const control = p.locator(`${form} [name="${key}"]`);
    if (await control.evaluate((el) => el.tagName === 'SELECT')) await control.selectOption({ label: value });
    else await control.fill(value);
  }
}
async function submit(p, form, after) {
  await p.click(form + ' button[type=submit]');
  await p.waitForSelector(after);
}
async function login(p, role) {
  await goto(p, role === 'admin' ? '/admin/login' : '/login?role=' + role, '#auth-form');
  await fill(p, '#auth-form', { email: email(role), password });
  await submit(p, '#auth-form', '.stat-grid');
}
async function file(name) {
  const doc = await PDFDocument.create();
  doc.addPage().drawText('Demo candidate');
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}
async function photo() {
  return {
    name: 'avatar.png',
    mimeType: 'image/png',
    buffer: await sharp({ create: { width: 80, height: 80, channels: 3, background: '#3277dc' } })
      .png()
      .toBuffer(),
  };
}
async function changed(p, selector) {
  await p.waitForSelector(selector);
  await Promise.all([p.waitForEvent('domcontentloaded'), p.click(selector)]);
  await p.waitForSelector('#dash-body:not(:has(.loader))');
}
try {
  await sql("INSERT INTO users(role,name,email,phone,password_hash) VALUES('admin','Browser QA',?,?,?)", [
    email('admin'),
    user.phone,
    await bcrypt.hash(password, 10),
  ]);
  const recruiter = await page(),
    admin = await page();
  await goto(recruiter, '/register?role=employer', '#auth-form');
  await fill(recruiter, '#auth-form', {
    name: company,
    email: email('employer'),
    ...user,
    address: 'Kathmandu, Nepal',
    industry: 'Design',
    website: 'https://creative.example',
    description: 'A design partner for digital businesses.',
  });
  await submit(recruiter, '#auth-form', '.stat-grid');
  await recruiter.click('.dash-sidebar a[href="/dashboard/profile"]');
  await recruiter.setInputFiles('#company-form input[type=file]', await photo());
  await changed(recruiter, '#company-form button[type=submit]');
  await recruiter.click('.dash-sidebar a[href="/dashboard/post"]');
  await fill(recruiter, '#job-editor', {
    title,
    category_id: 'Information Technology',
    location: 'Kathmandu, Nepal',
    employment_type: 'Full-time',
    workplace: 'Remote',
    experience_level: 'Mid level',
    education_level: 'No degree required',
    salary_min: '30000',
    salary_max: '55000',
    vacancies: '3',
    deadline: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    description: 'Join our design systems team.',
    responsibilities: 'Create prototypes',
    qualifications: 'Portfolio',
    skills: 'Figma, CSS',
  });
  await submit(recruiter, '#job-editor', '[data-manage]');
  assert.match(await recruiter.innerText('#dash-body'), /Pending/);
  console.log('✓ Employer registration, company logo, job submission');
  await login(admin, 'admin');
  await goto(admin, '/admin/employers?q=' + tag, '[data-record]');
  await admin.click('[data-record]');
  await fill(admin, '#review-company', { approval_status: 'Approved' });
  await admin.check('[name=verified]');
  await changed(admin, '#review-company button[type=submit]');
  await goto(admin, '/admin/jobs?q=' + tag, '[data-manage]');
  await admin.click('[data-manage]');
  await changed(admin, '[data-action=approve]');
  assert.match(await admin.innerText('#dash-body'), /Active/);
  console.log('✓ Company verification and job approval');
  const candidate = await page(390);
  await goto(candidate, '/', '.category');
  await candidate.click('.hamburger');
  await candidate.click('.top-links a[href="/register"]');
  await fill(candidate, '#auth-form', {
    name: 'Avery Smith',
    email: email('seeker'),
    ...user,
    location: 'Kathmandu, Nepal',
  });
  await submit(candidate, '#auth-form', '.stat-grid');
  await candidate.selectOption('#dash-mobile select', '/dashboard/profile');
  await candidate.setInputFiles('#upload-form [name=avatar]', await photo());
  await candidate.setInputFiles('#upload-form [name=resume]', await file('avery.pdf'));
  await submit(candidate, '#upload-form', '.upload-ok');
  await fill(candidate, '#profile-form', {
    headline: 'Product Designer',
    objective: 'Build inclusive design tools.',
    skills: 'Figma, CSS',
  });
  await candidate.locator('[name=interests]').first().check();
  for (const [type, info] of Object.entries({
    education: { institution: 'West University', degree: 'Design', graduation_year: '2022' },
    experience: {
      title: 'Designer',
      company: 'Mono Studio',
      start_month: '2022-04',
      description: 'Design systems',
    },
    certifications: { name: 'UX', issuer: 'College', award_year: '2022' },
  })) {
    await candidate.click(`[data-add=${type}]`);
    await fill(candidate, '#' + type, info);
  }
  await changed(candidate, '#profile-form button[type=submit]');
  await candidate.waitForSelector('#education input');
  assert.equal(await candidate.inputValue('#education input[name=degree]'), 'Design');
  await goto(candidate, '/dashboard', 'progress');
  assert.equal(await candidate.getAttribute('progress', 'value'), '100');
  console.log('✓ Mobile registration, photo, résumé, profile records, progress');
  await goto(candidate, '/', '.category');
  await candidate.click('#all-cats');
  assert.ok((await candidate.locator('.category').count()) >= 10);
  await candidate.fill('#job-search input[name=q]', tag);
  await candidate.waitForSelector('#job-suggestions button');
  await candidate.keyboard.press('ArrowDown');
  await candidate.keyboard.press('Enter');
  await candidate.click('#job-search button[type=submit]');
  await candidate.waitForSelector('#job-results .job-card');
  await candidate.click('#filters-toggle');
  await candidate.selectOption('#filters select[name=workplace]', 'Remote');
  await candidate.click('#filters button');
  await candidate.waitForSelector('#active-filters .tag:has-text("Remote")');
  await candidate.click('.job-card [data-save]');
  await candidate.waitForSelector('.job-card [aria-pressed=true]');
  await candidate.click('.job-card h3 a');
  await candidate.click('.listing-banner button[data-apply]');
  await fill(candidate, '#apply-form', { cover_letter: 'A design systems specialist.' });
  await submit(candidate, '#apply-form', '#modal-title:has-text("Application submitted")');
  await candidate.click('#modal a');
  await candidate.waitForSelector('#modal .file-item');
  assert.ok((await candidate.innerText('#modal')).includes('A design systems specialist.'));
  console.log('✓ Suggestions, advanced filters, bookmarks, application with a saved PDF');
  await goto(recruiter, '/dashboard/applications', '[data-view-app]');
  await recruiter.click('[data-view-app]');
  const download = recruiter.waitForEvent('download');
  await recruiter.click('#modal .file-item');
  assert.equal((await download).suggestedFilename(), 'avery.pdf');
  await fill(recruiter, '#status-form', { status: 'Shortlisted' });
  await changed(recruiter, '#status-form button[type=submit]');
  await recruiter.click('[data-view-app]');
  await fill(recruiter, '#status-form', {
    status: 'Interview Scheduled',
    scheduled_at: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 16),
    location: 'Office 7',
    notes: 'Bring your portfolio.',
  });
  await changed(recruiter, '#status-form button[type=submit]');
  await recruiter.click('[data-view-app]');
  await fill(recruiter, '#message-form', { message: 'Our team looks forward to meeting you.' });
  await submit(recruiter, '#message-form', '.toast:has-text("Message sent")');
  await goto(candidate, '/dashboard/notifications', '.notification');
  assert.match(await candidate.innerText('#dash-body'), /Bring your portfolio/);
  await candidate.waitForSelector('.notification:has-text("Our team looks forward")');
  await changed(candidate, '#read-all');
  const report = admin.waitForEvent('download');
  await goto(admin, '/admin/applications?q=' + tag, '[data-view-app]');
  await admin.click('#dash-heading a');
  assert.equal((await report).suggestedFilename(), 'application-report.csv');
  console.log('✓ Private résumé download, shortlist, interview, message, notifications and CSV');
  await goto(admin, '/admin/categories', '#add-record');
  await admin.click('#add-record');
  await fill(admin, '#modal form', { name: tag + ' category' });
  await changed(admin, '#modal form button[type=submit]');
  await goto(candidate, '/contact', '#contact-form');
  await fill(candidate, '#contact-form', {
    name: 'Avery Smith',
    email: email('seeker'),
    subject: tag,
    message: 'I have a question about applications.',
  });
  await submit(candidate, '#contact-form', '.empty');
  await goto(candidate, '/', '#subscribe-form');
  await candidate.fill('#subscribe-form input', email('seeker'));
  await submit(candidate, '#subscribe-form', '.toast');
  await goto(admin, '/admin/inquiries', '[data-record]');
  await admin.click('tr:has-text("' + tag + '") [data-record]');
  await fill(admin, '#modal form', { reply: 'Happy to help!' });
  await changed(admin, '#modal form button[type=submit]');
  await goto(admin, '/admin/subscribers?q=' + tag, '[data-delete]');
  await admin.click('[data-delete]');
  await changed(admin, '#modal button[type=submit]');
  await goto(admin, '/admin/users?q=' + tag, '[data-record]');
  await admin.click('tr:has-text("Avery Smith") [data-record]');
  await admin.click('#block');
  await changed(admin, '#modal button[type=submit]');
  assert.match(await admin.innerText('#dash-body'), /Blocked/);
  await goto(candidate, '/dashboard', '#auth-form');
  assert.equal(new URL(candidate.url()).pathname, '/login');
  assert.deepEqual(errors, []);
  console.log('✓ Content, inquiry, subscription, account deactivation and sign-out');
} catch (err) {
  console.error('Browser errors:', errors);
  for (const p of pages)
    console.error(
      new URL(p.url()).pathname,
      await p
        .locator('.form-error:visible,#toasts,dialog[open]')
        .allTextContents()
        .then((arr) => arr.map((i) => i.slice(0, 460)))
    );
  throw err;
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  for (const role of ['admin', 'seeker', 'employer'])
    await sql('DELETE FROM users WHERE email=?', [email(role)]);
  await sql('DELETE FROM companies WHERE name=?', [company]);
  await sql('DELETE FROM job_categories WHERE name=?', [tag + ' category']);
  await sql('DELETE FROM inquiries WHERE subject=?', [tag]);
  await sql('DELETE FROM newsletter_subscribers WHERE email=?', [email('seeker')]);
  await sql('DELETE FROM email_outbox WHERE recipient=?', [email('seeker')]);
  await db.end();
}
