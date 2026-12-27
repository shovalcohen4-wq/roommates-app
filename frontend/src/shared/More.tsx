import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db, uploadFile, openFile } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { errMsg, ils } from '../lib/format';
import { inviteLink } from '../lib/invite';
import { isPremium } from '../lib/premium';
import LeaveModal from '../tenant/LeaveModal';

const NOTIF_TYPES: { key: string; label: string; desc: string }[] = [
  { key: 'messages', label: 'הודעות חדשות', desc: 'התראה מיידית על הודעה נכנסת בצ׳אט' },
  { key: 'expense', label: 'הוצאה חדשה', desc: 'כששותף רושם הוצאה בקבוצה' },
  { key: 'tasks', label: 'תזכורת משימות', desc: 'בוקר, ושוב בערב אם המשימה לא בוצעה' },
  { key: 'monthly_summary', label: 'סיכום כספי חודשי', desc: 'מאזן הקיזוזים בסוף החודש' },
  { key: 'issues', label: 'עדכוני תקלות', desc: 'דיווח חדש ושינוי סטטוס טיפול' },
  { key: 'members', label: 'שותפים ומנוי', desc: 'כששותף נכנס או עוזב, וכשהדירה משודרגת' },
  { key: 'reminders', label: 'תזכורות אוטומטיות (פרימיום)', desc: 'חובות, שכירות, חשבונות ואירועים ביומן' },
  { key: 'apartment_match', label: 'התאמת דירה', desc: 'כשנמצאת דירה שעונה על קריטריוני החיפוש' },
];

