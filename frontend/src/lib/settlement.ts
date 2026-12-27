// אלגוריתם קיזוז — זהה ללוגיקה ב-close_period() במסד הנתונים.
// כל הסכומים מחושבים באגורות (מספרים שלמים) כדי להימנע משגיאות עיגול.

export interface Transfer {
  from: string;
  to: string;
  amount: number; // ₪
}

export interface BalanceRow {
  userId: string;
  paid: number;    // ₪ ששילם בתקופה
  share: number;   // ₪ החלק היחסי שלו
  balance: number; // ₪ חיובי = מגיע לו, שלילי = חייב
}

const toAgorot = (n: number) => Math.round(n * 100);
const toShekel = (a: number) => a / 100;

export function computeBalances(
  memberIds: string[],
  expenses: { created_by: string; amount: number }[],
): BalanceRow[] {
  if (memberIds.length === 0) return [];
  const paid = new Map<string, number>(memberIds.map((id) => [id, 0]));
  for (const e of expenses) {
    if (paid.has(e.created_by)) paid.set(e.created_by, paid.get(e.created_by)! + toAgorot(Number(e.amount)));
  }
  const total = [...paid.values()].reduce((a, b) => a + b, 0);
  const share = Math.round(total / memberIds.length);
  return memberIds.map((id) => {
    const p = paid.get(id)!;
    return { userId: id, paid: toShekel(p), share: toShekel(share), balance: toShekel(p - share) };
  });
}

/** מחזיר רשימת העברות מינימלית (חמדנית): החייב הגדול משלם לנושה הגדול */
export function computeTransfers(balances: BalanceRow[]): Transfer[] {
  const bal = balances.map((b) => ({ id: b.userId, a: toAgorot(b.balance) }));
  const out: Transfer[] = [];
  // סף של אגורה אחת — שאריות עיגול לא מייצרות העברה
  for (let guard = 0; guard < 1000; guard++) {
    const debtor = bal.filter((b) => b.a < -1).sort((x, y) => x.a - y.a)[0];
    const creditor = bal.filter((b) => b.a > 1).sort((x, y) => y.a - x.a)[0];
    if (!debtor || !creditor) break;
    const amt = Math.min(-debtor.a, creditor.a);
    out.push({ from: debtor.id, to: creditor.id, amount: toShekel(amt) });
    debtor.a += amt;
    creditor.a -= amt;
  }
  return out;
}
