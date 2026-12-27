import { WALK_FRAMES, type TourStop } from './tourMap';

// סיורים למודעות הדוגמה. התמונות מצוירות בדפדפן, מאותו קוד של אב-הטיפוס (index.html).
type Ctx = CanvasRenderingContext2D;
interface Spec {
  id: string; name: string; kind: 'pano' | 'walk'; theme: { wall: string; floor: string }; pos: { x: number; y: number };
  rug?: number; links?: string[];
  /** שישה מקומות מסביב לחדר, כל 60°. "doorway:<חדר>" הוא פתח לחדר אחר */
  items?: string[];
}
const PANO = { w: 2400, h: 600 };
const WALK = { w: 640, h: 400 * WALK_FRAMES };

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}
function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16), c = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
function rrect(g: Ctx, x: number, y: number, w: number, h: number, r: number) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
const DRAW: Record<string, (g: Ctx, x: number, fy: number) => void> = {
  window(g, x) { g.fillStyle = '#fff'; g.fillRect(x - 125, 110, 250, 200); const s = g.createLinearGradient(0, 120, 0, 300); s.addColorStop(0, '#8ec5ec'); s.addColorStop(1, '#e3f2fb'); g.fillStyle = s; g.fillRect(x - 115, 120, 230, 180); g.fillStyle = '#7fa86a'; g.fillRect(x - 115, 262, 230, 38); g.fillStyle = '#fff'; g.fillRect(x - 3, 120, 6, 180); g.fillRect(x - 115, 205, 230, 5); g.fillStyle = 'rgba(214,170,140,.85)'; g.fillRect(x - 152, 96, 34, 244); g.fillRect(x + 118, 96, 34, 244); },
  doorway(g, x, fy) { g.fillStyle = '#fff'; g.fillRect(x - 70, fy - 300, 140, 300); const d = g.createLinearGradient(0, fy - 290, 0, fy); d.addColorStop(0, '#fff3dc'); d.addColorStop(1, '#bfae92'); g.fillStyle = d; g.fillRect(x - 58, fy - 290, 116, 290); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x - 58, fy - 290, 10, 290); },
  sofa(g, x, fy) { g.fillStyle = '#5f7f8c'; rrect(g, x - 160, fy - 125, 320, 70, 14); rrect(g, x - 175, fy - 88, 350, 76, 16); g.fillStyle = '#4c6874'; g.fillRect(x - 150, fy - 12, 12, 12); g.fillRect(x + 138, fy - 12, 12, 12); g.fillStyle = '#e9c46a'; rrect(g, x - 120, fy - 116, 60, 45, 10); g.fillStyle = '#e76f51'; rrect(g, x + 60, fy - 116, 60, 45, 10); },
  tv(g, x, fy) { g.fillStyle = '#6b4f3a'; g.fillRect(x - 130, fy - 70, 260, 70); g.fillStyle = '#1f2326'; g.fillRect(x - 110, fy - 232, 220, 126); g.fillStyle = '#2c3b45'; g.fillRect(x - 104, fy - 226, 208, 114); },
  plant(g, x, fy) { g.fillStyle = '#b5653f'; g.fillRect(x - 28, fy - 70, 56, 70); g.fillStyle = '#3f8f5a'; [[0, -150, 46], [-34, -118, 36], [34, -120, 38], [0, -95, 34]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(x + dx, fy + dy, r, 0, 7); g.fill(); }); },
  picture(g, x) { g.fillStyle = '#3d3a36'; g.fillRect(x - 85, 130, 170, 120); g.fillStyle = '#f4a261'; g.fillRect(x - 75, 140, 150, 100); g.fillStyle = '#2a9d8f'; g.beginPath(); g.moveTo(x - 75, 240); g.lineTo(x - 10, 170); g.lineTo(x + 75, 240); g.fill(); },
  counter(g, x, fy) { g.fillStyle = '#f3f1ec'; g.fillRect(x - 190, 120, 380, 95); g.strokeStyle = '#d6d1c6'; g.lineWidth = 3; for (let i = -1; i <= 1; i++) g.strokeRect(x + i * 127 - 63, 124, 126, 87); g.fillStyle = '#6d8f8a'; g.fillRect(x - 190, fy - 130, 380, 130); g.fillStyle = '#3a3a3a'; g.fillRect(x - 200, fy - 138, 400, 12); g.fillStyle = '#c9d4d2'; g.fillRect(x - 60, fy - 160, 80, 22); g.strokeStyle = '#557570'; for (let i = -1; i <= 1; i++) g.strokeRect(x + i * 127 - 60, fy - 120, 120, 110); },
  fridge(g, x, fy) { g.fillStyle = '#dfe3e4'; rrect(g, x - 65, fy - 300, 130, 300, 10); g.fillStyle = '#b8bfc1'; g.fillRect(x - 65, fy - 190, 130, 4); g.fillRect(x + 40, fy - 270, 6, 60); g.fillRect(x + 40, fy - 170, 6, 80); },
  table(g, x, fy) { g.fillStyle = '#c4a484'; [-160, 160].forEach(d => { g.fillRect(x + d - 25, fy - 150, 50, 80); g.fillRect(x + d - 25, fy - 70, 50, 10); g.fillRect(x + d - 22, fy - 60, 8, 60); g.fillRect(x + d + 14, fy - 60, 8, 60); }); g.fillStyle = '#8b6b4a'; g.fillRect(x - 130, fy - 110, 260, 16); g.fillRect(x - 115, fy - 94, 12, 94); g.fillRect(x + 103, fy - 94, 12, 94); g.fillStyle = '#e9c46a'; g.beginPath(); g.arc(x, fy - 124, 14, 0, 7); g.fill(); },
  shelf(g, x) { g.fillStyle = '#8b6b4a'; [170, 240].forEach(y => g.fillRect(x - 110, y, 220, 10)); const cols = ['#264653', '#e76f51', '#2a9d8f', '#e9c46a', '#8d99ae']; for (let i = 0; i < 9; i++) { g.fillStyle = cols[i % 5]; g.fillRect(x - 100 + i * 22, i % 2 ? 128 : 134, 16, i % 2 ? 42 : 36); g.fillRect(x - 100 + i * 22, i % 3 ? 200 : 206, 16, i % 3 ? 40 : 34); } },
  bed(g, x, fy) { g.fillStyle = '#7a5c43'; g.fillRect(x - 170, fy - 190, 340, 120); g.fillStyle = '#fff'; rrect(g, x - 175, fy - 100, 350, 60, 10); g.fillStyle = '#9db4c0'; rrect(g, x - 175, fy - 80, 350, 70, 12); g.fillStyle = '#f7f3ec'; rrect(g, x - 150, fy - 130, 110, 40, 12); rrect(g, x + 40, fy - 130, 110, 40, 12); g.fillStyle = '#7a5c43'; g.fillRect(x - 175, fy - 12, 14, 12); g.fillRect(x + 161, fy - 12, 14, 12); },
  wardrobe(g, x, fy) { g.fillStyle = '#c8b29a'; g.fillRect(x - 110, fy - 320, 220, 320); g.strokeStyle = '#a8927a'; g.lineWidth = 3; g.strokeRect(x - 104, fy - 314, 104, 300); g.strokeRect(x, fy - 314, 104, 300); g.fillStyle = '#6d5a48'; g.fillRect(x - 14, fy - 180, 5, 40); g.fillRect(x + 9, fy - 180, 5, 40); },
  desk(g, x, fy) { g.fillStyle = '#d9c3a5'; g.fillRect(x - 120, fy - 130, 240, 14); g.fillRect(x - 110, fy - 116, 10, 116); g.fillRect(x + 100, fy - 116, 10, 116); g.fillStyle = '#333'; g.fillRect(x - 50, fy - 215, 100, 65); g.fillRect(x - 6, fy - 150, 12, 20); g.fillStyle = '#457b9d'; rrect(g, x - 40, fy - 95, 80, 60, 10); g.fillRect(x - 6, fy - 35, 12, 35); },
  rug(g, x, fy) { g.fillStyle = 'rgba(231,111,81,.35)'; g.beginPath(); g.ellipse(x, fy + 120, 260, 55, 0, 0, 7); g.fill(); },
};

