/**
 * מד הדירה: כל משימה שבוצעה שווה 10 נקודות. הדירה עולה רמה כשנאספו הנקודות של השלב
 * וגם כל מי שגר בדירה באותו זמן השלים בו משימה אחת לפחות. מחושב מתוך המשימות בכל טעינה.
 */
export const METER_PTS = 10;
export const METER_LEVELS = [
  { name: 'דירה ריקה', label: '' },
  { name: 'מתחילים להתבסס', label: 'עציץ ירוק' },
  { name: 'פינה מוארת', label: 'מנורה עומדת' },
  { name: 'סלון מזמין', label: 'ספה' },
  { name: 'בית עם אופי', label: 'תמונה ושטיח' },
  { name: 'ערב סרט', label: 'טלוויזיה' },
  { name: 'אווירה חמימה', label: 'שרשרת אורות' },
  { name: 'דירת החלומות', label: 'חתול דירה ולילה מכוכב' },
];

export interface MeterMember { user_id: string; joined_at: string }
export interface DoneTask { assigned_to: string | null; done_at: string }

export interface Meter {
  level: number;
  max: boolean;
  pts: number;
  need: number;
  pct: number;
  /** מי כבר תרם בשלב הנוכחי */
  contributed: string[];
  missing: string[];
}

const need = (people: number, level: number) => people * METER_PTS + METER_PTS * (level - 1);

export function computeMeter(members: MeterMember[], done: DoneTask[]): Meter {
  const time = (s: string) => new Date(s).getTime();
  const top = METER_LEVELS.length;
  let level = 1, pts = 0, by = new Set<string>();
  for (const t of [...done].sort((a, b) => time(a.done_at) - time(b.done_at))) {
    pts += METER_PTS;
    if (t.assigned_to) by.add(t.assigned_to);
    // שותף שהצטרף מאוחר יותר לא מבטל רמות שכבר הושגו
    const present = members.filter((m) => time(m.joined_at) <= time(t.done_at));
    if (level < top && present.length && pts >= need(present.length, level) && present.every((m) => by.has(m.user_id))) {
      pts -= need(present.length, level);
      level++;
      by = new Set();
    }
  }
  const max = level >= top;
  const target = max ? 0 : need(members.length, level);
  return {
    level, max, pts, need: target,
    pct: max ? 100 : target ? Math.min(100, (pts / target) * 100) : 0,
    contributed: members.filter((m) => by.has(m.user_id)).map((m) => m.user_id),
    missing: max ? [] : members.filter((m) => !by.has(m.user_id)).map((m) => m.user_id),
  };
}
