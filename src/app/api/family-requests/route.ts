import { NextResponse } from 'next/server';
import { budgetEditorId, withBudgetReadSnapshot, withBudgetTransaction, ensureFamilyShares } from '@/lib/budget-store';

export async function GET(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return NextResponse.json({ success: false, error: 'An editor account is required.' }, { status: 403 });
    const requests = await withBudgetReadSnapshot(async client => {
      const exists = await client.query("SELECT to_regclass('user_shares') IS NOT NULL AS present");
      if (!exists.rows[0].present) return [];
      const result = await client.query(
        'SELECT s.viewer_user_id AS id, u.name FROM user_shares s JOIN users u ON u.id = s.viewer_user_id ' +
        "WHERE s.user_id = $1 AND s.status = 'requested' AND u.role = 'viewer' ORDER BY u.name", [owner]);
      return result.rows;
    });
    return NextResponse.json({ success: true, ownerId: owner, requests });
  } catch {
    return NextResponse.json({ success: false, error: 'Could not load family requests.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return NextResponse.json({ success: false, error: 'An editor account is required.' }, { status: 403 });
    const body = await request.json();
    if (!Number.isSafeInteger(body.viewerId) || body.viewerId <= 0 || !['approved', 'rejected'].includes(body.status))
      return NextResponse.json({ success: false, error: 'Invalid request decision.' }, { status: 400 });
    const changed = await withBudgetTransaction(owner, async client => {
      await ensureFamilyShares(client);
      const result = await client.query(
        "UPDATE user_shares SET status = $1 WHERE user_id = $2 AND viewer_user_id = $3 " +
        "AND requested_by = viewer_user_id AND status = 'requested' RETURNING id", [body.status, owner, body.viewerId]);
      return result.rows.length > 0;
    });
    if (!changed) return NextResponse.json({ success: false, error: 'This request was already handled or is no longer available.' }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'Could not update the request.' }, { status: 500 });
  }
}
