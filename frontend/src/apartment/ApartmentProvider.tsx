import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { db } from '../lib/api';
import { subscribe } from '../lib/live';
import { useAuth } from '../auth/AuthProvider';
import type { Apartment, Profile } from '../lib/types';

interface ApartmentCtx {
  apartments: Apartment[];
  apartment: Apartment | null;
  /** שוכרי הדירה (ללא המשכיר) */
  members: Profile[];
  landlord: Profile | null;
  loading: boolean;
  select: (id: string) => void;
  reload: () => Promise<void>;
  nameOf: (uid: string | null | undefined) => string;
}

const Ctx = createContext<ApartmentCtx>(null!);
export const useApartment = () => useContext(Ctx);

const KEY = 'current-apartment';
const readKey = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const writeKey = (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* ignore */ } };

export function ApartmentProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const [apartments, setApartments] = useState<Apartment[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(readKey());
  const [members, setMembers] = useState<Profile[]>([]);
  const [former, setFormer] = useState<Map<string, string>>(new Map());
  const [landlord, setLandlord] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  // RLS מחזיר רק דירות שהמשתמש חבר בהן או משכיר שלהן
  const reload = useCallback(async () => {
    const { data } = await db.from('apartments').select('*').order('created_at');
    const list = (data ?? []) as Apartment[];
    // משכיר רואה רק את הדירות שלו; שוכר — רק את אלה שהוא חבר בהן
    const mine = profile?.role === 'landlord' ? list.filter((a) => a.landlord_id === profile.id) : list.filter((a) => a.landlord_id !== profile?.id);
    setApartments(mine);
    setLoading(false);
  }, [profile]);

  useEffect(() => { reload(); }, [reload]);

  const apartment = useMemo(
    () => apartments.find((a) => a.id === currentId) ?? apartments[0] ?? null,
    [apartments, currentId],
  );

  // שותף שנכנס או עזב משנה את החלוקה אצל כולם
  const currentApartment = apartment?.id;
  useEffect(() => (currentApartment ? subscribe('apartment_members', currentApartment, reload) : undefined), [currentApartment, reload]);

  useEffect(() => {
    if (!apartment) return;
    (async () => {
      const { data } = await db.from('apartment_members').select('user_id')
        .eq('apartment_id', apartment.id).order('joined_at');
      const ids = ((data ?? []) as { user_id: string }[]).map((r) => r.user_id);
      const { data: ps } = ids.length ? await db.from('profiles').select('*').in('id', ids) : { data: [] };
      const byId = new Map(((ps ?? []) as Profile[]).map((p) => [p.id, p]));
      setMembers(ids.map((id) => byId.get(id)).filter((p): p is Profile => Boolean(p)));
      const { data: gone } = await db.from('former_members').select('*').eq('apartment_id', apartment.id);
      setFormer(new Map(((gone ?? []) as { user_id: string; full_name: string }[]).map((g) => [g.user_id, g.full_name])));
      if (apartment.landlord_id) {
        const { data: l } = await db.from('profiles').select('*').eq('id', apartment.landlord_id).maybeSingle();
        setLandlord(l as Profile | null);
      } else setLandlord(null);
    })();
  }, [apartment]);

  const nameOf = useCallback(
    (uid: string | null | undefined) => {
      if (!uid) return 'עוזר AI 🤖';
      if (uid === profile?.id) return 'את/ה';
      if (uid === landlord?.id) return `${landlord.full_name} (משכיר/ה)`;
      const left = former.get(uid);
      return members.find((m) => m.id === uid)?.full_name || (left ? `${left} (עזב/ה)` : 'שותף/ה');
    },
    [members, former, landlord, profile],
  );

  const select = (id: string) => {
    writeKey(id);
    setCurrentId(id);
  };

  return (
    <Ctx.Provider value={{ apartments, apartment, members, landlord, loading, select, reload, nameOf }}>
      {children}
    </Ctx.Provider>
  );
}
