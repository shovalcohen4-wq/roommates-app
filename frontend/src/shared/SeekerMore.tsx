import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import FormerDebts from '../tenant/FormerDebts';
import NotificationSettings from './NotificationSettings';

/** הגדרות למחפש/ת דירה (בלי דירה) */
export default function SeekerMore() {
  const { profile, signOut } = useAuth();
  return (
    <>
      <h1 className="h1">הגדרות</h1>
      <div className="card">
        <div className="font-semibold">{profile!.full_name}</div>
        <div className="text-sm text-slate-500">מחפש/ת דירה</div>
      </div>
      <Link to="/join" className="btn-primary w-full">🏠 מצאתי דירה</Link>
      <FormerDebts />
      <NotificationSettings />
      <button className="btn-ghost w-full" onClick={signOut}>התנתקות</button>
    </>
  );
}