const DEMO_TOURS: Record<string, Spec[]> = {
  'demo-1': [
    { id: 'hall', name: 'מסדרון הכניסה', kind: 'walk', theme: { wall: '#ebe3d5', floor: '#b98f62' }, pos: { x: 0, y: 1 }, links: ['living'] },
    { id: 'living', name: 'סלון', kind: 'pano', theme: { wall: '#efe7da', floor: '#b98f62' }, rug: 200, items: ['sofa', 'doorway:hall', 'window', 'tv', 'doorway:kitchen', 'doorway:bedroom'], pos: { x: 1, y: 1 } },
    { id: 'kitchen', name: 'מטבח', kind: 'pano', theme: { wall: '#e4ecea', floor: '#cfc6b8' }, items: ['doorway:living', 'counter', 'window', 'fridge', 'table', 'shelf'], pos: { x: 2, y: 1 } },
    { id: 'bedroom', name: 'חדר שינה', kind: 'pano', theme: { wall: '#e5e8f1', floor: '#a98463' }, rug: 600, items: ['doorway:living', 'bed', 'window', 'wardrobe', 'desk', 'plant'], pos: { x: 1, y: 0 } },
  ],
  'demo-2': [
    { id: 'hall', name: 'מסדרון הכניסה', kind: 'walk', theme: { wall: '#e4e7ef', floor: '#c2a27f' }, pos: { x: 0, y: 1 }, links: ['living'] },
    { id: 'living', name: 'סלון משותף', kind: 'pano', theme: { wall: '#f0e9df', floor: '#c2a27f' }, rug: 200, items: ['sofa', 'doorway:hall', 'shelf', 'window', 'doorway:kitchen', 'doorway:room'], pos: { x: 1, y: 1 } },
    { id: 'kitchen', name: 'מטבח', kind: 'pano', theme: { wall: '#e4ecea', floor: '#cfc6b8' }, items: ['doorway:living', 'counter', 'window', 'table', 'fridge', 'plant'], pos: { x: 2, y: 1 } },
    { id: 'room', name: 'החדר הפנוי', kind: 'pano', theme: { wall: '#f3e8e1', floor: '#b08a66' }, rug: 600, items: ['doorway:living', 'bed', 'window', 'wardrobe', 'desk', 'picture'], pos: { x: 1, y: 0 } },
  ],
};

