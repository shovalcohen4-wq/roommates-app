import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { db } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import Modal from '../components/Modal';
import { date, errMsg, ils, todayISO } from '../lib/format';
import { EMPTY_FILTER, filterListings, type ListingFilter } from '../lib/listings';
import { DEMO_ENABLED, DEMO_LISTINGS } from '../lib/demoListings';
import type { Listing } from '../lib/types';

const TYPE_LABEL: Record<Listing['publisher_type'], string> = {
  landlord: 'דירה להשכרה',
  tenants: 'מחפשים שותף/ה',
};

export default function Search() {
  const { profile } = useAuth();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [filter, setFilter] = useState<ListingFilter>(EMPTY_FILTER);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await db.from('listings').select('*').order('created_at', { ascending: false });
    if (error) setError(errMsg(error));
    setItems((data ?? []) as Listing[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const isDemo = DEMO_ENABLED && !error && items?.length === 0;
  const all = useMemo(() => (isDemo ? DEMO_LISTINGS : items ?? []), [isDemo, items]);
  const shown = useMemo(() => filterListings(all, filter), [all, filter]);
  const set = (patch: Partial<ListingFilter>) => setFilter((f) => ({ ...f, ...patch }));

  async function remove(l: Listing) {
    if (!confirm('למחוק את המודעה?')) return;
    const { error } = await db.from('listings').delete().eq('id', l.id);
    if (error) setError(errMsg(error));
    load();
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="h1">חיפוש דירה</h1>
        <button className="btn-primary" onClick={() => setAdding(true)}>+ פרסום מודעה</button>
      </div>

      <div className="card grid grid-cols-2 gap-3">
        <label><span className="label">עיר</span>
          <input className="input" value={filter.city} onChange={(e) => set({ city: e.target.value })} placeholder="כל הערים" /></label>
        <label><span className="label">סוג</span>
          <select className="input" value={filter.type} onChange={(e) => set({ type: e.target.value as ListingFilter['type'] })}>
            <option value="">הכול</option>
            <option value="landlord">{TYPE_LABEL.landlord}</option>
            <option value="tenants">{TYPE_LABEL.tenants}</option>
          </select></label>
        <label><span className="label">מחיר עד (₪)</span>
          <input className="input" type="number" min="0" value={filter.maxPrice} onChange={(e) => set({ maxPrice: e.target.value })} /></label>
        <label><span className="label">חדרים לפחות</span>
          <input className="input" type="number" min="1" step="0.5" value={filter.minRooms} onChange={(e) => set({ minRooms: e.target.value })} /></label>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {items && !error && shown.length === 0 && (
        <div className="card text-center text-slate-400">
          {all.length === 0 ? 'עדיין לא פורסמו מודעות' : 'אין מודעות שמתאימות לסינון'}
        </div>
      )}

      {isDemo && (
        <p className="text-sm text-slate-500">אלה מודעות לדוגמה. הן ייעלמו כשתפורסם מודעה אמיתית.</p>
      )}

      {shown.map((l) => (
        <div key={l.id} className="card space-y-2">
          <div className="flex justify-between items-start gap-3">
            <div>
              <div className="font-semibold">{l.city} · {l.rooms} חדרים</div>
              <div className="text-sm text-slate-500">
                {l.entry_date ? `כניסה: ${date(l.entry_date)}` : 'כניסה גמישה'} · פורסם {date(l.created_at)}
              </div>
            </div>
            <div className="text-left shrink-0">
              <div className="font-bold text-brand-600">{ils(l.price)}</div>
              <span className="chip bg-brand-50 text-brand-700">{TYPE_LABEL[l.publisher_type]}</span>
            </div>
          </div>
          {l.description && <p className="text-sm whitespace-pre-wrap break-words">{l.description}</p>}
          {isDemo ? (
            <span className="chip bg-brand-50 text-brand-700">מודעה לדוגמה</span>
          ) : l.publisher_id === profile!.id ? (
            <button className="text-sm text-red-600" onClick={() => remove(l)}>מחיקת המודעה שלי</button>
          ) : (
            <a className="btn-ghost w-full" href={`tel:${l.contact_phone.replace(/[ -]/g, '')}`}>
              📞 {l.contact_name} · <span dir="ltr">{l.contact_phone}</span>
            </a>
          )}
        </div>
      ))}

      {adding && <ListingForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
    </>
  );
}

function ListingForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState({ city: '', rooms: '', price: '', entry_date: '', description: '', contact_phone: profile!.phone ?? '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isLandlord = profile!.role === 'landlord';
  const set = (patch: Partial<typeof f>) => setF((v) => ({ ...v, ...patch }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error } = await db.from('listings').insert({
      city: f.city.trim(), rooms: Number(f.rooms), price: Number(f.price),
      entry_date: f.entry_date || null, description: f.description.trim(), contact_phone: f.contact_phone.trim(),
    });
    setBusy(false);
    if (error) setError(errMsg(error)); else onSaved();
  }

  return (
    <Modal title={isLandlord ? 'פרסום דירה להשכרה' : 'פרסום מודעה לשותף/ה'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className="label">עיר</span>
          <input className="input" required maxLength={80} value={f.city} onChange={(e) => set({ city: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">חדרים בדירה</span>
            <input className="input" type="number" required min="1" max="20" step="0.5" value={f.rooms} onChange={(e) => set({ rooms: e.target.value })} /></label>
          <label><span className="label">{isLandlord ? 'שכר דירה (₪)' : 'מחיר לשותף/ה (₪)'}</span>
            <input className="input" type="number" required min="1" max="1000000" value={f.price} onChange={(e) => set({ price: e.target.value })} /></label>
        </div>
        <label className="block"><span className="label">תאריך כניסה (לא חובה)</span>
          <input className="input" type="date" min={todayISO()} value={f.entry_date} onChange={(e) => set({ entry_date: e.target.value })} /></label>
        <label className="block"><span className="label">תיאור</span>
          <textarea className="input" rows={3} maxLength={1000} value={f.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <label className="block"><span className="label">טלפון ליצירת קשר</span>
          <input className="input" type="tel" dir="ltr" required pattern="[0-9+][0-9 \-]{6,19}" title="ספרות בלבד, 7 עד 20 תווים"
            value={f.contact_phone} onChange={(e) => set({ contact_phone: e.target.value })} /></label>
        <p className="text-xs text-slate-500">השם והטלפון יוצגו לכל המשתמשים המחוברים.</p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>פרסום</button>
      </form>
    </Modal>
  );
}
