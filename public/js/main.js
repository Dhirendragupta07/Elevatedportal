import {
  $,
  $$,
  api,
  avatar,
  dashboard,
  e,
  icon,
  state,
  path,
  send,
  toast,
  showError,
  closeModal,
} from './ui.js';
import { initSearch } from './search.js';

function initNavigation() {
  const page = document.body.dataset.page;
  for (const a of $$('.top-links a')) {
    if (a.pathname === path || (a.pathname !== '/' && path.startsWith(a.pathname + '/'))) {
      a.classList.add('current');
      a.setAttribute('aria-current', 'page');
    }
  }
  const menu = $('#top-links'),
    toggle = $('.hamburger');
  function toggleMenu(open = false) {
    if (menu.classList.contains('open') === open) return;
    menu.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', open);
    toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    toggle.innerHTML = icon(open ? 'xmark' : 'bars');
  }
  toggle.onclick = () => toggleMenu(!menu.classList.contains('open'));
  function hideAccount() {
    const btn = $('.user-toggle');
    if (btn) {
      btn.setAttribute('aria-expanded', 'false');
      $('.user-dropdown').hidden = true;
    }
  }
  document.addEventListener('click', (ev) => {
    if (!ev.composedPath().includes(menu) && !ev.composedPath().includes(toggle)) toggleMenu(false);
    if (!ev.target.closest('.user-menu')) hideAccount();
    if (ev.target.closest('[data-close]')) closeModal();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      toggleMenu(false);
      hideAccount();
    }
  });
  $('#modal').onclick = (ev) => {
    if (ev.target === $('#modal')) {
      const r = ev.target.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
        closeModal();
    }
  };
  const user = state.user;
  if (user) {
    const root = dashboard();
    $('#account-links').innerHTML =
      `${user.role === 'employer' ? `<a class="btn post-job" href="/dashboard/post">${icon('plus')}Post a Job</a>` : ''}
      <a href="${root}/notifications" class="icon-button bell" aria-label="Notifications">${icon('bell', 'regular')}${user.unread ? `<span>${Number(user.unread)}</span>` : ''}</a>
      <div class="user-menu"><button class="user-toggle" aria-label="Account menu" aria-expanded="false">${avatar(user.name, user.avatar)}<span class="user-label">${e(user.name.split(' ')[0])}</span>${icon('chevron-down')}</button>
      <div class="user-dropdown" hidden><a href="${root}">${icon('table-columns')}Dashboard</a>
      ${user.role !== 'admin' ? `<a href="${root}/profile">${icon('user')}${user.role === 'seeker' ? 'My profile' : 'Company profile'}</a>` : ''}
      ${user.role === 'seeker' ? `<a href="${root}/saved">${icon('bookmark')}Saved jobs</a>` : ''}
      <a href="${root}/applications">${icon('file-lines')}Applications</a><button data-logout class="danger-text">${icon('right-from-bracket')}Log out</button></div></div>`;
    const btn = $('.user-toggle');
    btn.onclick = () => {
      const dropdown = $('.user-dropdown');
      dropdown.hidden = !dropdown.hidden;
      btn.setAttribute('aria-expanded', !dropdown.hidden);
    };
    menu.insertAdjacentHTML(
      'beforeend',
      `<a class="mobile-only" href="${root}">Dashboard</a>${user.role === 'employer' ? '<a class="mobile-only" href="/dashboard/post">Post a Job</a>' : ''}`
    );
    document.addEventListener('click', async (ev) => {
      if (ev.target.closest('[data-logout]')) {
        try {
          await send('/auth/logout');
          location.href = '/';
        } catch (err) {
          toast(err.message, 'error');
        }
      }
    });
  } else
    menu.insertAdjacentHTML(
      'beforeend',
      '<a class="mobile-only" href="/register">Register</a><a class="mobile-only" href="/login?role=employer&amp;next=/dashboard/post">Post a Job</a>'
    );
  if (page === 'dashboard') return;
  const site = state.site;
  $('#year').textContent = new Date().getFullYear();
  $('#footer-categories').innerHTML = state.categories
    .slice(0, 5)
    .map((c) => `<a href="/jobs?category=${c.id}">${e(c.name)}</a>`)
    .join('');
  $('#footer-contact').innerHTML =
    `<a href="mailto:${e(site.email)}">${icon('envelope')}${e(site.email)}</a><a href="tel:${e(site.phone)}">${icon('phone')}${e(site.phone)}</a><div class="contact-item">${icon('location-dot')}${e(site.address)}</div>`;
  const shareHome = encodeURIComponent(location.origin + '/');
  const socialLinks = [
    ['linkedin', 'linkedin-in'],
    ['facebook', 'facebook-f'],
    ['twitter', 'x-twitter'],
    ['instagram', 'instagram'],
  ]
    .filter(([key]) => /^https?:\/\//.test(site[key]))
    .map(([key, s]) => [site[key], s, 'Elevate on ' + key]);
  // When no official profiles are configured, offer real share actions instead.
  const shareLinks = [
    ['https://www.linkedin.com/sharing/share-offsite/?url=' + shareHome, 'linkedin-in', 'Share on LinkedIn'],
    ['https://www.facebook.com/sharer/sharer.php?u=' + shareHome, 'facebook-f', 'Share on Facebook'],
    ['https://twitter.com/intent/tweet?url=' + shareHome, 'x-twitter', 'Share on X'],
    ['https://wa.me/?text=' + shareHome, 'whatsapp', 'Share on WhatsApp'],
  ];
  $('#socials').innerHTML = (socialLinks.length ? socialLinks : shareLinks)
    .map(
      ([url, s, title]) =>
        `<a href="${e(url)}" rel="noopener noreferrer" target="_blank" title="${e(title)}" aria-label="${e(title)}">${icon(s, 'brands')}</a>`
    )
    .join('');
}
async function init() {
  Object.assign(state, await api('/session'));
  initNavigation();
  initSearch();
  const page = document.body.dataset.page;
  if (['home', 'jobs', 'job', 'company', 'dashboard'].includes(page))
    (await import('./applications.js')).bindJobActions();
  if (page === 'home') return (await import('./home.js')).initHome();
  if (['login', 'register'].includes(page)) return (await import('./auth.js')).initAuth(page);
  if (['jobs', 'job', 'companies', 'company'].includes(page))
    return (await import('./jobs.js')).initBrowse(page);
  if (page === 'dashboard') return (await import('./dashboard.js')).initDashboard();
  return (await import('./content.js')).initContent(page);
}
init().catch((err) => showError(err));
