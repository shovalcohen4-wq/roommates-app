import { useState } from 'react';
import { db } from '../lib/api';
import { useAuth } from './AuthProvider';
import type { Role } from '../lib/types';
import { errMsg } from '../lib/format';

const ROLES: { role: Role; icon: string; title: string; desc: string }[] = [
  { role: 'tenant', icon: '🧑‍🤝‍🧑', title: 'שוכר/ת', desc: 'ניהול הוצאות וקיזוזים, תורנויות, צ׳אט דירתי, דיווח תקלות וחיפוש דירה' },
  { role: 'landlord', icon: '🔑', title: 'משכיר/ה', desc: 'מעקב גביית שכירות, חוזה, ניהול תקלות וחשבונות' },
  { role: 'seeker', icon: '🔎', title: 'מחפש/ת דירה', desc: 'דירות ושותפים עם ציון התאמה, סיור וירטואלי והתראה כשמתפרסמת דירה מתאימה' },
];

export default function RoleSelect() {
  const { profile, refreshProfile, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function choose(role: Role) {
    setBusy(true);
    const { error } = await db.from('profiles').update({ role }).eq('id', profile!.id);
    if (error) setError(errMsg(error));
    else await refreshProfile();
    setBusy(false);
  }

  return (
    <div className="min-h-screen p-4 max-w-md mx-auto flex flex-col justify-center">
      <h1 className="h1 mb-1">שלום {profile?.full_name} 👋</h1>
      <p className="text-slate-500 mb-6">איך תשתמש/י באפליקציה?</p>
      <div className="space-y-3">
        {ROLES.map((r) => (
          <button key={r.role} disabled={busy} onClick={() => choose(r.role)}
            className="card w-full text-right flex gap-4 items-center hover:border-brand-500 transition">
            <span className="text-3xl">{r.icon}</span>
            <span>
              <span className="block font-semibold">{r.title}</span>
              <span className="block text-sm text-slate-500">{r.desc}</span>
            </span>
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-red-600 mt-3">{error}</p>}
      <button className="text-sm text-slate-400 mt-8" onClick={signOut}>התנתקות</button>
    </div>
  );
}
