import { useEffect, useState } from 'react';
import { request } from './api';
import type { Apartment } from './types';

export const isPremium = (a: Pick<Apartment, 'premium_until'> | null, now = Date.now()) =>
  Boolean(a?.premium_until && new Date(a.premium_until).getTime() > now);

export const daysLeft = (a: Pick<Apartment, 'premium_until'>, now = Date.now()) =>
  Math.max(0, Math.ceil((new Date(a.premium_until ?? 0).getTime() - now) / 86_400_000));

/** mode = null → התשלומים כבויים בשרת; demo → הדגמה, לא עובר כסף */
export interface PayConfig { mode: 'demo' | null; price: number; boost_price: number }
let cached: PayConfig | null = null;

export function usePayConfig() {
  const [c, setC] = useState(cached);
  useEffect(() => {
    if (!cached) request<PayConfig>('/api/payments/config').then((r) => { if (!r.error) setC(cached = r.data); });
  }, []);
  return c;
}

export const buyPremium = (apartment_id: string) =>
  request<{ premium_until: string }>('/api/payments/premium', { method: 'POST', body: JSON.stringify({ apartment_id }) });
export const buyBoost = (listing_id: string) =>
  request('/api/payments/boost', { method: 'POST', body: JSON.stringify({ listing_id }) });
export const paySettlement = (settlement_id: string) =>
  request('/api/payments/settlement', { method: 'POST', body: JSON.stringify({ settlement_id }) });
