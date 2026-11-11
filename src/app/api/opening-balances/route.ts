import { NextResponse } from 'next/server';
import db from '@/lib/db';

async function ensureOpeningBalanceTable() {
  // 1. Create the table safely if it doesn't exist, referencing users(id) correctly
  await db.query(`
    CREATE TABLE IF NOT EXISTS opening_balances (
      month TEXT NOT NULL,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opening_balance NUMERIC NOT NULL DEFAULT 0,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (month, user_id)
    );
  `);
  // 2. Safe, non-crashing migrations check blocks using clean conditional checks
  await db.query(`
    ALTER TABLE opening_balances ADD COLUMN IF NOT EXISTS user_id INT REFERENCES users(id) ON DELETE CASCADE;
  `);
  await db.query(`
    ALTER TABLE opening_balances ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW();
  `);
  // 3. Prevent crashing on manual duplicate constraints checks by applying drop-create safety
  await db.query(`
    ALTER TABLE opening_balances DROP CONSTRAINT IF EXISTS unique_month_user;
  `);
  await db.query(`
    ALTER TABLE opening_balances ADD CONSTRAINT unique_month_user UNIQUE (month, user_id);
  `);
}

export async function GET(request: Request) {
  try {
    await ensureOpeningBalanceTable();

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');
    const userId = searchParams.get('userId');
    if (!month || !userId) {
      return NextResponse.json(
        { success: false, error: 'Both month and userId are required' },
        { status: 400 }
      );
    }

    const result = await db.query(
      `SELECT opening_balance FROM opening_balances WHERE month = $1 AND user_id = $2 LIMIT 1;`,
      [month, parseInt(userId, 10)]
    );

    if (result.rows.length === 0) {
      return NextResponse.json(
        { success: true, data: { month, userId: parseInt(userId, 10), openingBalance: 0 } },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          month,
          userId: parseInt(userId, 10),
          openingBalance: Number(result.rows[0].opening_balance),
        },
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await ensureOpeningBalanceTable();

    const body = await request.json();
    const { month, userId, openingBalance } = body;

    if (!month || !userId) {
      return NextResponse.json(
        { success: false, error: 'Both month and userId are required' },
        { status: 400 }
      );
    }

    const parsedUserId = parseInt(userId, 10);
    const parsedOpeningBalance = Number(openingBalance) || 0;

    const result = await db.query(
      `
        INSERT INTO opening_balances (month, user_id, opening_balance)
        VALUES ($1, $2, $3)
        ON CONFLICT (month, user_id)
        DO UPDATE SET
          opening_balance = EXCLUDED.opening_balance,
          updated_at = NOW()
        RETURNING month, user_id, opening_balance;
      `,
      [month, parsedUserId, parsedOpeningBalance]
    );

    return NextResponse.json(
      {
        success: true,
        data: {
          month: result.rows[0].month,
          userId: Number(result.rows[0].user_id),
          openingBalance: Number(result.rows[0].opening_balance),
        },
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
