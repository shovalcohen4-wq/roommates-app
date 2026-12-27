import { useEffect, useRef, useState } from 'react';

const KEY = 'a11y-settings';
const STEPS = [0.85, 1, 1.15, 1.3, 1.5];
const SIMPLE_SIZE = 1.3;
const OFF = { size: 1, simple: false, contrast: false, invert: false, gray: false, links: false, dark: false, font: false, spacing: false };
type Settings = typeof OFF;
type Toggle = Exclude<keyof Settings, 'size'>;

const OPTIONS: { key: Toggle; icon: string; label: string }[] = [
  { key: 'contrast', icon: '◐', label: 'ניגודיות צבעים גבוהה' },
  { key: 'invert', icon: '⇄', label: 'היפוך צבעים' },
  { key: 'gray', icon: '▒', label: 'גווני אפור' },
  { key: 'links', icon: '🔗', label: 'הדגשת קישורים וכפתורים' },
  { key: 'dark', icon: '☾', label: 'מצב כהה' },
  { key: 'font', icon: 'Aa', label: 'גופן קריא' },
  { key: 'spacing', icon: '↕', label: 'ריווח שורות ואותיות' },
];

function read(): Settings {
  try {
    const s = { ...OFF, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } as Settings;
    return STEPS.includes(s.size) ? s : { ...s, size: 1 };
  } catch { return OFF; }
}

/** תפריט נגישות — מופיע בכל המסכים, גם לפני התחברות. ההגדרות נשמרות בדפדפן. */
export default function A11yMenu() {
  const [s, setS] = useState(read);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const fab = useRef<HTMLButtonElement>(null);
  // תצוגה פשוטה מוסיפה טקסט גדול והדגשות, בלי למחוק את הבחירות האישיות
  const size = s.simple ? Math.max(s.size, SIMPLE_SIZE) : s.size;
  const step = STEPS.indexOf(size);
  const active = (Object.keys(OFF) as (keyof Settings)[]).some((k) => s[k] !== OFF[k]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.fontSize = size === 1 ? '' : `${size * 100}%`;
    for (const k of ['simple', 'contrast', 'invert', 'dark', 'font', 'spacing'] as const) root.classList.toggle(`a11y-${k}`, s[k]);
    root.classList.toggle('a11y-links', s.links || s.simple);
    root.style.filter = [s.invert && 'invert(1) hue-rotate(180deg)', s.gray && 'grayscale(1)'].filter(Boolean).join(' ');
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* נשמר רק לביקור הזה */ }
  }, [s, size]);

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLButtonElement>('[aria-pressed]')?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); fab.current?.focus(); } };
    const outside = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', key);
    document.addEventListener('mousedown', outside);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', outside); };
  }, [open]);

  const toggle = (k: Toggle) => setS((v) => ({ ...v, [k]: !v[k] }));
  const resize = (d: number) => setS((v) => ({ ...v, size: STEPS[Math.max(0, Math.min(STEPS.length - 1, step + d))] }));

  return (
    <div ref={box} className="a11y-box">
      {open && (
        <div id="a11y-panel" className="a11y-panel" role="dialog" aria-label="הגדרות נגישות">
          <div className="flex justify-between items-center mb-2">
            <b>נגישות</b>
            <button className="px-2" aria-label="סגירת תפריט הנגישות" onClick={() => { setOpen(false); fab.current?.focus(); }}>✕</button>
          </div>
          <button className="a11y-opt" aria-pressed={s.simple} onClick={() => toggle('simple')}>
            <span aria-hidden="true">✦</span>
            <span className="a11y-text"><b>תצוגה פשוטה</b><small className="block">טקסט גדול, כפתורים ברורים ופחות עומס</small></span>
          </button>
          <p className="text-xs my-2" aria-live="polite">גודל טקסט: {Math.round(size * 100)}%</p>
          <div className="flex gap-1">
            <button className="a11y-opt" disabled={step === STEPS.length - 1} onClick={() => resize(1)}>A+ הגדלה</button>
            <button className="a11y-opt" disabled={step <= (s.simple ? STEPS.indexOf(SIMPLE_SIZE) : 0)} onClick={() => resize(-1)}>A− הקטנה</button>
          </div>
          {OPTIONS.map((o) => (
            <button key={o.key} className="a11y-opt" aria-pressed={s[o.key] || (o.key === 'links' && s.simple)}
              disabled={o.key === 'links' && s.simple} onClick={() => toggle(o.key)}>
              <span aria-hidden="true">{o.icon}</span><span className="a11y-text">{o.label}</span>
            </button>
          ))}
          <button className="a11y-opt a11y-reset" onClick={() => setS(OFF)}>איפוס הגדרות הנגישות</button>
        </div>
      )}
      <button ref={fab} className="a11y-fab" title="נגישות" aria-expanded={open} aria-controls="a11y-panel"
        aria-label={active ? 'תפריט נגישות (יש הגדרות פעילות)' : 'תפריט נגישות'} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" /><circle cx="12" cy="6.6" r="1.7" fill="currentColor" stroke="none" />
          <path d="M6.5 9.4l5.5 1.1 5.5-1.1M12 10.5v3.8M12 14.3l-2.6 4.6M12 14.3l2.6 4.6" />
        </svg>
        {active && <span className="a11y-dot" aria-hidden="true" />}
      </button>
    </div>
  );
}
