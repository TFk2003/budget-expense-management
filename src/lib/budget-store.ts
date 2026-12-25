import { Pool, type PoolClient } from 'pg';
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

// Serialize changes to one person's budget on a single database connection.
export async function withBudgetTransaction<T>(owner: number, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)', [428310, owner]);
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
export async function budgetEditorId(request: Request): Promise<number | null> {
  const value = (request.headers.get('cookie') ?? '').split(';').map(p => p.trim())
    .find(p => p.startsWith('user_id='))?.slice('user_id='.length);
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const result = await pool.query('SELECT id FROM users WHERE id = $1 AND role = $2', [id, 'editor']);
  return result.rows[0]?.id ?? null;
}

export async function budgetViewerId(request: Request): Promise<number | null> {
  const value = (request.headers.get('cookie') ?? '').split(';').map(p => p.trim())
    .find(p => p.startsWith('user_id='))?.slice('user_id='.length);
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const result = await pool.query('SELECT id FROM users WHERE id = $1 AND role = $2', [id, 'viewer']);
  return result.rows[0]?.id ?? null;
}
export async function withBudgetReadSnapshot<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
// Sharing requests use the same relationship table as the existing app.
export async function ensureFamilyShares(client: PoolClient) {
  await client.query('SELECT pg_advisory_xact_lock(428311, 0)');
  await client.query("CREATE TABLE IF NOT EXISTS user_shares (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, viewer_user_id INTEGER NOT NULL, status TEXT DEFAULT 'approved', requested_by INTEGER, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, viewer_user_id))");
  await client.query('ALTER TABLE user_shares ADD COLUMN IF NOT EXISTS requested_by INTEGER');
}
