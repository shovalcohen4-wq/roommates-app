// לקוח ה-API של השרת (backend). שומר על אותו סגנון קריאה שהיה עם Supabase:
//   const { data, error } = await db.from('tasks').select('*').eq('apartment_id', id).order('due_date')
// כל ההרשאות נאכפות בשרת ובמסד (RLS) — כאן אין שום לוגיקת אבטחה.

export const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');
export const isConfigured = Boolean(API);

const TOKEN = 'auth-token';
export const getToken = () => { try { return localStorage.getItem(TOKEN); } catch { return null; } };
export const setToken = (t: string | null) => {
  try { t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN); } catch { /* ignore */ }
  window.dispatchEvent(new Event('auth-changed'));
};

export interface ApiError { message: string; status: number }
export interface Result<T> { data: T; error: ApiError | null; count?: number | null }

export async function request<T>(path: string, init: RequestInit = {}): Promise<Result<T>> {
  const headers = new Headers(init.headers);
  const t = getToken();
  if (t) headers.set('Authorization', `Bearer ${t}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  try {
    const res = await fetch(`${API}${path}`, { ...init, headers });
    const body = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
    if (res.status === 401 && t && (path === '/api/auth/me' || !path.startsWith('/api/auth/'))) setToken(null);
    if (!res.ok) return { data: null as T, error: { message: body?.error ?? 'אירעה שגיאה', status: res.status } };
    return { data: (body?.data ?? body) as T, error: null, count: body?.count };
  } catch {
    return { data: null as T, error: { message: 'אין חיבור לשרת', status: 0 } };
  }
}

type Val = string | number | boolean | null | Record<string, unknown> | (string | number)[];
type Op = 'select' | 'insert' | 'update' | 'delete';

class Query<T = any> implements PromiseLike<Result<T>> {
  private q: Record<string, unknown>;
  private mode: 'many' | 'single' | 'maybe' = 'many';

  constructor(table: string) {
    this.q = { table, op: 'select', filters: [] as unknown[], order: [] as unknown[] };
  }

  private set(op: Op, values?: Record<string, unknown>) {
    this.q.op = op;
    if (values) this.q.values = values;
    return this;
  }

  select(columns = '*', opts?: { count?: 'exact'; head?: boolean }) {
    if (this.q.op === 'select') {
      this.q.columns = columns === '*' ? '*' : columns.split(',').map((c) => c.trim());
      if (opts?.count) this.q.count = true;
    } else {
      this.q.returning = true; // insert(...).select()
    }
    return this;
  }
  insert(values: Record<string, unknown>) { return this.set('insert', values); }
  update(values: Record<string, unknown>) { return this.set('update', values); }
  delete() { return this.set('delete'); }

  private f(col: string, op: string, v: Val) { (this.q.filters as unknown[]).push([col, op, v]); return this; }
  eq(c: string, v: Val) { return this.f(c, 'eq', v); }
  neq(c: string, v: Val) { return this.f(c, 'neq', v); }
  lt(c: string, v: Val) { return this.f(c, 'lt', v); }
  lte(c: string, v: Val) { return this.f(c, 'lte', v); }
  gt(c: string, v: Val) { return this.f(c, 'gt', v); }
  gte(c: string, v: Val) { return this.f(c, 'gte', v); }
  is(c: string, v: null | boolean) { return this.f(c, 'is', v); }
  in(c: string, v: (string | number)[]) { return this.f(c, 'in', v); }

  order(col: string, opts?: { ascending?: boolean }) {
    (this.q.order as unknown[]).push([col, opts?.ascending === false ? 'desc' : 'asc']);
    return this;
  }
  limit(n: number) { this.q.limit = n; return this; }
  single() { this.mode = 'single'; return this as unknown as Query<any>; }
  maybeSingle() { this.mode = 'maybe'; return this as unknown as Query<any>; }

  private async exec(): Promise<Result<T>> {
    const r = await request<any>('/api/db/query', { method: 'POST', body: JSON.stringify(this.q) });
    if (r.error || this.mode === 'many') return r;
    const rows = (r.data ?? []) as unknown[];
    if (this.mode === 'single' && rows.length !== 1) return { data: null as T, error: { message: 'לא נמצא', status: 404 } };
    return { data: (rows[0] ?? null) as T, error: null };
  }

  then<A = Result<T>, B = never>(ok?: ((v: Result<T>) => A | PromiseLike<A>) | null, fail?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.exec().then(ok, fail);
  }
}

export const db = {
  from: <T = any[]>(table: string) => new Query<T>(table),
  rpc: <T = any>(fn: string, args: Record<string, unknown>) =>
    request<T>(`/api/db/rpc/${fn}`, { method: 'POST', body: JSON.stringify({ args }) }),
};

export const authApi = {
  signup: (b: { email: string; password: string; full_name: string; phone: string }) =>
    request<{ token: string }>('/api/auth/signup', { method: 'POST', body: JSON.stringify(b) }),
  login: (email: string, password: string) =>
    request<{ token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  forgot: (email: string) => request('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) }),
  reset: (token: string, password: string) => request('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token, password }) }),
  me: () => request<{ profile: any }>('/api/auth/me'),
};

export const agentApi = (apartment_id: string, text: string) =>
  request<{ proposal: { amount: number; category: string; description: string } | null; reply: string | null }>(
    '/api/agent', { method: 'POST', body: JSON.stringify({ apartment_id, text }) });

export type Topic = 'cleaning' | 'dishes' | 'trash' | 'laundry' | 'tasks' | 'expenses';
export interface Ruling {
  topic: Topic | null; days: number; ai: boolean; verdict: string; tip: string;
  rows: { id: string; name: string; value: number; pct: number; overdue: number; items: { title: string; n: number }[] }[];
  /** task_id = העברת משימה פתוחה, null = משימה חדשה */
  actions: { title: string; to: string; task_id: string | null }[];
}
export const mediateApi = (apartment_id: string, text: string, days: number, topic?: Topic) =>
  request<Ruling>('/api/agent/mediate', { method: 'POST', body: JSON.stringify({ apartment_id, text, days, topic }) });

/** העלאת קובץ (תמונה או PDF עד 5MB); מחזיר את הנתיב לשמירה בעמודת *_path */
export async function uploadFile(apartmentId: string, kind: string, file: File): Promise<string> {
  const fd = new FormData();
  fd.append('apartment_id', apartmentId);
  fd.append('kind', kind);
  fd.append('file', file);
  const r = await request<{ path: string }>('/api/files', { method: 'POST', body: fd });
  if (r.error) throw new Error(r.error.message);
  return r.data.path;
}

/** פתיחת קובץ פרטי בלשונית חדשה (נטען עם ההרשאה של המשתמש) */
export async function openFile(path: string) {
  const win = window.open('', '_blank');
  const res = await fetch(`${API}/api/files?path=${encodeURIComponent(path)}`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  if (!res.ok) { win?.close(); return; }
  const url = URL.createObjectURL(await res.blob());
  if (win) win.location.href = url; else window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
