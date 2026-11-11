import { NextResponse } from 'next/server';
import db from '@/lib/db';

const MONTH_INDEX_LOOKUP: Record<string, number> = {
  January: 0,
  February: 1,
  March: 2,
  April: 3,
  May: 4,
  June: 5,
  July: 6,
  August: 7,
  September: 8,
  October: 9,
  November: 10,
  December: 11,
};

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
};

async function ensureWalletMonthSchema() {
  await db.query('ALTER TABLE wallets ADD COLUMN IF NOT EXISTS month TEXT;');
  await db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT \'editor\';');
}

const monthLabelFromDate = (dateValue: string | Date | null | undefined) => {
  if (!dateValue) return '';
  
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return '';

  // Use UTC methods to prevent local timezone shifts from altering the month/year
  const year = d.getUTCFullYear();
  const monthIndex = d.getUTCMonth(); // 0-11

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  return `${monthNames[monthIndex]} ${year}`;
};

const monthRangeFromLabel = (monthLabel: string) => {
  const [monthName, yearText] = monthLabel.split(' ');
  const monthIndex = MONTH_INDEX_LOOKUP[monthName];
  const year = Number(yearText);

  if (monthIndex === undefined || Number.isNaN(year)) return null;

  const start = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const endDay = new Date(year, monthIndex + 1, 0).getDate();
  const end = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
  return { start, end };
};

// Helper to look up or insert a generic user by name string dynamically
async function getOrCreateUserIdByName(name: string): Promise<number> {
  const res = await db.query('SELECT id FROM users WHERE LOWER(name) = LOWER($1);', [name]);
  if (res.rows.length > 0) {
    return Number(res.rows[0].id);
  }
  const insertRes = await db.query('INSERT INTO users (name) VALUES ($1) RETURNING id;', [name]);
  return Number(insertRes.rows[0].id);
}

async function resolveWalletIdForMonth(walletId: number, userId: number, monthLabel: string) {

  const monthWalletRes = await db.query(
    `
      SELECT id
      FROM wallets
      WHERE user_id = $1 AND id = $2 AND month = $3
      ORDER BY id ASC
      LIMIT 1;
    `,
    [userId, walletId, monthLabel]
  );

  if (monthWalletRes.rows[0]?.id) {
    return Number(monthWalletRes.rows[0].id);
  }

}

