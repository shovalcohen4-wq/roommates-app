// זיהוי כוונת הוצאה בצ'אט הפנימי (גיבוי מקומי כשאין חיבור לסוכן ה-AI).
// דוגמאות: "קניתי חומרי ניקוי ב-45 ש״ח", "שילמתי 120₪ על חשמל", "סופר 230"

export interface ExpenseProposal {
  amount: number;
  category: string;
  description: string;
}

export const CATEGORIES = ['קניות', 'חומרי ניקוי', 'ציוד לבית', 'חשבונות', 'אוכל', 'תיקונים', 'כללי'] as const;

const CATEGORY_HINTS: [RegExp, string][] = [
  [/ניקוי|סבון|אקונומיקה|נייר טואלט|שקיות זבל/, 'חומרי ניקוי'],
  [/סופר|שופרסל|רמי לוי|ויקטורי|קניות|מכולת/, 'קניות'],
  [/חשמל|מים|ארנונה|גז|אינטרנט|ועד/, 'חשבונות'],
  [/פיצה|אוכל|משלוח|וולט|תן ביס/, 'אוכל'],
  [/תיקון|אינסטלטור|חשמלאי|נורה/, 'תיקונים'],
  [/ציוד|כלים|מגבות|כרית|מטבח/, 'ציוד לבית'],
];

const INTENT = /(קניתי|שילמתי|הוצאתי|עלה לי|עלו לי|הזמנתי|סופר|₪|ש"ח|ש״ח|שח|שקל)/;
const AMOUNT = /(\d+(?:[.,]\d{1,2})?)\s*(?:₪|ש"ח|ש״ח|שח|שקל(?:ים)?)?/;

export function detectExpenseIntent(text: string): ExpenseProposal | null {
  const t = text.trim();
  if (!INTENT.test(t)) return null;
  const m = t.match(AMOUNT);
  if (!m) return null;
  const amount = Number(m[1].replace(',', '.'));
  if (!amount || amount <= 0 || amount > 100000) return null;

  const category = CATEGORY_HINTS.find(([re]) => re.test(t))?.[1] ?? 'כללי';
  const description = t
    .replace(m[0], '')
    .replace(/(קניתי|שילמתי|הוצאתי|הזמנתי|עלה לי|עלו לי)/g, '')
    .replace(/\s(ב|על|ב-)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(על|ב-?)\s*/, '')
    .replace(/\s(ב-?|על)$/, '');
  return { amount, category, description: description || category };
}
