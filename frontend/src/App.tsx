import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthProvider';
import { isConfigured } from './lib/api';
import Login from './auth/Login';
import Signup from './auth/Signup';
import RoleSelect from './auth/RoleSelect';
import { ApartmentProvider, useApartment } from './apartment/ApartmentProvider';
import ApartmentSetup from './apartment/ApartmentSetup';
import Layout from './components/Layout';
import TenantHome from './tenant/Home';
import Expenses from './tenant/Expenses';
import Tasks from './tenant/Tasks';
import Calendar from './tenant/Calendar';
import Premium from './tenant/Premium';
import LandlordHome from './landlord/Home';
import Rent from './landlord/Rent';
import Bills from './landlord/Bills';
import Issues from './shared/Issues';
import Chat from './shared/Chat';
import More from './shared/More';
import Notifications from './shared/Notifications';
import Guests from './tenant/Guests';
import Quiet from './tenant/Quiet';
import { ForgotPassword, ResetPassword } from './auth/PasswordReset';
import Mediator from './tenant/Mediator';
import Search from './shared/Search';
import SeekerMore from './shared/SeekerMore';
import Stats from './shared/Stats';

export default function App() {
  const { session, profile, loading } = useAuth();

  if (!isConfigured) return <SetupNeeded />;
  if (location.pathname === '/stats') return <Stats />;
  // הקישור מהמייל נפתח גם במכשיר שכבר מחובר
  if (location.pathname === '/reset') return <ResetPassword />;
  if (loading) return <Spinner />;

  if (!session)
    return (
      <Routes>
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot" element={<ForgotPassword />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );

  if (!profile) return <Spinner />;
  if (!profile.role) return <RoleSelect />;

  return (
    <ApartmentProvider>
      <AppRoutes />
    </ApartmentProvider>
  );
}

function AppRoutes() {
  const { profile } = useAuth();
  const { apartment, loading } = useApartment();
  const isLandlord = profile!.role === 'landlord';

  if (loading) return <Spinner />;
  if (profile!.role === 'seeker')
    return (
      <Routes>
        <Route path="join" element={<ApartmentSetup />} />
        <Route element={<Layout />}>
          <Route index element={<Search />} />
          <Route path="search" element={<Search />} />
          <Route path="more" element={<SeekerMore />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    );
  // גם מי שעדיין אין לו דירה יכול לחפש
  if (!apartment)
    return (
      <Routes>
        <Route path="search" element={<SearchWithoutApartment />} />
        <Route path="*" element={<ApartmentSetup />} />
      </Routes>
    );

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={isLandlord ? <LandlordHome /> : <TenantHome />} />
        {!isLandlord && <Route path="expenses" element={<Expenses />} />}
        {!isLandlord && <Route path="tasks" element={<Tasks />} />}
        {!isLandlord && <Route path="calendar" element={<Calendar />} />}
        {!isLandlord && <Route path="mediator" element={<Mediator />} />}
        {!isLandlord && <Route path="premium" element={<Premium />} />}
        {!isLandlord && <Route path="guests" element={<Guests />} />}
        {!isLandlord && <Route path="quiet" element={<Quiet />} />}
        {isLandlord && <Route path="rent" element={<Rent />} />}
        <Route path="bills" element={<Bills />} />
        <Route path="issues" element={<Issues />} />
        <Route path="search" element={<Search />} />
        <Route path="chat" element={<Chat />} />
        <Route path="more" element={<More />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="add-apartment" element={<ApartmentSetup embedded />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

function SearchWithoutApartment() {
  return (
    <main className="min-h-screen max-w-2xl mx-auto p-4 space-y-4">
      <Link to="/" className="text-sm text-brand-600">→ חזרה להצטרפות לדירה</Link>
      <Search />
    </main>
  );
}

export function Spinner() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center">
      <div className="h-8 w-8 rounded-full border-4 border-brand-100 border-t-brand-500 animate-spin" />
    </div>
  );
}

function SetupNeeded() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="card max-w-md space-y-2">
        <h1 className="h1">נדרשת הגדרה</h1>
        <p>לא הוגדרה כתובת השרת (backend).</p>
        <ol className="list-decimal pr-5 text-sm text-slate-600 space-y-1">
          <li>העתיקו את הקובץ <code dir="ltr">frontend/.env.example</code> ל-<code dir="ltr">frontend/.env</code></li>
          <li>מלאו את <code dir="ltr">VITE_API_URL</code> (למשל <code dir="ltr">http://localhost:3000</code>)</li>
          <li>הפעילו מחדש את <code dir="ltr">npm run dev</code></li>
        </ol>
        <p className="text-sm text-slate-500">הוראות מלאות בקובץ README.md</p>
      </div>
    </div>
  );
}
