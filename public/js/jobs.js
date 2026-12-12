import {
  $,
  params,
  path,
  e,
  icon,
  api,
  options,
  query,
  state,
  pagination,
  count,
  verified,
  logo,
  salary,
  date,
  ago,
  empty,
} from './ui.js';
import { jobCard, companyCard, jobTags, saveButton, canApply, applyButton } from './cards.js';

export async function initBrowse(page) {
  if (page === 'jobs') return findJobs();
  if (page === 'companies') return directory();
  const id = Number(path.split('/').at(-1));
  if (page === 'company') return companyView(id);
  return jobView(id);
}
function filterSelect(label, key, items, prompt) {
  return `<label class="field"><span>${e(label)}</span><select class="control" form="job-search" name="${key}">${options(items, params.get(key), prompt)}</select></label>`;
}
async function findJobs() {
  const { types, workplaces, levels, education } = state.options;
  const sort = $('#sort');
  sort.value = params.get('sort') || '';
  const form = $('#job-search');
  sort.onchange = () => form.requestSubmit();
  $('#filters-toggle').onclick = (ev) => {
    const open = $('#filters').classList.toggle('open');
    ev.currentTarget.setAttribute('aria-expanded', open);
  };
  const dates = [
    { id: '1', name: 'Last 24 hours' },
    { id: '3', name: 'Last 3 days' },
    { id: '7', name: 'Last 7 days' },
    { id: '30', name: 'Last 30 days' },
  ];
  $('#filters').innerHTML =
    filterSelect('Work arrangement', 'workplace', workplaces, 'Any arrangement') +
    filterSelect('Employment type', 'type', types, 'All types') +
    filterSelect('Experience level', 'level', levels, 'Any experience') +
    `<div class="field"><span>Annual salary (USD)</span><div class="flex">${['min', 'max'].map((n) => `<input type="number" aria-label="${n === 'min' ? 'Minimum' : 'Maximum'} annual salary" placeholder="${n === 'min' ? 'Min' : 'Max'}" name="${n}" class="control" form="job-search" min="0" max="100000000" value="${e(params.get(n))}">`).join('')}</div></div>` +
    filterSelect('Education level', 'education', education, 'Any education') +
    filterSelect('Date posted', 'days', dates, 'Any time') +
    `<button type="submit" form="job-search" class="btn">Apply filters</button><a href="/jobs" class="text-link mobile-only">Clear all filters</a>`;
  const { min, max } = form.elements;
  min.oninput = max.oninput = () =>
    max.setCustomValidity(
      min.value && max.value && Number(max.value) < Number(min.value)
        ? 'Maximum must be at least the minimum.'
        : ''
    );
  const result = await api('/jobs?' + params.toString());
  if (result.company_name) {
    const hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.name = 'company';
    hidden.value = params.get('company');
    form.append(hidden);
  }
  $('#result-count').textContent = count(result.total, 'job found', 'jobs found');
  const chips = [];
  for (const [key, v] of params) {
    if (
      !v ||
      ![
        'category',
        'q',
        'location',
        'workplace',
        'type',
        'level',
        'education',
        'min',
        'max',
        'days',
        'company',
      ].includes(key)
    )
      continue;
    const next = new URLSearchParams(params);
    next.delete(key);
    next.delete('page');
    const label =
      {
        category: state.categories.find((c) => c.id == v)?.name,
        days: dates.find((d) => d.id == v)?.name,
        company: result.company_name,
        min: 'From $' + v,
        max: 'Up to $' + v,
      }[key] || v;
    chips.push(
      `<a class="tag type" aria-label="Remove ${e(label)}" href="/jobs?${e(next)}">${e(label)} ${icon('xmark')}</a>`
    );
  }
  $('#active-filters').innerHTML = chips.join('');
  $('#job-results').innerHTML = result.items.length
    ? `<div class="job-grid">${result.items.map(jobCard).join('')}</div>${pagination(result)}`
    : empty('No matching jobs', 'Try a broader title or remove a filter.', '/jobs', 'Clear search');
}
function fact(symbol, label, text) {
  return `<div class="fact">${icon(symbol)}<div><dt>${e(label)}</dt><dd>${e(text)}</dd></div></div>`;
}
function companyLink(c) {
  return /^https?:\/\//.test(c.website)
    ? `<a class="text-link" rel="noopener noreferrer" target="_blank" href="${e(c.website)}">Company website ${icon('arrow-up-right-from-square')}</a>`
    : '';
}
const lines = (text) =>
  `<ul class="bullets">${(text || '')
    .split('\n')
    .filter((s) => s.trim())
    .map((s) => `<li>${e(s.replace(/^[-•]\s+/, ''))}</li>`)
    .join('')}</ul>`;
