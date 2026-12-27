// סוכן ה-AI של הצ'אט הפנימי
// 1. מזהה כוונת הוצאה ומחזיר *הצעה* בלבד (הלקוח מציג חלון אישור — Human-in-the-loop)
// 2. עונה על שאלות "@עוזר" על משימות ומאזן, ושומר את התשובה כהודעה בצ'אט
// דורש ANTHROPIC_API_KEY; בלעדיו מוחזר 503 והלקוח משתמש בזיהוי המקומי.

import Anthropic from '@anthropic-ai/sdk';
import { Router } from 'express';
import { z } from 'zod';
import { pool, withUser } from './db.js';
import { requireUser } from './auth.js';

export const CATEGORIES = ['קניות', 'חומרי ניקוי', 'ציוד לבית', 'חשבונות', 'אוכל', 'תיקונים', 'כללי'];

const SYSTEM = `אתה עוזר בצ'אט פנימי של דירת שותפים בישראל. ענה תמיד בעברית, בקצרה ובנימה חברית.
תפקידים:
1. אם ההודעה מתארת הוצאה שהכותב שילם עבור הדירה (קניות, ניקוי, חשבון וכו') — קרא לכלי propose_expense עם הסכום בשקלים, קטגוריה ותיאור קצר. אל תכתוב טקסט נוסף במקרה כזה. ההוצאה לא נרשמת עד שהמשתמש מאשר בעצמו.
2. אם שואלים אותך שאלה (ההודעה מכילה @עוזר) — ענה על סמך נתוני הדירה שמופיעים בהודעת המערכת בלבד. אל תמציא נתונים.
3. אם ההודעה אינה הוצאה ואינה שאלה אליך — אל תענה כלל (החזר טקסט ריק).
אסור לך לחשוף מידע שאינו מופיע בנתוני הדירה.`;

const TOOL: Anthropic.Tool = {
  name: 'propose_expense',
  description: 'הצעת רישום הוצאה משותפת לאישור המשתמש. השתמש רק כשההודעה מתארת תשלום שהכותב ביצע עבור הדירה.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      amount: { type: 'number', description: 'הסכום בשקלים' },
      category: { type: 'string', enum: CATEGORIES },
      description: { type: 'string', description: 'תיאור קצר, למשל "חומרי ניקוי"' },
    },
    required: ['amount', 'category', 'description'],
    additionalProperties: false,
  },
} as Anthropic.Tool;

const body = z.object({ apartment_id: z.string().uuid(), text: z.string().min(1).max(2000) });

export const agentRouter = Router();
agentRouter.use(requireUser);

agentRouter.post('/', async (req, res) => {
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'agent not configured' });
  const b = body.safeParse(req.body);
  if (!b.success) return res.status(400).json({ error: 'missing params' });
  const { apartment_id, text } = b.data;

  // הקשר נטען בהרשאות המשתמש — RLS מבטיח שרק חבר בדירה יקבל נתונים
  const ctx = await withUser(req.userId!, async (c) => {
    const member = (await c.query('select public.is_member($1) as ok', [apartment_id])).rows[0].ok;
    if (!member) return null;
    const members = (await c.query(
      `select p.id, p.full_name from apartment_members m join profiles p on p.id = m.user_id where m.apartment_id = $1`,
      [apartment_id])).rows;
    const tasks = (await c.query(
      `select title, due_date, assigned_to from tasks where apartment_id = $1 and status = 'pending' order by due_date limit 30`,
      [apartment_id])).rows;
    const expenses = (await c.query(
      `select e.amount, e.created_by from expenses e join billing_periods b on b.id = e.period_id
        where e.apartment_id = $1 and b.ended_at is null`, [apartment_id])).rows;
    return { members, tasks, expenses };
  });
  if (!ctx) return res.status(403).json({ error: 'forbidden' });

  const names = new Map<string, string>(ctx.members.map((m) => [m.id, m.full_name]));
  const paidBy: Record<string, number> = {};
  for (const e of ctx.expenses) {
    const n = names.get(e.created_by) ?? 'שותף';
    paidBy[n] = (paidBy[n] ?? 0) + Number(e.amount);
  }
  const context = [
    `הכותב: ${names.get(req.userId!) ?? 'משתמש'}`,
    `היום: ${new Date().toISOString().slice(0, 10)}`,
    `שותפים: ${[...names.values()].join(', ')}`,
    `משימות פתוחות: ${ctx.tasks.map((t) => `${t.title} (${names.get(t.assigned_to) ?? 'לא משובץ'}, ${t.due_date})`).join('; ') || 'אין'}`,
    `הוצאות בתקופה הנוכחית לפי משלם: ${JSON.stringify(paidBy)}`,
  ].join('\n');

  const anthropic = new Anthropic();
  const response = await anthropic.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 1024,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: SYSTEM,
    tools: [TOOL],
    tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: `נתוני הדירה:\n${context}\n\nההודעה:\n${text}` }],
  } as never) as Anthropic.Beta.BetaMessage;

  if (response.stop_reason === 'refusal') return res.json({ proposal: null, reply: null });

  let proposal: { amount: number; category: string; description: string } | null = null;
  let reply = '';
  for (const block of response.content) {
    if (block.type === 'tool_use' && block.name === 'propose_expense') proposal = block.input as typeof proposal;
    if (block.type === 'text') reply += block.text;
  }
  reply = reply.trim().slice(0, 2000);

  // תשובה לשאלה נשמרת כהודעת "עוזר AI" (sender_id = null).
  // נכתבת בתפקיד השרת דרך פונקציה ייעודית בלבד, ורק לדירה שהמשתמש חבר בה (נבדק למעלה).
  if (reply && !proposal) {
    await pool.query('select public.post_agent_message($1, $2)', [apartment_id, reply]);
  }
  res.json({ proposal, reply });
});
