import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { readFileSync } from 'node:fs';

dotenv.config({ quiet: true });
const env = process.env;
export const dbConfig = {
  host: env.DB_HOST || '127.0.0.1',
  port: Number(env.DB_PORT || 3306),
  ...(env.DB_SOCKET ? { socketPath: env.DB_SOCKET } : {}),
  ...(env.DB_SSL_CA ? { ssl: { ca: readFileSync(env.DB_SSL_CA), rejectUnauthorized: true } } : {}),
  ...(env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' ? { allowPublicKeyRetrieval: true } : {}),
  user: env.DB_USER || 'elevate',
  password: env.DB_PASSWORD,
  database: env.DB_NAME || 'elevate_portal',
  charset: 'utf8mb4',
  timezone: 'Z',
  dateStrings: ['DATE'],
  decimalNumbers: true,
  multipleStatements: false,
  connectTimeout: 10000,
};
export const db = mysql.createPool({
  ...dbConfig,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 100,
});
db.on('connection', (conn) => conn.query("SET SESSION time_zone='+00:00'"));

// Only static SQL fragments or server-side allowlists are composed. Data values are bound.
export async function sql(text, values = [], conn = db) {
  return (await conn.execute(text, values))[0];
}
export async function one(text, values = [], conn = db) {
  return (await sql(text, values, conn))[0];
}
export async function transaction(fn) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
