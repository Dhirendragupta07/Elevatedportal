import session from 'express-session';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { rateLimit } from 'express-rate-limit';
import { one, sql } from '../config/database.js';
import { check, HttpError } from '../services/validation.js';

export const digest = (value) => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('hex');
const maxAge = 8 * 60 * 60 * 1000;
const expiry = (s) => new Date(s.cookie?.expires || Date.now() + maxAge);
class MysqlSessions extends session.Store {
  get(sid, cb) {
    one('SELECT data FROM sessions WHERE sid=? AND expires_at>UTC_TIMESTAMP()', [digest(sid)]).then(
      (row) => cb(null, row?.data ?? null),
      cb
    );
  }
  set(sid, s, cb) {
    const x = expiry(s);
    sql(
      'INSERT INTO sessions(sid,data,expires_at) VALUES (?,?,?) ON DUPLICATE KEY UPDATE data=?,expires_at=?',
      [digest(sid), JSON.stringify(s), x, JSON.stringify(s), x]
    ).then(() => cb(), cb);
  }
  touch(sid, s, cb) {
    sql('UPDATE sessions SET expires_at=? WHERE sid=?', [expiry(s), digest(sid)]).then(() => cb(), cb);
  }
  destroy(sid, cb) {
    sql('DELETE FROM sessions WHERE sid=?', [digest(sid)]).then(() => cb(), cb);
  }
}
export function sessionLayer() {
  const env = process.env,
    embed = env.ALLOW_EMBED === 'true';
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32)
    throw new Error('Set SESSION_SECRET to a random string of at least 32 characters in .env.');
  if (env.NODE_ENV === 'production' && env.COOKIE_SECURE !== 'true')
    throw new Error('Production requires HTTPS and COOKIE_SECURE=true.');
  return session({
    name: 'elevate.sid',
    secret: env.SESSION_SECRET,
    store: new MysqlSessions(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: env.COOKIE_SECURE === 'true' ? true : 'auto',
      sameSite: embed ? 'auto' : 'lax',
      maxAge,
      path: '/',
    },
  });
}
export async function cleanup() {
  await sql('DELETE FROM sessions WHERE expires_at<=UTC_TIMESTAMP()');
  await sql('DELETE FROM password_resets WHERE expires_at<=UTC_TIMESTAMP()');
  await sql("DELETE FROM email_outbox WHERE state='sent' AND sent_at<UTC_TIMESTAMP()-INTERVAL 14 DAY");
}
export async function identify(req, res, next) {
  // Reload role, account status and session version on every protected request.
  if (req.session.uid) {
    const row = await one(
      `SELECT u.id,u.role,u.email,u.phone,COALESCE(c.name,u.name) name,u.receive_email,
      COALESCE(js.avatar,c.logo) avatar,c.id company_id,c.approval_status company_status,c.verified
      FROM users u LEFT JOIN employers em ON em.user_id=u.id LEFT JOIN companies c ON c.id=em.company_id
      LEFT JOIN job_seekers js ON js.user_id=u.id WHERE u.id=? AND u.session_version=? AND u.status='active'`,
      [req.session.uid, req.session.ver]
    );
    if (row) req.user = row;
    else await promisify(req.session.regenerate.bind(req.session))();
  }
  if (req.secure && process.env.ALLOW_EMBED === 'true') req.session.cookie.partitioned = true;
  next();
}
export async function signIn(req, user) {
  await promisify(req.session.regenerate.bind(req.session))();
  if (req.secure && process.env.ALLOW_EMBED === 'true') req.session.cookie.partitioned = true;
  req.session.uid = user.id;
  req.session.ver = user.session_version;
  req.session.csrf = token();
  await promisify(req.session.save.bind(req.session))();
}
export function csrf(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const sent = req.get('X-CSRF-Token') || '',
      expected = req.session.csrf;
    check(
      expected && /^[a-f0-9]{64}$/.test(sent) && timingSafeEqual(Buffer.from(sent), Buffer.from(expected)),
      'Your session changed or expired. Refresh this page and try again.',
      403
    );
  }
  next();
}
export const requireRole =
  (...roles) =>
  (req, res, next) => {
    check(req.user, 'Sign in to continue.', 401);
    check(!roles.length || roles.includes(req.user.role), 'Your account cannot perform this action.', 403);
    next();
  };
export const limit = (count, minutes = 15) =>
  rateLimit({
    windowMs: minutes * 60000,
    limit: count,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a few minutes and try again.' },
  });
export function errors(err, req, res, next) {
  if (res.headersSent) return next(err);
  let status = 500,
    message = 'Something went wrong. Please try again.';
  if (err instanceof HttpError) {
    status = err.status;
    message = err.message;
  } else if (err.code === 'ER_DUP_ENTRY') {
    status = 409;
    message = 'That email, company name or entry is already in use.';
  } else if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_NO_REFERENCED_ROW_2') {
    status = 409;
    message = 'The record is still in use or has changed. Refresh and try again.';
  } else if (err.name === 'MulterError') {
    status = 422;
    message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Files may not exceed 5 MB.'
        : 'Check the uploaded files and form fields.';
  } else if (err.status === 413) {
    status = 413;
    message = 'The request is too large.';
  } else if (err.type === 'entity.parse.failed' || err instanceof URIError) {
    status = 400;
    message = 'Invalid request.';
  } else if (err.code === 'ER_LOCK_DEADLOCK' || err.code === 'ER_LOCK_WAIT_TIMEOUT') {
    status = 409;
    message = 'Another update is in progress. Try again.';
  } else
    console.error(
      'Request failed:',
      req.method,
      req.path,
      err.code || err.name,
      err.stack
        ?.split('\n')
        .filter((l) => l.trim().startsWith('at '))
        .slice(0, 3)
    );
  res.status(status).json({ error: message, ...(err.field ? { field: err.field } : {}) });
}
