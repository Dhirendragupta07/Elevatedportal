// This is the only connection allowing a multi-statement, local SQL file.
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { dbConfig } from '../config/database.js';
const { database, ...cfg } = dbConfig;
if (!/^[A-Za-z0-9_]{1,64}$/.test(database)) throw new Error('Invalid DB_NAME');
const conn = await mysql.createConnection({
  ...cfg,
  user: process.env.DB_INIT_USER || cfg.user,
  password: process.env.DB_INIT_PASSWORD || cfg.password,
  multipleStatements: true,
});
try {
  const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  await conn.query(schema.replaceAll('`elevate_portal`', '`' + database + '`'));
  console.log('Elevate schema ready in ' + database + '.');
} finally {
  await conn.end();
}
