import { e, icon, options } from './ui.js';

// Field names and attributes originate in these view modules; values are untrusted.
export function field(
  name,
  label,
  {
    value = '',
    type = 'text',
    items,
    prompt = '',
    wide = false,
    required = true,
    help = '',
    attrs = '',
    placeholder = '',
    max = 150,
    rows = 4,
  } = {}
) {
  const base = `class="control" name="${e(name)}" ${required ? 'required' : ''} ${attrs}`;
  let control;
  if (items) control = `<select ${base}>${options(items, value, prompt)}</select>`;
  else if (type === 'textarea')
    control = `<textarea ${base} maxlength="${max}" placeholder="${e(placeholder)}" rows="${rows}">${e(value)}</textarea>`;
  else
    control = `<input type="${type}" ${base} ${type === 'file' ? '' : `value="${e(value)}" maxlength="${max}" placeholder="${e(placeholder)}"`}>`;
  if (type === 'password')
    control = `<span class="pass-wrap">${control}<button type="button" data-reveal aria-label="Show password">${icon('eye', 'regular')}</button></span>`;
  return `<label class="field ${wide ? 'span-full' : ''}"><span>${e(label)}</span>${control}${help ? `<small>${e(help)}</small>` : ''}</label>`;
}
export function area(name, label, value, config = {}) {
  return field(name, label, { value, type: 'textarea', max: 4000, wide: true, ...config });
}
export const password = (name = 'password', label = 'Password', register = false, wide = false) =>
  field(name, label, {
    type: 'password',
    wide,
    max: 72,
    attrs: register ? 'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"',
    placeholder: register ? 'At least 8 characters' : 'Your password',
  });
export const email = (value = '', label = 'Email address', wide = false) =>
  field('email', label, { type: 'email', wide, value, attrs: 'autocomplete="email"', max: 190 });
export const phone = (value = '', label = 'Phone number') =>
  field('phone', label, { value, type: 'tel', max: 32, attrs: 'autocomplete="tel" minlength="7"' });
export function personFields(u = {}) {
  return (
    field('name', 'Full name', { value: u.name, attrs: 'autocomplete="name"', max: 120 }) +
    email(u.email) +
    phone(u.phone) +
    field('location', 'Location', { value: u.location, placeholder: 'City, state or country', max: 120 }) +
    field('gender', 'Gender (optional)', {
      items: ['Woman', 'Man', 'Non-binary', 'Prefer not to say'],
      prompt: 'Select gender',
      value: u.gender,
      required: false,
    })
  );
}
export function companyFields(c = {}) {
  return (
    field('name', 'Company name', { value: c.name, max: 120, attrs: 'autocomplete="organization"' }) +
    email(c.email, 'Official email') +
    phone(c.phone, 'Contact number') +
    field('address', 'Company address', {
      value: c.address,
      max: 190,
      placeholder: 'City, state or country',
    }) +
    field('industry', 'Industry', {
      value: c.industry,
      max: 100,
      placeholder: 'e.g. Recruitment & staffing',
    }) +
    field('website', 'Company website', {
      value: c.website,
      max: 255,
      placeholder: 'https://company.com',
      type: 'url',
    }) +
    area('description', 'Company description', c.description, {
      rows: 4,
      placeholder: 'Tell candidates about the team, mission and culture.',
    })
  );
}
export function formActions(text = 'Save changes', cancel = '', btnClass = '') {
  return `<div class="form-actions span-full">${cancel ? `<a class="btn btn-muted" href="${e(cancel)}">Cancel</a>` : ''}<button class="btn ${btnClass}" type="submit">${e(text)}</button></div>`;
}
export function enablePasswords() {
  document.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-reveal]');
    if (!btn) return;
    ev.preventDefault();
    const input = btn.previousElementSibling;
    input.type = input.type === 'password' ? 'text' : 'password';
    btn.innerHTML = icon(input.type === 'password' ? 'eye' : 'eye-slash', 'regular');
    btn.setAttribute('aria-label', input.type === 'password' ? 'Show password' : 'Hide password');
  });
}