export default function More() {
  const { profile, refreshProfile, signOut } = useAuth();
  const { apartment, apartments, select, members, landlord, reload } = useApartment();
  const isLandlord = profile!.role === 'landlord';
  const [rent, setRent] = useState(String(apartment!.rent_amount));
  const [msg, setMsg] = useState('');
  const [leaving, setLeaving] = useState(false);

  async function uploadContract(file: File) {
    try {
      const path = await uploadFile(apartment!.id, 'contract', file);
      const { error } = await db.from('apartments').update({ contract_path: path }).eq('id', apartment!.id);
      if (error) throw error;
      await reload();
      setMsg('החוזה הועלה');
    } catch (e) { setMsg(errMsg(e)); }
  }

  async function saveRent() {
    const { error } = await db.from('apartments').update({ rent_amount: Number(rent) }).eq('id', apartment!.id);
    setMsg(error ? errMsg(error) : 'נשמר');
    reload();
  }

  async function togglePref(key: string) {
    const prefs = { ...profile!.notification_prefs, [key]: !(profile!.notification_prefs[key] ?? true) };
    await db.from('profiles').update({ notification_prefs: prefs }).eq('id', profile!.id);
    refreshProfile();
  }

  async function enableBrowserNotifications() {
    if (!('Notification' in window)) return setMsg('הדפדפן אינו תומך בהתראות');
    const p = await window.Notification.requestPermission();
    setMsg(p === 'granted' ? 'התראות דפדפן הופעלו' : 'ההרשאה נדחתה');
  }

  async function invite() {
    const url = inviteLink(apartment!.invite_code);
    const text = `הוזמנת לדירה ${apartment!.address}. קוד ההזמנה: ${apartment!.invite_code}`;
    if (navigator.share) return void navigator.share({ title: 'הזמנה לדירה', text, url }).catch(() => {});
    await navigator.clipboard?.writeText(`${text}\n${url}`);
    setMsg('ההזמנה הועתקה');
  }

  return (
    <>
      <h1 className="h1">הגדרות ופרטי הדירה</h1>
      {msg && <p className="text-sm text-brand-700 bg-brand-50 rounded-xl p-2">{msg}</p>}

      {isLandlord && apartments.length > 0 && (
        <div className="card space-y-2">
          <div className="font-semibold">הדירות שלי</div>
          <select className="input" value={apartment!.id} onChange={(e) => select(e.target.value)}>
            {apartments.map((a) => <option key={a.id} value={a.id}>{a.address}</option>)}
          </select>
          <Link to="/add-apartment" className="btn-ghost w-full">+ הוספת דירה</Link>
        </div>
      )}

      <div className="card space-y-3">
        <div className="font-semibold">{apartment!.address}</div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-slate-500">קוד הזמנה לדירה</span>
          <button className="font-mono text-lg tracking-widest bg-slate-100 rounded-lg px-3 py-1"
            onClick={() => navigator.clipboard?.writeText(apartment!.invite_code).then(() => setMsg('הקוד הועתק'))}>
            {apartment!.invite_code}
          </button>
        </div>
        <button className="btn-primary w-full" onClick={invite}>👋 הזמנת {isLandlord ? 'שוכר/ת' : 'שותף/ה חדש/ה'}</button>
        <div className="text-sm">
          <div className="text-slate-500 mb-1">שוכרים</div>
          {members.map((m) => <div key={m.id}>{m.full_name} {m.phone && <span className="text-slate-400" dir="ltr">· {m.phone}</span>}</div>)}
        </div>
        <div className="text-sm">
          <span className="text-slate-500">משכיר/ה: </span>{landlord ? landlord.full_name : 'טרם הצטרף — שתפו את קוד ההזמנה'}
        </div>
        {isLandlord ? (
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="label">שכר דירה חודשי (₪)</label>
              <input className="input" type="number" value={rent} onChange={(e) => setRent(e.target.value)} />
            </div>
            <button className="btn-ghost" onClick={saveRent}>שמירה</button>
          </div>
        ) : (
          <div className="text-sm"><span className="text-slate-500">שכר דירה: </span>{ils(apartment!.rent_amount)}{members.length > 1 && ` · ${ils(apartment!.rent_amount / members.length)} לשותף/ה`}</div>
        )}
      </div>

      <div className="card space-y-2">
        <div className="font-semibold">חוזה שכירות</div>
        {apartment!.contract_path ? (
          <button className="btn-ghost w-full" onClick={() => openFile(apartment!.contract_path!)}>📄 צפייה בחוזה</button>
        ) : <p className="text-sm text-slate-400">טרם הועלה חוזה</p>}
        <label className="btn-ghost w-full cursor-pointer">
          {apartment!.contract_path ? 'החלפת קובץ' : 'העלאת חוזה'}
          <input type="file" className="hidden" accept="application/pdf,image/*" onChange={(e) => e.target.files?.[0] && uploadContract(e.target.files[0])} />
        </label>
      </div>

      {!isLandlord && <Link to="/premium" className="card block">⭐ {isPremium(apartment) ? 'פרימיום פעיל' : 'חינם או פרימיום'}</Link>}
      {!isLandlord && <Link to="/calendar" className="card block">📅 יומן הדירה</Link>}
      {!isLandlord && <Link to="/issues" className="card block">🛠️ תקלות ודיווח למשכיר</Link>}
      {!isLandlord && <Link to="/bills" className="card block">🧾 חשבונות ותשלומי שכירות</Link>}

      {isLandlord && <Link to="/search" className="card block">🔎 לוח דירות ופרסום מודעה</Link>}

      <div className="card space-y-3">
        <div className="flex justify-between items-center">
          <span className="font-semibold">התראות</span>
          <button className="text-sm text-brand-600" onClick={enableBrowserNotifications}>הפעלת התראות דפדפן</button>
        </div>
        {NOTIF_TYPES.map((n) => {
          const on = profile!.notification_prefs[n.key] ?? true;
          return (
            <label key={n.key} className="flex items-center justify-between gap-3 cursor-pointer">
              <span>
                <span className="block">{n.label}</span>
                <span className="block text-xs text-slate-400">{n.desc}</span>
              </span>
              <button type="button" onClick={() => togglePref(n.key)}
                className={`w-11 h-6 rounded-full relative transition shrink-0 ${on ? 'bg-brand-500' : 'bg-slate-300'}`} aria-pressed={on}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'right-0.5' : 'right-[1.375rem]'}`} />
              </button>
            </label>
          );
        })}
      </div>

      <div className="flex gap-2">
        {!isLandlord && <button className="btn-danger flex-1" onClick={() => setLeaving(true)}>עזיבת הדירה</button>}
        <button className="btn-ghost flex-1" onClick={signOut}>התנתקות</button>
      </div>
      {leaving && <LeaveModal onClose={() => setLeaving(false)} />}
    </>
  );
}
