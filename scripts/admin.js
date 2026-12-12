import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import bcrypt from 'bcrypt';
import { db, sql } from '../config/database.js';
import { email, password, text, phone } from '../services/validation.js';
let hide = false;
const output = new Writable({
  write(chunk, encoding, cb) {
    if (!hide) process.stdout.write(chunk);
    cb();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });
try {
  const name = text({ name: await rl.question('Name: ') }, 'name', 120);
  const address = email({ email: await rl.question('Administrator email: ') });
  const contact = phone({ phone: await rl.question('Contact number: ') });
  process.stdout.write('Password (hidden): ');
  hide = true;
  const pwd = await rl.question('');
  process.stdout.write('\nConfirm (hidden): ');
  const hash = await bcrypt.hash(password({ password: pwd, confirm: await rl.question('') }), 12);
  await sql("INSERT INTO users(name,email,phone,password_hash,role) VALUES(?,?,?,?,'admin')", [
    name,
    address,
    contact,
    hash,
  ]);
  console.log('\nAdministrator created. Use /admin/login.');
} catch (err) {
  console.error('\n' + (err.code === 'ER_DUP_ENTRY' ? 'This email is already in use.' : err.message));
  process.exitCode = 1;
} finally {
  rl.close();
  await db.end();
}
