import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { authApi, setToken } from '../lib/api';
import { errMsg } from '../lib/format';
import AuthShell from './AuthShell';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error } = await authApi.forgot(email);
    if (error) setError(errMsg(error)); else setSent(true);
    setBusy(false);
  }

  return (
    <AuthShell title="שכחתי סיסמה">
      {sent ? (
        <p role="status">אם יש חשבון עם הכתובת הזו, שלחנו אליה קישור לבחירת סיסמה חדשה. הקישור תקף ל-30 דקות. לא הגיע? כדאי לבדוק גם בספאם.</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm text-slate-500">נשלח קישור לבחירת סיסמה חדשה למייל שאיתו נרשמת.</p>
          <label className="block"><span className="label">אימייל</span>
            <input className="input" type="email" dir="ltr" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'שולח…' : 'שליחת קישור'}</button>
        </form>
      )}
      <p className="mt-4 text-center text-sm"><Link to="/login" className="text-brand-600 font-medium">חזרה להתחברות</Link></p>
    </AuthShell>
  );
}

/** המסך שנפתח מהקישור במייל. הקוד נמצא אחרי # בכתובת */
export function ResetPassword() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== again) return setError('הסיסמאות לא זהות');
    setBusy(true);
    setError('');
    const { error } = await authApi.reset(token, password);
    setBusy(false);
    if (error) return setError(errMsg(error));
    setToken(null); // גם המכשיר הזה מתחבר מחדש
    history.replaceState(null, '', '/reset');
    setDone(true);
  }

  // ניווט מלא: המסך הזה מוצג לפי הכתובת, מחוץ לנתיבים הרגילים
  const link = (href: string, text: string) => <a href={href} className="text-brand-600 font-medium">{text}</a>;
  return (
    <AuthShell title="בחירת סיסמה חדשה">
      {done ? (
        <p role="status">הסיסמה הוחלפה, וכל המכשירים נותקו. אם חיברת את יומן הדירה לטלפון, צריך ליצור קישור חדש. {link('/login', 'להתחברות')}</p>
      ) : !token ? (
        <p>הקישור לא שלם. {link('/forgot', 'לבקשת קישור חדש')}</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <label className="block"><span className="label">סיסמה חדשה (6 תווים לפחות)</span>
            <input className="input" type="password" dir="ltr" minLength={6} required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <label className="block"><span className="label">הסיסמה שוב</span>
            <input className="input" type="password" dir="ltr" minLength={6} required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
          {error && <p role="alert" className="text-sm text-red-600">{error} · {link('/forgot', 'קישור חדש')}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'שומר…' : 'שמירת הסיסמה'}</button>
        </form>
      )}
    </AuthShell>
  );
}
