import {
  $,
  $$,
  api,
  send,
  e,
  icon,
  date,
  logo,
  verified,
  state,
  status,
  onForm,
  formData,
  modal,
  confirmAction,
  empty,
  pagination,
  dashboard,
  salary,
  busy,
  count,
} from './ui.js';
import { area, field, companyFields, formActions } from './fields.js';
import { dashBody, table, heading, button, section, toolbar, currentQuery } from './workspace.js';

const reviewStates = [
  { id: 'pending', name: 'Pending review' },
  { id: 'approved', name: 'Approved' },
  { id: 'rejected', name: 'Rejected' },
  { id: 'active', name: 'Active' },
  { id: 'inactive', name: 'Inactive' },
  { id: 'expired', name: 'Expired' },
];
export function companyForm(c, admin = false) {
  return `<form class="form-grid" id="company-form" enctype="multipart/form-data">
    <div class="profile-upload span-full">${logo(c.name, c.logo, 'lg')}${field('logo', 'Company logo', { type: 'file', required: false, attrs: 'accept="image/png,image/jpeg,image/webp"', help: 'JPEG, PNG or WebP up to 3 MB.' })}</div>
    ${companyFields(c)}${admin ? '' : '<p class="hint span-full">Changes to the company name, website or email require a new review. Your jobs will be hidden until approval.</p>'}
    ${formActions(!admin && c.approval_status === 'rejected' ? 'Save & request review' : 'Save company profile')}
  </form>`;
}
export function bindCompany(c, admin = false) {
  onForm('#company-form', async (f) => {
    const result = await send(
      admin ? '/manage/companies/' + c.id : '/manage/company',
      new FormData(f),
      'PUT'
    );
    if (admin) location.reload();
    else location.assign('/dashboard/profile?updated=' + (result.review ? 'review' : 'company'));
  });
}
export async function companyProfile() {
  const c = await api('/manage/company');
  heading(
    'Company Profile',
    'This information appears on your public profile.',
    c.approval_status === 'approved'
      ? button('/companies/' + c.id, 'View public profile', 'arrow-up-right-from-square', 'btn-outline')
      : ''
  );
  dashBody().innerHTML = section(
    'Company details',
    companyForm(c),
    `<span class="inline">${status(c.approval_status)} ${c.verified ? status('verified') : ''}</span>`
  );
  bindCompany(c);
}
const number = (key, title, value, min = 0, max = 100000000) =>
  field(key, title, { type: 'number', value, attrs: `min="${min}" max="${max}"` });
