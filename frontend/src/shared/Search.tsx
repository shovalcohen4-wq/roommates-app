import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { db, request } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import Modal from '../components/Modal';
import { date, errMsg, ils, todayISO } from '../lib/format';
import { EMPTY_FILTER, filterListings, type ListingFilter } from '../lib/listings';
import { DEMO_ENABLED, DEMO_LISTINGS } from '../lib/demoListings';
import { EMPTY_PREFS, matchScore, passesHard, type SearchPrefs } from '../lib/match';
import { celebrate } from '../lib/celebrate';
import { buyBoost, usePayConfig } from '../lib/premium';
import PayModal from '../components/PayModal';
import Tour from './Tour';
import ListingChat, { QuestionInbox } from './ListingChat';
import type { Listing, ListingQuestion } from '../lib/types';

const TYPE_LABEL: Record<Listing['publisher_type'], string> = {
  landlord: 'דירה להשכרה',
  tenants: 'מחפשים שותף/ה',
};

export default function Search() {
  const { profile } = useAuth();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [filter, setFilter] = useState<ListingFilter>(EMPTY_FILTER);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Listing | null>(null);
  const [prefs, setPrefs] = useState<SearchPrefs>(EMPTY_PREFS);
  const [editingPrefs, setEditingPrefs] = useState(false);
  const [tour, setTour] = useState<Listing | null>(null);
  const [boosting, setBoosting] = useState<Listing | null>(null);
  const payConfig = usePayConfig();
  const [closing, setClosing] = useState<Listing | null>(null);
  const [questions, setQuestions] = useState<ListingQuestion[]>([]);
  const [chat, setChat] = useState<Listing | null>(null);
  const [error, setError] = useState('');

  // ה-RLS מחזיר רק שאלות ששאלתי או שנשאלו על מודעות שלי
  const loadQuestions = useCallback(async () => {
    const { data } = await db.from('listing_questions').select('id, listing_id, question, answer, created_at').order('created_at');
    setQuestions((data ?? []) as ListingQuestion[]);
  }, []);
  useEffect(() => { loadQuestions(); }, [loadQuestions]);

  const load = useCallback(async () => {
    const { data, error } = await db.from('listings').select('*').order('created_at', { ascending: false });
    if (error) setError(errMsg(error));
    setItems((data ?? []) as Listing[]);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    db.from('search_preferences').select('prefs').maybeSingle()
      .then(({ data }) => data && setPrefs({ ...EMPTY_PREFS, ...data.prefs }));
  }, []);

  const isDemo = DEMO_ENABLED && !error && items?.length === 0;
  const uid = profile!.id;
  const { shown, hidden } = useMemo(() => {
    const all = filterListings(isDemo ? DEMO_LISTINGS : items ?? [], filter).map((l) => ({ l, score: l.publisher_id === uid ? null : matchScore(l, prefs) }));
    // המודעות שלי תמיד מוצגות. מוקפצות ראשונות, ואחריהן לפי ציון (sort יציב, אז בלי ציון נשאר סדר הפרסום).
    // גם מודעה מוקפצת חייבת לעמוד בתנאי החובה
    const ok = all.filter(({ l }) => l.publisher_id === uid || passesHard(l, prefs));
    return { shown: ok.sort((a, b) => Number(b.l.is_premium ?? false) - Number(a.l.is_premium ?? false) || (b.score ?? -1) - (a.score ?? -1)), hidden: all.length - ok.length };
  }, [isDemo, items, filter, prefs, uid]);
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
        {profile!.role !== 'seeker' && <button className="btn-primary" onClick={() => setAdding(true)}>+ פרסום מודעה</button>}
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

      <button className="btn-ghost w-full" onClick={() => setEditingPrefs(true)}>🎯 העדפות וציון התאמה</button>
      {hidden > 0 && <p className="text-sm text-slate-500">{hidden === 1 ? 'מודעה אחת הוסתרה' : `${hidden} מודעות הוסתרו`} לפי תנאי החובה שלך.</p>}

      {error && <p className="text-sm text-red-600">{error}</p>}
      {items && !error && shown.length === 0 && (
        <div className="card text-center text-slate-400">
          {items.length === 0 && !isDemo ? 'עדיין לא פורסמו מודעות' : 'אין מודעות שמתאימות לסינון'}
        </div>
      )}

      {isDemo && (
        <p className="text-sm text-slate-500">אלה מודעות לדוגמה. הן ייעלמו כשתפורסם מודעה אמיתית.</p>
      )}

      {shown.map(({ l, score }) => (
        <div key={l.id} className="card space-y-2">
          <div className="flex justify-between items-start gap-3">
            <div>
              {l.is_premium && !l.closed_at && <span className="chip bg-amber-100 text-amber-800">⬆️ מודעה ממומנת</span>}
              <div className="font-semibold">{l.city} · {l.rooms} חדרים</div>
              <div className="text-sm text-slate-500">
                {l.entry_date ? `כניסה: ${date(l.entry_date)}` : 'כניסה גמישה'} · פורסם {date(l.created_at)}
              </div>
            </div>
            <div className="text-left shrink-0">
              <div className="font-bold text-brand-600">{ils(l.price)}</div>
              <span className="chip bg-brand-50 text-brand-700">{TYPE_LABEL[l.publisher_type]}</span>
              {score !== null && <div className="text-sm font-semibold text-emerald-700">{score}% התאמה</div>}
            </div>
          </div>
          {l.description && <p className="text-sm whitespace-pre-wrap break-words">{l.description}</p>}
          <div className="flex flex-wrap gap-1">
            <span className="chip bg-slate-100">{l.smoking ? 'מותר לעשן' : 'ללא עישון'}</span>
            {l.pets && <span className="chip bg-slate-100">חיות מחמד</span>}
            {l.parking && <span className="chip bg-slate-100">חניה</span>}
          </div>
          {l.publisher_id !== uid && l.tour_rooms > 0 && (
            <button className="btn-ghost w-full" onClick={() => setTour(l)}>🏠 סיור וירטואלי · {l.tour_rooms === 1 ? 'חדר אחד' : `${l.tour_rooms} חדרים`}</button>
          )}
          {l.publisher_id !== uid && <button className="btn-ghost w-full" onClick={() => setChat(l)}>💬 שאלה לסוכן המודעה</button>}
          {l.publisher_id === uid && <QuestionInbox questions={questions.filter((x) => x.listing_id === l.id)} onAnswered={loadQuestions} />}
          {isDemo ? (
            <span className="chip bg-brand-50 text-brand-700">מודעה לדוגמה</span>
          ) : l.publisher_id === uid ? (
            <>
              {l.closed_at ? (
                <p className="rounded-xl bg-emerald-100 text-emerald-700 p-2 text-sm">
                  🎉 נסגרה עסקה עם {l.closed_name}{l.closed_start && ` · כניסה ${date(l.closed_start)}`}. המודעה כבר לא מוצגת לאחרים.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn-ghost" onClick={() => setTour(l)}>🏠 {l.tour_rooms ? 'עריכת הסיור' : 'יצירת סיור'}</button>
                  <button className="btn-primary" onClick={() => setClosing(l)}>🤝 סגירת עסקה</button>
                </div>
              )}
              {!l.closed_at && !l.is_premium && payConfig?.mode && (
                <button className="btn-ghost w-full" onClick={() => setBoosting(l)}>⬆️ הקפצה לראש החיפוש · {ils(payConfig.boost_price)}</button>
              )}
              <div className="flex gap-4">
                {!l.closed_at && <button className="text-sm text-brand-600" onClick={() => setEditing(l)}>✏️ עריכת המודעה</button>}
                <button className="text-sm text-red-600" onClick={() => remove(l)}>מחיקת המודעה שלי</button>
              </div>
            </>
          ) : (
            <a className="btn-ghost w-full" href={`tel:${l.contact_phone.replace(/[ -]/g, '')}`}>
              📞 {l.contact_name} · <span dir="ltr">{l.contact_phone}</span>
            </a>
          )}
        </div>
      ))}

      {tour && <Tour listing={tour} editable={tour.publisher_id === uid} onClose={() => { setTour(null); load(); }} />}
      {chat && <ListingChat listing={chat} isDemo={isDemo} questions={questions.filter((x) => x.listing_id === chat.id)} onSent={loadQuestions} onClose={() => setChat(null)} />}
      {boosting && payConfig && (
        <PayModal title="הקפצת מודעה" amount={payConfig.boost_price} what="תשלום חד-פעמי. המודעה תופיע ראשונה, עם סימון ״ממומנת״, עד שתיסגר עסקה" pay={() => buyBoost(boosting.id)}
          onClose={() => setBoosting(null)} onDone={() => { setBoosting(null); load(); }} />
      )}
      {closing && <DealForm listing={closing} onClose={() => setClosing(null)} onDone={() => { setClosing(null); load(); }} />}
      {editingPrefs && <PrefsForm initial={prefs} onClose={() => setEditingPrefs(false)} onSaved={(p) => { setPrefs(p); setEditingPrefs(false); }} />}
      {editing && <ListingForm listing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {adding && <ListingForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
    </>
  );
}

function DealForm({ listing, onClose, onDone }: { listing: Listing; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [start, setStart] = useState(listing.entry_date ?? todayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await db.rpc('close_deal', { p_listing: listing.id, p_name: name, p_start: start || null });
    setBusy(false);
    if (error) return setError(errMsg(error));
    celebrate(`${name.trim()} · ${listing.city}`);
    onDone();
  }

  return (
    <Modal title="סגירת עסקה" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-500">{listing.city} · {ils(listing.price)} לחודש. אחרי הסגירה המודעה תוסתר מהאחרים.</p>
        <label className="block"><span className="label">שם השוכר/ת החדש/ה</span>
          <input className="input" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block"><span className="label">תאריך כניסה</span>
          <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>חתמנו! 🎉</button>
      </form>
    </Modal>
  );
}

function PrefsForm({ initial, onClose, onSaved }: { initial: SearchPrefs; onClose: () => void; onSaved: (p: SearchPrefs) => void }) {
  const [p, setP] = useState(initial);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [ai, setAi] = useState<'idle' | 'busy' | 'done'>('idle');

  // הסוכן רק ממלא את הטופס; נשמר רק בלחיצה על שמירה
  async function describe() {
    if (!text.trim()) return;
    setAi('busy');
    setError('');
    const r = await request<{ prefs: SearchPrefs }>('/api/agent/listing/preferences', { method: 'POST', body: JSON.stringify({ text }) });
    if (r.error) setError(r.error.message); else setP(r.data.prefs);
    setAi(r.error ? 'idle' : 'done');
  }
  const set = (patch: Partial<SearchPrefs>) => setP((v) => ({ ...v, ...patch }));
  const num = (v: string) => (v ? Number(v) : null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const prefs = { ...p };
    const { data: me } = await db.from('search_preferences').select('user_id').maybeSingle();
    const { error } = me
      ? await db.from('search_preferences').update({ prefs }).eq('user_id', me.user_id)
      : await db.from('search_preferences').insert({ prefs });
    if (error) setError(errMsg(error)); else onSaved(p);
  }

  return (
    <Modal title="העדפות חיפוש" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="rounded-xl bg-violet-50 p-3 space-y-2">
          <label className="block"><span className="label">ספרו במילים שלכם מה אתם מחפשים</span>
            <textarea className="input" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="חדר בחיפה עד 2,500, כניסה במרץ, יש לי חתול" /></label>
          <button type="button" className="btn-ghost w-full" disabled={ai === 'busy' || !text.trim()} onClick={describe}>{ai === 'busy' ? 'רגע…' : '✨ מילוי אוטומטי'}</button>
          <p className="text-xs text-slate-500" role="status">{ai === 'done' ? 'מילאנו לפי מה שכתבת. כדאי לבדוק ולשמור.' : 'התיאור נשלח לשירות AI (Claude).'}</p>
        </div>
        <b>משפיע על ציון ההתאמה</b>
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">עיר</span><input className="input" maxLength={80} value={p.city} onChange={(e) => set({ city: e.target.value })} /></label>
          <label><span className="label">תקציב חודשי (₪)</span><input className="input" type="number" min="1" value={p.budget ?? ''} onChange={(e) => set({ budget: num(e.target.value) })} /></label>
          <label><span className="label">חדרים לפחות</span><input className="input" type="number" min="1" step="0.5" value={p.rooms ?? ''} onChange={(e) => set({ rooms: num(e.target.value) })} /></label>
          <label><span className="label">תאריך כניסה</span><input className="input" type="date" value={p.entry} onChange={(e) => set({ entry: e.target.value })} /></label>
        </div>
        <b className="block">תנאי חובה</b>
        <p className="text-xs text-slate-500">מודעות שלא עומדות בתנאים האלה לא יוצגו.</p>
        <Check label="ללא עישון" checked={p.noSmoking} onChange={(noSmoking) => set({ noSmoking })} />
        <Check label="מותר חיות מחמד" checked={p.pets} onChange={(pets) => set({ pets })} />
        <Check label="יש חניה" checked={p.parking} onChange={(parking) => set({ parking })} />
        <p className="text-xs text-slate-500">ההעדפות פרטיות: השותפים והמשכיר לא רואים אותן. כשתתפרסם דירה מתאימה תקבלו התראה.</p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full">שמירה והצגת התאמות</button>
      </form>
    </Modal>
  );
}

const Check = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex items-center gap-2"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}</label>
);

/** פרסום מודעה חדשה, או עריכה כשמתקבלת מודעה. השרת מאפשר עריכה רק למי שפרסם/ה */
function ListingForm({ listing, onClose, onSaved }: { listing?: Listing; onClose: () => void; onSaved: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState(listing ? {
    city: listing.city, rooms: String(listing.rooms), price: String(listing.price), entry_date: listing.entry_date ?? '', description: listing.description,
    contact_phone: listing.contact_phone, smoking: listing.smoking, pets: listing.pets, parking: listing.parking,
  } : { city: '', rooms: '', price: '', entry_date: '', description: '', contact_phone: profile!.phone ?? '', smoking: false, pets: false, parking: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isLandlord = profile!.role === 'landlord';
  const set = (patch: Partial<typeof f>) => setF((v) => ({ ...v, ...patch }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const values = {
      city: f.city.trim(), rooms: Number(f.rooms), price: Number(f.price),
      entry_date: f.entry_date || null, description: f.description.trim(), contact_phone: f.contact_phone.trim(),
      smoking: f.smoking, pets: f.pets, parking: f.parking,
    };
    const { data, error } = listing
      ? await db.from('listings').update(values).eq('id', listing.id).select('id')
      : await db.from('listings').insert(values);
    setBusy(false);
    if (error) return setError(errMsg(error));
    if (listing && !data.length) return setError('אין הרשאה לערוך את המודעה, או שכבר נסגרה עליה עסקה');
    onSaved();
  }

  return (
    <Modal title={listing ? 'עריכת המודעה' : isLandlord ? 'פרסום דירה להשכרה' : 'פרסום מודעה לשותף/ה'} onClose={onClose}>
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
          <input className="input" type="date" min={listing ? undefined : todayISO()} value={f.entry_date} onChange={(e) => set({ entry_date: e.target.value })} /></label>
        <div className="flex flex-wrap gap-4">
          <Check label="מותר לעשן" checked={f.smoking} onChange={(smoking) => set({ smoking })} />
          <Check label="חיות מחמד" checked={f.pets} onChange={(pets) => set({ pets })} />
          <Check label="חניה" checked={f.parking} onChange={(parking) => set({ parking })} />
        </div>
        <label className="block"><span className="label">תיאור</span>
          <textarea className="input" rows={3} maxLength={1000} value={f.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <label className="block"><span className="label">טלפון ליצירת קשר</span>
          <input className="input" type="tel" dir="ltr" required pattern="[0-9+][0-9 \-]{6,19}" title="ספרות בלבד, 7 עד 20 תווים"
            value={f.contact_phone} onChange={(e) => set({ contact_phone: e.target.value })} /></label>
        <p className="text-xs text-slate-500">השם והטלפון יוצגו לכל המשתמשים המחוברים.</p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{listing ? 'שמירת השינויים' : 'פרסום'}</button>
      </form>
    </Modal>
  );
}
