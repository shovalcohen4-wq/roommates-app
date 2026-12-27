import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db, uploadFile, openFile } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { errMsg, ils } from '../lib/format';
import { inviteLink } from '../lib/invite';
import { isPremium } from '../lib/premium';
import NotificationSettings from './NotificationSettings';
import LeaveModal from '../tenant/LeaveModal';

export default function More() {
  const { profile, signOut } = useAuth();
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
      {!isLandlord && <Link to="/mediator" className="card block">⚖️ המגשר: יש ויכוח בדירה?</Link>}
      {!isLandlord && <Link to="/calendar" className="card block">📅 יומן הדירה</Link>}
      {!isLandlord && <Link to="/issues" className="card block">🛠️ תקלות ודיווח למשכיר</Link>}
      {!isLandlord && <Link to="/bills" className="card block">🧾 חשבונות ותשלומי שכירות</Link>}

      {!isLandlord && <Link to="/guests" className="card block">🛋️ אורחים בדירה</Link>}
      {!isLandlord && <Link to="/quiet" className="card block">🤫 מצב שקט</Link>}

      {isLandlord && <Link to="/search" className="card block">🔎 לוח דירות ופרסום מודעה</Link>}

      <NotificationSettings />

      <div className="flex gap-2">
        {!isLandlord && <button className="btn-danger flex-1" onClick={() => setLeaving(true)}>עזיבת הדירה</button>}
        <button className="btn-ghost flex-1" onClick={signOut}>התנתקות</button>
      </div>
      {leaving && <LeaveModal onClose={() => setLeaving(false)} />}
    </>
  );
}
