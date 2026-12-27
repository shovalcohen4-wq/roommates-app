import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';
import Modal from '../components/Modal';
import { errMsg } from '../lib/format';
import { addRoom, deleteRoom, loadTour, roomMedia, WALK_FRAMES, type TourRoom } from '../lib/tour';
import type { Listing } from '../lib/types';

const KIND = { pano: '360°', photo: 'תמונה', walk: 'סרטון' };

/** צפייה בסיור; editable מוסיף העלאה ומחיקה של חדרים */
export default function Tour({ listing, editable, onClose }: { listing: Listing; editable: boolean; onClose: () => void }) {
  const [rooms, setRooms] = useState<TourRoom[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await loadTour(listing.id);
    if (error) setError(errMsg(error)); else setRooms(data);
  }, [listing.id]);
  useEffect(() => { load(); }, [load]);

  const index = Math.max(0, rooms?.findIndex((r) => r.id === current) ?? 0);
  const room = rooms?.[index];
  const next = rooms?.[index + 1];

  async function remove(r: TourRoom) {
    if (!confirm(`למחוק את "${r.name}" מהסיור?`)) return;
    const { error } = await deleteRoom(r.id);
    if (error) setError(errMsg(error));
    load();
  }

  return (
    <Modal title={`סיור וירטואלי · ${listing.city}`} onClose={onClose}>
      <div className="space-y-3">
        {rooms?.length === 0 && <p className="text-slate-500">עדיין אין חדרים בסיור.</p>}
        {room && <Viewer key={room.id} room={room} onEnd={next && (() => setCurrent(next.id))} />}
        {next && <button className="btn-primary w-full" onClick={() => setCurrent(next.id)}>מעבר ל{next.name}</button>}
        {rooms && rooms.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {rooms.map((r) => (
              <button key={r.id} aria-current={r === room} className={`chip ${r === room ? 'bg-brand-500 text-white' : 'bg-slate-100'}`} onClick={() => setCurrent(r.id)}>{r.name}</button>
            ))}
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        {editable && rooms && (
          <>
            {rooms.map((r) => (
              <div key={r.id} className="flex justify-between text-sm">
                <span>{r.name} · {KIND[r.kind]}</span>
                <button className="text-red-600" onClick={() => remove(r)}>מחיקה</button>
              </div>
            ))}
            <AddRoom listing={listing.id} onAdded={load} />
          </>
        )}
      </div>
    </Modal>
  );
}

function AddRoom({ listing, onAdded }: { listing: string; onAdded: () => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, fd = new FormData(form);
    setError('');
    setProgress(0);
    const { error } = await addRoom(listing, String(fd.get('name')).trim(), fd.get('file') as File, setProgress);
    setProgress(null);
    if (error) return setError(errMsg(error));
    form.reset();
    onAdded();
  }

  return (
    <form onSubmit={submit} className="border-t border-slate-100 pt-3 space-y-2">
      <b>הוספת חדר</b>
      <input className="input" name="name" required maxLength={40} placeholder="סלון, מטבח, חדר שינה…" aria-label="שם החדר" />
      <input className="text-sm" name="file" type="file" required accept="image/*,video/*" aria-label="תמונה או סרטון" />
      <p className="text-xs text-slate-500">תמונה רגילה, תמונה פנורמית (360°) או סרטון קצר של הליכה בחדר.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-ghost w-full" disabled={progress !== null}>
        {progress === null ? 'הוספה לסיור' : `מעבד ומעלה… ${Math.round(progress * 100)}%`}
      </button>
    </form>
  );
}

