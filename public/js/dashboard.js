import {
  $,
  $$,
  api,
  send,
  state,
  e,
  avatar,
  icon,
  path,
  params,
  toast,
  onForm,
  formData,
  ago,
  dateTime,
  empty,
  pagination,
  options,
  dashboard,
  showError,
  fmt,
  safeUrl,
  count,
} from './ui.js';
import { enablePasswords, password, formActions } from './fields.js';
import { heading, section, tiles, charts, link, dashBody, button, currentQuery } from './workspace.js';
import { applicationsPage, applicationTable } from './applications.js';
import { jobCard } from './cards.js';
import { manageJobs, manageJob, jobTable, companyProfile, jobEditor } from './employer.js';

const menu = {
  seeker: [
    ['profile', 'My Profile', 'user'],
    ['/jobs', 'Search Jobs', 'magnifying-glass'],
    ['applications', 'My Applications', 'file-lines'],
    ['saved', 'Saved Jobs', 'bookmark'],
  ],
  employer: [
    ['profile', 'Company Profile', 'building'],
    ['post', 'Post a Job', 'plus'],
    ['jobs', 'Manage Jobs', 'briefcase'],
    ['applications', 'Applications', 'users'],
  ],
  admin: [
    ['users', 'Users', 'users'],
    ['employers', 'Employers', 'building'],
    ['jobs', 'Job Listings', 'briefcase'],
    ['applications', 'Applications', 'file-lines'],
    ['reports', 'Reports & Analytics', 'chart-column'],
    ['site', 'Website Content', 'pen-to-square'],
    ['categories', 'Job Categories', 'layer-group'],
    ['subscribers', 'Newsletter', 'envelope-open-text'],
    ['inquiries', 'Contact Inbox', 'inbox'],
  ],
};
const [, prefix, sectionName = '', key] = path.split('/');
function navigation() {
  const u = state.user,
    root = dashboard(),
    current =
      sectionName === 'edit'
        ? 'jobs'
        : ['testimonials', 'articles'].includes(sectionName)
          ? 'site'
          : sectionName;
  const links = [
    ['', 'Overview', 'table-columns'],
    ...menu[u.role],
    ['notifications', 'Notifications', 'bell'],
    ['settings', 'Settings', 'gear'],
  ];
  const url = (name) => (name.startsWith('/') ? name : root + (name ? '/' + name : ''));
  const label = { seeker: 'Job seeker', employer: 'Employer', admin: 'Administrator' }[u.role];
  $('#dash-nav').innerHTML =
    `<div class="dash-profile">${avatar(u.name, u.avatar)}<div><b>${e(u.name)}</b><small>${label}</small></div></div>
    <div id="dash-mobile"><select class="control" aria-label="Dashboard navigation">${options(
      links.map(([name, title]) => ({ id: url(name), name: title })),
      url(current)
    )}</select><button data-logout class="icon-button danger-text" aria-label="Log out">${icon('right-from-bracket')}</button></div>
    <nav aria-label="Dashboard">${links.map(([name, title, symbol]) => `<a href="${url(name)}" ${name === current ? 'class="current" aria-current="page"' : ''}>${icon(symbol)} ${title}${name === 'notifications' && u.unread ? `<span class="nav-count">${u.unread}</span>` : ''}</a>`).join('')}
      <button type="button" data-logout>${icon('right-from-bracket')} Log out</button></nav>`;
  $('#dash-mobile select').onchange = (ev) => location.assign(ev.target.value);
  const message = {
    profile: 'Profile saved.',
    company: 'Company details updated.',
    review: 'Company sent for review.',
    job: 'Listing updated.',
    submitted: 'Job sent for review.',
    status: 'Status updated and candidate notified.',
    site: 'Website content updated.',
  };
  if (Object.hasOwn(message, params.get('updated'))) {
    toast(message[params.get('updated')]);
    const u = new URL(location.href);
    u.searchParams.delete('updated');
    history.replaceState(null, '', u.pathname + u.search);
  }
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-manage]');
    if (!el) return;
    try {
      await manageJob(el.dataset.manage);
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}
async function overview() {
  const user = state.user,
    role = user.role,
    admin = role === 'admin',
    employer = role === 'employer';
  heading(
    admin ? 'Admin Dashboard' : `Welcome, ${employer ? user.name : user.name.split(' ')[0]}`,
    admin
      ? 'Platform activity and outstanding reviews.'
      : employer
        ? 'Here’s your hiring activity at a glance.'
        : 'Here’s how your job search is going.',
    admin
      ? button('/admin/reports', 'Reports', 'chart-column')
      : employer
        ? button('/dashboard/post', 'Post a Job', 'plus')
        : button('/jobs', 'Find jobs', 'magnifying-glass')
  );
  const d = await api('/dashboard'),
    s = d.stats;
  const apps = dashboard() + '/applications',
    jobs = dashboard() + '/jobs';
  if (admin) {
    dashBody().innerHTML =
      tiles([
        ['Total users', s.users, 'users', '/admin/users'],
        ['Employers', s.employers, 'building', '/admin/employers'],
        ['Job seekers', s.seekers, 'user', '/admin/users?role=seeker'],
        ['Total vacancies', s.vacancies, 'briefcase', jobs],
        ['Applications', s.applications, 'file-lines', apps],
        ['Active listings', s.active, 'circle-check', jobs + '?status=active'],
      ]) +
      section(
        'Review queue',
        `<div class="flex wrap gap-md">${link('/admin/employers?status=pending', count(s.pending_companies, 'pending company', 'pending companies')) + link('/admin/jobs?status=pending', count(s.pending_jobs, 'pending job')) + link('/admin/inquiries?status=pending', count(s.inquiries, 'open inquiry', 'open inquiries'))}</div>${s.failed_mail ? `<p class="notice warn mt">${fmt(s.failed_mail)} messages failed delivery. Check SMTP settings and server logs.</p>` : ''}`
      ) +
      charts(d.monthly) +
      section(
        'Recent activity',
        `<ul class="activity">${d.activity.map((r) => `<li><span><b>${e(r.actor)}</b> · ${e(r.description)}</span><time>${ago(r.created_at)}</time></li>`).join('') || '<li>No activity yet.</li>'}</ul>`
      );
  } else if (employer) {
    dashBody().innerHTML =
      tiles([
        ['Total job listings', s.total, 'briefcase', jobs],
        ['Active jobs', s.active, 'circle-check', jobs + '?status=active'],
        ['Total applicants', s.applicants, 'users', apps],
        ['Pending applications', s.pending, 'clock', apps + '?status=Pending'],
        ['Shortlisted candidates', s.shortlisted, 'user-check', apps + '?status=Shortlisted'],
        ['Selected candidates', s.selected, 'handshake', apps + '?status=Selected'],
      ]) +
      section('Recent job listings', jobTable(d.jobs), link(jobs, 'Manage jobs')) +
      (user.company_status === 'approved'
        ? section('Recent applications', applicationTable(d.applications), link(apps, 'View all'))
        : '');
  } else {
    dashBody().innerHTML =
      tiles([
        ['Total applications', s.total, 'file-lines', apps],
        ['Pending', s.pending, 'clock', apps + '?status=Pending'],
        ['Shortlisted', s.shortlisted, 'user-check', apps + '?status=Shortlisted'],
        ['Rejected', s.rejected, 'circle-xmark', apps + '?status=Rejected'],
        ['Saved jobs', s.saved, 'bookmark', '/dashboard/saved'],
        ['Interviews', s.interviews, 'calendar-check', apps + '?status=Interview+Scheduled'],
      ]) +
      `<section class="profile-progress"><div class="row">Profile completion <b>${d.completion}%</b></div><progress value="${d.completion}" max="100" aria-label="Profile completion"></progress>${button('/dashboard/profile', d.completion < 100 ? 'Complete profile' : 'Edit profile', 'pen', 'btn-muted btn-sm')}</section>` +
      section('Recent applications', applicationTable(d.applications), link(apps, 'View all')) +
      `<section><div class="section-head"><h2>Recommended for You</h2>${link('/dashboard/profile', 'Edit interests')}</div><div class="job-grid">${d.recommended.map(jobCard).join('') || empty('All caught up', 'Check back for more opportunities.')}</div></section>`;
  }
}
async function notifications() {
  const data = await api('/notifications?' + currentQuery());
  heading(
    'Notifications',
    'Updates and messages from Elevate.',
    state.user.unread ? '<button class="btn btn-outline btn-sm" id="read-all">Mark all as read</button>' : ''
  );
  const symbols = {
    application: 'file-lines',
    message: 'envelope',
    interview: 'calendar-days',
    status: 'circle-check',
    activity: 'clipboard',
    moderation: 'building',
    account: 'user',
  };
  dashBody().innerHTML =
    `<div class="stack">${
      data.items
        .map(
          (
            n
          ) => `<article class="notification ${n.read_at ? '' : 'unread'}"><span class="color-box">${icon(symbols[n.kind] || 'bell')}</span>
     <div><div class="row"><h3>${e(n.title)}</h3><small>${dateTime(n.created_at)}</small></div><p class="preserve">${e(n.message)}</p>
       ${n.link ? `<a href="${e(safeUrl(n.link))}" class="text-link" data-read="${n.id}">View details ${icon('arrow-right')}</a>` : ''}${!n.read_at ? `<button data-read="${n.id}" class="text-link" type="button">Mark as read</button>` : ''}</div></article>`
        )
        .join('') || empty('No notifications yet', 'Your updates will appear here.', '', '', 'bell')
    }</div>` + pagination(data);
  function read(id) {
    return send('/notifications/read', id ? { id } : {}, 'PATCH');
  }
  for (const el of $$('[data-read],#read-all'))
    el.onclick = async (ev) => {
      ev.preventDefault();
      try {
        await read(el.dataset.read);
        if (el.href) location.assign(el.href);
        else location.reload();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
}
function settings() {
  heading('Account Settings', state.user.email);
  enablePasswords();
  dashBody().innerHTML =
    section(
      'Email preferences',
      `<form id="preferences"><label class="check"><input type="checkbox" name="receive_email" ${state.user.receive_email ? 'checked' : ''}> Email me about updates to my account and applications.</label>${formActions('Save preferences')}</form>`
    ) +
    section(
      'Change password',
      `<p class="hint">Use at least 8 characters with a letter and a number. Updating the password signs out other sessions.</p><form class="form-grid" id="password-form">${password('current', 'Current password', false, true) + password('password', 'New password', true) + password('confirm', 'Confirm password', true) + formActions('Update password')}</form>`
    );
  onForm('#preferences', async (f) => {
    await send('/auth/preferences', { receive_email: f.elements.receive_email.checked }, 'PUT');
    toast('Email preferences updated.');
  });
  onForm('#password-form', async (f) => {
    const r = await send('/auth/password', formData(f), 'PUT');
    state.csrf = r.csrf;
    f.reset();
    toast('Password updated.');
  });
}
async function render() {
  const user = state.user,
    role = user.role;
  if (!sectionName) return overview();
  if (sectionName === 'settings') return settings();
  if (sectionName === 'applications') return applicationsPage();
  if (sectionName === 'notifications') return notifications();
  if (role === 'seeker' && sectionName === 'profile') return (await import('./seeker.js')).profile();
  if (role === 'seeker' && sectionName === 'saved') return (await import('./seeker.js')).saved();
  if (role === 'employer' && sectionName === 'profile') return companyProfile();
  if (role === 'employer' && sectionName === 'post') return jobEditor();
  if (role !== 'seeker' && sectionName === 'jobs') return manageJobs();
  if (role !== 'seeker' && sectionName === 'edit' && key) return jobEditor(key);
  if (role === 'admin') return (await import('./admin.js')).adminPage(sectionName);
  dashBody().innerHTML = empty(
    'Not available for this account',
    'Log out and sign in with the appropriate account type to use this section.',
    '/dashboard',
    'My dashboard'
  );
}
export async function initDashboard() {
  if (!state.user) {
    location.replace(prefix === 'admin' ? '/admin/login' : '/login');
    return;
  }
  navigation();
  try {
    await render();
    if (state.user.role === 'employer' && state.user.company_status !== 'approved')
      dashBody().insertAdjacentHTML(
        'afterbegin',
        `<div class="notice warn">${icon('circle-info')} ${state.user.company_status === 'pending' ? 'Your company is awaiting approval. You can submit job listings now; they will appear after both reviews.' : 'Company registration rejected. <a href="/dashboard/profile">Update and resubmit your company profile.</a>'}</div>`
      );
  } catch (err) {
    showError(err, dashBody());
  }
}
