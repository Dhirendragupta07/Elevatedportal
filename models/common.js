import { sql, one, db } from '../config/database.js';
import { integer, check } from '../services/validation.js';

export async function paged({
  select,
  from,
  values = [],
  order,
  query = {},
  size = 10,
  selectValues = [],
  conn = db,
}) {
  const page = integer(query.page || 1, 'page', 1, 1000000);
  const { total } = await one(`SELECT COUNT(*) AS total ${from}`, values, conn);
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(pages, page);
  const items = await sql(
    `SELECT ${select} ${from} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...selectValues, ...values, size, (current - 1) * size],
    conn
  );
  return { items, total, page: current, pages };
}
export function log(conn, actorId, description) {
  return sql(
    'INSERT INTO activity_log(actor_id,description) VALUES (?,?)',
    [actorId, description.slice(0, 550)],
    conn
  );
}
export async function setSkills(conn, kind, ownerId, names) {
  // Server-side choice between the two many-to-many join tables.
  const [table, column] = kind === 'job' ? ['job_skills', 'job_id'] : ['seeker_skills', 'seeker_id'];
  await sql(`DELETE FROM ${table} WHERE ${column}=?`, [ownerId], conn);
  for (const name of [...names].sort()) {
    const result = await sql(
      'INSERT INTO skills(name) VALUES (?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)',
      [name],
      conn
    );
    await sql(
      `INSERT IGNORE INTO ${table}(${column},skill_id) VALUES (?,?)`,
      [ownerId, result.insertId],
      conn
    );
  }
}
export async function getSkills(conn, kind, ownerId) {
  const [table, column] = kind === 'job' ? ['job_skills', 'job_id'] : ['seeker_skills', 'seeker_id'];
  return (
    await sql(
      `SELECT s.name FROM skills s JOIN ${table} x ON x.skill_id=s.id WHERE x.${column}=? ORDER BY s.name`,
      [ownerId],
      conn
    )
  ).map((x) => x.name);
}
export async function ensureCategory(conn, id) {
  check(
    await one('SELECT id FROM job_categories WHERE id=?', [id], conn),
    'Choose an existing category.',
    422,
    'category_id'
  );
}
export function csv(res, file, columns, rows) {
  // Neutralize formula-leading values before opening the report in spreadsheet tools.
  const cell = (value) => {
    let s = value instanceof Date ? value.toISOString() : String(value ?? '');
    if (/^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  res.attachment(file + '.csv').type('text/csv; charset=utf-8');
  res.write('\uFEFF' + Object.keys(columns).map(cell).join(',') + '\r\n');
  for (const row of rows)
    res.write(
      Object.values(columns)
        .map((key) => cell(row[key]))
        .join(',') + '\r\n'
    );
  res.end();
}
