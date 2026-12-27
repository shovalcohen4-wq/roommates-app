import { date, ils } from './format';
import type { Listing } from './types';

/** תשובה מתוך המודעה בלבד. null = המידע לא פורסם, ואפשר להעביר את השאלה למפרסם */
export function answerFromListing(l: Listing, question: string): string | null {
  const q = question.trim();
  // נושאים שהסוכן לא עונה עליהם גם אם נראה שיש רמז במודעה
  if (/כתובת|מספר בית|חוזה|ערבות|ערבויות|ביטחונות|הנחה|להוריד|להתמקח|גמיש(ים|ות)? במחיר/.test(q)) return null;
  if (/טלפון|ליצור קשר|להתקשר/.test(q)) return l.contact_phone ? `אפשר להתקשר ל${l.contact_name || 'מפרסם'}: ${l.contact_phone}` : null;
  if (/חיות|חיית|כלב|חתול/.test(q)) return l.pets ? 'כן, מותר להכניס חיות מחמד.' : 'לפי המודעה אין אפשרות לחיות מחמד.';
  if (/עישון|לעשן|מעשנ/.test(q)) return l.smoking ? 'מותר לעשן בדירה.' : 'הדירה מיועדת ללא מעשנים.';
  if (/חני?יה|לחנות|רכב(?!ת)/.test(q)) return l.parking ? 'כן, יש חניה.' : 'לפי המודעה אין חניה.';
  for (const [asked, words] of TOPICS) if (asked.test(q)) return fromDescription(l, words);
  if (/כמה חדרים|מספר חדרים|מספר החדרים/.test(q)) return `בדירה ${l.rooms} חדרים.`;
  if (/מתי|כניסה|תאריך|פנוי/.test(q)) return l.entry_date ? `תאריך הכניסה: ${date(l.entry_date)}.` : 'הכניסה גמישה. את התאריך סוגרים מול המפרסם.';
  if (/איפה|באיזו עיר|באיזה עיר|מיקום/.test(q)) return `הדירה ב${l.city}.`;
  if (/מחיר|עולה|עלות|שכירות|שכר דירה|כמה כסף/.test(q)) return `המחיר במודעה הוא ${ils(l.price)} לחודש.`;
  return null;
}

/** נושאים שאין להם שדה משלהם: מחפשים משפט מתאים בתיאור שהמפרסם כתב */
const TOPICS: [asked: RegExp, words: RegExp][] = [
  [/ריהוט|מרוהט|רהיט|מיטה|ארון/, /ריהוט|מרוהט|רהיט|מיטה|ארון/],
  [/קומה|מעלית/, /קומה|מעלית/],
  [/ארנונה|ועד|חשבונות|חשמל|מים|אינטרנט/, /ארנונה|ועד|חשבונות|חשמל|מים|אינטרנט/],
  [/שותפ|מי גר|אווירה/, /שותפ|אווירה/],
  [/מרפסת|גינה/, /מרפסת|גינה/],
  [/מיזוג|מזגן/, /מיזוג|מזגן|ממוזג/],
  [/משופצ|שיפוץ/, /משופצ|שיפוץ/],
  [/רכבת|אוטובוס|תחבורה|אוניברסיטה/, /רכבת|אוטובוס|תחבורה|אוניברסיטה|טכניון/],
];

function fromDescription(l: Listing, words: RegExp): string | null {
  const hits = l.description.split(/[.!?\n]+/).map((s) => s.trim()).filter((s) => words.test(s));
  return hits.length ? `במודעה כתוב: "${hits.join('. ')}".` : null;
}

export const SUGGESTED = ['כמה זה עולה?', 'מתי אפשר להיכנס?', 'מותר חיות מחמד?', 'יש חניה?', 'הדירה מרוהטת?'];
