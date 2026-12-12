// Create local-only, unique credentials without printing them in shell history.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const file = new URL('../.env', import.meta.url);
const example = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
try {
  const config = example
    .replace(/^SESSION_SECRET=$/m, 'SESSION_SECRET=' + randomBytes(48).toString('hex'))
    .replace(/^DB_PASSWORD=$/m, 'DB_PASSWORD=' + randomBytes(24).toString('hex'));
  await writeFile(file, config, { flag: 'wx', mode: 0o600 });
  console.log(
    'Created .env. The database password is ready for Compose. For an existing MySQL service, edit DB_* before continuing.'
  );
} catch (err) {
  if (err.code !== 'EEXIST') throw err;
  console.log('.env already exists. No settings changed.');
}
