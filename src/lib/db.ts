import { Pool } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false, // Required for cloud-hosted Postgres like Neon/Supabase
  },
});

const db = {
  query: (text: string, params?: unknown[]) => pool.query(text, params),
};

export default db;