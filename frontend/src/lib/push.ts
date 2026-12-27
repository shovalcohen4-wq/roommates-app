import { request } from './api';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function current(): Promise<PushSubscription | null> {
  if (!supported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}
export const pushActive = async () => Boolean(await current().catch(() => null));

/** מי הפעיל/ה התראות במכשיר הזה */
const OWNER = 'push-user';

const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** מפעיל התראות במכשיר הזה. מחזיר הודעה למשתמש */
export async function enablePush(userId: string): Promise<string> {
  if (!('Notification' in window)) {
    return /iPhone|iPad/.test(navigator.userAgent)
      ? 'באייפון צריך קודם להוסיף את האפליקציה למסך הבית (שיתוף ← הוספה למסך הבית), ולהפעיל התראות משם'
      : 'הדפדפן אינו תומך בהתראות';
  }
  if (await window.Notification.requestPermission() !== 'granted') return 'ההרשאה נדחתה. אפשר לשנות אותה בהגדרות הדפדפן';
  const { data } = await request<{ key: string | null }>('/api/push/key');
  if (!data?.key || !supported()) return 'ההתראות הופעלו כל עוד האפליקציה פתוחה ברקע';
  try {
    await navigator.serviceWorker.register('/sw.js');
    const reg = await navigator.serviceWorker.ready;
    const applicationServerKey = bytes(data.key);
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
      // מנוי ישן עם מפתח אחר: מחליפים אותו
      .catch(async () => { await (await reg.pushManager.getSubscription())?.unsubscribe(); return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }); });
    const r = await request('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub.toJSON()) });
    if (r.error) { await sub.unsubscribe(); return r.error.message; }
    try { localStorage.setItem(OWNER, userId); } catch { /* ignore */ }
    return 'ההתראות הופעלו במכשיר הזה, גם כשהאפליקציה סגורה';
  } catch { return 'לא הצלחנו להפעיל התראות במכשיר הזה'; }
}

/** כשההתחברות פגה: מבטלים את המנוי בדפדפן (בלי שרת), כדי שמי שישתמש במכשיר לא יקבל התראות של החשבון הקודם */
export const dropLocalPush = async () => { await (await current())?.unsubscribe(); };

/** אחרי התחברות: מחדש למי שכבר הפעיל/ה התראות במכשיר, ומבטל מנוי שנשאר ממשתמש אחר */
export async function syncPush(userId: string) {
  let owner: string | null = null;
  try { owner = localStorage.getItem(OWNER); } catch { /* ignore */ }
  const active = await pushActive();
  if (owner !== userId) { if (active) await dropLocalPush(); }
  else if (!active && supported() && window.Notification.permission === 'granted') await enablePush(userId);
}

/** בהתנתקות: שהמכשיר לא ימשיך לקבל התראות של החשבון */
export async function disablePush() {
  const sub = await current().catch(() => null);
  if (!sub) return;
  await request('/api/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) });
  await sub.unsubscribe().catch(() => {});
}
