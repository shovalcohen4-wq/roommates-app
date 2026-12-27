import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';
import Modal from '../components/Modal';
import { errMsg } from '../lib/format';
import { addRoom, deleteRoom, loadTour, roomMedia } from '../lib/tour';
import { bearing, entryYaw, turnTo, WALK_FRAMES, type TourRoom, type TourStop } from '../lib/tourMap';
import type { Listing } from '../lib/types';

const KIND = { pano: '360°', photo: 'תמונה', walk: 'סרטון' };

/** צפייה בסיור; editable מוסיף העלאה ומחיקה של חדרים */
export default function Tour({ listing, editable, onClose }: { listing: Listing; editable: boolean; onClose: () => void }) {
  const [rooms, setRooms] = useState<TourStop[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [yaw, setYaw] = useState(0.5);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await loadTour(listing.id);
    if (error) return setError(errMsg(error));
    setRooms(data);
    if (data[0]) setYaw(entryYaw(data[0]));
    setCurrent(null);
  }, [listing.id]);
  useEffect(() => { load(); }, [load]);

  const room = rooms?.find((r) => r.id === current) ?? rooms?.[0];
  const nameOf = (id: string) => rooms?.find((r) => r.id === id)?.name ?? '';
  function go(to: string) {
    const target = rooms?.find((r) => r.id === to);
    if (!target || target === room) return;
    setYaw(entryYaw(target, room?.id));
    setCurrent(to);
  }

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
        {room && <Viewer key={room.id} room={room} yaw={yaw} setYaw={setYaw} nameOf={nameOf} go={go} />}
        {room && room.links.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {room.links.map((l) => <button key={l.to} className="btn-primary flex-1" onClick={() => go(l.to)}>מעבר ל{nameOf(l.to)}</button>)}
          </div>
        )}
        {rooms && room && rooms.length > 1 && <TourMap rooms={rooms} room={room} yaw={yaw} go={go} />}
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

const CELL = { w: 104, h: 60 };

