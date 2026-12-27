// עדכונים בזמן אמת מהשרת (Server-Sent Events דרך fetch, כדי לשלוח את הטוקן בכותרת ולא ב-URL).
// האירוע כולל רק שם טבלה + דירה; הרכיב טוען מחדש את הנתונים דרך ה-API.
import { getToken } from './api';

export interface LiveEvent { t: string; a?: string; c?: string }
type Handler = (e: LiveEvent) => void;

const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');
const handlers = new Set<Handler>();
let ctrl: AbortController | null = null;

async function connect() {
  const token = getToken();
  if (!token || !API || ctrl) return;
  ctrl = new AbortController();
  const mine = ctrl;
  try {
    const res = await fetch(`${API}/api/live`, { headers: { Authorization: `Bearer ${token}` }, signal: mine.signal });
    if (!res.ok || !res.body) throw new Error('live');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const line = chunk.split('\n').find((l) => l.startsWith('data: '));
        if (line) {
          try { const ev = JSON.parse(line.slice(6)); handlers.forEach((h) => h(ev)); } catch { /* ignore */ }
        }
      }
    }
  } catch { /* נסיון חוזר למטה */ }
  if (ctrl === mine) {
    ctrl = null;
    if (handlers.size && !mine.signal.aborted) setTimeout(connect, 3000);
  }
}

/** הרשמה לשינויים בטבלה (ואופציונלית בדירה מסוימת). מחזיר פונקציית ביטול. */
export function subscribe(table: string, apartmentId: string | null, fn: Handler): () => void {
  const h: Handler = (e) => { if (e.t === table && (!apartmentId || e.a === apartmentId)) fn(e); };
  handlers.add(h);
  connect();
  return () => {
    handlers.delete(h);
    if (!handlers.size && ctrl) { ctrl.abort(); ctrl = null; }
  };
}

/** ניתוק (ביציאה מהחשבון) */
export function disconnect() {
  ctrl?.abort();
  ctrl = null;
}
