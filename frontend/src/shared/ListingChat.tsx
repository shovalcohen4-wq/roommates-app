import { useEffect, useRef, useState, type FormEvent } from 'react';
import Modal from '../components/Modal';
import { db, request } from '../lib/api';
import { errMsg } from '../lib/format';
import { answerFromListing, SUGGESTED } from '../lib/listingAgent';
import type { Listing, ListingQuestion } from '../lib/types';

interface Msg { mine: boolean; text: string; /** שאלה שאפשר להעביר למפרסם */ forward?: string }

/** צ'אט עם סוכן המודעה. עונה רק ממה שפורסם; שאלה אחרת עוברת למפרסם רק אחרי אישור */
export default function ListingChat({ listing, isDemo, questions, onSent, onClose }: {
  listing: Listing; isDemo: boolean; questions: ListingQuestion[]; onSent: () => void; onClose: () => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([{ mine: false, text: 'שלום! אני עונה על שאלות לפי מה שכתוב במודעה. מה תרצו לדעת?' }]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // אחרי כל הודעה גוללים כך שהתשובה ושדה השאלה נראים
  useEffect(() => { if (msgs.length > 1) form.current?.scrollIntoView({ block: 'end' }); }, [msgs]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setMsgs((m) => [...m, { mine: true, text: q.trim() }]);
    setText('');
    let answer = answerFromListing(listing, q);
    // מה שהכללים הקבועים לא יודעים עובר לסוכן ה-AI, אם הופעל בשרת. גם הוא עונה רק לפי המודעה
    if (!answer && !isDemo) {
      setBusy(true);
      const r = await request<{ answer: string | null }>('/api/agent/listing/question', { method: 'POST', body: JSON.stringify({ listing_id: listing.id, question: q.trim() }) });
      setBusy(false);
      answer = r.data?.answer ?? null;
    }
    const reply: Msg = answer ? { mine: false, text: answer }
      : isDemo ? { mine: false, text: 'המידע הזה לא מופיע במודעה. במודעה אמיתית היה אפשר להעביר את השאלה למפרסם.' }
      : { mine: false, text: 'המידע הזה לא מופיע במודעה. להעביר את השאלה למפרסם?', forward: q.trim() };
    setMsgs((m) => [...m, reply]);
  }

  async function forward(i: number, question: string) {
    setBusy(true);
    const { error } = await db.from('listing_questions').insert({ listing_id: listing.id, question });
    setBusy(false);
    setMsgs((m) => [
      ...m.map((x, k) => (k === i && !error ? { ...x, forward: undefined } : x)),
      { mine: false, text: error ? errMsg(error) : 'השאלה נשלחה בלי השם שלך. כשתגיע תשובה תקבלו התראה, והיא תופיע כאן.' },
    ]);
    if (!error) onSent();
  }

  function submit(e: FormEvent) { e.preventDefault(); ask(text); }

  return (
    <Modal title={`סוכן המודעה · ${listing.city}`} onClose={onClose}>
      <div className="space-y-3">
        {questions.length > 0 && (
          <div className="rounded-xl bg-slate-100 p-3 text-sm space-y-2">
            <b>שאלות ששלחת למפרסם</b>
            {questions.map((x) => (
              <div key={x.id}>
                <div className="break-words">{x.question}</div>
                <div className="text-slate-500 whitespace-pre-wrap break-words">{x.answer ? `תשובה: ${x.answer}` : 'עדיין אין תשובה'}</div>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-2" role="log" aria-label="שיחה עם סוכן המודעה">
          {msgs.map((m, i) => (
            <div key={i} className={`flex ${m.mine ? 'justify-start' : 'justify-end'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 break-words ${m.mine ? 'bg-brand-500 text-white' : 'bg-violet-50'}`}>
                {m.text}
                {m.forward && <button className="btn-primary w-full mt-2" disabled={busy} onClick={() => forward(i, m.forward!)}>העברה למפרסם</button>}
              </div>
            </div>
          ))}
          {busy && <p className="text-sm text-slate-500">רגע…</p>}
        </div>
        <div className="flex flex-wrap gap-1">
          {SUGGESTED.map((s) => <button key={s} className="chip bg-slate-100" onClick={() => ask(s)}>{s}</button>)}
        </div>
        <form ref={form} onSubmit={submit} className="flex gap-2">
          <input className="input flex-1" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="שאלה על הדירה…" aria-label="שאלה על הדירה" />
          <button className="btn-primary" disabled={busy}>שליחה</button>
        </form>
      </div>
    </Modal>
  );
}

/** אצל המפרסם: שאלות שהגיעו על המודעה, ושדה תשובה */
export function QuestionInbox({ questions, onAnswered }: { questions: ListingQuestion[]; onAnswered: () => void }) {
  const [error, setError] = useState('');

  async function answer(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get('answer')).trim();
    if (!text) return;
    const { error } = await db.from('listing_questions').update({ answer: text }).eq('id', id);
    setError(error ? errMsg(error) : '');
    onAnswered();
  }

  if (!questions.length) return null;
  const open = questions.filter((x) => !x.answer).length;
  return (
    <details className="rounded-xl bg-slate-100 p-3 text-sm" open>
      <summary className="font-semibold cursor-pointer">💬 שאלות על המודעה{open > 0 && ` · ${open} מחכות לתשובה`}</summary>
      <div className="space-y-3 mt-2">
        {questions.map((x) => (
          <div key={x.id}>
            <div className="break-words">{x.question}</div>
            {x.answer ? <div className="text-slate-500 whitespace-pre-wrap break-words">ענית: {x.answer}</div> : (
              <form onSubmit={(e) => answer(e, x.id)} className="flex gap-2 mt-1">
                <input className="input flex-1" name="answer" required maxLength={1000} placeholder="תשובה…" aria-label={`תשובה לשאלה: ${x.question}`} />
                <button className="btn-primary">שליחה</button>
              </form>
            )}
          </div>
        ))}
        {error && <p className="text-red-600">{error}</p>}
      </div>
    </details>
  );
}