async function jobView(id) {
  const { job: j, related } = await api('/jobs/' + id);
  document.title = `${j.title} at ${j.company_name} | Elevate`;
  const c = {
    id: j.company_id,
    name: j.company_name,
    description: j.company_description,
    industry: j.industry,
    logo: j.logo,
    website: j.website,
    verified: j.verified,
  };
  $('#page-view').innerHTML = `<div class="container section-space details-space">
    <a class="text-link mb" href="/jobs">${icon('arrow-left')} All jobs</a>
    <section class="card listing-banner">
      ${logo(c.name, c.logo, 'lg')}<div><h1>${e(j.title)}</h1><div class="meta"><a class="co-name" href="/companies/${c.id}">${e(c.name)} ${verified(c.verified)}</a><span>${icon('location-dot')}${e(j.location)}</span><span>${icon('clock', 'regular')}${ago(j.created_at)}</span></div></div>
      <div class="flex">${saveButton(j)}${canApply() ? applyButton(j, 'btn-lg') : ''}</div>
    </section>
    <div class="detail-layout">
      <article class="card content-card stack">${jobTags(j)}<h2>Job description</h2><p class="preserve">${e(j.description)}</p><h2>Responsibilities</h2>${lines(j.responsibilities)}<h2>Required qualifications</h2>${lines(j.qualifications)}<h2>Required skills</h2><div class="tags">${j.skills.map((skill) => `<a href="/jobs?q=${encodeURIComponent(skill)}" class="tag type">${e(skill)}</a>`).join('')}</div></article>
      <aside class="stack"><section class="card stack"><h3>Job overview</h3>${salary(j, false)}<dl class="stack">${fact('briefcase', 'Employment', j.employment_type + ' · ' + j.workplace) + fact('layer-group', 'Experience', j.experience_level) + fact('graduation-cap', 'Education', j.education_level) + fact('users', 'Open positions', j.vacancies) + fact('calendar-days', 'Application deadline', date(j.deadline))}</dl>${canApply() ? applyButton(j, 'full') : ''}</section>
        <section class="card stack"><h3>About ${e(c.name)}</h3><p class="small clamp">${e(c.description)}</p><a class="text-link" href="/companies/${c.id}">Company profile ${icon('arrow-right')}</a></section></aside>
    </div>
    ${related.length ? `<section class="mt"><h2 class="mb">Similar jobs</h2><div class="job-grid">${related.map(jobCard).join('')}</div></section>` : ''}
  </div>`;
  if (params.has('action') && state.user?.role === 'seeker') {
    history.replaceState(null, '', path);
    if (params.get('action') === 'save' && !j.is_saved) $('[data-save]')?.click();
    if (params.get('action') === 'apply' && !j.applied) $('[data-apply]')?.click();
  }
}
async function directory() {
  const form = $('.directory-search');
  form.elements.q.value = params.get('q') || '';
  const result = await api('/companies?' + params.toString());
  form.elements.industry.innerHTML = options(result.industries, params.get('industry'), 'All industries');
  $('#company-results').innerHTML =
    `<div class="row results-head"><h2>${count(result.total, 'company', 'companies')}</h2>${params.get('q') || params.get('industry') ? '<a class="text-link" href="/companies">Clear search</a>' : ''}</div><div class="company-grid">${result.items.map(companyCard).join('') || empty('No companies found', 'Try searching another industry.', '/companies', 'All companies')}</div>${pagination(result)}`;
}
async function companyView(id) {
  const { company: c, jobs } = await api('/companies/' + id + '?' + query({ page: params.get('page') }));
  document.title = c.name + ' jobs | Elevate';
  $('#page-view').innerHTML =
    `<div class="container section-space details-space"><a class="text-link mb" href="/companies">${icon('arrow-left')} All companies</a>
    <section class="card listing-banner">${logo(c.name, c.logo, 'lg')}<div><h1>${e(c.name)} ${verified(c.verified)}</h1><div class="meta"><span>${icon('building')}${e(c.industry)}</span><span>${icon('location-dot')}${e(c.address)}</span></div></div><div class="flex">${companyLink(c)}</div></section>
    <section class="card content-card stack mb"><h2>About the company</h2><p class="preserve">${e(c.description)}</p></section>
    <div class="section-head"><h2>${count(jobs.total, 'open job')}</h2><a href="/jobs?company=${id}" class="text-link">Filter jobs ${icon('sliders')}</a></div>
    <div class="job-grid">${jobs.items.map(jobCard).join('') || empty('No current openings', 'Check back later or browse all jobs.', '/jobs', 'Explore jobs', 'briefcase')}</div>${pagination(jobs)}</div>`;
}
