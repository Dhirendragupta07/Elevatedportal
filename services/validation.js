export class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}
export function check(condition, message, status = 422, field) {
  if (!condition) throw new HttpError(status, message, field);
}
export function found(value, what = 'Record') {
  check(value, `${what} not found.`, 404);
  return value;
}
function label(name) {
  return name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}
export function text(data, key, max = 150, required = true) {
  const raw = data?.[key] ?? '';
  check(typeof raw === 'string' && !raw.includes('\0'), `Invalid ${label(key).toLowerCase()}.`, 422, key);
  const val = raw.trim().replaceAll('\r\n', '\n');
  check(!required || val, `${label(key)} is required.`, 422, key);
  check(val.length <= max, `${label(key)} must be ${max} characters or fewer.`, 422, key);
  if (max <= 400) check(!/[\r\n]/.test(val), `${label(key)} must fit on one line.`, 422, key);
  return val;
}
export function choice(value, items, field) {
  check(items.includes(value), `Choose a valid ${label(field).toLowerCase()}.`, 422, field);
  return value;
}
export function integer(value, field, min = 1, max = 4294967295) {
  check(
    (typeof value === 'string' || typeof value === 'number') &&
      /^\d+$/.test(String(value)) &&
      Number(value) >= min &&
      Number(value) <= max,
    `${label(field)} must be a whole number between ${min} and ${max}.`,
    422,
    field
  );
  return Number(value);
}
export const id = (value) => integer(value, 'id');
export function bool(value, field) {
  check(typeof value === 'boolean', `Invalid ${field}.`, 422, field);
  return value;
}
export function email(data) {
  const val = text(data, 'email', 190).toLowerCase();
  check(
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(val),
    'Enter a valid email address.',
    422,
    'email'
  );
  return val;
}
export function phone(data) {
  const p = text(data, 'phone', 32);
  check(
    /^[+()0-9 .-]+$/.test(p) && p.replace(/\D/g, '').length >= 7,
    'Enter a valid contact number.',
    422,
    'phone'
  );
  return p;
}
export function web(data, field = 'website', required = true) {
  const val = text(data, field, 255, required);
  if (!val) return '';
  let url;
  try {
    url = new URL(val);
  } catch {
    /* Report one consistent validation message. */
  }
  check(
    url &&
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.hostname.includes('.') &&
      /^https?:\/\//i.test(val),
    `Enter a valid ${field} URL starting with https://.`,
    422,
    field
  );
  return val;
}
export function password(data) {
  const p = data.password;
  check(
    typeof p === 'string' &&
      p.length >= 8 &&
      Buffer.byteLength(p) <= 72 &&
      /\p{L}/u.test(p) &&
      /[0-9]/.test(p) &&
      !p.includes('\0'),
    'Use at least 8 characters with a letter and a number, up to 72 bytes.',
    422,
    'password'
  );
  check(p === data.confirm, 'Passwords must match.', 422, 'confirm');
  return p;
}
export function person(data) {
  return {
    name: text(data, 'name', 120),
    email: email(data),
    phone: phone(data),
    location: text(data, 'location', 120),
    gender: data.gender
      ? choice(data.gender, ['Woman', 'Man', 'Non-binary', 'Prefer not to say'], 'gender')
      : null,
  };
}
export function company(data) {
  return {
    name: text(data, 'name', 120),
    email: email(data),
    phone: phone(data),
    address: text(data, 'address', 190),
    industry: text(data, 'industry', 100),
    website: web(data),
    description: text(data, 'description', 4000),
  };
}
export function validDay(str, field) {
  const day = new Date(str);
  check(
    typeof str === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(str) &&
      Number.isFinite(day.getTime()) &&
      day.toISOString().slice(0, 10) === str,
    `Invalid ${field}.`,
    422,
    field
  );
  return str;
}
export function list(values, key, max = 20) {
  check(Array.isArray(values) && values.length <= max, `Enter up to ${max} ${key}.`, 422, key);
  return values;
}
export function skills(input, required = false) {
  const values =
    typeof input === 'string'
      ? input
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : input;
  const validated = list(values, 'skills', 30).map((s) => text({ skill: s }, 'skill', 70));
  check(!required || validated.length, 'Add at least one required skill.', 422, 'skills');
  return [...new Map(validated.map((s) => [s.toLowerCase(), s])).values()];
}
// SQL predicates using this pattern always specify ESCAPE '='.
export const like = (term) => `%${term.replace(/[=%_]/g, '=$&')}%`;
