import { NextResponse } from 'next/server';
import db from '@/lib/db';

async function ensureUsersSchema() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      role TEXT DEFAULT 'editor'
    );
  `);
  await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'editor';`);
}

export async function GET(request: Request) {
  try {
    await ensureUsersSchema();
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');

    if (userId) {
      const result = await db.query(
        `SELECT u1.id, u1.name, u1.role, u1.name AS viewing_user_name 
         FROM users u1 
         WHERE u1.id = $1 LIMIT 1;`,
        [userId]
      );

      return NextResponse.json({ success: true, data: result.rows[0] }, { status: 200 });
    }
console.log("check2");
    const result = await db.query('SELECT id, name, role FROM users ORDER BY id ASC;');
    return NextResponse.json({ success: true, data: result.rows }, { status: 200 });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    await ensureUsersSchema();
    const body = await request.json();
    const { userId, role } = body;

    if (!userId) {
      return NextResponse.json({ success: false, error: 'userId is required' }, { status: 400 });
    }

    const query = `
      UPDATE users
      SET role = COALESCE($1, role)
      WHERE id = $2
      RETURNING *;
    `;
    const result = await db.query(query, [role || null, userId]);
    return NextResponse.json({ success: true, data: result.rows[0] }, { status: 200 });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}