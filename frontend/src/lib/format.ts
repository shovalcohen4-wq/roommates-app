export const ils = (n: number | string) =>
  new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 2 }).format(Number(n));

export const date = (d: string | Date) =>
  new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short' }).format(new Date(d));

export const dateTime = (d: string | Date) =>
  new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(d));

export const monthLabel = (d: string | Date) =>
  new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(new Date(d));

/** YYYY-MM-01 של החודש הנוכחי + offset */
export const monthKey = (offset = 0) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const ISSUE_STATUS: Record<string, { label: string; cls: string }> = {
  open: { label: 'פתוחה', cls: 'bg-red-100 text-red-700' },
  in_progress: { label: 'בטיפול', cls: 'bg-amber-100 text-amber-700' },
  technician_sent: { label: 'נשלח בעל מקצוע', cls: 'bg-blue-100 text-blue-700' },
  closed: { label: 'טופלה', cls: 'bg-emerald-100 text-emerald-700' },
};

export const errMsg = (e: unknown) =>
  (e as { message?: string })?.message ?? 'אירעה שגיאה';
