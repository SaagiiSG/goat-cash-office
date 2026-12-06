// Forward-only migrations. Never edit a shipped entry: append a new one, so offices that
// update keep their data.
export const MIGRATIONS: string[][] = [
  [
    `CREATE TABLE IF NOT EXISTS bots (id TEXT PRIMARY KEY, status TEXT NOT NULL, task_id TEXT, last_text TEXT,
      updated_at INTEGER NOT NULL, arrived INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, bot TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL,
      step TEXT, started_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, handoff_to TEXT, result TEXT, question_json TEXT)`,
    `CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, bot TEXT NOT NULL, sender TEXT NOT NULL, text TEXT NOT NULL,
      at INTEGER NOT NULL, reply_to TEXT, state TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS feed (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, bot TEXT NOT NULL,
      kind TEXT NOT NULL, text TEXT NOT NULL, handoff_to TEXT)`,
    `CREATE TABLE IF NOT EXISTS card (key TEXT PRIMARY KEY, value TEXT NOT NULL, source TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS tasks_updated ON tasks (updated_at)`,
    `CREATE INDEX IF NOT EXISTS messages_at ON messages (at)`,
  ],
  // v2: bots that reported before reporting brought them in (4 Dec live run) walk in now.
  [`UPDATE bots SET arrived = 1 WHERE arrived = 0 AND id IN (SELECT DISTINCT bot FROM feed)`],
  // v3: bots are data (Office 2.0). Names and teams of the 7 GOAT bots are written out here, not imported, so this entry never changes.
  [
    'ALTER TABLE bots ADD COLUMN name TEXT',
    'ALTER TABLE bots ADD COLUMN team TEXT',
    'ALTER TABLE bots ADD COLUMN role TEXT',
    'ALTER TABLE bots ADD COLUMN built_in INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE bots ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE tasks ADD COLUMN with_json TEXT',
    ...(
      [['lead', 'Удирдагч', 'Стратеги'], ['coach', 'Дасгалжуулагч', 'Стратеги'], ['researcher', 'Судлаач', 'Зах зээл'], ['offer', 'Offer', 'Зах зээл'],
       ['creative', 'Креатив', 'Зар'], ['media', 'Зар байршуулагч', 'Зар'], ['analyst', 'Шинжээч', 'Зар']] as const
    ).map(([id, name, team]) => `UPDATE bots SET name = '${name}', team = '${team}', built_in = 1 WHERE id = '${id}'`),
  ],
  // v4: when a bot first reported. Built-ins seeded at start-up have no feed row and no last_text, so they stay NULL.
  [
    'ALTER TABLE bots ADD COLUMN reported_at INTEGER',
    'UPDATE bots SET reported_at = updated_at WHERE last_text IS NOT NULL OR id IN (SELECT DISTINCT bot FROM feed)',
  ],
]

export function migrate(sql: SqlStorage): void {
  sql.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)')
  const current = (sql.exec<{ v: number }>('SELECT v FROM schema_version').toArray()[0]?.v ?? 0) as number
  for (let i = current; i < MIGRATIONS.length; i++) for (const stmt of MIGRATIONS[i]) {
    // Older code deployed onto a newer database lowers the recorded version; skip a column that is already there.
    const add = /^ALTER TABLE (\w+) ADD COLUMN (\w+)/.exec(stmt)
    if (add && sql.exec<{ name: string }>(`PRAGMA table_info(${add[1]})`).toArray().some((c) => c.name === add[2])) continue
    sql.exec(stmt)
  }
  sql.exec('DELETE FROM schema_version')
  sql.exec('INSERT INTO schema_version (v) VALUES (?)', MIGRATIONS.length)
}
