import { useEffect, useState, type CSSProperties } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { db } from '../lib/api';
import { subscribe } from '../lib/live';
import { pushActive } from '../lib/push';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import type { Notification } from '../lib/types';
import { clock, isNow, quietRange } from '../lib/house';
import { useQuiet } from '../tenant/useHouse';

const TENANT_NAV = [
  { to: '/', label: 'בית', icon: '🏠' },
  { to: '/expenses', label: 'הוצאות', icon: '💸' },
  { to: '/tasks', label: 'משימות', icon: '✅' },
  { to: '/search', label: 'חיפוש', icon: '🔎' },
  { to: '/chat', label: 'צ׳אט', icon: '💬' },
  { to: '/more', label: 'עוד', icon: '☰' },
];

const LANDLORD_NAV = [
  { to: '/', label: 'בית', icon: '🏠' },
  { to: '/rent', label: 'שכירות', icon: '💰' },
  { to: '/issues', label: 'תקלות', icon: '🛠️' },
  { to: '/chat', label: 'צ׳אט', icon: '💬' },
  { to: '/more', label: 'עוד', icon: '☰' },
];

const SEEKER_NAV = [
  { to: '/', label: 'חיפוש', icon: '🔎' },
  { to: '/notifications', label: 'התראות', icon: '🔔' },
  { to: '/more', label: 'עוד', icon: '☰' },
];

export default function Layout() {
  const { profile } = useAuth();
  const { apartment, nameOf } = useApartment();
  const { quiet, now } = useQuiet(profile?.role === 'tenant' && apartment ? apartment.id : null);
  const active = quiet.filter((q) => isNow(quietRange(q), now));
  const [unread, setUnread] = useState(0);
  const nav = profile?.role === 'landlord' ? LANDLORD_NAV : profile?.role === 'seeker' ? SEEKER_NAV : TENANT_NAV;

  useEffect(() => {
    if (!profile) return;
    const load = () =>
      db.from('notifications').select('id', { count: 'exact', head: true })
        .eq('user_id', profile.id).is('read_at', null)
        .then(({ count }) => setUnread(count ?? 0));
    load();
    // התראות בזמן אמת + התראת מערכת בדפדפן (אם המשתמש אישר)
    let last = '';
    const off = subscribe('notifications', null, async () => {
      load();
      if (!('Notification' in window) || window.Notification.permission !== 'granted' || !document.hidden) return;
      if (await pushActive()) return; // ה-service worker כבר מציג אותה
      const { data } = await db.from('notifications').select('*').eq('user_id', profile.id)
        .is('read_at', null).order('created_at', { ascending: false }).limit(1);
      const n = (data ?? [])[0] as Notification | undefined;
      if (n && n.id !== last) {
        last = n.id;
        new window.Notification(n.title, { body: n.body, dir: 'rtl', lang: 'he' });
      }
    });
    return off;
  }, [profile]);

  return (
    <div className="min-h-screen pb-20 max-w-2xl mx-auto" style={{ '--quiet': `${active.length * 4.25}rem` } as CSSProperties}>
      <header className="sticky top-0 z-10 bg-slate-50/90 backdrop-blur px-4 py-3 flex items-center justify-between">
        <div>
          <div className="text-xs text-slate-400">{profile?.role === 'landlord' ? 'משכיר/ה' : profile?.role === 'seeker' ? 'מחפש/ת דירה' : 'הדירה שלי'}</div>
          <div className="font-semibold">{profile?.role === 'seeker' ? profile.full_name : apartment?.address}</div>
        </div>
        <Link to="/notifications" className="relative text-2xl" aria-label="התראות">
          🔔
          {unread > 0 && (
            <span className="absolute -top-1 -left-2 bg-red-500 text-white text-[10px] rounded-full min-w-[18px] h-[18px] grid place-items-center px-1">
              {unread}
            </span>
          )}
        </Link>
      </header>
      <main className="px-4 space-y-4">
        {/* גובה קבוע, כדי שמסך הצ'אט ידע כמה מקום נשאר לו */}
        {active.map((q) => (
          <Link key={q.id} to="/quiet" className="h-[3.25rem] flex flex-col justify-center rounded-xl bg-amber-100 text-amber-800 px-3 text-sm leading-tight">
            <span className="font-semibold truncate">🤫 {q.user_id === profile!.id ? 'ביקשת שקט' : nameOf(q.user_id)} עד {clock(q.ends_at)}: {q.reason}</span>
            <span className="text-xs truncate">{q.user_id === profile!.id ? 'השותפים קיבלו הודעה. לסיום מוקדם לוחצים כאן' : 'לא להרעיש ולא להזמין אורחים'}</span>
          </Link>
        ))}
        <Outlet />
      </main>
      <nav className="fixed bottom-0 inset-x-0 bg-white border-t border-slate-100">
        <div className="max-w-2xl mx-auto grid grid-flow-col auto-cols-fr">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'}
              className={({ isActive }) => `flex flex-col items-center py-2 text-xs ${isActive ? 'text-brand-600 font-semibold' : 'text-slate-500'}`}>
              <span className="text-xl">{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
