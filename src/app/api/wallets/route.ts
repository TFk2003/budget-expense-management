import { NextResponse } from 'next/server';
import db from '@/lib/db';

async function ensureWalletMonthSchema() {
  await db.query('ALTER TABLE wallets ADD COLUMN IF NOT EXISTS month TEXT;');
  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS wallets_user_name_month_unique
    ON wallets (user_id, name, month);
  `);
}

// GET: Fetch all wallets for user
export async function GET(request: Request) {
  try {
    await ensureWalletMonthSchema();

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const month = searchParams.get('month');

    if (month) {
      const monthlyResult = await db.query(
        `
          WITH
          month_wallets AS (
            SELECT id, name, balance
            FROM wallets
            WHERE user_id = $1 AND month = $2
          )
          SELECT mw.id, mw.name, mw.balance
          FROM month_wallets mw
          ORDER BY id ASC;
        `,
        [userId, month]
      );

      return NextResponse.json({ success: true, data: monthlyResult.rows }, { status: 200 });
    }
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}

// POST: Add a new wallet account
export async function POST(request: Request) {
  try {
    await ensureWalletMonthSchema();

    const body = await request.json();
    const { userId, name, balance, mode, month, copyPrevious, previousMonth } = body;

    if (mode === 'initializeMonth') {
      if (!userId || !month) return NextResponse.json({ success: false, error: 'userId and month are required' }, { status: 400 });

      await db.query('BEGIN');
      try {
        if (copyPrevious && previousMonth) {
          const prevWallets = await db.query(`SELECT name, balance FROM wallets WHERE user_id = $1 AND month = $2;`, [userId, previousMonth]);
          const sourceWallets = prevWallets.rows.length > 0 
            ? prevWallets.rows 
            : (await db.query(`SELECT name, balance FROM wallets WHERE user_id = $1 AND (month IS NULL OR month = '');`, [userId])).rows;

          for (const w of sourceWallets) {
            await db.query(
              `INSERT INTO wallets (user_id, name, balance, month) VALUES ($1, $2, $3, $4)
               ON CONFLICT (user_id, name, month) DO UPDATE SET balance = EXCLUDED.balance, updated_at = CURRENT_TIMESTAMP;`,
              [userId, w.name, Number(w.balance) || 0, month]
            );
          }
        } else {
          // Add at least one fresh wallet if not copying previous
          await db.query(
            `INSERT INTO wallets (user_id, name, balance, month) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, name, month) DO NOTHING;`,
            [userId, 'Wallet', 0, month]
          );
        }
        await db.query('COMMIT');
        return NextResponse.json({ success: true }, { status: 200 });
      } catch (err) {
        await db.query('ROLLBACK');
        throw err;
      }
    }

    if (!name) {
      return NextResponse.json({ success: false, error: 'Wallet name is required' }, { status: 400 });
    }

    const query = `
      INSERT INTO wallets (user_id, name, balance, month)
      VALUES ($1, $2, $3, $4)
      RETURNING *;
    `;
    const result = await db.query(query, [userId, name.trim(), balance, month]);
    return NextResponse.json({ success: true, data: result.rows[0] }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}

// PUT: Edit wallet name or adjust initial balance
export async function PUT(request: Request) {
  try {
    await ensureWalletMonthSchema();

    const body = await request.json();
    const { id, name, balance, mode, userId, month, wallets } = body;

    if (mode === 'upsertMonthlyBalances') {
      if (!userId || !month || !Array.isArray(wallets)) {
        return NextResponse.json(
          { success: false, error: 'userId, month and wallets are required for monthly upsert' },
          { status: 400 }
        );
      }

      await db.query('BEGIN');
      try {
        for (const wallet of wallets as Array<{ name?: string; balance?: number }>) {
          const walletName = wallet.name?.trim();
          if (!walletName) continue;

          await db.query(
            `
              INSERT INTO wallets (user_id, name, balance, month)
              VALUES ($1, $2, $3, $4)
              ON CONFLICT (user_id, name, month)
              DO UPDATE
              SET balance = EXCLUDED.balance,
                  updated_at = CURRENT_TIMESTAMP;
            `,
            [userId, walletName, Number(wallet.balance) || 0, month]
          );
        }

        await db.query('COMMIT');
        return NextResponse.json({ success: true }, { status: 200 });
      } catch (error: unknown) {
        await db.query('ROLLBACK');
        throw error;
      }
    }

    if (!id || !name) {
      return NextResponse.json({ success: false, error: 'Wallet ID and Name are required' }, { status: 400 });
    }

    const query = `
      UPDATE wallets
      SET name = $1, balance = $2, updated_at = CURRENT_TIMESTAMP
      WHERE id = $3
      RETURNING *;
    `;
    const result = await db.query(query, [name.trim(), balance || 0, id]);
    return NextResponse.json({ success: true, data: result.rows[0] }, { status: 200 });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}

// DELETE: Remove a wallet account
export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ success: false, error: 'Wallet ID is required' }, { status: 400 });
    }

    await db.query('DELETE FROM wallets WHERE id = $1;', [id]);
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}