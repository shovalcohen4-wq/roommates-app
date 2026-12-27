import { getToken, request, type Result } from './api';
import { demoMedia, demoTour } from './demoTour';
import { layoutTour, WALK_FRAMES, type TourRoom, type TourStop } from './tourMap';

const isDemo = (id: string) => id.startsWith('demo-');

export async function loadTour(listing: string): Promise<Result<TourStop[]>> {
  if (isDemo(listing)) return { data: demoTour(listing), error: null };
  const res = await request<TourRoom[]>(`/api/tours?listing_id=${listing}`);
  return { ...res, data: layoutTour(res.data ?? []) };
}
export const deleteRoom = (id: string) => request(`/api/tours/${id}`, { method: 'DELETE' });

export async function roomMedia(id: string): Promise<string> {
  if (isDemo(id)) return demoMedia(id);
  const res = await fetch(`${(import.meta.env.VITE_API_URL as string).replace(/\/$/, '')}/api/tours/${id}/media`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) throw new Error('טעינת החדר נכשלה');
  return URL.createObjectURL(await res.blob());
}

export async function addRoom(listing: string, name: string, file: File, onProgress: (p: number) => void) {
  const m = await prepare(file, onProgress).catch(() => null);
  if (!m) return { error: { message: 'לא הצלחנו לקרוא את הקובץ. נסו תמונת JPG/PNG או סרטון MP4' } };
  const fd = new FormData();
  fd.append('listing_id', listing);
  fd.append('name', name);
  fd.append('kind', m.kind);
  fd.append('width', String(m.canvas.width));
  fd.append('height', String(m.canvas.height));
  const blob = await new Promise<Blob | null>((ok) => m.canvas.toBlob(ok, 'image/jpeg', m.kind === 'walk' ? 0.72 : 0.85));
  if (!blob) return { error: { message: 'עיבוד הקובץ נכשל' } };
  fd.append('file', blob, 'room.jpg');
  return request('/api/tours', { method: 'POST', body: fd });
}

const once = (el: HTMLElement, ev: string) => new Promise<void>((ok, bad) => {
  const timer = setTimeout(() => bad(new Error('timeout')), 15_000);
  el.addEventListener(ev, () => { clearTimeout(timer); ok(); }, { once: true });
  el.addEventListener('error', () => { clearTimeout(timer); bad(new Error('media')); }, { once: true });
});

function canvasOf(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  return { canvas, g: canvas.getContext('2d')! };
}

/** מקטין תמונה, או הופך סרטון לרצף פריימים אחד מתחת לשני */
async function prepare(file: File, onProgress: (p: number) => void) {
  const url = URL.createObjectURL(file);
  try {
    if (file.type.startsWith('video/')) {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto';
      const ready = once(v, 'loadeddata');
      v.src = url;
      await ready;
      const s = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
      const w = Math.round(v.videoWidth * s), h = Math.round(v.videoHeight * s);
      const { canvas, g } = canvasOf(w, h * WALK_FRAMES);
      for (let i = 0; i < WALK_FRAMES; i++) {
        const seeked = once(v, 'seeked');
        v.currentTime = 0.01 + (Math.max(0.05, v.duration - 0.1) * i) / (WALK_FRAMES - 1);
        await seeked;
        g.drawImage(v, 0, i * h, w, h);
        onProgress((i + 1) / WALK_FRAMES);
      }
      return { kind: 'walk' as const, canvas };
    }
    const img = new Image();
    const ready = once(img, 'load');
    img.src = url;
    await ready;
    const kind = img.naturalWidth / img.naturalHeight >= 2 ? ('pano' as const) : ('photo' as const);
    const s = Math.min(1, (kind === 'pano' ? 4096 : 2000) / Math.max(img.naturalWidth, img.naturalHeight));
    const { canvas, g } = canvasOf(img.naturalWidth * s, img.naturalHeight * s);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    onProgress(1);
    return { kind, canvas };
  } finally { URL.revokeObjectURL(url); }
}
