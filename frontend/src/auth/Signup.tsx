import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { authApi, setToken } from '../lib/api';
import { errMsg } from '../lib/format';
import AuthShell from './AuthShell';

export default function Signup() {
  const [form, setForm] = useState({ full_name: '', phone: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { data, error } = await authApi.signup(form);
    if (error) setError(errMsg(error));
    else setToken(data.token);
    setBusy(false);
  }

  return (
    <AuthShell title="הרשמה">
      {info ? (
        <p className="text-emerald-700">{info}</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label">שם מלא</label>
            <input className="input" required value={form.full_name} onChange={set('full_name')} />
          </div>
          <div>
            <label className="label">טלפון</label>
            <input className="input" dir="ltr" value={form.phone} onChange={set('phone')} />
          </div>
          <div>
            <label className="label">אימייל</label>
            <input className="input" type="email" dir="ltr" required value={form.email} onChange={set('email')} />
          </div>
          <div>
            <label className="label">סיסמה (6 תווים לפחות)</label>
            <input className="input" type="password" dir="ltr" minLength={6} required value={form.password} onChange={set('password')} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'נרשם…' : 'יצירת חשבון'}</button>
        </form>
      )}
      <p className="mt-4 text-center text-sm text-slate-500">
        כבר רשום/ה? <Link to="/login" className="text-brand-600 font-medium">התחברות</Link>
      </p>
    </AuthShell>
  );
}
