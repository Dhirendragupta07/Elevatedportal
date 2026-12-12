import bcrypt from 'bcrypt';
import { promisify } from 'node:util';
import { sql, one, transaction } from '../config/database.js';
import { roles } from '../config/options.js';
import { token, digest, signIn } from '../middleware/security.js';
import { check, choice, email, password, person, company, bool } from '../services/validation.js';
import { notify, adminNote, deliver, origin } from '../services/mail.js';
import { log } from '../models/common.js';

const rounds = 12;
const dummyHash = await bcrypt.hash(token(), rounds);
const result = (user, req) => ({ user: { id: user.id, role: user.role }, csrf: req.session.csrf });
export async function register(req, res) {
  const b = req.body,
    role = choice(b?.role, ['seeker', 'employer'], 'role');
  const seeker = role === 'seeker',
    data = seeker ? person(b) : company(b);
  const hash = await bcrypt.hash(password(b), rounds);
  const user = await transaction(async (conn) => {
    const { insertId: uid } = await sql(
      'INSERT INTO users(role,name,email,phone,password_hash) VALUES(?,?,?,?,?)',
      [role, seeker ? data.name : null, data.email, data.phone, hash],
      conn
    );
    if (seeker) {
      await sql(
        'INSERT INTO job_seekers(user_id,location,gender) VALUES(?,?,?)',
        [uid, data.location, data.gender],
        conn
      );
      await notify(
        conn,
        uid,
        'account',
        'Welcome to Elevate',
        'Complete your profile and choose your interests to personalize your recommendations.',
        '/dashboard/profile'
      );
    } else {
      const c = await sql(
        'INSERT INTO companies(name,address,industry,website,description) VALUES (?,?,?,?,?)',
        [data.name, data.address, data.industry, data.website, data.description],
        conn
      );
      await sql('INSERT INTO employers(user_id,company_id) VALUES(?,?)', [uid, c.insertId], conn);
      await notify(
        conn,
        uid,
        'account',
        'Company submitted for review',
        'Your company is awaiting approval. You can prepare job posts now. They go live after we approve your company and each listing.',
        '/dashboard'
      );
      await adminNote(
        conn,
        'Company approval requested',
        `${data.name} has requested an employer account.`,
        '/admin/employers'
      );
    }
    await log(conn, uid, `Registered a new ${role} account`);
    return { id: uid, role, session_version: 1 };
  });
  await signIn(req, user);
  res.status(201).json(result(user, req));
}
export async function login(req, res) {
  const b = req.body,
    role = choice(b?.role, roles, 'role');
  const user = await one(
    'SELECT id,role,session_version,password_hash,status FROM users WHERE email=? AND role=?',
    [email(b), role]
  );
  const pwd = typeof b.password === 'string' && Buffer.byteLength(b.password) <= 72 ? b.password : '';
  const ok = await bcrypt.compare(pwd, user?.password_hash || dummyHash);
  check(ok && user, 'Email or password is incorrect for this account type.', 401);
  check(user.status === 'active', 'This account is deactivated. Please contact support.', 403);
  await signIn(req, user);
  res.json(result(user, req));
}
export async function logout(req, res) {
  const { secure, partitioned, sameSite } = req.session.cookie;
  await promisify(req.session.destroy.bind(req.session))();
  res.clearCookie('elevate.sid', { path: '/', secure, partitioned, sameSite, httpOnly: true });
  res.json({ ok: true });
}
export async function forgot(req, res) {
  const user = await one("SELECT id,email FROM users WHERE email=? AND status='active'", [email(req.body)]);
  if (user) {
    const raw = token(),
      hash = digest(raw);
    await sql(
      `INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES(?,?,UTC_TIMESTAMP()+INTERVAL 30 MINUTE)
      ON DUPLICATE KEY UPDATE token_hash=?,expires_at=UTC_TIMESTAMP()+INTERVAL 30 MINUTE`,
      [user.id, hash, hash]
    );
    // Do not persist clear reset links in the database. The reset secret is single-use.
    deliver(
      user.email,
      'Reset your Elevate password',
      `Use this link within 30 minutes to reset your password:\n${origin()}/reset?token=${raw}\n\nIf you did not request this, ignore this email.`
    ).catch((err) => console.error('Password mail failed', err.code));
  }
  res.json({ ok: true });
}
export async function reset(req, res) {
  check(
    typeof req.body?.token === 'string' && /^[a-f0-9]{64}$/.test(req.body.token),
    'Invalid or expired reset link.'
  );
  const hash = await bcrypt.hash(password(req.body), rounds);
  await transaction(async (conn) => {
    const reset = await one(
      'SELECT user_id FROM password_resets WHERE token_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
      [digest(req.body.token)],
      conn
    );
    check(reset, 'Invalid or expired reset link.');
    await updatePassword(conn, reset.user_id, hash);
  });
  res.json({ ok: true });
}
async function updatePassword(conn, uid, hash) {
  await sql(
    'UPDATE users SET password_hash=?,session_version=session_version+1 WHERE id=?',
    [hash, uid],
    conn
  );
  await sql('DELETE FROM password_resets WHERE user_id=?', [uid], conn);
  await notify(
    conn,
    uid,
    'account',
    'Password changed',
    'The password on your Elevate account has been updated. If you did not make this change, contact support.'
  );
}
export async function change(req, res) {
  const b = req.body,
    hash = await bcrypt.hash(password(b), rounds);
  const user = await transaction(async (conn) => {
    const user = await one(
      'SELECT id,session_version,password_hash FROM users WHERE id=? FOR UPDATE',
      [req.user.id],
      conn
    );
    check(
      typeof b.current === 'string' &&
        Buffer.byteLength(b.current) <= 72 &&
        (await bcrypt.compare(b.current, user.password_hash)),
      'Current password is incorrect.',
      422,
      'current'
    );
    await updatePassword(conn, user.id, hash);
    return { ...user, session_version: user.session_version + 1 };
  });
  await signIn(req, user);
  res.json({ ok: true, csrf: req.session.csrf });
}
export async function preference(req, res) {
  await sql('UPDATE users SET receive_email=? WHERE id=?', [
    bool(req.body?.receive_email, 'preference'),
    req.user.id,
  ]);
  res.json({ ok: true });
}
