import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { db } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from './ApartmentProvider';
import { errMsg } from '../lib/format';
import { clearInvite, pendingInvite } from '../lib/invite';
import FormerDebts from '../tenant/FormerDebts';

export default function ApartmentSetup({ embedded = false }: { embedded?: boolean }) {
  const { profile, signOut, refreshProfile } = useAuth();
  const { reload, select } = useApartment();
  const nav = useNavigate();
  const isLandlord = profile?.role === 'landlord';
  const isSeeker = profile?.role === 'seeker';
  const [mode, setMode] = useState<'join' | 'create'>(isLandlord && !pendingInvite() ? 'create' : 'join');
  const [address, setAddress] = useState('');
  const [rent, setRent] = useState('');
  const [code, setCode] = useState(pendingInvite);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    // מי שחיפש/ה ומצא/ה דירה הופך/ת לשוכר/ת. אם ההצטרפות נכשלת, חוזרים לתפקיד הקודם
    const setRole = (role: string) => db.from('profiles').update({ role }).eq('id', profile!.id);
    if (isSeeker) await setRole('tenant');
    const res =
      mode === 'create'
        ? await db.rpc('create_apartment', { p_address: address, p_rent: Number(rent) || 0 })
        : await db.rpc('join_apartment', { p_code: code });
    if (res.error) {
      setError(errMsg(res.error));
      if (isSeeker) await setRole('seeker');
    } else {
      clearInvite();
      if (isSeeker) await refreshProfile();
      select(res.data as string);
      await reload();
      nav('/');
    }
    setBusy(false);
  }

  return (
    <div className={embedded ? '' : 'min-h-screen p-4 max-w-md mx-auto flex flex-col justify-center'}>
      <h1 className="h1 mb-1">{embedded ? 'הוספת דירה' : 'בואו נתחיל'}</h1>
      <p className="text-slate-500 mb-4">
        {isLandlord ? 'צור/י דירה חדשה ושלח/י לשוכרים את קוד ההזמנה, או הצטרף/י לדירה שהשוכרים כבר פתחו.'
                    : 'הצטרף/י לדירה עם קוד הזמנה משותף/ה, או פתח/י דירה חדשה.'}
      </p>
      <div className="flex gap-2 mb-4">
        <button className={mode === 'join' ? 'btn-primary flex-1' : 'btn-ghost flex-1'} onClick={() => setMode('join')}>הצטרפות עם קוד</button>
        <button className={mode === 'create' ? 'btn-primary flex-1' : 'btn-ghost flex-1'} onClick={() => setMode('create')}>דירה חדשה</button>
      </div>
      <form onSubmit={submit} className="card space-y-3">
        {mode === 'create' ? (
          <>
            <div>
              <label className="label">כתובת הדירה</label>
              <input className="input" required value={address} onChange={(e) => setAddress(e.target.value)} placeholder="רחוב הרצל 10, תל אביב" />
            </div>
            <div>
              <label className="label">שכר דירה חודשי (₪)</label>
              <input className="input" type="number" min="0" value={rent} onChange={(e) => setRent(e.target.value)} />
            </div>
          </>
        ) : (
          <div>
            <label className="label">קוד הזמנה (6 תווים)</label>
            <input className="input tracking-widest text-center uppercase" dir="ltr" required maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
        )}
        {mode === 'join' && !isLandlord && <p className="text-xs text-slate-500">משלמים רק על הוצאות מרגע הכניסה. אם יש חשבון פתוח בין השותפים, הוא נסגר ביניהם קודם.</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{mode === 'create' ? 'יצירת דירה' : 'הצטרפות'}</button>
      </form>
      {!embedded && !isLandlord && <div className="mt-4"><FormerDebts /></div>}
      {!embedded && <Link to={isSeeker ? '/' : '/search'} className="card block text-center mt-4">🔎 {isLandlord ? 'לוח הדירות' : isSeeker ? 'חזרה לחיפוש' : 'עדיין אין דירה? חיפוש דירה'}</Link>}
      {!embedded && <button className="text-sm text-slate-400 mt-8" onClick={signOut}>התנתקות</button>}
    </div>
  );
}