export function demoTour(listing: string): TourStop[] {
  return (DEMO_TOURS[listing] ?? []).map((r) => ({
    id: `${listing}/${r.id}`, name: r.name, kind: r.kind, pos: r.pos,
    width: r.kind === 'walk' ? WALK.w : PANO.w, height: r.kind === 'walk' ? WALK.h : PANO.h,
    links: r.links?.map((to) => ({ to: `${listing}/${to}`, yaw: 0 }))
      ?? r.items!.flatMap((it, k) => (it.startsWith('doorway:') ? [{ to: `${listing}/${it.slice(8)}`, yaw: (200 + k * 400) / PANO.w }] : [])),
  }));
}

export function demoMedia(id: string): string {
  const [listing, room] = id.split('/');
  const spec = DEMO_TOURS[listing].find((r) => r.id === room)!;
  return spec.kind === 'walk' ? drawWalk(spec) : drawPano(spec);
}

function drawPano(spec: Spec) {
  const W = PANO.w, H = PANO.h, hz = 400, top = 70, { c, g } = canvas(W, H), t = spec.theme;
  g.fillStyle = '#f7f4ef'; g.fillRect(0, 0, W, top);
  for (let i = 0; i < 4; i++) { g.fillStyle = shade(t.wall, i % 2 ? -10 : 0); g.fillRect(i * 600, top, 600, hz - top); }
  for (let i = 0; i <= 4; i++) { const sg = g.createLinearGradient(i * 600 - 40, 0, i * 600 + 40, 0); sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(.5, 'rgba(0,0,0,.10)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sg; g.fillRect(i * 600 - 40, top, 80, hz - top); }
  g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(0, top, W, 6);
  const fg = g.createLinearGradient(0, hz, 0, H); fg.addColorStop(0, shade(t.floor, -18)); fg.addColorStop(1, t.floor); g.fillStyle = fg; g.fillRect(0, hz, W, H - hz);
  g.strokeStyle = 'rgba(0,0,0,.07)'; g.lineWidth = 2; for (let y = hz + 14, k = 0; y < H; y += 14 + k * 3, k++) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.fillStyle = '#fff'; g.fillRect(0, hz - 10, W, 10);
  if (spec.rug) DRAW.rug(g, spec.rug, hz);
  spec.items?.forEach((it, k) => DRAW[it.split(':')[0]](g, 200 + k * 400, hz));
  g.fillStyle = 'rgba(255,250,230,.9)'; [300, 1500].forEach(x => { g.beginPath(); g.ellipse(x, top - 18, 60, 10, 0, 0, 7); g.fill(); });
  return c.toDataURL('image/jpeg', 0.85);
}
function drawWalk(spec: Spec) {
  const W = 1280, H = 800, { c, g } = canvas(W, H), wall = spec.theme.wall, floor = spec.theme.floor;
  const L = (d: number) => ({ x: 510 * d, top: 250 * d, bot: 800 - 230 * d }), R = (d: number) => ({ x: W - 510 * d, top: 250 * d, bot: 800 - 230 * d });
  const poly = (pts: number[][], fill: string | CanvasGradient) => { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
  const quad = (S: typeof L, d1: number, d2: number, h0: number, h1: number, fill: string) => { const a = S(d1), b = S(d2), y = (p: { top: number; bot: number }, f: number) => p.bot - (p.bot - p.top) * f; poly([[a.x, y(a, h0)], [b.x, y(b, h0)], [b.x, y(b, h1)], [a.x, y(a, h1)]], fill); };
  poly([[0, 0], [W, 0], [770, 250], [510, 250]], '#f7f4ef');
  const fg = g.createLinearGradient(0, 570, 0, H); fg.addColorStop(0, shade(floor, -30)); fg.addColorStop(1, floor);
  poly([[0, H], [W, H], [770, 570], [510, 570]], fg);
  g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 2; for (let i = 0; i <= 12; i++) { g.beginPath(); g.moveTo(510 + 260 * i / 12, 570); g.lineTo(W * i / 12, H); g.stroke(); }
  poly([[0, 0], [510, 250], [510, 570], [0, H]], shade(wall, -8));
  poly([[W, 0], [770, 250], [770, 570], [W, H]], shade(wall, -20));
  poly([[510, 250], [770, 250], [770, 570], [510, 570]], wall);
  const dg = g.createLinearGradient(0, 360, 0, 570); dg.addColorStop(0, '#fff6e2'); dg.addColorStop(1, '#d8c7a8');
  g.fillStyle = '#fff'; g.fillRect(585, 355, 110, 215); g.fillStyle = dg; g.fillRect(593, 363, 94, 207);
  quad(L, .28, .42, 0, .78, '#fff'); quad(L, .29, .41, 0, .75, '#9c6a48');
  quad(R, .55, .66, 0, .78, '#fff'); quad(R, .56, .65, 0, .75, '#9c6a48');
  quad(L, .6, .72, .45, .72, '#3d3a36'); quad(L, .61, .71, .48, .69, '#f4a261');
  quad(R, .18, .34, .42, .74, '#3d3a36'); quad(R, .19, .33, .45, .71, '#2a9d8f');
  g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, H - 4); g.lineTo(510, 566); g.moveTo(W, H - 4); g.lineTo(770, 566); g.stroke();
  g.fillStyle = 'rgba(255,248,220,.95)'; [.15, .45, .75].forEach(d => { g.beginPath(); g.ellipse(640, 250 * d + 14 * (1 - d), 70 * (1 - d * .65), 12 * (1 - d * .6), 0, 0, 7); g.fill(); });
  // מתקרבים אל סוף המסדרון, פריים אחרי פריים, אחד מתחת לשני
  const { w: fw } = WALK, fh = WALK.h / WALK_FRAMES, strip = canvas(fw, WALK.h);
  for (let i = 0; i < WALK_FRAMES; i++) {
    const s = 1 + (1.7 * i) / (WALK_FRAMES - 1), sw = W / s, sh = H / s;
    strip.g.drawImage(c, 640 - sw / 2, 410 - sh * 0.5125, sw, sh, 0, i * fh, fw, fh);
  }
  return strip.c.toDataURL('image/jpeg', 0.8);
}