async function resolveWalletIdByNameForMonth(userId: number, walletName: string, monthLabel: string) {
  try{
    const monthWalletRes = await db.query(
      `
        SELECT id
        FROM wallets
        WHERE user_id = $1 AND LOWER(name) = LOWER($2) AND month = $3
        ORDER BY id ASC
        LIMIT 1;
      `,
      [userId, walletName, monthLabel]
    );

    if (monthWalletRes.rows[0]?.id) {
      return Number(monthWalletRes.rows[0].id);
    }
  }
  catch (error: unknown) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    await ensureWalletMonthSchema();

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const month = searchParams.get('month');
    const monthRange = month ? monthRangeFromLabel(month) : null;

    const query = `
      SELECT t.id, to_char(t.date::date, 'YYYY-MM-DD') AS date, t.description, t.amount, t.type,
             t.wallet_id, t.target_wallet_id, t.category_id,
             w.name AS wallet_name, tw.name AS target_wallet_name, c.name AS category_name, c.is_shared_with_father
      FROM transactions t
      LEFT JOIN wallets w ON t.wallet_id = w.id
      LEFT JOIN wallets tw ON t.target_wallet_id = tw.id
      LEFT JOIN categories c ON t.category_id = c.id
      WHERE t.user_id = $1
        AND ($2::date IS NULL OR t.date::date >= $2::date)
        AND ($3::date IS NULL OR t.date::date <= $3::date)
      ORDER BY t.date asc, t.id asc
      LIMIT 100;
    `;

    const result = await db.query(query, [
      userId,
      monthRange?.start ?? null,
      monthRange?.end ?? null,
    ]);

    const availableMonthsResult = await db.query(
      `
        SELECT TO_CHAR(month_start, 'FMMonth YYYY') AS month
        FROM generate_series(
          (
            SELECT DATE_TRUNC('month', MIN(date)) - INTERVAL '1 month'
            FROM transactions
            WHERE user_id = $1
          ),
          DATE_TRUNC('month', CURRENT_DATE),
          INTERVAL '1 month'
        ) AS months(month_start)
        WHERE month_start IS NOT NULL
        ORDER BY month_start ASC;
      `,
      [userId]
    );

    return NextResponse.json(
      {
        success: true,
        data: result.rows,
        availableMonths: availableMonthsResult.rows.map((row) => row.month.trim()),
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await ensureWalletMonthSchema();
    await ensureBalanceSheetSchema();

    const body = await request.json();
    const { userId, date, description, amount, type, walletId, targetWalletId, categoryId, provider } = body;

    if (!userId || !date || !description || !amount || !type || !walletId) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const numericUserId = Number(userId);
    const monthName = monthLabelFromDate(date);
    const sourceInputId = parseInt(walletId);
    const destInputId = targetWalletId ? parseInt(targetWalletId) : null;
    const sourceId = await resolveWalletIdForMonth(sourceInputId, numericUserId, monthName);
    const destId = destInputId ? await resolveWalletIdForMonth(destInputId, numericUserId, monthName) : null;
    const numAmount = Math.abs(parseFloat(amount));

    if (!sourceId) {
      return NextResponse.json({ success: false, error: 'Source wallet not found.' }, { status: 400 });
    }

    if (type === 'transfer' && (!destId || Number.isNaN(destId))) {
      return NextResponse.json({ success: false, error: 'Please select a valid destination account for transfer.' }, { status: 400 });
    }

    await db.query('BEGIN');

    const insertQuery = `
      INSERT INTO transactions (user_id, date, description, amount, type, wallet_id, target_wallet_id, category_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *;
    `;
    const txResult = await db.query(insertQuery, [userId, date, description, numAmount, type, sourceId, destId, categoryId || null]);

    if (type === 'expense') {
      await db.query(`UPDATE wallets SET balance = balance - $1 WHERE id = $2;`, [Math.abs(numAmount), sourceId]);

      if (categoryId) {
        const catRes = await db.query('SELECT is_shared_with_father FROM categories WHERE id = $1;', [categoryId]);
        if (catRes.rows.length > 0 && catRes.rows[0].is_shared_with_father) {
          const fatherWalletId = await resolveWalletIdByNameForMonth(numericUserId, 'father', monthName);
          if (fatherWalletId) {
            await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2;`, [Math.abs(numAmount), fatherWalletId]);
          }
        }
      }
    } else if (type === 'income') {
      await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2;`, [Math.abs(numAmount), sourceId]);
    } else if (type === 'transfer' && destId) {
      await db.query(`UPDATE wallets SET balance = balance - $1 WHERE id = $2;`, [numAmount, sourceId]);
      await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2;`, [numAmount, destId]);
    }

    let expenseTypeName = 'general';
    if (categoryId) {
      const catData = await db.query('SELECT name FROM categories WHERE id = $1', [categoryId]);
      if (catData.rows.length > 0) expenseTypeName = catData.rows[0].name;
    }

    const shouldInsertBalanceSheetEntry = categoryId
      ? (await db.query('SELECT is_shared_with_father FROM categories WHERE id = $1', [categoryId])).rows[0]?.is_shared_with_father === true
      : false;

    if (shouldInsertBalanceSheetEntry) {
      const targetProviderName = provider;
      const targetBalanceSheetUserId = await getOrCreateUserIdByName(targetProviderName);

      const lastEntryRes = await db.query(`
        SELECT balance FROM balance_sheet_entries 
        WHERE user_id = $1 
        ORDER BY date DESC, id DESC LIMIT 1;
      `, [targetBalanceSheetUserId]);

      let currentBalance = lastEntryRes.rows.length > 0 ? Number(lastEntryRes.rows[0].balance) : 0;
      const numericAmount = parseFloat(amount);

      if (type === 'expense') {
        currentBalance -= numericAmount;
      } else if (type === 'transfer') {
        currentBalance += numericAmount;
      }

      const incomingVal = type === 'transfer' ? numericAmount : 0;
      const outgoingVal = type === 'expense' ? numericAmount : 0;

      await db.query(
        `
          INSERT INTO balance_sheet_entries (user_id, month, date, provider, expense_type, expenses_nature, incoming, outgoing, balance)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);
        `,
        [
          targetBalanceSheetUserId,
          monthName,
          date,
          targetProviderName,
          expenseTypeName,
          description,
          incomingVal,
          outgoingVal,
          currentBalance,
        ]
      );
    }

    await db.query('COMMIT');
    return NextResponse.json({ success: true, data: txResult.rows[0] }, { status: 201 });
  } catch (error: unknown) {
    await db.query('ROLLBACK');
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    await ensureWalletMonthSchema();
    await ensureBalanceSheetSchema();

    const body = await request.json();
    const { id, date, description, amount, type, walletId, targetWalletId, categoryId } = body;

    if (!id || !amount || !walletId) {
      return NextResponse.json({ success: false, error: 'Missing required fields for update' }, { status: 400 });
    }

    await db.query('BEGIN');

    const oldTx = await db.query('SELECT * FROM transactions WHERE id = $1', [id]);
    if (oldTx.rows.length === 0) {
      await db.query('ROLLBACK');
      return NextResponse.json({ success: false, error: 'Transaction not found' }, { status: 404 });
    }

    const prev = oldTx.rows[0];
    const prevAmount = Number(prev.amount);
    const prevUserId = Number(prev.user_id);
    const prevMonthName = monthLabelFromDate(prev.date);
    const prevSourceWalletId = prev.wallet_id
      ? await resolveWalletIdForMonth(Number(prev.wallet_id), prevUserId, prevMonthName)
      : null;
    const prevTargetWalletId = prev.target_wallet_id
      ? await resolveWalletIdForMonth(Number(prev.target_wallet_id), prevUserId, prevMonthName)
      : null;
    if (prev.type === 'expense') {
      if (prevSourceWalletId) {
        await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2;`, [prevAmount, prevSourceWalletId]);
      }
      if (prev.category_id) {
        const prevCatRes = await db.query('SELECT is_shared_with_father FROM categories WHERE id = $1;', [prev.category_id]);
        if (prevCatRes.rows.length > 0 && prevCatRes.rows[0].is_shared_with_father) {
          const prevFatherWalletId = await resolveWalletIdByNameForMonth(prevUserId, 'father', prevMonthName);
          if (prevFatherWalletId) {
            await db.query(`UPDATE wallets SET balance = balance - $1 WHERE id = $2;`, [prevAmount, prevFatherWalletId]);
          }
        }
      }
    } else if (prev.type === 'income') {
      if (prevSourceWalletId) {
        await db.query(`UPDATE wallets SET balance = balance - $1 WHERE id = $2;`, [prevAmount, prevSourceWalletId]);
      }
    } else if (prev.type === 'transfer') {
      if (prevSourceWalletId) {
        await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2;`, [prevAmount, prevSourceWalletId]);
      }
      if (prevTargetWalletId) {
        await db.query(`UPDATE wallets SET balance = balance - $1 WHERE id = $2;`, [prevAmount, prevTargetWalletId]);
      }
    }

    const newAmount = Math.abs(parseFloat(amount));
    const nextMonthName = monthLabelFromDate(date);
    const newWalletInputId = parseInt(walletId);
    const newTargetWalletInputId = targetWalletId ? parseInt(targetWalletId) : null;
    const newWalletId = await resolveWalletIdForMonth(newWalletInputId, prevUserId, nextMonthName);
    const newTargetWalletId = newTargetWalletInputId
      ? await resolveWalletIdForMonth(newTargetWalletInputId, prevUserId, nextMonthName)
      : null;

    if (!newWalletId) {
      await db.query('ROLLBACK');
      return NextResponse.json({ success: false, error: 'Source wallet not found.' }, { status: 400 });
    }

    if (type === 'transfer' && (!newTargetWalletId || Number.isNaN(newTargetWalletId))) {
      await db.query('ROLLBACK');
      return NextResponse.json({ success: false, error: 'Please select a valid destination account for transfer.' }, { status: 400 });
    }

    if (type === 'expense') {
      await db.query(`UPDATE wallets SET balance = balance - $1 WHERE id = $2;`, [newAmount, newWalletId]);
      if (categoryId) {
        const nextCatRes = await db.query('SELECT is_shared_with_father FROM categories WHERE id = $1;', [categoryId]);
        if (nextCatRes.rows.length > 0 && nextCatRes.rows[0].is_shared_with_father) {
          const nextFatherWalletId = await resolveWalletIdByNameForMonth(prevUserId, 'father', nextMonthName);
          if (nextFatherWalletId) {
            await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2;`, [newAmount, nextFatherWalletId]);
          }
        }
      }
    } else if (type === 'income') {
      await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2;`, [newAmount, newWalletId]);
    } else if (type === 'transfer' && newTargetWalletId) {
      await db.query(`UPDATE wallets SET balance = balance - $1 WHERE id = $2;`, [newAmount, newWalletId]);
      await db.query(`UPDATE wallets SET balance = balance + $1 WHERE id = $2;`, [newAmount, newTargetWalletId]);
    }

    const updateQuery = `
      UPDATE transactions
      SET date = $1, description = $2, amount = $3, type = $4, wallet_id = $5, target_wallet_id = $6, category_id = $7
      WHERE id = $8
      RETURNING *;
    `;
    const updated = await db.query(updateQuery, [date, description, newAmount, type, newWalletId, newTargetWalletId, categoryId || null, id]);

    const monthName = monthLabelFromDate(date);

    const previousCategoryRow = prev.category_id
      ? await db.query('SELECT name, is_shared_with_father FROM categories WHERE id = $1', [prev.category_id])
      : { rows: [] as Array<{ name: string; is_shared_with_father: boolean }> };
    const nextCategoryRow = categoryId
      ? await db.query('SELECT name, is_shared_with_father FROM categories WHERE id = $1', [categoryId])
      : { rows: [] as Array<{ name: string; is_shared_with_father: boolean }> };

    const previousCategoryName = previousCategoryRow.rows[0]?.name || 'general';
    const nextCategoryName = nextCategoryRow.rows[0]?.name || 'general';
    const previousShouldSync = prev.category_id ? previousCategoryRow.rows[0]?.is_shared_with_father === true : false;
    const nextShouldSync = categoryId ? nextCategoryRow.rows[0]?.is_shared_with_father === true : false;

    const recalculateBalanceSheet = async () => {
      const distinctUsers = await db.query('SELECT DISTINCT user_id FROM balance_sheet_entries WHERE user_id IS NOT NULL;');
      for (const uRow of distinctUsers.rows) {
        const uId = uRow.user_id;
        const rowsToRecalculate = await db.query(`
          SELECT id, incoming, outgoing
          FROM balance_sheet_entries
          WHERE user_id = $1
          ORDER BY date ASC, id ASC;
        `, [uId]);
        let runningBalance = 0;
        for (const row of rowsToRecalculate.rows) {
          const incomingAmount = Number(row.incoming) || 0;
          const outgoingAmount = Number(row.outgoing) || 0;
          runningBalance += incomingAmount - outgoingAmount;
          await db.query(`
            UPDATE balance_sheet_entries SET balance = $1 WHERE id = $2;`,
            [runningBalance, row.id]
          );
        }
      }
    };

    if (previousShouldSync || nextShouldSync) {
      // Find historical row based on user details

      const matchingBalanceSheetRow = previousShouldSync
        ? await db.query(
         `
              SELECT id
              FROM balance_sheet_entries
              WHERE date = $1 AND expenses_nature = $2 AND expense_type = $3 AND user_id = $4
              ORDER BY date DESC, id DESC
              LIMIT 1;
            `,
            [prev.date, prev.description, previousCategoryName, prevUserId]
        )
      : { rows: [] as Array<{ id: number }> };
      const balanceSheetRowId = matchingBalanceSheetRow.rows[0]?.id || null;
      const incomingVal = type === 'transfer' ? newAmount : 0;
      const outgoingVal = type === 'expense' ? newAmount : 0;
      if (nextShouldSync) {
        if (balanceSheetRowId) {
          await db.query(
           `
              UPDATE balance_sheet_entries
              SET user_id = $1, month = $2, date = $3, expense_type = $4, expenses_nature = $5, incoming = $6, outgoing = $7
              WHERE id = $8;
            `,
            [prevUserId, monthName, date, nextCategoryName, description, incomingVal, outgoingVal, balanceSheetRowId]
          );
        } else {
          await db.query(
            `
              INSERT INTO balance_sheet_entries (user_id, month, date, expense_type, expenses_nature, incoming, outgoing, balance)
              VALUES ($1, $2, $3, $4, $5, $6, $7, 0);
            `,
            [prevUserId, monthName, date, nextCategoryName, description, incomingVal, outgoingVal]
          );
        }
      } else if (balanceSheetRowId) {
        await db.query(`DELETE FROM balance_sheet_entries WHERE id = $1;`, [balanceSheetRowId]);
      }
      await recalculateBalanceSheet();
    }
    await db.query('COMMIT');
    return NextResponse.json({ success: true, data: updated.rows[0] }, { status: 200 });
  } catch (error: unknown) {
    await db.query('ROLLBACK');
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}