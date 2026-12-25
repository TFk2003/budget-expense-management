import { NextResponse } from 'next/server';
import { budgetViewerId, withBudgetReadSnapshot, withBudgetTransaction, ensureFamilyShares } from '@/lib/budget-store';
import { isLedgerMonth } from '@/lib/father-ledger';
import { buildFamilyDashboard, type SharedOwner, type SharedEntry } from '@/lib/family-dashboard';

export async function GET(request: Request) {
  try {
    const viewer = await budgetViewerId(request);
    if (!viewer) return NextResponse.json({ success: false, error: 'A viewer account is required.' }, { status: 403 });
    const month = new URL(request.url).searchParams.get('month');
    if (!isLedgerMonth(month)) return NextResponse.json({ success: false, error: 'Choose a valid month.' }, { status: 400 });
    const data = await withBudgetReadSnapshot(async client => {
      const exists = await client.query("SELECT to_regclass('user_shares') IS NOT NULL AS present");
      const ownerRows = exists.rows[0].present
        ? await client.query("SELECT u.id, u.name, s.status FROM users u LEFT JOIN user_shares s ON s.user_id = u.id AND s.viewer_user_id = $1 WHERE u.role = 'editor' ORDER BY u.name", [viewer])
        : await client.query("SELECT id, name, NULL::text AS status FROM users WHERE role = 'editor' ORDER BY name");
      const owners: SharedOwner[] = ownerRows.rows.map(r => ({ id: r.id, name: r.name, status: r.status }));
      const approved = owners.filter(o => o.status === 'approved').map(o => o.id);
      let entries: SharedEntry[] = [];
      if (approved.length) {
        const result = await client.query(
          'SELECT v.id, a.owner_user_id, to_char(v.effective_date, \'YYYY-MM-DD\') AS date, v.kind, ' +
          "CASE WHEN v.kind = 'father_expense' THEN v.description WHEN v.kind = 'father_received' THEN 'Received from Father' " +
          "WHEN v.kind = 'ami_settlement' THEN 'Month-end adjustment' ELSE 'Opening balance' END AS description, " +
          "e.change_amount::text AS change, CASE WHEN v.kind = 'father_expense' THEN c.name ELSE NULL END AS category " +
          'FROM budget_accounts a JOIN budget_account_entries e ON e.account_id = a.id ' +
          'JOIN budget_events v ON v.id = e.event_id AND v.owner_user_id = a.owner_user_id ' +
          "LEFT JOIN categories c ON c.id = v.category_id WHERE a.owner_user_id = ANY($1::int[]) AND a.kind = 'father' " +
          "AND v.kind IN ('opening_balance','father_expense','father_received','ami_settlement') " +
          "AND v.effective_date < ($2::date + interval '1 month') ORDER BY v.effective_date, v.id",
          [approved, month + '-01']);
        entries = result.rows.map(r => ({ id: r.id, ownerId: r.owner_user_id, date: r.date,
          kind: r.kind, description: r.description, change: r.change, category: r.category }));
      }
      return { relationships: owners, dashboard: buildFamilyDashboard(month, owners, entries) };
    });
    return NextResponse.json({ success: true, viewerId: viewer, month, ...data });
  } catch {
    return NextResponse.json({ success: false, error: 'Could not load the family dashboard. Check the earlier migrations.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await budgetViewerId(request);
    if (!viewer) return NextResponse.json({ success: false, error: 'A viewer account is required.' }, { status: 403 });
    const body = await request.json();
    if (!Number.isSafeInteger(body.ownerId) || body.ownerId <= 0)
      return NextResponse.json({ success: false, error: 'Choose a valid account.' }, { status: 400 });
    const created = await withBudgetTransaction(viewer, async client => {
      const owner = await client.query("SELECT id FROM users WHERE id = $1 AND role = 'editor'", [body.ownerId]);
      if (!owner.rows.length) throw new Error('Account not found.');
      await ensureFamilyShares(client);
      const result = await client.query(
        "INSERT INTO user_shares (user_id, viewer_user_id, status, requested_by) VALUES ($1,$2,'requested',$2) " +
        "ON CONFLICT (user_id, viewer_user_id) DO UPDATE SET status = 'requested', requested_by = EXCLUDED.requested_by " +
        "WHERE user_shares.status = 'rejected' RETURNING id", [body.ownerId, viewer]);
      return result.rows.length > 0;
    });
    return NextResponse.json({ success: true, created });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Could not request access.' }, { status: 400 });
  }
}
