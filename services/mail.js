import { writeFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { sql, one, transaction } from '../config/database.js';

const env = process.env;
export const origin = () => new URL(env.APP_ORIGIN || `http://localhost:${env.PORT || 3000}`).origin;
const useSMTP = env.MAIL_MODE === 'smtp';
const spool =
  env.NODE_ENV === 'test'
    ? new URL('../storage/test-mail/', import.meta.url)
    : new URL('../storage/mail/', import.meta.url);
const transport = nodemailer.createTransport(
  useSMTP
    ? {
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT || 587),
        secure: env.SMTP_SECURE === 'true',
        requireTLS: env.SMTP_SECURE !== 'true',
        ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
        connectionTimeout: 12000,
        socketTimeout: 30000,
      }
    : { streamTransport: true, buffer: true, newline: 'windows' }
);
export async function deliver(to, subject, text) {
  const info = await transport.sendMail({
    from: env.MAIL_FROM || 'Elevate Workforce Solutions <notifications@elevate.example>',
    to,
    subject,
    text,
    disableUrlAccess: true,
    disableFileAccess: true,
  });
  if (!useSMTP) {
    await mkdir(spool, { recursive: true, mode: 0o700 });
    await writeFile(new URL(`${Date.now()}-${randomUUID()}.eml`, spool), info.message, { mode: 0o600 });
  }
}
export async function enqueue(conn, to, subject, body, userId = null, subscriberId = null) {
  await sql(
    'INSERT INTO email_outbox(recipient,subject,body,user_id,subscriber_id) VALUES(?,?,?,?,?)',
    [to, subject.slice(0, 240), body, userId, subscriberId],
    conn
  );
}
export async function notify(conn, userId, kind, title, message, link = null) {
  await sql(
    'INSERT INTO notifications(user_id,kind,title,message,link) VALUES(?,?,?,?,?)',
    [userId, kind, title.slice(0, 220), message, link],
    conn
  );
  const user = await one(
    "SELECT email,role FROM users WHERE id=? AND receive_email=1 AND status='active'",
    [userId],
    conn
  );
  if (user)
    await enqueue(
      conn,
      user.email,
      title,
      `${message}\n\n${link ? origin() + link + '\n\n' : ''}Elevate Workforce Solutions\nManage notifications: ${origin()}/${user.role === 'admin' ? 'admin' : 'dashboard'}/settings`,
      userId
    );
}
export async function adminNote(conn, title, message, link) {
  await sql(
    "INSERT INTO notifications(user_id,kind,title,message,link) SELECT id,'activity',?,?,? FROM users WHERE role='admin' AND status='active'",
    [title, message, link],
    conn
  );
}
let polling = false;
// Claim one item atomically. Another worker may process other rows concurrently.
export async function flushMail() {
  if (polling) return;
  polling = true;
  try {
    for (let i = 0; i < 20; i++) {
      const row = await transaction(async (conn) => {
        const mail = await one(
          `SELECT * FROM email_outbox WHERE (state='pending' AND next_attempt<=UTC_TIMESTAMP()) OR (state='sending' AND updated_at<UTC_TIMESTAMP()-INTERVAL 10 MINUTE) ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`,
          [],
          conn
        );
        if (mail)
          await sql(
            "UPDATE email_outbox SET state='sending',attempts=attempts+1,updated_at=UTC_TIMESTAMP() WHERE id=?",
            [mail.id],
            conn
          );
        return mail;
      });
      if (!row) break;
      try {
        await deliver(row.recipient, row.subject, row.body);
        await sql("UPDATE email_outbox SET state='sent', sent_at=UTC_TIMESTAMP(),body='' WHERE id=?", [
          row.id,
        ]);
      } catch (err) {
        console.warn('Mail delivery failed', row.id, err.code || err.name);
        await sql(
          "UPDATE email_outbox SET state=IF(attempts>=5,'failed','pending'),next_attempt=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND) WHERE id=?",
          [Math.min(3600, 30 * 2 ** row.attempts), row.id]
        );
      }
    }
  } finally {
    polling = false;
  }
}
export function startMailer() {
  if (!['smtp', 'file', undefined].includes(env.MAIL_MODE)) throw new Error('Invalid MAIL_MODE');
  if (useSMTP && (!env.SMTP_HOST || !env.MAIL_FROM))
    throw new Error('SMTP_HOST and MAIL_FROM are required for SMTP.');
  if (env.NODE_ENV === 'production' && (!useSMTP || !env.APP_ORIGIN?.startsWith('https://')))
    throw new Error('Production requires MAIL_MODE=smtp and an HTTPS APP_ORIGIN.');
  origin();
  const timer = setInterval(() => flushMail().catch((err) => console.error('Mailer error', err.code)), 3500);
  timer.unref();
  return timer;
}
