import { NextResponse } from 'next/server';
import db from '@/lib/db';

async function ensureBalanceSheetSchema() {
  // 1. Create the table fresh if it doesn't exist at all
  await db.query(`
    CREATE TABLE IF NOT EXISTS balance_sheet_entries (
      id SERIAL PRIMARY KEY,
      user_id INT REFERENCES users(id) ON DELETE SET NULL,
      month TEXT NOT NULL,
      date DATE NOT NULL,
      expense_type TEXT,
      expenses_nature TEXT,
      incoming NUMERIC(15, 2) DEFAULT 0.00,
      outgoing NUMERIC(15, 2) DEFAULT 0.00,
      balance NUMERIC(15, 2) DEFAULT 0.00
    );
  `);

  // 2. Safely add missing columns to your existing table without deleting data
  await db.query(`ALTER TABLE balance_sheet_entries ADD COLUMN IF NOT EXISTS user_id INT;`);
  await db.query(`ALTER TABLE balance_sheet_entries ADD COLUMN IF NOT EXISTS month TEXT;`);
  await db.query(`ALTER TABLE balance_sheet_entries ADD COLUMN IF NOT EXISTS expense_type TEXT;`);
  await db.query(`ALTER TABLE balance_sheet_entries ADD COLUMN IF NOT EXISTS expenses_nature TEXT;`);
  await db.query(`ALTER TABLE balance_sheet_entries ADD COLUMN IF NOT EXISTS incoming NUMERIC(15, 2) DEFAULT 0.00;`);
  await db.query(`ALTER TABLE balance_sheet_entries ADD COLUMN IF NOT EXISTS outgoing NUMERIC(15, 2) DEFAULT 0.00;`);
  await db.query(`ALTER TABLE balance_sheet_entries ADD COLUMN IF NOT EXISTS balance NUMERIC(15, 2) DEFAULT 0.00;`);

  // 3. Drop the old provider check constraint if it blocks inserts, while keeping the old 'provider' column data intact
  await db.query(`ALTER TABLE balance_sheet_entries DROP CONSTRAINT IF EXISTS balance_sheet_entries_provider_check;`);
  await db.query(`ALTER TABLE balance_sheet_entries ADD COLUMN IF NOT EXISTS provider TEXT;`);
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
};

// GET: Fetch shared balance sheet
export async function GET(request: Request) {
  try {
    await ensureBalanceSheetSchema();

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');
    const provider = searchParams.get('provider');
    const category = searchParams.get('category');
    const cookieHeader = request.headers.get('cookie') ?? '';
    const cookies = Object.fromEntries(
      cookieHeader.split(';').map((cookie) => {
        const [name, ...valueParts] = cookie.trim().split('=');
        return [name, valueParts.join('=')];
      }).filter(([name]) => name)
    );
    const currentUserId = Number(cookies.user_id);
    const currentUserRole = cookies.user_role;

    let allowedUserIds: number[] = [];
    if (currentUserRole === 'viewer') {
      if (Number.isInteger(currentUserId)) {
        const sharedUsers = await db.query(
          `SELECT user_id FROM user_shares WHERE viewer_user_id = $1 AND status = 'approved';`,
          [currentUserId]
        );
        allowedUserIds = sharedUsers.rows.map((row) => Number(row.user_id));
      }
    } else if (Number.isInteger(currentUserId)) {
      allowedUserIds = [currentUserId];
    }

    let dynamicMonths: string[] = [];
    if (allowedUserIds.length > 0) {
      const monthsResult = await db.query(
        `
        SELECT TO_CHAR(month_start, 'FMMonth YYYY') AS month
        FROM generate_series(
          COALESCE(
            (SELECT DATE_TRUNC('month', MIN(date)) - INTERVAL '1 month' FROM balance_sheet_entries WHERE user_id = ANY($1::int[])),
            DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '1 month'
          ),
          DATE_TRUNC('month', CURRENT_DATE),
          INTERVAL '1 month'
        ) AS months(month_start)
        ORDER BY month_start DESC; -- DESC keeps the newest months at the top
        `,
        [allowedUserIds]
      );
      dynamicMonths = monthsResult.rows.map(row => row.month);
    }

    // Base query using an INNER/LEFT JOIN to fetch the generic user data
    let query = `
      SELECT 
        b.id, 
        b.month, 
        TO_CHAR(b.date, 'DD-Mon-YYYY') as date_formatted, 
        b.date, 
        u.name as provider,
        b.user_id,
        b.expense_type, 
        b.expenses_nature, 
        b.incoming, 
        b.outgoing, 
        b.balance
      FROM balance_sheet_entries b
      LEFT JOIN users u ON b.user_id = u.id
      WHERE b.user_id = ANY($1::int[])
    `;
    const params: (string | number[])[] = [allowedUserIds];

    if (month && month !== 'All') {
      params.push(month);
      query += ` AND b.month = $${params.length}`;
    }

    // Handles filtering by user name (or user_id if passed as a string number)
    if (provider && provider !== 'All') {
      params.push(provider);
      if (isNaN(Number(provider))) {
        query += ` AND LOWER(u.name) = LOWER($${params.length})`;
      } else {
        query += ` AND b.user_id = $${params.length}`;
      }
    }

    if (category && category !== 'All') {
      params.push(category);
      query += ` AND LOWER(b.expense_type) = LOWER($${params.length})`;
    }

    query += ` ORDER BY b.date ASC, b.id ASC;`;

    const dataResult = await db.query(query, params);
    return NextResponse.json({ 
      success: true, 
      data: dataResult.rows,
      availableMonths: dynamicMonths 
    }, { status: 200 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}