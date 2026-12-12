import {
  $,
  $$,
  api,
  e,
  icon,
  modal,
  closeModal,
  params,
  state,
  formData,
  onForm,
  toast,
  send,
  loginUrl,
  busy,
  logo,
  date,
  dateTime,
  avatar,
  status,
  empty,
  pagination,
  dashboard,
} from './ui.js';
import { field, area } from './fields.js';
import { heading, section, button, table, toolbar, dashBody, currentQuery } from './workspace.js';

const resumeAccept = 'accept="application/pdf,.pdf"';
function signInFor(key, action) {
  location.assign(loginUrl('seeker', `/jobs/${key}?action=${action}`));
}
export function bindJobActions() {
  document.addEventListener('click', async (ev) => {
    const save = ev.target.closest('[data-save]'),
      apply = ev.target.closest('[data-apply]'),
      view = ev.target.closest('[data-view-app]');
    try {
      if (save) await toggleSave(save);
      else if (apply) await applyForJob(apply);
      else if (view) await viewApplication(view.dataset.viewApp);
      else if (!ev.target.closest('a,button,label,select,input')) {
        const card = ev.target.closest('.job-card,.company-card');
        if (card && !getSelection()?.toString()) $('h3 a', card)?.click();
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}
async function toggleSave(btn) {
  const key = btn.dataset.save;
  if (!state.user) return signInFor(key, 'save');
  const saved = btn.getAttribute('aria-pressed') !== 'true';
  busy(btn);
  try {
    await send('/saved/' + key, { saved }, 'PUT');
    for (const el of $$(`[data-save="${key}"]`)) {
      el.setAttribute('aria-pressed', saved);
      el.innerHTML = icon('bookmark', saved ? 'solid' : 'regular');
      el.title = saved ? 'Remove from saved' : 'Save job';
      el.setAttribute('aria-label', el.title);
    }
    if (location.pathname === '/dashboard/saved' && !saved) {
      location.reload();
      return;
    }
    toast(saved ? 'Job saved to your dashboard.' : 'Job removed from your saved list.');
  } finally {
    busy(btn, false);
  }
}
export const resumeLink = (key, name) =>
  `<a class="file-item" href="/api/resumes/${key}" download>${icon('file-pdf')}<span>${e(name)}</span>${icon('download')}</a>`;
async function applyForJob(btn) {
  const key = btn.dataset.apply;
  if (!state.user) return signInFor(key, 'apply');
  busy(btn);
  let items;
  try {
    ({ items } = await api('/resumes'));
  } finally {
    busy(btn, false);
  }
  const box = modal(
    'Apply for this job',
    `<form class="stack" id="apply-form"><div class="notice"><strong>${e(btn.dataset.title)}</strong><br>${e(btn.dataset.company)}</div>
    <input type="hidden" name="job_id" value="${key}">
    ${items.length ? field('resume_id', 'Select a saved résumé', { items: items.map((r) => ({ id: r.id, name: `${r.file_name} · ${date(r.created_at)}` })), required: false }) : ''}
    ${field('resume', items.length ? 'Or upload a new résumé' : 'Upload your résumé', { type: 'file', required: !items.length, attrs: resumeAccept, help: 'PDF only, up to 5 MB. New uploads are also saved to your profile.' })}
    ${area('cover_letter', 'Cover letter (optional)', '', { rows: 5, max: 5000, required: false, placeholder: 'Tell the hiring team why you’re interested in this role…' })}
    <p class="hint">The employer will receive your profile, chosen résumé and cover letter.</p>
    <div class="form-error" role="alert" hidden></div><button class="btn btn-lg" type="submit">Submit application ${icon('paper-plane')}</button>
  </form>`
  );
  const form = $('form', box);
  if (items.length)
    form.elements.resume.onchange = () => {
      form.elements.resume_id.disabled = form.elements.resume.files.length > 0;
    };
  onForm(form, async (f) => {
    const { id } = await send('/applications', new FormData(f));
    for (const el of $$(`[data-apply="${key}"]`))
      el.outerHTML = `<a class="btn btn-soft" href="/dashboard/applications?view=${id}">${icon('check')} Applied</a>`;
    modal(
      'Application submitted',
      `<div class="stack center"><span class="color-box mint" style="margin:auto">${icon('check')}</span><p>Your application for <strong>${e(btn.dataset.title)}</strong> has been sent to ${e(btn.dataset.company)}. Track its status in your dashboard.</p><a class="btn" href="/dashboard/applications?view=${id}">View application</a><button type="button" data-close class="btn btn-muted">Continue browsing</button></div>`
    );
    if (location.pathname === '/dashboard')
      $('#modal').addEventListener('close', () => location.reload(), { once: true });
  });
}
export function applicationTable(rows, role = state.user.role) {
  const seeker = role === 'seeker';
  const headers = seeker
    ? ['Job & company', 'Applied', 'Status', 'Actions']
    : ['Candidate', 'Job', 'Applied', 'Status', 'Actions'];
  const data = rows.map((a) => {
    const job = `<div class="wrap-text">${a.available ? `<a class="app-title" href="/jobs/${a.job_id}">${e(a.title)}</a>` : `<b>${e(a.title)}</b>`}<small>${e(a.company_name)}</small></div>`;
    const label = seeker
      ? [`<div class="flex">${logo(a.company_name, a.logo, 'sm')}${job}</div>`]
      : [
          `<div class="flex">${avatar(a.seeker_name, a.avatar)}<div><b>${e(a.seeker_name)}</b><small>${e(a.seeker_email)}</small></div></div>`,
          job,
        ];
    return [
      ...label,
      date(a.created_at),
      status(a.status),
      `<button type="button" class="text-link" data-view-app="${a.id}">${role === 'employer' ? 'Review' : 'View details'}</button>`,
    ];
  });
  return table(
    headers,
    data,
    seeker
      ? empty(
          'No applications found',
          'Explore openings and apply to track your progress here.',
          '/jobs',
          'Find jobs',
          'file-lines'
        )
      : empty('No matching applications', 'New submissions will appear here.', '', '', 'file-lines')
  );
}
export async function applicationsPage() {
  const role = state.user.role,
    employer = role === 'employer',
    admin = role === 'admin';
  heading(
    admin ? 'Applications' : employer ? 'Manage Applications' : 'My Applications',
    employer
      ? 'Review applicants, send messages and schedule interviews.'
      : admin
        ? 'Monitor applications across the platform.'
        : 'Check your progress and interview details.',
    admin
      ? button('/api/applications/report.csv?' + currentQuery(), 'Export CSV', 'download')
      : role === 'seeker'
        ? button('/jobs', 'Find jobs', 'magnifying-glass')
        : ''
  );
  if (employer && state.user.company_status !== 'approved') {
    dashBody().innerHTML = empty(
      'Company approval required',
      'Your applications will be visible once your company is approved.',
      '/dashboard/profile',
      'View company profile',
      'building'
    );
    return;
  }
  const data = await api('/applications?' + currentQuery());
  const job = params.get('job');
  dashBody().innerHTML = section(
    '',
    toolbar(
      employer ? 'Search candidates or jobs' : 'Job title or company',
      [['status', 'All statuses', state.options.statuses]],
      job ? { job } : {}
    ) +
      `${job ? `<div class="notice mt">Showing applicants for ${e(data.items[0]?.title || 'job #' + job)}. <a href="${dashboard()}/applications">Show all</a></div>` : ''}<div class="mt">${applicationTable(data.items)}</div>` +
      pagination(data)
  );
  if (/^\d+$/.test(params.get('view'))) {
    try {
      await viewApplication(params.get('view'));
    } catch (err) {
      toast(err.message, 'error');
    }
  }
}
function candidateProfile(c) {
  const p = c.profile;
  const group = (title, rows) =>
    rows.length
      ? `<div class="record-block"><h3>${title}</h3>${rows.map((x) => `<p class="preserve">${x}</p>`).join('')}</div>`
      : '';
  return `<div class="record-block"><div class="profile-head">${avatar(p.name, p.avatar)}<div><h3>${e(p.name)}</h3>${p.headline ? `<p>${e(p.headline)}</p>` : ''}<div class="meta"><span>${icon('location-dot')}${e(p.location)}</span><a href="mailto:${e(p.email)}">${e(p.email)}</a><a href="tel:${e(p.phone)}">${e(p.phone)}</a></div></div></div></div>
    ${p.objective ? group('Career objective', [e(p.objective)]) : ''}
    ${c.skills.length ? `<div class="record-block"><h3>Skills</h3><div class="tags">${c.skills.map((s) => `<span class="tag type">${e(s)}</span>`).join('')}</div></div>` : ''}
    ${group(
      'Experience',
      c.experience.map(
        (x) =>
          `<strong>${e(x.title)} · ${e(x.company)}</strong> · ${e(x.start_month)} – ${e(x.end_month || 'Present')}\n${e(x.description)}`
      )
    )}
    ${group(
      'Education',
      c.education.map((x) => `${e(x.degree)} · ${e(x.institution)} (${e(x.graduation_year)})`)
    )}
    ${group(
      'Certifications',
      c.certifications.map((x) => `${e(x.name)} · ${e(x.issuer)} (${e(x.award_year)})`)
    )}`;
}
function localInput(when) {
  const d = new Date(when);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
async function viewApplication(key) {
  const { application: a, candidate, interview } = await api('/applications/' + Number(key));
  const employer = state.user.role === 'employer';
  const box = modal(
    'Application details',
    `<div class="record-block"><div class="row"><h3>${e(a.title)} · ${e(a.company_name)}</h3>${status(a.status)}</div><p class="muted">Applied ${date(a.created_at)} · Updated ${date(a.updated_at)}</p></div>
    ${interview ? `<div class="notice mb"><b>Interview · ${dateTime(interview.scheduled_at)}</b><br><span class="preserve">${e(interview.location)}\n${e(interview.notes)}</span></div>` : ''}
    ${candidate ? candidateProfile(candidate) : ''}
    <div class="record-block"><h3>Submitted résumé</h3>${resumeLink(a.resume_id, a.file_name)}</div>
    <div class="record-block"><h3>Cover letter</h3><p class="preserve">${e(a.cover_letter || 'No cover letter attached.')}</p></div>
    ${
      employer
        ? `<div class="record-block"><h3>Review candidate</h3>
      <form id="status-form" class="stack">
        ${field('status', 'Application status', { value: a.status, items: state.options.statuses })}
        <div class="interview-fields stack">${field('scheduled_at', 'Interview time (your local time)', { type: 'datetime-local', attrs: `min="${localInput(Date.now())}"`, value: interview ? localInput(interview.scheduled_at) : '' }) + field('location', 'Meeting link or location', { max: 350, value: interview?.location }) + area('notes', 'Interview instructions', interview?.notes, { required: false, rows: 3, max: 3000 })}</div>
        <button type="submit" class="btn">Update status &amp; notify</button>
      </form></div>
      <form class="record-block stack" id="message-form">${area('message', 'Message to candidate', '', { rows: 3, max: 3000, placeholder: 'Include next steps or a question…' })}<button class="btn btn-outline" type="submit">${icon('paper-plane')} Send message</button></form>`
        : ''
    }`,
    true
  );
  if (!employer) return;
  const form = $('#status-form', box);
  function toggle() {
    const active = form.elements.status.value === 'Interview Scheduled';
    $('.interview-fields', form).hidden = !active;
    for (const n of ['scheduled_at', 'location', 'notes']) form.elements[n].disabled = !active;
  }
  form.elements.status.onchange = toggle;
  toggle();
  onForm(form, async (f) => {
    const data = formData(f);
    if (data.scheduled_at) data.scheduled_at = new Date(data.scheduled_at).toISOString();
    await send('/applications/' + a.id, data, 'PATCH');
    closeModal();
    const u = new URL(location.href);
    u.searchParams.delete('view');
    u.searchParams.set('updated', 'status');
    location.assign(u.pathname + u.search);
  });
  onForm($('#message-form'), async (f) => {
    await send(`/applications/${a.id}/message`, formData(f));
    closeModal();
    toast('Message sent to ' + a.seeker_name + '.');
  });
}
