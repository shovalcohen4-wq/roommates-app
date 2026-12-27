import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authRouter } from './auth.js';
import { dataRouter, BadRequest } from './data.js';
import { filesRouter } from './files.js';
import { toursRouter } from './tours.js';
import { agentRouter } from './agent.js';
import { paymentsRouter } from './payments.js';
import { receiptsRouter } from './receipts.js';
import { calendarRouter } from './calendar.js';
import { listingAiRouter } from './listingAi.js';
import { mediatorRouter } from './mediator.js';
import { pushRouter } from './push.js';
import { metricsRouter } from './metrics.js';
import { liveHandler } from './live.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());

  const origins = (process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173')
    .split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: origins, allowedHeaders: ['Authorization', 'Content-Type'], maxAge: 600 }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/db', dataRouter);
  app.use('/api/files', filesRouter);
  app.use('/api/tours', toursRouter);
  app.use('/api/agent/listing', listingAiRouter);
  app.use('/api/agent/mediate', mediatorRouter);
  app.use('/api/agent', agentRouter);
  app.use('/api/push', pushRouter);
  app.use('/api/metrics', metricsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/receipts', receiptsRouter);
  app.use('/api/calendar', calendarRouter);
  app.get('/api/live', liveHandler);

  // שגיאות: הודעות Postgres שנכתבו בעברית (raise exception) מוחזרות למשתמש; השאר — הודעה כללית
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof BadRequest) return res.status(400).json({ error: 'בקשה לא תקינה' });
    const e = err as { code?: string; message?: string; type?: string; status?: number };
    if (e.type === 'entity.too.large' || e.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'הקובץ גדול מדי (עד 5MB)' });
    if (e.code === '42501') return res.status(403).json({ error: 'אין הרשאה לפעולה זו' });
    if (e.code === 'P0001' && e.message && /[֐-׿]/.test(e.message)) return res.status(400).json({ error: e.message });
    if (e.code === '23505') return res.status(409).json({ error: 'הרשומה כבר קיימת' });
    if (e.code && /^(22|23)/.test(e.code)) return res.status(400).json({ error: 'נתונים לא תקינים' });
    console.error(err);
    res.status(500).json({ error: 'אירעה שגיאה בשרת' });
  });
  return app;
}
