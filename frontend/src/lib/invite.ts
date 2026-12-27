// קישור הזמנה: ?join=CODE. הקוד נשמר עד שמסיימים להירשם ולבחור תפקיד
const KEY = 'pending-invite';

export const inviteLink = (code: string, origin = location.origin) => `${origin}/?join=${code}`;

export function captureInvite() {
  const code = new URLSearchParams(location.search).get('join')?.trim().toUpperCase();
  if (!code || !/^[A-Z0-9]{6}$/.test(code)) return;
  try { localStorage.setItem(KEY, code); } catch { /* ימלאו ידנית */ }
  history.replaceState(null, '', location.pathname);
}
export const pendingInvite = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const clearInvite = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
