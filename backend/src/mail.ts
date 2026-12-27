/** שליחת מייל דרך Resend (HTTP, כי Railway חוסם SMTP בתוכניות הבסיסיות). כבוי עד שמוגדרים שני המשתנים */
export const mailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export async function sendMail(to: string, subject: string, html: string): Promise<void> {
  const res = await fetch(process.env.MAIL_API_URL ?? 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, html }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`mail provider returned ${res.status}`);
}
