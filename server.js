import { createApp } from './app.js';
import { db, one } from './config/database.js';
import { cleanup } from './middleware/security.js';
import { startMailer } from './services/mail.js';

const port = Number(process.env.PORT || 3000);
try {
  await one('SELECT id FROM job_catalog LIMIT 1');
  const app = createApp();
  const mail = startMailer();
  const clean = setInterval(
    () => cleanup().catch((err) => console.error('Cleanup error', err.code)),
    15 * 60 * 1000
  );
  clean.unref();
  const server = app.listen(port, '0.0.0.0', () =>
    console.log(
      `Elevate listening on port ${port} · MySQL connected · Mail: ${process.env.MAIL_MODE || 'file'}`
    )
  );
  function shutdown() {
    clearInterval(mail);
    clearInterval(clean);
    server.close(async () => {
      await db.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch (err) {
  console.error(
    'Startup failed:',
    err.code || err.message,
    'Check .env, the MySQL service and npm run db:init.'
  );
  await db.end();
  process.exitCode = 1;
}
