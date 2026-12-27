-- ============================================================
-- 003 — קבצים, עדכונים בזמן אמת והרשמה/התחברות
-- ============================================================

-- ---------- קבצים (מחליף את Supabase Storage) ----------
-- path = {apartment_id}/{kind}/{uuid}.ext — אותו מבנה שנשמר בעמודות *_path
create table public.files (
  path text primary key,
  apartment_id uuid not null references public.apartments on delete cascade,
  kind text not null check (kind in ('expenses','issues','contract','bills','rent')),
  mime text not null default 'application/octet-stream',
  size int not null check (size > 0 and size <= 5 * 1024 * 1024),
  data bytea not null,
  uploaded_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (path like apartment_id::text || '/' || kind || '/%')
);

alter table public.files enable row level security;
revoke all on public.files from authenticated;
grant select, insert on public.files to authenticated;

-- קבלות הוצאות — לשוכרים בלבד; שאר הקבצים — לכל מי שרואה את הדירה
create policy "files: read" on public.files for select to authenticated using (
  (kind = 'expenses' and public.is_member(apartment_id))
  or (kind <> 'expenses' and public.can_view_apartment(apartment_id)));

create policy "files: upload" on public.files for insert to authenticated with check (
  uploaded_by = auth.uid() and (
    (kind in ('expenses','issues','rent','contract') and public.is_member(apartment_id))
    or (kind in ('issues','contract','bills') and public.is_landlord(apartment_id))));

-- ---------- זמן אמת: pg_notify במקום Supabase Realtime ----------
-- המטען כולל רק טבלה, דירה וערוץ — בלי תוכן. השרת מחליט למי לשלוח,
-- והלקוח טוען מחדש דרך ה-API (שעובר RLS).
create or replace function public.live_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; v jsonb;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  v := jsonb_build_object('t', tg_table_name);
  if tg_table_name = 'notifications' then
    v := v || jsonb_build_object('u', r.user_id);
  else
    v := v || jsonb_build_object('a', r.apartment_id);
  end if;
  if tg_table_name = 'messages' then
    v := v || jsonb_build_object('c', r.channel);
  end if;
  perform pg_notify('changes', v::text);
  return null;
end $$;

create trigger live_messages after insert or update or delete on public.messages
  for each row execute function public.live_notify();
create trigger live_issues after insert or update or delete on public.maintenance_issues
  for each row execute function public.live_notify();
create trigger live_notifications after insert or update or delete on public.notifications
  for each row execute function public.live_notify();
create trigger live_expenses after insert or update or delete on public.expenses
  for each row execute function public.live_notify();
create trigger live_tasks after insert or update or delete on public.tasks
  for each row execute function public.live_notify();
create trigger live_members after insert or delete on public.apartment_members
  for each row execute function public.live_notify();

revoke execute on function public.live_notify() from public, authenticated;

-- ---------- הרשמה והתחברות ----------
-- נקראות רק ע"י השרת (תפקיד app_rw), לפני שיש משתמש מחובר
create or replace function auth.sign_up(p_email text, p_hash text, p_meta jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into auth.users (email, password_hash, raw_user_meta_data)
  values (lower(trim(p_email)), p_hash, coalesce(p_meta, '{}'::jsonb))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'EMAIL_TAKEN';
end $$;

create or replace function auth.login_lookup(p_email text)
returns table (id uuid, password_hash text) language sql stable security definer set search_path = public as $$
  select id, password_hash from auth.users where email = lower(trim(p_email));
$$;

revoke execute on function auth.sign_up(text, text, jsonb) from public, authenticated;
revoke execute on function auth.login_lookup(text) from public, authenticated;

-- ---------- הודעת "עוזר AI" בצ'אט הפנימי ----------
create or replace function public.post_agent_message(p_apartment uuid, p_content text)
returns void language sql security definer set search_path = public as $$
  insert into messages (apartment_id, channel, sender_id, content)
  values (p_apartment, 'internal', null, left(p_content, 2000));
$$;
revoke execute on function public.post_agent_message(uuid, text) from public, authenticated;

-- ---------- תפקיד ההתחברות של השרת ----------
-- app_rw אינו בעלים של הטבלאות, ולכן ה-RLS חל עליו. בכל בקשה הוא עובר ל-authenticated.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_rw') then
    create role app_rw login;
  end if;
end $$;
grant authenticated to app_rw;
grant usage on schema auth to app_rw;
grant execute on function auth.sign_up(text, text, jsonb) to app_rw;
grant execute on function auth.login_lookup(text) to app_rw;
grant execute on function public.run_monthly_close() to app_rw;
grant execute on function public.send_task_reminders(boolean) to app_rw;
grant execute on function public.post_agent_message(uuid, text) to app_rw;
