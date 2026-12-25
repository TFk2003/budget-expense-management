import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { budgetEditorId, withBudgetTransaction } from '@/lib/budget-store';

export async function GET(request: Request) {
  const owner = await budgetEditorId(request);
  if (!owner) return NextResponse.json({ success: false, error: 'An editor account is required.' }, { status: 403 });
  const result = await db.query(
    'SELECT id, name, user_id = $1 AS editable FROM categories WHERE user_id = $1 OR user_id IS NULL ORDER BY name', [owner]);
  return NextResponse.json({ success: true, data: result.rows });
}

export async function POST(request: Request) {
  return save(request, false);
}
export async function PUT(request: Request) {
  return save(request, true);
}

async function save(request: Request, editing: boolean) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return NextResponse.json({ success: false, error: 'An editor account is required.' }, { status: 403 });
    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100 || (editing && (!Number.isSafeInteger(body.id) || body.id < 1)))
      return NextResponse.json({ success: false, error: 'Enter a valid category name.' }, { status: 400 });
    const result = await withBudgetTransaction(owner, async client => {
      const duplicate = await client.query(
        'SELECT id FROM categories WHERE (user_id = $1 OR user_id IS NULL) AND lower(name) = lower($2) AND ($3::integer IS NULL OR id <> $3)',
        [owner, name, editing ? body.id : null]);
      if (duplicate.rows.length) return { error: 'A category with that name already exists.' };
      const saved = editing
        ? await client.query('UPDATE categories SET name = $2 WHERE user_id = $1 AND id = $3 RETURNING id, name', [owner, name, body.id])
        : await client.query('INSERT INTO categories (user_id, name) VALUES ($1, $2) RETURNING id, name', [owner, name]);
      return saved.rows.length ? { data: saved.rows[0] } : { error: 'Category not found.' };
    });
    if (result.error) return NextResponse.json({ success: false, error: result.error }, { status: 400 });
    return NextResponse.json({ success: true, data: result.data }, { status: editing ? 200 : 201 });
  } catch {
    return NextResponse.json({ success: false, error: 'Could not save category.' }, { status: 500 });
  }
}
