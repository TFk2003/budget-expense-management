import { NextResponse } from 'next/server';
import db from '@/lib/db';

async function ensureCategoriesSchema() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS categories (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      is_shared_with_father BOOLEAN DEFAULT true,
      user_id INT
    );
  `);
  await db.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS user_id INT;`);
}

// GET: Fetch all categories
export async function GET(request: Request) {
  try {
    await ensureCategoriesSchema();
    const { searchParams } = new URL(request.url);
    const userIdRaw = searchParams.get('userId');

    if (!userIdRaw) {
      return NextResponse.json({ success: false, error: 'User ID is required' }, { status: 400 });
    }

    const parsedUserIds = userIdRaw.split(',').map(id => parseInt(id.trim(), 10)).filter(id => !isNaN(id));

    if (parsedUserIds.length === 0) {
      return NextResponse.json({ success: false, error: 'Invalid User ID format' }, { status: 400 });
    }

    const result = await db.query(
      'SELECT DISTINCT id, name, is_shared_with_father FROM categories WHERE user_id = ANY($1::int[]) ORDER BY name ASC;',
      [parsedUserIds]
    );

    return NextResponse.json({ success: true, data: result.rows }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// POST: Add new category
export async function POST(request: Request) {
  try {
    await ensureCategoriesSchema();
    const body = await request.json();
    const { userId, name, isSharedWithFather } = body;

    if (!userId || !name) {
      return NextResponse.json({ success: false, error: 'User ID and Category name are required' }, { status: 400 });
    }

    const query = `
      INSERT INTO categories (user_id, name, is_shared_with_father)
      VALUES ($1, $2, $3)
      RETURNING *;
    `;
    const result = await db.query(query, [userId, name.trim().toLowerCase(), isSharedWithFather ?? true]);
    return NextResponse.json({ success: true, data: result.rows[0] }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// PUT: Update an existing category
export async function PUT(request: Request) {
  try {
    await ensureCategoriesSchema();
    const body = await request.json();
    const { id, name, isSharedWithFather } = body;

    if (!id || !name) {
      return NextResponse.json({ success: false, error: 'Category ID and Name are required' }, { status: 400 });
    }

    const query = `
      UPDATE categories
      SET name = $1, is_shared_with_father = $2
      WHERE id = $3
      RETURNING *;
    `;
    const result = await db.query(query, [name.trim().toLowerCase(), isSharedWithFather, id]);
    return NextResponse.json({ success: true, data: result.rows[0] }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// DELETE: Delete a category
export async function DELETE(request: Request) {
  try {
    await ensureCategoriesSchema();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Category ID is required' }, { status: 400 });
    }

    await db.query('DELETE FROM categories WHERE id = $1;', [id]);
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}