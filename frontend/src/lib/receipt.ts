import { request } from './api';
import type { ExpenseProposal } from './expenseIntent';

const MAX_SIDE = 1600;

/** מקטין תמונה וממיר ל-JPEG (גם HEIC, בדפדפן שיודע לקרוא אותו). PDF נשלח כמו שהוא. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === 'application/pdf') return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * s);
    canvas.height = Math.round(img.naturalHeight * s);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.88));
    if (!blob) throw new Error();
    return blob;
  } finally { URL.revokeObjectURL(url); }
}

export async function scanReceipt(apartmentId: string, file: File): Promise<ExpenseProposal> {
  const blob = await shrink(file).catch(() => { throw new Error('לא הצלחנו לפתוח את התמונה. נסו JPG, PNG או PDF'); });
  const fd = new FormData();
  fd.append('apartment_id', apartmentId);
  fd.append('file', blob, 'receipt');
  const r = await request<{ proposal: ExpenseProposal }>('/api/receipts/scan', { method: 'POST', body: fd });
  if (r.error) throw new Error(r.error.message);
  return r.data.proposal;
}
