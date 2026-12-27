import { useCallback, useEffect, useState } from 'react';
import { db } from '../lib/api';
import { subscribe } from '../lib/live';
import type { Quiet } from '../lib/house';

/** זמני השקט שעוד לא נגמרו, מתעדכן חי. now מתקדם לבד כדי שמצב שקט יתחיל וייגמר בזמן גם בלי טעינה */
export function useQuiet(apartmentId: string | null) {
  const [quiet, setQuiet] = useState<Quiet[]>([]);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    if (!apartmentId) return setQuiet([]);
    const { data } = await db.from('quiet_times').select('*').eq('apartment_id', apartmentId).gt('ends_at', new Date().toISOString()).order('starts_at');
    if (data) setQuiet(data as Quiet[]);
    setNow(Date.now());
  }, [apartmentId]);

  useEffect(() => {
    load();
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    // העדכונים החיים אולי נותקו לרגע, אז טוענים שוב פעם בדקה וכשהמסך חוזר מהרקע
    const poll = setInterval(() => { if (!document.hidden) load(); }, 60_000);
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', back);
    const off = apartmentId ? subscribe('quiet_times', apartmentId, load) : undefined;
    return () => { clearInterval(tick); clearInterval(poll); document.removeEventListener('visibilitychange', back); off?.(); };
  }, [apartmentId, load]);

  return { quiet: quiet.filter((q) => Date.parse(q.ends_at) > now), now, reload: load };
}
