import { $, $$, api, e, icon, avatar, state, send, onForm, date, empty, pagination } from './ui.js';
import { area, field, formActions, personFields } from './fields.js';
import { dashBody, heading, section, button, currentQuery } from './workspace.js';
import { resumeLink } from './applications.js';
import { jobCard } from './cards.js';

const collections = {
  education: {
    title: 'Education',
    item: 'qualification',
    inputs: (x) =>
      field('degree', 'Degree or qualification', { value: x.degree }) +
      field('institution', 'School or university', { value: x.institution }) +
      year('graduation_year', 'Graduation year', x.graduation_year, 15),
  },
  experience: {
    title: 'Work experience',
    item: 'experience',
    inputs: (x) =>
      field('title', 'Job title', { value: x.title }) +
      field('company', 'Company', { value: x.company }) +
      field('start_month', 'Start month', { type: 'month', value: x.start_month }) +
      field('end_month', 'End month (blank if current)', {
        type: 'month',
        value: x.end_month,
        required: false,
      }) +
      area('description', 'Highlights', x.description, { rows: 3, max: 1800, required: false }),
  },
  certifications: {
    title: 'Certifications',
    item: 'certification',
    inputs: (x) =>
      field('name', 'Certificate name', { value: x.name }) +
      field('issuer', 'Issued by', { value: x.issuer }) +
      year('award_year', 'Year received', x.award_year),
  },
};
function year(key, title, value, additional = 0) {
  return field(key, title, {
    type: 'number',
    attrs: `min="1940" max="${new Date().getFullYear() + additional}"`,
    value,
  });
}
function record(kind, values = {}) {
  const group = collections[kind];
  return `<div class="edit-row" data-collection="${kind}"><div class="row"><h3>${e(group.item[0].toUpperCase() + group.item.slice(1))}</h3><button class="icon-button danger-text" type="button" aria-label="Remove ${group.item}" data-remove>${icon('trash-can', 'regular')}</button></div><div class="form-grid">${group.inputs(values)}</div></div>`;
}
function readProfile(form) {
  const data = {};
  for (const input of $$('input,select,textarea', form))
    if (!input.closest('.edit-row') && input.type !== 'checkbox') data[input.name] = input.value;
  data.interests = $$('input[name=interests]:checked', form).map((el) => Number(el.value));
  for (const key of Object.keys(collections))
    data[key] = $$(`[data-collection="${key}"]`, form).map((row) =>
      Object.fromEntries($$('input,textarea', row).map((el) => [el.name, el.value]))
    );
  return data;
}
function renderVersions(docs) {
  return `${docs.length ? `<div><p class="hint">Latest résumé · ${date(docs[0].created_at)}</p>${resumeLink(docs[0].id, docs[0].file_name)}</div>` : ''}
      ${
        docs.length > 1
          ? `<details><summary class="small">Previous résumés (${docs.length - 1})</summary><div class="stack mt">${docs
              .slice(1)
              .map((r) => resumeLink(r.id, r.file_name))
              .join('')}</div></details>`
          : ''
      }`;
}
export async function profile() {
  heading('My Profile', 'Keep your information current so employers can get to know you.');
  const data = await api('/profile'),
    p = data.profile;
  const docs = data.resumes;
  const files = `<form class="stack" id="upload-form">
      <div class="profile-upload">${avatar(p.name, p.avatar)}${field('avatar', 'Profile photo', { type: 'file', required: false, attrs: 'accept="image/png,image/jpeg,image/webp"', help: 'JPG, PNG or WebP, up to 3 MB.' })}</div>
      ${field('resume', 'Upload résumé', { type: 'file', required: false, attrs: 'accept="application/pdf,.pdf"', help: 'PDF only, up to 5 MB. Earlier versions remain attached to your applications.' })}
      <div id="resume-versions" class="stack" ${docs.length ? '' : 'hidden'}>${renderVersions(docs)}</div>
      <div class="notice upload-ok" role="status" hidden>Files uploaded successfully.</div>
      <button type="submit" class="btn btn-outline">${icon('arrow-up-from-bracket')} Upload files</button>
    </form>`;
  const personal =
    personFields(p) +
    field('headline', 'Professional headline', {
      value: p.headline,
      required: false,
      placeholder: 'e.g. Product Designer',
    }) +
    area('objective', 'Career objective', p.objective, {
      max: 2500,
      required: false,
      placeholder: 'What would you like to achieve in your next role?',
    });
  const interests =
    area('skills', 'Technical and professional skills', data.skills.join(', '), {
      help: 'Separate skills with commas. Use up to 30 skills.',
      rows: 2,
      max: 2150,
      placeholder: 'Figma, JavaScript, Data analysis',
      required: false,
    }) +
    `<div class="check-grid span-full">${state.categories.map((c) => `<label class="check"><input type="checkbox" name="interests" value="${c.id}" ${data.interests.includes(c.id) ? 'checked' : ''}> ${e(c.name)}</label>`).join('')}</div>`;
  const records = Object.entries(collections)
    .map(([key, x]) =>
      section(
        x.title,
        `<div class="stack" id="${key}">${data[key].map((v) => record(key, v)).join('') || `<p class="hint">No ${x.title.toLowerCase()} added yet.</p>`}</div>`,
        `<button type="button" class="text-link" data-add="${key}">${icon('plus')} Add ${x.item}</button>`
      )
    )
    .join('');
  dashBody().innerHTML =
    section('Photo & résumé', files) +
    `<form id="profile-form" class="stack">${section('Personal information', `<div class="form-grid">${personal}</div>`) + section('Skills & job interests', `<p class="hint">These selections personalize your job recommendations.</p><div class="form-grid">${interests}</div>`) + records}<div class="form-error" role="alert" hidden></div>${formActions('Save profile', '/dashboard')}</form>`;
  const form = $('#profile-form');
  form.addEventListener('click', (ev) => {
    const add = ev.target.closest('[data-add]'),
      remove = ev.target.closest('[data-remove]');
    if (add) {
      const el = $('#' + add.dataset.add);
      $('.hint', el)?.remove();
      el.insertAdjacentHTML('beforeend', record(add.dataset.add));
      $('input', el.lastElementChild).focus();
    }
    if (remove) remove.closest('.edit-row').remove();
  });
  onForm(form, async (f) => {
    await send('/profile', readProfile(f), 'PUT');
    location.assign('/dashboard/profile?updated=profile');
  });
  onForm('#upload-form', async (f) => {
    $('.upload-ok', f).hidden = true;
    const payload = new FormData(f);
    await send('/profile/uploads', payload);
    // Refresh just the upload area so unsaved work in the other form is preserved.
    const fresh = await api('/profile');
    f.reset();
    $('.avatar', f).outerHTML = avatar(fresh.profile.name, fresh.profile.avatar);
    $('.user-toggle .avatar').outerHTML = avatar(fresh.profile.name, fresh.profile.avatar);
    const dashboardAvatar = $('.dash-profile .avatar');
    if (dashboardAvatar) dashboardAvatar.outerHTML = avatar(fresh.profile.name, fresh.profile.avatar);
    const versions = $('#resume-versions', f);
    versions.innerHTML = renderVersions(fresh.resumes);
    versions.hidden = !fresh.resumes.length;
    $('.upload-ok', f).hidden = false;
  });
}
export async function saved() {
  heading(
    'Saved Jobs',
    'Your bookmarked roles, ready when you are.',
    button('/jobs', 'Find jobs', 'magnifying-glass')
  );
  const data = await api('/saved?' + currentQuery());
  dashBody().innerHTML =
    `<div class="job-grid">${data.items.map((j) => jobCard(j)).join('') || empty('No saved jobs yet', 'Use the bookmark icon on a job to save it here.', '/jobs', 'Browse openings', 'bookmark')}</div>` +
    pagination(data);
}
