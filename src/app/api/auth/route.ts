import { NextResponse } from 'next/server';
import db from '@/lib/db';

async function ensureUserAuthSchema() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT DEFAULT 'editor'
    );
  `);
  await db.query(`
    ALTER TABLE users 
    ADD COLUMN IF NOT EXISTS password TEXT;
  `);
}

export async function POST(request: Request) {
  try {
    await ensureUserAuthSchema();
    const body = await request.json();
    const { action, name, email, password, role } = body;

    if (!email || !password) {
      return NextResponse.json({ success: false, error: 'Email and password are required' }, { status: 400 });
    }

    // --- REGISTRATION ---
    if (action === 'register') {
      if (!name) {
        return NextResponse.json({ success: false, error: 'Name is required for registration' }, { status: 400 });
      }

      const existing = await db.query('SELECT id FROM users WHERE email = $1;', [email]);
      if (existing.rows.length > 0) {
        return NextResponse.json({ success: false, error: 'Email is already registered' }, { status: 400 });
      }

      const userRole = role === 'viewer' ? 'viewer' : 'editor';
      const insertRes = await db.query(
        `INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role;`,
        [name, email, password, userRole]
      );

      return NextResponse.json({ success: true, data: insertRes.rows[0] }, { status: 201 });
    }

    // --- LOGIN ---
    if (action === 'login' || !action) {
      const userRes = await db.query(
        `SELECT id, name, email, password, role  FROM users WHERE email = $1 LIMIT 1;`,
        [email]
      );

      if (userRes.rows.length === 0) {
        return NextResponse.json({ success: false, error: 'User not found with this email' }, { status: 404 });
      }

      const user = userRes.rows[0];
      if (user.password !== password) {
        return NextResponse.json({ success: false, error: 'Incorrect password' }, { status: 401 });
      }

      return NextResponse.json({
        success: true,
        data: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      }, { status: 200 });
    }

    return NextResponse.json({ success: false, error: 'Invalid action specified' }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}