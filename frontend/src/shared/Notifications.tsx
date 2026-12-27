import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { dateTime } from '../lib/format';
import type { Notification } from '../lib/types';

export default function Notifications() {
  const { profile } = useAuth();
  const nav = useNavigate();
  const [items, setItems] = useState<Notification[]>([]);

  useEffect(() => {
    db.from('notifications').select('*').eq('user_id', profile!.id)
      .order('created_at', { ascending: false }).limit(50)
      .then(({ data }) => {
        setItems((data ?? []) as Notification[]);
        // סימון הכול כנקרא
        db.from('notifications').update({ read_at: new Date().toISOString() })
          .eq('user_id', profile!.id).is('read_at', null).then(() => {});
      });
  }, [profile]);

  return (
    <>
      <h1 className="h1">התראות</h1>
      {items.length === 0 && <div className="card text-center text-slate-400">אין התראות</div>}
      <div className="space-y-2">
        {items.map((n) => (
          <button key={n.id} onClick={() => n.link && nav(n.link)}
            className={`card w-full text-right ${!n.read_at ? 'border-brand-500/40 bg-brand-50/40' : ''}`}>
            <div className="flex justify-between">
              <span className="font-semibold">{n.title}</span>
              <span className="text-xs text-slate-400">{dateTime(n.created_at)}</span>
            </div>
            <div className="text-sm text-slate-600">{n.body}</div>
          </button>
        ))}
      </div>
    </>
  );
}
