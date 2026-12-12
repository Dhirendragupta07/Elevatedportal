import { $, api, e, icon, count, fmt, state, avatar, empty, send, onForm, toast } from './ui.js';
import { categoryCard, jobCard, companyCard } from './cards.js';

export async function initHome() {
  if (state.site.hero_subtitle) $('#hero-sub').textContent = state.site.hero_subtitle;
  const grid = $('#categories-grid'),
    more = $('#all-cats');
  function categories(expanded) {
    const limit = matchMedia('(min-width:621px) and (max-width:1000px)').matches
      ? 6
      : matchMedia('(max-width:620px)').matches
        ? 4
        : 5;
    grid.classList.toggle('expanded', expanded);
    more.hidden = state.categories.length <= limit;
    grid.innerHTML = state.categories
      .slice(0, expanded ? undefined : limit)
      .map(categoryCard)
      .join('');
    more.setAttribute('aria-expanded', String(expanded));
    more.innerHTML = expanded
      ? `Show fewer ${icon('arrow-up')}`
      : `View all categories ${icon('arrow-right')}`;
    if (!state.categories.length) $('#categories').hidden = true;
  }
  categories(false);
  more.onclick = () => categories(!grid.classList.contains('expanded'));
  for (const query of ['(max-width:620px)', '(max-width:1000px)'])
    matchMedia(query).onchange = () => categories(grid.classList.contains('expanded'));
  onForm('#subscribe-form', async (form) => {
    await send('/newsletter', { email: form.elements.email.value });
    form.reset();
    toast('Thanks for subscribing to Elevate!');
  });
  const { stats, featured, companies, brands, testimonials } = await api('/home');
  $('#new-matches').textContent = stats.recent
    ? count(stats.recent, 'new job')
    : count(stats.vacancies, 'open position');
  $('#brand-row').innerHTML = brands
    .map(
      (c) =>
        `<a href="/companies/${c.id}" data-brand="${e(c.wordmark)}"><img src="/images/brands/${e(c.wordmark)}.svg" alt="${e(c.name)}" width="${{ google: 108, microsoft: 152, amazon: 114, slack: 124, spotify: 119, airbnb: 121 }[c.wordmark] || 110}" height="40"></a>`
    )
    .join('');
  if (!brands.length) $('.brand-band').hidden = true;
  $('#featured-jobs').innerHTML =
    featured.map(jobCard).join('') || empty('No listings yet', 'Please check back for new opportunities.');
  $('#top-companies').innerHTML = companies.map(companyCard).join('');
  if (!companies.length) $('#employers').hidden = true;
  $('#stats').innerHTML = [
    ['seekers', 'Registered job seekers'],
    ['companies', 'Registered companies'],
    ['vacancies', 'Active vacancies'],
    ['placements', 'Successful placements'],
  ]
    .map(([key, label]) => `<div><strong>${fmt(stats[key])}</strong><p>${label}</p></div>`)
    .join('');
  $('#testimonials').innerHTML = testimonials
    .map(
      (t) =>
        `<figure class="card"><div class="stars" aria-label="5 stars">${icon('star').repeat(5)}</div><blockquote>“${e(t.quote)}”</blockquote><figcaption>${avatar(t.name, t.avatar)}<div><b>${e(t.name)}</b><small>${e(t.role)}</small></div></figcaption></figure>`
    )
    .join('');
  if (!testimonials.length) $('#stories').hidden = true;
}
