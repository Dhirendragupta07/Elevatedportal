import { e, icon, state, logo, verified, salary, ago, count } from './ui.js';

const artwork = {
  'laptop-code':
    '<rect x="4" y="4" width="16" height="13" rx="1.8"/><path d="m4 17-2 2a.9.9 0 0 0 .8 1.5h18.4A.9.9 0 0 0 22 19l-2-2M10 8l-2.5 2.5L10 13m4 0 2.5-2.5L14 8"/>',
  gear: '<circle cx="12" cy="12" r="3.4"/><path d="M9.3 3.5c.4-1.9 1.2-2 2.7-2s2.3.1 2.7 2l.2.9 1.7 1 1-.3c1.8-.6 2.2 0 3 1.4s1.1 2-.3 3.4l-.7.7v2.8l.7.7c1.4 1.4 1 2 .3 3.4s-1.2 2-3 1.4l-1-.3-1.7 1-.2.9c-.4 1.9-1.2 2-2.7 2s-2.3-.1-2.7-2l-.2-.9-1.7-1-1 .3c-1.8.6-2.2 0-3-1.4s-1.1-2 .3-3.4l.7-.7v-2.8l-.7-.7c-1.4-1.4-1-2-.3-3.4s1.2-2 3-1.4l1 .3 1.7-1z"/>',
  'chart-column': '<path d="M3 3v16a2 2 0 0 0 2 2h16M8 17v-4m5 4v-7m5 7V7"/><path d="m7 9 4-4 3 1 4-4"/>',
  'heart-pulse':
    '<path d="M20 14.2c-2.2 2.6-5.8 5.3-8 6.8-2.3-1.6-5.8-4.2-8-6.8C-.3 9.2 2.2 3 7.3 3c2.1 0 3.7 1.3 4.7 2.6 1-1.3 2.6-2.6 4.7-2.6C21.8 3 24.3 9.2 20 14.2Z"/><path d="M2.5 12h5.2l2-4 3.2 8 2.1-4h6.4"/>',
  bullhorn:
    '<path d="M18 3 7 7H5a3 3 0 0 0-3 3v1a3 3 0 0 0 3 3h2l11 4V3ZM7 7v7m-2 0 1.9 6a1 1 0 0 0 1.2.8l2.5-.8-1.4-5m12.3-6.5c1 1.3 1 3.2 0 4.5"/>',
};
export function categoryCard(c, i) {
  const art = artwork[c.icon];
  return `<a class="category" href="/jobs?category=${c.id}"><span class="cat-icon" data-color="${i % 6}">${art ? `<svg class="line-icon" viewBox="0 0 24 24" aria-hidden="true">${art}</svg>` : icon(c.icon)}</span>${icon('arrow-up-right-from-square')}<b>${e(c.name)}</b><small>${count(c.count, 'job')}</small></a>`;
}
export const canApply = () => !state.user || state.user.role === 'seeker';
export function saveButton(job) {
  if (!canApply()) return '';
  return `<button class="icon-button save" data-save="${job.id}" type="button" aria-pressed="${!!job.is_saved}" aria-label="${job.is_saved ? 'Unsave' : 'Save'} ${e(job.title)}" title="${job.is_saved ? 'Remove from saved' : 'Save job'}">${icon('bookmark', job.is_saved ? 'solid' : 'regular')}</button>`;
}
export function applyButton(j, cls = '') {
  if (j.applied)
    return `<a class="btn btn-soft ${cls}" href="/dashboard/applications">${icon('check')} Applied</a>`;
  if (j.available === 0) return `<button class="btn btn-muted ${cls}" disabled>Closed</button>`;
  if (!canApply()) return `<a href="/jobs/${j.id}" class="btn ${cls}">View job</a>`;
  return `<button type="button" class="btn ${cls}" data-apply="${j.id}" data-title="${e(j.title)}" data-company="${e(j.company_name)}">Apply Now</button>`;
}
export function jobTags(j) {
  return `<div class="tags"><span class="tag type">${e(j.employment_type)}</span><span class="tag ${j.workplace === 'Remote' ? 'remote' : j.workplace === 'Hybrid' ? 'hybrid' : ''}">${e(j.workplace)}</span><span class="tag">${e(j.experience_level)}</span></div>`;
}
export function jobCard(j) {
  const closed = j.available === 0;
  const title = closed ? e(j.title) : `<a href="/jobs/${j.id}">${e(j.title)}</a>`;
  const company = closed
    ? `<span class="co-name">${e(j.company_name)} · Listing closed</span>`
    : `<a class="co-name" href="/companies/${j.company_id}">${e(j.company_name)} ${verified(j.verified)}</a>`;
  return `<article class="card job-card ${closed ? 'closed' : ''}">
    <div class="job-top">${logo(j.company_name, j.logo)}<div><h3>${title}</h3>${company}</div>${saveButton(j)}</div>
    <div class="meta"><span>${icon('location-dot')} ${e(j.location)}</span><span>${icon('clock', 'regular')} ${ago(j.created_at)}</span></div>
    ${jobTags(j)}
    <div class="row job-foot">${salary(j)} ${applyButton(j, 'btn-sm')}</div>
  </article>`;
}
export function companyCard(c) {
  return `<article class="card company-card">
  ${logo(c.name, c.logo, 'lg')}<h3><a href="/companies/${c.id}">${e(c.name)} ${verified(c.verified)}</a></h3><p>${e(c.industry)}</p><div class="meta"><span>${icon('location-dot')}${e(c.address)}</span></div>
  <div class="bottom"><span>${count(c.jobs_count, 'open job')}</span><a class="btn btn-soft btn-sm" href="/companies/${c.id}">View Jobs ${icon('arrow-right')}</a></div>
</article>`;
}