/** מפת הדירה. לחיצה על חדר עוברת אליו; המניפה מראה לאן מסתכלים עכשיו */
function TourMap({ rooms, room, yaw, go }: { rooms: TourStop[]; room: TourStop; yaw: number; go: (id: string) => void }) {
  const W = (Math.max(...rooms.map((r) => r.pos.x)) + 1) * CELL.w, H = (Math.max(...rooms.map((r) => r.pos.y)) + 1) * CELL.h;
  const at = (r: TourStop) => ({ x: W - (r.pos.x + 0.5) * CELL.w, y: (r.pos.y + 0.5) * CELL.h });
  const me = at(room);
  // מכיילים לפי הפתח הראשון, כך שמבט אל הפתח מצביע על החדר שלו במפה
  const first = room.links[0], target = rooms.find((r) => r.id === first?.to);
  const angle = (yaw + (target ? bearing(room.pos, target.pos) - first.yaw : 0)) * 360;
  return (
    <div>
      <div className="flex justify-between text-sm"><b>מפת הדירה</b><span className="text-slate-500">לחצו על חדר כדי לעבור אליו</span></div>
      <svg className="tour-map" viewBox={`-20 -36 ${W + 40} ${H + 56}`} role="group" aria-label="מפת הדירה">
        {rooms.flatMap((r) => r.links.filter((l) => r.id < l.to).map((l) => {
          const a = at(r), b = at(rooms.find((x) => x.id === l.to)!);
          return <line key={r.id + l.to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#94a3b8" strokeWidth="3" strokeDasharray="5 5" />;
        }))}
        {room.kind === 'pano' && (
          <path d={`M${me.x} ${me.y} l-24 -52 a57 57 0 0 1 48 0 Z`} fill="#2f6fec" opacity=".3" transform={`rotate(${angle} ${me.x} ${me.y})`} />
        )}
        {rooms.map((r) => {
          const p = at(r), on = r === room;
          return (
            <g key={r.id} role="button" tabIndex={0} aria-label={`מעבר ל${r.name}`} aria-current={on} className="tour-map-room" onClick={() => go(r.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(r.id); } }}>
              <rect x={p.x - 46} y={p.y - 19} width="92" height="38" rx="10" fill={on ? '#2f6fec' : '#fff'} stroke={on ? '#2f6fec' : '#94a3b8'} strokeWidth="1.5" />
              <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize="13" fill={on ? '#fff' : '#1e293b'}>{r.name.length > 12 ? `${r.name.slice(0, 11)}…` : r.name}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** גרירה או חצים: סיבוב בתמונה, התקדמות בסרטון. +/−: זום. חץ למעלה: מעבר בפתח שמולנו */
function Viewer({ room, yaw, setYaw, nameOf, go }: {
  room: TourStop; yaw: number; setYaw: (y: number) => void; nameOf: (id: string) => string; go: (id: string) => void;
}) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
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
  const turn = (d: number) => setYaw(clampYaw(yaw + d));
  function forward() {
    const ahead = [...room.links].sort((a, b) => Math.abs(turnTo(yaw, a.yaw)) - Math.abs(turnTo(yaw, b.yaw)))[0];
    if (ahead && (!pano || Math.abs(turnTo(yaw, ahead.yaw)) < 0.12)) go(ahead.to);
  }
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
    else if (e.key === 'ArrowUp') { if (walk && frame < WALK_FRAMES - 1) step(1); else forward(); }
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

  // פתח שנמצא בשדה הראייה מקבל כפתור עליו; לשאר יש חץ בצד שאליו צריך להסתובב
  const doors = pano && w ? room.links.map((l) => ({ ...l, x: box.w / 2 + turnTo(yaw, l.yaw) * w })) : [];
  const visible = (d: { x: number }) => d.x > 50 && d.x < box.w - 50;

  return (
    <div>
      <div ref={stage} className="tour-stage" tabIndex={0} role="application" aria-label={`${room.name}. ${walk ? 'חץ למעלה ולמטה להתקדמות' : 'חצים ימינה ושמאלה לסיבוב, פלוס ומינוס לזום'}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onKeyDown={key}>
        {src && <div className="tour-img" style={{ backgroundImage: `url("${src}")`, ...image }} />}
        {!src && <div className="absolute inset-0 grid place-items-center text-white">{error || 'טוען…'}</div>}
        <span className="chip absolute top-2 right-2 bg-black/60 text-white" dir="rtl">{room.name} · {KIND[room.kind]}</span>
        {src && doors.filter(visible).map((d) => (
          <button key={d.to} type="button" dir="rtl" className="tour-door" style={{ left: d.x }} onClick={() => go(d.to)}><span aria-hidden="true">▲</span> {nameOf(d.to)}</button>
        ))}
        {src && (['left', 'right'] as const).map((side) => (
          <div key={side} className={`tour-edge ${side === 'left' ? 'left-2 items-start' : 'right-2 items-end'}`}>
            {doors.filter((d) => !visible(d) && (d.x < box.w / 2) === (side === 'left')).map((d) => (
              <button key={d.to} type="button" dir="ltr" aria-label={`להסתכל לכיוון ${nameOf(d.to)}`} onClick={() => setYaw(d.yaw)}>
                {side === 'left' && '◀ '}<bdi>{nameOf(d.to)}</bdi>{side === 'right' && ' ▶'}
              </button>
            ))}
          </div>
        ))}
        <div className="absolute bottom-2 right-2 flex gap-2">
          <button type="button" className="tour-btn" aria-label={walk ? 'צעד אחורה' : 'התרחקות'} onClick={() => (walk ? step(-2) : zoomBy(-0.25))}>{walk ? '▼' : '−'}</button>
          <button type="button" className="tour-btn" aria-label={walk ? 'צעד קדימה' : 'התקרבות'} onClick={() => (walk ? step(2) : zoomBy(0.25))}>{walk ? '▲' : '+'}</button>
        </div>
      </div>
      <p className="text-xs text-slate-500 mt-1">{walk ? 'גררו למעלה או לחצו ▲ כדי ללכת' : pano && room.links.length ? 'גררו כדי להסתכל מסביב, ולחצו על פתח כדי לעבור בו' : 'גררו כדי להסתכל מסביב'}</p>
    </div>
  );
}
