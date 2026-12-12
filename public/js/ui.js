// Shared DOM, data formatting and network routines. All data in templates is escaped.
export const $ = (sel, from = document) => from.querySelector(sel);
export const $$ = (sel, from = document) => [...from.querySelectorAll(sel)];
export const state = { user: null, categories: [], site: {}, options: {}, csrf: '' };
export const path = location.pathname.replace(/\/$/, '') || '/';
export const params = new URLSearchParams(location.search);
export const currentURL = () => location.pathname + location.search;
export const e = (value) =>
  String(value ?? '').replace(
    /[<>&"']/g,
    (x) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[x]
  );
export const icon = (name, style = 'solid') => `<i class="fa-${style} fa-${e(name)}" aria-hidden="true"></i>`;
export const loader = '<span class="loader" role="status" aria-label="Loading"></span>';
export function safeUrl(value, fallback = '/') {
  try {
    const url = new URL(value, location.origin);
    return url.origin === location.origin && url.pathname.startsWith('/') && !url.pathname.startsWith('//')
      ? url.pathname + url.search
      : fallback;
  } catch {
    return fallback;
  }
}
export function dashboard(user = state.user) {
  return user?.role === 'admin' ? '/admin' : '/dashboard';
}
export function loginUrl(role = 'seeker', next = currentURL()) {
  return `/login?role=${role}&next=${encodeURIComponent(next)}`;
}
export function query(values) {
  const result = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v !== '' && v != null) result.set(k, v);
  return result.toString();
}
export async function api(endpoint, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-CSRF-Token'] = state.csrf;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch('/api' + endpoint, { method, headers, body, signal, credentials: 'same-origin' });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('We couldn’t reach Elevate. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && document.body.dataset.page === 'dashboard')
      location.replace(state.user?.role === 'admin' ? '/admin/login' : loginUrl(state.user?.role));
    const error = new Error(data.error || 'Something went wrong. Please try again.');
    error.status = res.status;
    error.field = data.field;
    throw error;
  }
  return data;
}
export const send = (endpoint, body = {}, method = 'POST') => api(endpoint, { method, body });
export const formData = (form) => Object.fromEntries(new FormData(form));
export function toast(message, type = 'success') {
  const box = document.createElement('div');
  box.className = `toast ${type}`;
  box.innerHTML =
    icon(type === 'error' ? 'circle-exclamation' : 'circle-check') + `<span>${e(message)}</span>`;
  $('#toasts').append(box);
  setTimeout(() => box.remove(), 4400);
}
export function busy(button, loading = true) {
  if (!button) return;
  button.disabled = loading;
  button.classList.toggle('busy', loading);
  button.setAttribute('aria-busy', String(loading));
}
export function formError(form, err) {
  let msg = $('.form-error', form);
  if (!msg) {
    msg = document.createElement('div');
    msg.className = 'form-error';
    msg.setAttribute('role', 'alert');
    form.append(msg);
  }
  msg.textContent = err.message;
  msg.hidden = false;
  const field = err.field && form.elements.namedItem(err.field);
  if (field?.focus) field.focus();
  else msg.scrollIntoView({ block: 'nearest' });
}
export function onForm(form, handler) {
  if (typeof form === 'string') form = $(form);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (form.dataset.busy) return;
    const btn = ev.submitter || $('[type=submit]', form);
    const msg = $('.form-error', form);
    if (msg) msg.hidden = true;
    form.dataset.busy = 'true';
    busy(btn);
    try {
      await handler(form, ev);
    } catch (err) {
      formError(form, err);
    } finally {
      busy(btn, false);
      delete form.dataset.busy;
    }
  });
}
export function modal(title, content, wide = false) {
  const box = $('#modal');
  box.classList.toggle('wide', wide);
  box.innerHTML = `<div class="modal-head"><h2 id="modal-title">${e(title)}</h2><button type="button" class="icon-button" aria-label="Close" data-close>${icon('xmark')}</button></div><div class="modal-content">${content}</div>`;
  if (!box.open) box.showModal();
  box.scrollTop = 0;
  return box;
}
export const closeModal = () => $('#modal').close();
export function confirmAction(title, text, label, handler, danger = false) {
  const box = modal(
    title,
    `<form><p>${e(text)}</p><div class="form-actions"><button class="btn btn-muted" type="button" data-close>Cancel</button><button type="submit" class="btn ${danger ? 'btn-danger' : ''}">${e(label)}</button></div></form>`
  );
  onForm($('form', box), async () => {
    await handler();
    if (box.open) box.close();
  });
}
export function initial(name) {
  return (name || 'E')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();
}
export const avatar = (name, src) =>
  `<span class="avatar">${src ? `<img alt="" src="${e(src)}">` : e(initial(name))}</span>`;
