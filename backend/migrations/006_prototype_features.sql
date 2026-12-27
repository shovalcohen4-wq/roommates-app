-- ============================================================
-- 006 — סגירת עסקה, סיור וירטואלי והעדפות חיפוש (ציון התאמה)
-- ============================================================

-- ---------- תנאי הדירה וסגירת עסקה ----------
alter table public.listings
  add column smoking boolean not null default false,
  add column pets boolean not null default false,
  add column parking boolean not null default false,
  add column closed_at timestamptz,
  add column closed_name text check (char_length(closed_name) <= 80),
  add column closed_start date,
  add column tour_rooms int not null default 0;
grant insert (smoking, pets, parking) on public.listings to authenticated;

-- מודעה שנסגרה (כולל שם השוכר/ת) גלויה רק למי שפרסם אותה
drop policy "listings: public read" on public.listings;
create policy "listings: read open or own" on public.listings for select to authenticated
  using (closed_at is null or publisher_id = auth.uid());

create or replace function public.close_deal(p_listing uuid, p_name text, p_start date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'יש להזין שם שוכר/ת';
  end if;
  update listings set closed_at = now(), closed_name = trim(p_name), closed_start = p_start
    where id = p_listing and publisher_id = auth.uid() and closed_at is null;
  if not found then raise exception 'המודעה לא נמצאה או שכבר נסגרה'; end if;
end $$;
revoke execute on function public.close_deal(uuid, text, date) from public;
grant execute on function public.close_deal(uuid, text, date) to authenticated;

-- ---------- סיור וירטואלי ----------
-- photo = תמונה, pano = תמונת 360°, walk = פריימים מסרטון, זה מתחת לזה בתמונה אחת
create table public.tour_rooms (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  kind text not null check (kind in ('photo','pano','walk')),
  width int not null check (width between 1 and 20000),
  height int not null check (height between 1 and 20000),
  data bytea not null check (octet_length(data) between 1 and 5 * 1024 * 1024),
  created_at timestamptz not null default clock_timestamp()
);
create index on public.tour_rooms (listing_id, created_at);
alter table public.tour_rooms enable row level security;
revoke all on public.tour_rooms from authenticated;
grant select, delete on public.tour_rooms to authenticated;
grant insert (listing_id, name, kind, width, height, data) on public.tour_rooms to authenticated;

-- תת-השאילתה עוברת דרך ה-RLS של listings: מי שרואה את המודעה רואה את הסיור
create policy "tour: read" on public.tour_rooms for select to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id));
create policy "tour: publisher adds" on public.tour_rooms for insert to authenticated
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.publisher_id = auth.uid() and l.closed_at is null));
create policy "tour: publisher deletes" on public.tour_rooms for delete to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.publisher_id = auth.uid()));

create or replace function public.tour_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update listings set tour_rooms = tour_rooms + case when tg_op = 'INSERT' then 1 else -1 end
    where id = coalesce(new.listing_id, old.listing_id) returning tour_rooms into n;
  if tg_op = 'INSERT' and n > 12 then raise exception 'אפשר להוסיף עד 12 חדרים לסיור'; end if;
  return null;
end $$;
create trigger tour_rooms_count after insert or delete on public.tour_rooms
  for each row execute function public.tour_count();

-- ---------- העדפות חיפוש ----------
-- טבלה נפרדת ולא profiles: שותפים ומשכיר רואים את הפרופיל, ואסור שיראו שמחפשים דירה
create table public.search_preferences (
  user_id uuid primary key default auth.uid() references public.profiles on delete cascade,
  prefs jsonb not null default '{}'::jsonb check (pg_column_size(prefs) < 4096)
);
alter table public.search_preferences enable row level security;
revoke all on public.search_preferences from authenticated;
grant select, insert, update, delete on public.search_preferences to authenticated;
create policy "search prefs: own" on public.search_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
