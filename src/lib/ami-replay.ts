import { cents, decimal } from './budget-rules';

export type AmiMovement = { id: number; kind: string; change: string };
// Input is ordered by effective date and event ID. Each settlement zeros Ami.
export function replayAmi(movements: AmiMovement[]) {
  let balance = BigInt(0);
  const settlements: { id: number; amount: string; amiChange: string; fatherChange: string }[] = [];
  for (const movement of movements) {
    if (movement.kind === 'ami_settlement') {
      settlements.push({ id: movement.id, amount: decimal(balance), amiChange: decimal(-balance), fatherChange: decimal(balance) });
      balance = BigInt(0);
    } else {
      balance += cents(movement.change);
    }
  }
  return settlements;
}
