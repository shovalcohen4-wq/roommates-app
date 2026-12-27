import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { agentApi, db } from '../lib/api';
import { subscribe } from '../lib/live';
import { useAuth } from '../auth/AuthProvider';
import { useApartment } from '../apartment/ApartmentProvider';
import { detectExpenseIntent, type ExpenseProposal } from '../lib/expenseIntent';
import { dateTime, errMsg } from '../lib/format';
import type { Message } from '../lib/types';
import Modal from '../components/Modal';
import ExpenseForm from '../components/ExpenseForm';

type Channel = 'internal' | 'landlord';

export default function Chat() {
  const { profile } = useAuth();
  const { apartment, nameOf, landlord } = useApartment();
  const isLandlord = profile!.role === 'landlord';
  const [params] = useSearchParams();
  const [channel, setChannel] = useState<Channel>(isLandlord || params.get('c') === 'landlord' ? 'landlord' : 'internal');
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [proposal, setProposal] = useState<ExpenseProposal | null>(null);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState('');
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const { data } = await db.from('messages').select('*')
      .eq('apartment_id', apartment!.id).eq('channel', channel)
      .order('created_at', { ascending: false }).limit(100);
    setMessages(((data ?? []) as Message[]).reverse());
  }, [apartment, channel]);

  useEffect(() => {
    load();
    return subscribe('messages', apartment!.id, (e) => { if (e.c === channel) load(); });
  }, [load, apartment, channel]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const content = text.trim();
    if (!content) return;
    setText('');
    setError('');
    const { data, error } = await db.from('messages')
      .insert({ apartment_id: apartment!.id, channel, sender_id: profile!.id, content }).select().single();
    if (error) return setError(errMsg(error));
    setMessages((m) => (m.some((x) => x.id === data.id) ? m : [...m, data as Message]));

    // סוכן ה-AI פועל רק בצ'אט הפנימי
    if (channel !== 'internal') return;
    const local = detectExpenseIntent(content);
    const askAgent = /@עוזר|@ai/i.test(content);
    if (!local && !askAgent) return;

    setThinking(true);
    try {
      const { data: res, error: fnErr } = await agentApi(apartment!.id, content);
      if (fnErr) throw fnErr;
      if (res?.proposal) setProposal(res.proposal as ExpenseProposal);
      // תשובת הסוכן נשמרת כהודעה ע"י הפונקציה ומגיעה ב-Realtime
    } catch {
      // אין חיבור לסוכן — גיבוי מקומי לזיהוי הוצאה
      if (local) setProposal(local);
    }
    setThinking(false);
  }

  return (
    <div className="flex flex-col h-[calc(100vh-9rem-var(--quiet,0px))]">
      {!isLandlord && (
        <div className="flex bg-slate-100 rounded-xl p-1 text-sm mb-3">
          <button className={`flex-1 py-1.5 rounded-lg ${channel === 'internal' ? 'bg-white shadow-sm font-medium' : ''}`} onClick={() => setChannel('internal')}>
            🏠 שותפים
          </button>
          <button className={`flex-1 py-1.5 rounded-lg ${channel === 'landlord' ? 'bg-white shadow-sm font-medium' : ''}`} onClick={() => setChannel('landlord')}>
            🔑 מול המשכיר{landlord ? '' : ' (טרם הצטרף)'}
          </button>
        </div>
      )}
      {channel === 'internal' && (
        <p className="text-xs text-slate-400 mb-2">
          טיפ: כתבו "קניתי חומרי ניקוי ב-45 ₪" והעוזר יציע לרשום את ההוצאה. לשאלה לעוזר כתבו @עוזר. ויכוח? <Link to="/mediator" className="text-brand-600">למגשר ⚖️</Link>
        </p>
      )}

      <div className="flex-1 overflow-y-auto space-y-2 pb-2">
        {messages.length === 0 && <p className="text-center text-slate-400 mt-10">אין הודעות עדיין</p>}
        {messages.map((m) => {
          const mine = m.sender_id === profile!.id;
          const ai = !m.sender_id;
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 ${mine ? 'bg-brand-500 text-white rounded-br-sm' : ai ? 'bg-violet-50 border border-violet-100 rounded-bl-sm' : 'bg-white border border-slate-100 rounded-bl-sm'}`}>
                {!mine && <div className="text-xs font-semibold mb-0.5 opacity-70">{nameOf(m.sender_id)}</div>}
                <div className="whitespace-pre-wrap break-words">{m.content}</div>
                <div className={`text-[10px] mt-1 ${mine ? 'text-white/70' : 'text-slate-400'}`}>{dateTime(m.created_at)}</div>
              </div>
            </div>
          );
        })}
        {thinking && <div className="text-xs text-slate-400 text-left">העוזר חושב…</div>}
        <div ref={bottom} />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <form onSubmit={send} className="flex gap-2 pt-2">
        <input className="input flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="כתיבת הודעה…" />
        <button className="btn-primary">שליחה</button>
      </form>

      {proposal && (
        <Modal title="לרשום הוצאה?" onClose={() => setProposal(null)}>
          <ExpenseForm confirmMode initial={proposal} onDone={() => setProposal(null)} />
        </Modal>
      )}
    </div>
  );
}