/** גרירה או חצים: סיבוב בתמונה, התקדמות בסרטון. גלילה או +/−: זום */
function Viewer({ room, onEnd }: { room: TourRoom; onEnd?: () => void }) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  const [yaw, setYaw] = useState(0.5);
  const [zoom, setZoom] = useState(1);
  const [frame, setFrame] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; yaw: number; frame: number } | null>(null);
  const walk = room.kind === 'walk', pano = room.kind === 'pano';

  useEffect(() => {
    let url = '', live = true;
    roomMedia(room.id).then((u) => { url = u; if (live) setSrc(u); else URL.revokeObjectURL(u); }, (e) => live && setError(errMsg(e)));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [room.id]);

  useEffect(() => {
    const o = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(stage.current!);
    return () => o.disconnect();
  }, []);

  const h1 = walk ? room.height / WALK_FRAMES : room.height;
  const scale = pano ? (box.h / h1) * zoom : (walk ? Math.min : Math.max)(box.w / room.width, box.h / h1) * (walk ? 1 : zoom);
  const w = room.width * scale, h = h1 * scale;
  const clampYaw = (y: number) => {
    if (pano || !w) return ((y % 1) + 1) % 1;
    const half = Math.min(0.5, box.w / 2 / w);
    return Math.max(half, Math.min(1 - half, y));
  };
  const turn = (d: number) => setYaw((y) => clampYaw(y + d));
  const step = (d: number) => setFrame((f) => Math.max(0, Math.min(WALK_FRAMES - 1, f + d)));
  const zoomBy = (d: number) => setZoom((z) => Math.max(1, Math.min(2.5, z + d)));

  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button,input')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, yaw: clampYaw(yaw), frame };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (walk) setFrame(Math.max(0, Math.min(WALK_FRAMES - 1, d.frame + Math.round((d.y - e.clientY) / 14))));
    else setYaw(clampYaw(d.yaw - (e.clientX - d.x) / w));
  };
  const key = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowLeft' && !walk) turn(-0.04);
    else if (e.key === 'ArrowRight' && !walk) turn(0.04);
    else if (e.key === 'ArrowUp') { if (walk && frame < WALK_FRAMES - 1) step(1); else onEnd?.(); }
    else if (e.key === 'ArrowDown' && walk) step(-1);
    else if ((e.key === '+' || e.key === '=') && !walk) zoomBy(0.25);
    else if (e.key === '-' && !walk) zoomBy(-0.25);
    else return;
    e.preventDefault();
  };

  // מסך צר מהתמונה: מראים את החלק שסביב yaw. סרטון ממורכז ונחתך לפריים אחד
  const x = walk ? 0 : box.w / 2 - clampYaw(yaw) * w;
  const image = walk
    ? { left: (box.w - w) / 2, top: (box.h - h) / 2, right: 'auto', bottom: 'auto', width: w, height: h, backgroundSize: `${w}px ${h * WALK_FRAMES}px`, backgroundPosition: `0 ${-frame * h}px` }
    : { backgroundSize: `${w}px ${h}px`, backgroundPosition: `${x}px ${(box.h - h) / 2}px`, backgroundRepeat: pano ? 'repeat-x' : 'no-repeat' };

  return (
    <div>
      <div ref={stage} className="tour-stage" tabIndex={0} role="application" aria-label={`${room.name}. ${walk ? 'חץ למעלה ולמטה להתקדמות' : 'חצים ימינה ושמאלה לסיבוב, פלוס ומינוס לזום'}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onKeyDown={key}>
        {src && <div className="tour-img" style={{ backgroundImage: `url("${src}")`, ...image }} />}
        {!src && <div className="absolute inset-0 grid place-items-center text-white">{error || 'טוען…'}</div>}
        <span className="chip absolute top-2 right-2 bg-black/60 text-white" dir="rtl">{room.name} · {KIND[room.kind]}</span>
        <div className="absolute bottom-2 right-2 flex gap-2">
          <button type="button" className="tour-btn" aria-label={walk ? 'צעד אחורה' : 'התרחקות'} onClick={() => (walk ? step(-2) : zoomBy(-0.25))}>{walk ? '▼' : '−'}</button>
          <button type="button" className="tour-btn" aria-label={walk ? 'צעד קדימה' : 'התקרבות'} onClick={() => (walk ? step(2) : zoomBy(0.25))}>{walk ? '▲' : '+'}</button>
        </div>
      </div>
      <p className="text-xs text-slate-500 mt-1">{walk ? 'גררו למעלה או לחצו ▲ כדי ללכת' : 'גררו כדי להסתכל מסביב'}</p>
    </div>
  );
}
