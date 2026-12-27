/** חגיגת סגירת עסקה: באנר, זיקוקים ומחיאות כפיים. הכול נוצר בדפדפן, בלי קבצים חיצוניים. */
export function celebrate(text: string) {
  const banner = document.createElement('div');
  banner.className = 'deal-banner';
  banner.setAttribute('role', 'status');
  const title = document.createElement('b');
  title.textContent = '🎆 נסגרה עסקה! 👏';
  banner.append(title, text);
  document.body.append(banner);
  setTimeout(() => banner.remove(), 4500);
  // בתצוגה פשוטה או כשהמשתמש ביקש פחות תנועה — רק הבאנר
  if (document.documentElement.classList.contains('a11y-simple')) return;
  applause(4);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) fireworks(4200);
}

let running = false;
function fireworks(ms: number) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx || running) return;
  running = true;
  canvas.className = 'deal-fireworks';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const dpr = window.devicePixelRatio || 1;
  const W = (canvas.width = innerWidth * dpr), H = (canvas.height = innerHeight * dpr);
  const COLORS = ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb', '#ff9100', '#ffffff'];
  type P = { x: number; y: number; vx: number; vy: number; col: string; v: number };
  let rockets: P[] = [], sparks: P[] = [], next = 0;
  const end = performance.now() + ms;

  const launch = () => rockets.push({
    x: W * (0.15 + Math.random() * 0.7), y: H, vx: 0, vy: -H * (0.016 + Math.random() * 0.006),
    v: H * (0.15 + Math.random() * 0.3), col: COLORS[Math.floor(Math.random() * COLORS.length)],
  });
  const burst = (r: P) => {
    const n = 60 + Math.floor(Math.random() * 40), speed = 3 + Math.random() * 3;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n, v = speed * (0.5 + Math.random() * 0.5) * dpr;
      sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, v: 1, col: r.col });
    }
  };
  const dot = (p: P, size: number) => { ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, size * dpr, 0, 7); ctx.fill(); };

  requestAnimationFrame(function frame(t) {
    if (t < end && t > next) { launch(); if (Math.random() < 0.4) launch(); next = t + 280 + Math.random() * 320; }
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    rockets = rockets.filter((r) => {
      r.y += r.vy; r.vy *= 0.985; dot(r, 2.5);
      if (r.y > r.v && r.vy < -1) return true;
      burst(r);
      return false;
    });
    sparks = sparks.filter((p) => {
      p.x += p.vx; p.y += p.vy; p.vx *= 0.97; p.vy = p.vy * 0.97 + 0.06 * dpr; p.v -= 0.014; // v = חיים שנותרו
      if (p.v <= 0) return false;
      ctx.globalAlpha = p.v; dot(p, 2);
      return true;
    });
    if (t < end || rockets.length || sparks.length) requestAnimationFrame(frame);
    else { canvas.remove(); running = false; }
  });
}

/** קהל: הרבה "מחיאות" — פרצי רעש קצרים שמתגברים ואז נחלשים */
function applause(sec: number) {
  try {
    const audio = new AudioContext(), sr = audio.sampleRate, len = Math.floor(sr * sec);
    const buf = audio.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let k = 0; k < 18; k++) {
        const rate = 3.2 + Math.random() * 2.2, gain = 0.25 + Math.random() * 0.35;
        for (let t = Math.random() * 0.25; t < sec - 0.05; t += (0.8 + Math.random() * 0.4) / rate) {
          const env = Math.min(1, t / 0.5) * Math.min(1, (sec - t) / 1.4);
          const start = Math.floor(t * sr), n = Math.floor(sr * (0.012 + Math.random() * 0.01));
          for (let i = 0; i < n && start + i < len; i++) d[start + i] += (Math.random() * 2 - 1) * gain * env * Math.exp(-i / (n / 4));
        }
      }
    }
    const src = audio.createBufferSource(), band = audio.createBiquadFilter(), vol = audio.createGain();
    src.buffer = buf; band.type = 'bandpass'; band.frequency.value = 1800; band.Q.value = 0.6; vol.gain.value = 0.5;
    src.connect(band).connect(vol).connect(audio.destination);
    src.onended = () => void audio.close();
    src.start();
  } catch { /* הדפדפן חסם שמע — הזיקוקים עדיין יופיעו */ }
}
