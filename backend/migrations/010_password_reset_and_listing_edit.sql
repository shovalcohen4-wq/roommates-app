-- ============================================================
-- 010 — איפוס סיסמה, ועריכת מודעה על ידי מי שפרסם אותה בלבד
-- ============================================================

-- ---------- איפוס סיסמה ----------
-- התחברויות שנוצרו לפני הזמן הזה לא תקפות (מתעדכן באיפוס סיסמה)
alter table auth.users add column sessions_from timestamptz not null default '-infinity';

-- נשמר רק hash של הקישור. קישור אחד פעיל לכל משתמש
create table auth.password_resets (
  user_id uuid primary key references auth.users on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  requested_at timestamptz not null default now()
);
revoke all on auth.password_resets from public, authenticated;

-- מחזיר את כתובת המייל לשליחה, או null אם אין חשבון כזה או שנשלח קישור בדקה האחרונה.
-- השרת עונה למבקש אותה תשובה בכל מקרה
create or replace function auth.start_password_reset(p_email text, p_hash text) returns text
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select id, email into v from auth.users where email = lower(trim(p_email));
  if not found then return null; end if;
  insert into auth.password_resets (user_id, token_hash, expires_at) values (v.id, p_hash, now() + interval '30 minutes')
    on conflict (user_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at, requested_at = now()
    where password_resets.requested_at < now() - interval '1 minute';
  return case when found then v.email end;
end $$;

-- הקישור חד-פעמי. החלפת הסיסמה מנתקת את כל המכשירים, ומבטלת את ההתראות אליהם ואת הקישור האישי ליומן
create or replace function auth.finish_password_reset(p_token_hash text, p_password_hash text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  delete from auth.password_resets where token_hash = p_token_hash and expires_at > now() returning user_id into v_user;
  if v_user is null then return null; end if;
  update auth.users set password_hash = p_password_hash, sessions_from = now() where id = v_user;
  delete from push_subscriptions where user_id = v_user;
  delete from calendar_feeds where user_id = v_user;
  return v_user;
end $$;

-- p_issued = מתי נוצרה ההתחברות, בשניות
create or replace function auth.session_ok(p_user uuid, p_issued bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from auth.users where id = p_user
    and (sessions_from = '-infinity' or p_issued >= floor(extract(epoch from sessions_from))));
$$;

revoke execute on function auth.start_password_reset(text, text), auth.finish_password_reset(text, text),
  auth.session_ok(uuid, bigint) from public, authenticated;
grant execute on function auth.start_password_reset(text, text), auth.finish_password_reset(text, text),
  auth.session_ok(uuid, bigint) to app_rw;

-- ---------- עריכת מודעה ----------
-- רק מי שפרסם/ה, רק את פרטי המודעה (לא מפרסם, הקפצה או סגירה), ורק כל עוד לא נסגרה עסקה
drop policy "listings: publisher write" on public.listings;
create policy "listings: publish" on public.listings for insert to authenticated
  with check (publisher_id = auth.uid());
create policy "listings: publisher edits open" on public.listings for update to authenticated
  using (publisher_id = auth.uid() and closed_at is null)
  with check (publisher_id = auth.uid() and closed_at is null);
create policy "listings: publisher deletes" on public.listings for delete to authenticated
  using (publisher_id = auth.uid());
grant update (city, rooms, price, entry_date, description, contact_phone, smoking, pets, parking) on public.listings to authenticated;