export async function jobEditor(key) {
  const edit = !!key,
    admin = state.user.role === 'admin',
    opt = state.options;
  heading(
    edit ? 'Edit Job' : 'Post a Job',
    admin
      ? 'Review the listing and save any corrections.'
      : 'All required fields must be complete before review.'
  );
  const j = edit ? await api('/manage/jobs/' + Number(key)) : {};
  const pick = (key, name, items) =>
    field(key, name, { items, value: j[key], prompt: 'Select ' + name.toLowerCase() });
  const basics =
    field('title', 'Job title', { value: j.title, placeholder: 'e.g. Frontend Developer' }) +
    field('company_name', 'Company name', {
      value: edit ? j.company_name : state.user.name,
      attrs: 'readonly',
      required: false,
    }) +
    pick('category_id', 'Job category', state.categories) +
    field('location', 'Job location', {
      value: j.location,
      placeholder: 'City, state or country',
      max: 120,
    }) +
    pick('employment_type', 'Employment type', opt.types) +
    pick('workplace', 'Work arrangement', opt.workplaces) +
    pick('experience_level', 'Experience level', opt.levels) +
    pick('education_level', 'Education required', opt.education);
  const pay =
    number('salary_min', 'Minimum annual salary (USD)', j.salary_min) +
    number('salary_max', 'Maximum annual salary (USD)', j.salary_max) +
    number('vacancies', 'Number of vacancies', j.vacancies || 1, 1, 10000) +
    field('deadline', 'Application deadline', {
      type: 'date',
      value: j.deadline,
      attrs: `min="${new Date().toISOString().slice(0, 10)}"`,
    });
  const detail =
    area('description', 'Job description', j.description, {
      rows: 6,
      max: 8000,
      placeholder: 'Introduce the role, the team and the benefits.',
    }) +
    area('responsibilities', 'Responsibilities', j.responsibilities, {
      max: 5000,
      placeholder: 'One responsibility per line',
    }) +
    area('qualifications', 'Required qualifications', j.qualifications, {
      max: 5000,
      placeholder: 'One qualification per line',
    }) +
    area('skills', 'Required skills', j.skills?.join(', '), {
      max: 2150,
      rows: 2,
      placeholder: 'e.g. Excel, Analysis, Communication',
      help: 'Separate skills with commas. Up to 30 skills.',
    });
  const block = (title, html) => section(title, `<div class="form-grid">${html}</div>`);
  dashBody().innerHTML = `<form class="stack" id="job-editor">${block('Job information', basics) + block('Compensation & vacancies', pay) + block('Job details', detail)}
    ${admin ? '' : '<p class="notice">New and edited jobs are sent for approval. A listing is visible only while it’s approved, active and before its deadline.</p>'}
    <div class="form-error" role="alert" hidden></div>${formActions(edit ? 'Save changes' : 'Submit job for review', dashboard() + '/jobs')}</form>`;
  onForm('#job-editor', async (f) => {
    const values = formData(f);
    if (Number(values.salary_max) < Number(values.salary_min))
      throw new Error('Maximum salary must not be lower than the minimum.');
    await send('/manage/jobs' + (edit ? '/' + j.id : ''), values, edit ? 'PUT' : 'POST');
    location.assign(dashboard() + '/jobs?updated=' + (admin ? 'job' : 'submitted'));
  });
}
export function jobTable(items) {
  const admin = state.user.role === 'admin',
    root = dashboard();
  return table(
    ['Job title', 'Applicants', 'Deadline', 'Status', 'Actions'],
    items.map((j) => {
      const badge = j.expired
        ? 'Expired'
        : j.approval_status !== 'approved'
          ? j.approval_status
          : !j.active
            ? 'Inactive'
            : j.available
              ? 'Active'
              : 'On hold';
      return [
        `<div class="flex">${logo(j.company_name, j.logo, 'sm')}<div><b>${e(j.title)} ${j.featured ? `<span style="color:#f5ac20" title="Featured">${icon('star')}</span>` : ''}</b><small>${e(admin ? j.company_name : j.location)}</small></div></div>`,
        `<a class="text-link" href="${root}/applications?job=${j.id}">${j.applicants} ${icon('users')}</a>`,
        date(j.deadline),
        status(badge),
        `<div class="flex"><button class="text-link" data-manage="${j.id}">${admin ? 'Review' : 'Manage'}</button><a class="icon-button" title="Edit job" aria-label="Edit ${e(j.title)}" href="${root}/edit/${j.id}">${icon('pen-to-square', 'regular')}</a></div>`,
      ];
    }),
    empty(
      'No matching jobs',
      admin ? 'Try another keyword or status.' : 'Post a vacancy to start receiving applications.',
      admin ? '/admin/jobs' : '/dashboard/post',
      admin ? 'All jobs' : 'Post a job',
      'briefcase'
    )
  );
}
export async function manageJobs() {
  const admin = state.user.role === 'admin';
  heading(
    admin ? 'Job Moderation' : 'Manage Jobs',
    admin ? 'Review, approve and feature job listings.' : 'Edit listings, pause hiring or review applicants.',
    admin ? '' : button('/dashboard/post', 'Post a Job', 'plus')
  );
  const data = await api('/manage/jobs?' + currentQuery());
  dashBody().innerHTML = section(
    '',
    toolbar('Search jobs or companies', [['status', 'All statuses', reviewStates]]) +
      jobTable(data.items) +
      pagination(data)
  );
}
export async function manageJob(key) {
  const j = await api('/manage/jobs/' + Number(key)),
    admin = state.user.role === 'admin',
    root = dashboard();
  const action = (name, label, style = 'btn-muted') =>
    `<button class="btn btn-sm ${style}" data-action="${name}" type="button">${label}</button>`;
  const box = modal(
    'Manage job',
    `<div class="stack">
    <div class="row"><h3>${e(j.title)}</h3><div class="tags">${status(j.approval_status)} ${!j.active ? status('Inactive') : j.available ? status('Active') : ''} ${j.featured ? status('Featured') : ''}</div></div>
    <p>${e(j.company_name)} ${verified(j.verified)} · ${e(j.location)} · ${e(j.workplace)} · ${e(j.employment_type)}</p>
    <div class="app-actions">${button(`${root}/edit/${j.id}`, 'Edit job', 'pen', 'btn-outline btn-sm')}${button(`${root}/applications?job=${j.id}`, 'View applicants', 'users', 'btn-soft btn-sm')}${j.available ? button('/jobs/' + j.id, 'View listing', 'arrow-up-right-from-square', 'btn-muted btn-sm') : ''}</div>
    ${admin ? `<div class="notice">Company: <strong>${e(j.company_status)}</strong>. ${j.company_status !== 'approved' ? '<a href="/admin/employers">Review companies</a>' : 'Approval publishes a listing only if it is active and unexpired.'}</div><div class="app-actions">${j.approval_status !== 'approved' ? action('approve', 'Approve job', '') : ''}${j.approval_status !== 'rejected' ? action('reject', 'Reject job', 'btn-danger') : ''}${action('feature', j.featured ? 'Unfeature' : 'Feature on homepage')}</div>` : ''}
    <div class="app-actions">${action('active', j.active ? 'Deactivate job' : 'Activate job')}${action('delete', 'Delete job', 'btn-muted danger-text')}</div><div class="form-error" id="job-error" hidden role="alert"></div>
    <div class="record-block stack">${salary(j, false)}<p>${e(j.category_name)} · ${e(j.experience_level)} · ${e(j.education_level)}<br>${count(j.vacancies, 'vacancy', 'vacancies')} · Apply by ${date(j.deadline)}</p>
    ${[
      ['Description', j.description],
      ['Responsibilities', j.responsibilities],
      ['Qualifications', j.qualifications],
      ['Skills', j.skills.join(', ')],
    ]
      .map(([title, value]) => `<div><h3>${title}</h3><p class="preserve">${e(value)}</p></div>`)
      .join('')}</div></div>`,
    true
  );
  const endpoint = '/manage/jobs/' + j.id;
  for (const el of $$('[data-action]', box))
    el.onclick = async () => {
      const action = el.dataset.action;
      if (action === 'delete')
        return confirmAction(
          'Delete job?',
          `Delete “${j.title}” and all its saved records, applications and interviews? This cannot be undone.`,
          'Delete job',
          async () => {
            await send(endpoint, {}, 'DELETE');
            location.reload();
          },
          true
        );
      const payload = {
        approve: { approval_status: 'approved' },
        reject: { approval_status: 'rejected' },
        active: { active: !j.active },
        feature: { featured: !j.featured },
      }[action];
      try {
        busy(el);
        await send(endpoint, payload, 'PATCH');
        location.reload();
      } catch (err) {
        const msg = $('#job-error', box);
        msg.textContent = err.message;
        msg.hidden = false;
        busy(el, false);
      }
    };
}
