import { useState } from 'react';
import { db } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { enablePush } from '../lib/push';

const TYPES: { key: string; label: string; desc: string }[] = [
  { key: 'messages', label: 'הודעות חדשות', desc: 'התראה מיידית על הודעה נכנסת בצ׳אט ותשובות על מודעות' },
  { key: 'expense', label: 'הוצאה חדשה', desc: 'כששותף רושם הוצאה בקבוצה' },
  { key: 'tasks', label: 'תזכורת משימות', desc: 'בוקר, ושוב בערב אם המשימה לא בוצעה' },
  { key: 'monthly_summary', label: 'סיכום כספי חודשי', desc: 'מאזן הקיזוזים בסוף החודש' },
  { key: 'issues', label: 'עדכוני תקלות', desc: 'דיווח חדש ושינוי סטטוס טיפול' },
  { key: 'members', label: 'שותפים ומנוי', desc: 'כששותף נכנס או עוזב, וכשהדירה משודרגת' },
  { key: 'guests', label: 'אורחים', desc: 'כששותף רושם אורח או אורחת' },
  { key: 'quiet', label: 'מצב שקט', desc: 'כששותף מבקש שקט, עם הסיבה ושעת הסיום' },
  { key: 'reminders', label: 'תזכורות אוטומטיות (פרימיום)', desc: 'חובות, שכירות, חשבונות ואירועים ביומן' },
  { key: 'apartment_match', label: 'התאמת דירה', desc: 'כשמתפרסמת דירה שעונה על העדפות החיפוש שלך' },
];
/** למחפשי דירה אין דירה, ולכן רק אלה רלוונטיות */
const SEEKER = ['messages', 'apartment_match'];

export default function NotificationSettings() {
  const { profile, refreshProfile } = useAuth();
  const [msg, setMsg] = useState('');

  async function toggle(key: string) {
    const prefs = { ...profile!.notification_prefs, [key]: !(profile!.notification_prefs[key] ?? true) };
    await db.from('profiles').update({ notification_prefs: prefs }).eq('id', profile!.id);
    refreshProfile();
  }

  return (
    <div className="card space-y-3">
      <div className="flex justify-between items-center gap-2">
        <span className="font-semibold">התראות</span>
        <button className="text-sm text-brand-600" onClick={async () => setMsg(await enablePush(profile!.id))}>הפעלת התראות במכשיר</button>
      </div>
      {msg && <p role="status" className="text-sm text-brand-700 bg-brand-50 rounded-xl p-2">{msg}</p>}
      {TYPES.filter((n) => profile!.role !== 'seeker' || SEEKER.includes(n.key)).map((n) => {
        const on = profile!.notification_prefs[n.key] ?? true;
        return (
          <label key={n.key} className="flex items-center justify-between gap-3 cursor-pointer">
            <span>
              <span className="block">{n.label}</span>
              <span className="block text-xs text-slate-400">{n.desc}</span>
            </span>
            <button type="button" onClick={() => toggle(n.key)}
              className={`w-11 h-6 rounded-full relative transition shrink-0 ${on ? 'bg-brand-500' : 'bg-slate-300'}`} aria-pressed={on}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'right-0.5' : 'right-[1.375rem]'}`} />
            </button>
          </label>
        );
      })}
    </div>
  );
}
