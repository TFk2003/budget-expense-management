import { NextResponse } from 'next/server';
import db from '@/lib/db';

async function ensureSharesSchema() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS user_shares (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL,
      viewer_user_id INT NOT NULL,
      status TEXT DEFAULT 'approved',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, viewer_user_id)
    );
  `);
}

// GET: Fetch accounts a viewer is allowed to view, or who is viewing an owner
export async function GET(request: Request) {
  try {
    await ensureSharesSchema();
    const { searchParams } = new URL(request.url);
    const viewerId = searchParams.get('viewerId');
    const ownerId = searchParams.get('ownerId');

    if (viewerId) {
      // Get all accounts this viewer has access to
      const res = await db.query(
        `SELECT u.id, u.name, u.email, s.status 
         FROM user_shares s
         JOIN users u ON s.user_id = u.id
         WHERE s.viewer_user_id = $1 AND s.status = 'approved';`,
        [viewerId]
      );
      return NextResponse.json({ success: true, data: res.rows }, { status: 200 });
    }

    if (ownerId) {
      // Get all users who have access to this owner's account
      const res = await db.query(
        `SELECT u.id, u.name, u.email, s.status 
         FROM user_shares s
         JOIN users u ON s.viewer_user_id = u.id
         WHERE s.user_id = $1;`,
        [ownerId]
      );
      return NextResponse.json({ success: true, data: res.rows }, { status: 200 });
    }

    return NextResponse.json({ success: false, error: 'Provide viewerId or ownerId' }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// POST: Request or Grant viewing access
export async function POST(request: Request) {
  try {
    await ensureSharesSchema();
    const body = await request.json();
    const { userId, viewerUserId, status } = body;

    if (!userId || !viewerUserId) {
      return NextResponse.json({ success: false, error: 'userId and viewerUserId are required' }, { status: 400 });
    }

    const shareStatus = status || 'approved'; // Can be 'pending' if requiring explicit approval workflow

    const res = await db.query(
      `
        INSERT INTO user_shares (user_id, viewer_user_id, status)
        VALUES ($1, $2, $3)
        ON CONFLICT (user_id, viewer_user_id)
        DO UPDATE SET status = EXCLUDED.status
        RETURNING *;
      `,
      [userId, viewerUserId, shareStatus]
    );

    return NextResponse.json({ success: true, data: res.rows[0] }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// DELETE: Revoke viewing access
export async function DELETE(request: Request) {
  try {
    await ensureSharesSchema();
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const viewerUserId = searchParams.get('viewerUserId');

    if (!userId || !viewerUserId) {
      return NextResponse.json({ success: false, error: 'userId and viewerUserId are required' }, { status: 400 });
    }

    await db.query(`DELETE FROM user_shares WHERE user_id = $1 AND viewer_user_id = $2;`, [userId, viewerUserId]);
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}