export const logo = (name, src, size = '') =>
  `<span class="co-logo ${size}">${src ? `<img alt="" src="${e(src)}" loading="lazy">` : e(initial(name))}</span>`;
export const verified = (val) =>
  val
    ? '<i class="fa-solid fa-circle-check verify" role="img" title="Verified employer" aria-label="Verified employer"></i>'
    : '';
export const fmt = (n) => Number(n || 0).toLocaleString('en-US');
export const count = (n, noun, plural = noun + 's') => `${fmt(n)} ${Number(n) === 1 ? noun : plural}`;
export const date = (str) =>
  str
    ? new Date(str.length === 10 ? str + 'T12:00:00' : str).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '—';
export const dateTime = (str) =>
  str ? new Date(str).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
export function ago(when) {
  const sec = Math.max(0, (Date.now() - new Date(when)) / 1000);
  if (sec < 60) return 'Just now';
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return count(Math.floor(sec / 3600), 'hour') + ' ago';
  if (sec < 86400 * 30) return count(Math.floor(sec / 86400), 'day') + ' ago';
  return date(when);
}
export function salary(job, compact = true) {
  const money = (n) => '$' + (compact && n >= 1000 && n % 1000 === 0 ? n / 1000 + 'k' : fmt(n));
  return `<span class="pay">${money(job.salary_min)}${job.salary_min === job.salary_max ? '' : ` – ${money(job.salary_max)}`} <small>/ year</small></span>`;
}
export function status(value) {
  const s = String(value || '');
  const style =
    {
      active: 'green',
      approved: 'green',
      verified: 'green',
      selected: 'green',
      shortlisted: 'purple',
      rejected: 'red',
      blocked: 'red',
      expired: 'red',
      pending: 'amber',
      'under review': 'review',
      'interview scheduled': 'review',
      unread: 'review',
    }[s.toLowerCase()] || '';
  return `<span class="status ${style}">${e(s.charAt(0).toUpperCase() + s.slice(1))}</span>`;
}
export function empty(title, desc = '', url = '', cta = '', symbol = 'magnifying-glass') {
  return `<div class="empty"><span class="color-box">${icon(symbol)}</span><h3>${e(title)}</h3>${desc ? `<p>${e(desc)}</p>` : ''}${url ? `<a class="btn btn-outline btn-sm" href="${e(url)}">${e(cta)}</a>` : ''}</div>`;
}
export function showError(err, el = $('#main')) {
  el.innerHTML = empty(
    err.status === 404 ? 'Not found' : 'Unable to load this page',
    err.message,
    err.status === 404 ? '/' : currentURL(),
    err.status === 404 ? 'Back to home' : 'Try again',
    'circle-exclamation'
  );
}
export function options(rows, value = '', placeholder = '') {
  const list = rows.map((item) => (typeof item === 'object' ? [item.id, item.name] : [item, item]));
  if (placeholder) list.unshift(['', placeholder]);
  return list
    .map(
      ([v, name]) =>
        `<option value="${e(v)}" ${String(value ?? '') === String(v) ? 'selected' : ''}>${e(name)}</option>`
    )
    .join('');
}
export function pagination({ page, pages }) {
  if (!pages || pages <= 1) return '';
  const link = (n, label, desc) =>
    `<a href="?${e(query({ ...Object.fromEntries(new URLSearchParams(location.search)), page: n }))}" aria-label="${desc}" ${n === page ? 'aria-current="page"' : ''}>${label}</a>`;
  let out = page > 1 ? link(page - 1, icon('chevron-left'), 'Previous page') : '';
  for (let n = 1; n <= pages; n++) {
    if (n === 1 || n === pages || Math.abs(n - page) < 2) out += link(n, n, `Page ${n}`);
    else if (n === page - 2 || n === page + 2) out += '<span>…</span>';
  }
  if (page < pages) out += link(page + 1, icon('chevron-right'), 'Next page');
  return `<nav class="pagination" aria-label="Pagination">${out}</nav>`;
}
