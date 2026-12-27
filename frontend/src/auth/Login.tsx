import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { authApi, setToken } from '../lib/api';
import { errMsg } from '../lib/format';
import AuthShell from './AuthShell';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { data, error } = await authApi.login(email, password);
    if (error) setError(errMsg(error));
    else setToken(data.token);
    setBusy(false);
  }

  return (
    <AuthShell title="התחברות">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="label">אימייל</label>
          <input className="input" type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label">סיסמה</label>
          <input className="input" type="password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'מתחבר…' : 'כניסה'}</button>
      </form>
      <p className="mt-4 text-center text-sm"><Link to="/forgot" className="text-brand-600 font-medium">שכחתי סיסמה</Link></p>
      <p className="mt-2 text-center text-sm text-slate-500">
        אין לך חשבון? <Link to="/signup" className="text-brand-600 font-medium">הרשמה</Link>
      </p>
    </AuthShell>
  );
}
