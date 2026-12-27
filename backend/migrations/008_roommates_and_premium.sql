-- ============================================================
-- 008 — עזיבה וכניסה של שותפים, מנוי פרימיום, תשלומים, תזכורות ויומן משותף
-- ============================================================

-- ---------- פרימיום (לדירה, לא למשתמש) ----------
-- העמודה אינה ברשימת ה-grant update של apartments, ולכן לקוח לא יכול לשנות אותה
alter table public.apartments add column premium_until timestamptz;

create or replace function public.is_premium(apt uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from apartments where id = apt and premium_until > now());
$$;

-- כמו ב-001, אבל ערך לא תקין בהעדפות של משתמש אחד לא מפיל עזיבה, הצטרפות או תזכורות של כולם
create or replace function public.notify(p_user uuid, p_type text, p_title text, p_body text, p_link text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = p_user and coalesce(notification_prefs->>p_type, 'true') <> 'false') then
    insert into notifications (user_id, type, title, body, link) values (p_user, p_type, p_title, p_body, p_link);
  end if;
end $$;

-- ---------- התחשבנות בעזיבה ובכניסה ----------
alter table public.billing_periods drop constraint billing_periods_kind_check;
alter table public.billing_periods add constraint billing_periods_kind_check
  check (kind in ('monthly','reset','leave','join'));

-- זהה ל-001 מלבד כותרת ההתראה
create or replace function public.close_period(p_apartment uuid, p_kind text default 'reset')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_period uuid; v_total numeric; v_n int; v_amt numeric;
  d record; c record; m record; v_summary text;
begin
  if auth.uid() is not null and not is_member(p_apartment) then
    raise exception 'אין הרשאה';
  end if;

  select id into v_period from billing_periods
   where apartment_id = p_apartment and ended_at is null for update;
  if v_period is null then return null; end if;

  drop table if exists _bal;
  create temp table _bal (user_id uuid primary key, bal numeric not null);
  insert into _bal
    select mm.user_id,
           coalesce((select sum(e.amount) from expenses e where e.period_id = v_period and e.created_by = mm.user_id), 0)
      from apartment_members mm where mm.apartment_id = p_apartment;

  select count(*), coalesce(sum(bal), 0) into v_n, v_total from _bal;
  if v_n > 1 and v_total > 0 then
    update _bal set bal = round(bal - v_total / v_n, 2);
    loop
      select * into d from _bal where bal < -0.009 order by bal asc limit 1;
      exit when not found;
      select * into c from _bal where bal > 0.009 order by bal desc limit 1;
      exit when not found;
      v_amt := least(-d.bal, c.bal);
      insert into settlements (apartment_id, period_id, from_user, to_user, amount)
        values (p_apartment, v_period, d.user_id, c.user_id, v_amt);
      update _bal set bal = bal + v_amt where user_id = d.user_id;
      update _bal set bal = bal - v_amt where user_id = c.user_id;
    end loop;
  end if;
  drop table if exists _bal;

  update billing_periods set ended_at = now(), kind = p_kind, closed_by = auth.uid() where id = v_period;
  insert into billing_periods (apartment_id) values (p_apartment);

  -- התראת סיכום לכל שותף
  for m in select user_id from apartment_members where apartment_id = p_apartment loop
    select string_agg(
             case when s.from_user = m.user_id then 'להעביר ' || s.amount || ' ₪ ל' || pt.full_name
                  else 'לקבל ' || s.amount || ' ₪ מ' || pf.full_name end, ' · ')
      into v_summary
      from settlements s
      join profiles pf on pf.id = s.from_user
      join profiles pt on pt.id = s.to_user
     where s.period_id = v_period and m.user_id in (s.from_user, s.to_user);
    perform notify(m.user_id, 'monthly_summary',
      case p_kind when 'monthly' then 'סיכום קיזוז חודשי' when 'leave' then 'התחשבנות לפני עזיבת שותף/ה'
                  when 'join' then 'התחשבנות לפני כניסת שותף/ה' else 'בוצע איפוס מאזן' end,
      coalesce(v_summary, 'אין העברות — המאזן שלך מאופס'), '/expenses');
  end loop;

  return v_period;
end $$;

-- מי שעזב: כדי שהשותפים שנשארו יראו את שמו בהיסטוריה
create table public.former_members (
  apartment_id uuid not null references public.apartments on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  full_name text not null default '',
  left_at timestamptz not null default now(),
  primary key (apartment_id, user_id)
);
alter table public.former_members enable row level security;
revoke all on public.former_members from authenticated;
grant select on public.former_members to authenticated;
create policy "former members: read" on public.former_members for select to authenticated
  using (public.is_member(apartment_id));

-- עזיבה רק דרך leave_apartment(), כדי שההתחשבנות תמיד תתבצע
drop policy "members: leave" on public.apartment_members;
revoke delete on public.apartment_members from authenticated;

create or replace function public.period_has_expenses(p_apartment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from expenses e join billing_periods b on b.id = e.period_id
                  where e.apartment_id = p_apartment and b.ended_at is null);
$$;

create or replace function public.leave_apartment(p_apartment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_apt apartments; v_name text; v_left int; m record; t record;
begin
  select * into v_apt from apartments where id = p_apartment for update;
  if not found or not is_member(p_apartment) then raise exception 'אין הרשאה'; end if;
  select full_name into v_name from profiles where id = v_uid;

  -- סוגרים את החשבון כשכולם עדיין בדירה; מהתקופה הבאה הכול מתחלק בין מי שנשאר
  if period_has_expenses(p_apartment) then perform close_period(p_apartment, 'leave'); end if;

  delete from apartment_members where apartment_id = p_apartment and user_id = v_uid;
  insert into former_members (apartment_id, user_id, full_name) values (p_apartment, v_uid, v_name)
    on conflict (apartment_id, user_id) do update set full_name = excluded.full_name, left_at = now();
  -- מי שעזב מכיר את קוד ההזמנה הישן
  update apartments set invite_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)) where id = p_apartment;

  for t in select id from tasks where apartment_id = p_apartment and status = 'pending' and assigned_to = v_uid order by due_date, id loop
    update tasks set assigned_to = case when v_apt.task_mode = 'auto' then next_assignee(p_apartment) end where id = t.id;
  end loop;

  select count(*) into v_left from apartment_members where apartment_id = p_apartment;
  for m in select user_id from apartment_members where apartment_id = p_apartment loop
    perform notify(m.user_id, 'members', v_name || ' עזב/ה את הדירה',
      'מעכשיו ההוצאות, השכירות והמשימות מתחלקות בין ' || case when v_left = 1 then 'שותף/ה אחד/ת' else v_left || ' שותפים' end, '/expenses');
  end loop;
  if v_apt.landlord_id is not null then
    perform notify(v_apt.landlord_id, 'members', v_name || ' עזב/ה את הדירה', v_apt.address, '/rent');
  end if;
end $$;

create or replace function public.join_apartment(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_role text; v_name text; v_apt apartments; m record;
begin
  select role, full_name into v_role, v_name from profiles where id = v_uid;
  select * into v_apt from apartments where invite_code = upper(trim(p_code)) for update;
  if not found then raise exception 'קוד הזמנה שגוי'; end if;

  if v_role = 'tenant' then
    if v_apt.landlord_id = v_uid then raise exception 'משכיר/ה לא יכול/ה להצטרף כשוכר/ת לדירה שלו/ה'; end if;
    if is_member(v_apt.id) then return v_apt.id; end if;
    -- שותף חדש לא משלם על מה שהיה לפניו. בזמן ההקמה (אדם אחד, שאיש לא עזב) החשבון נשאר פתוח לכולם
    if period_has_expenses(v_apt.id)
       and ((select count(*) from apartment_members where apartment_id = v_apt.id) > 1
            or exists (select 1 from former_members where apartment_id = v_apt.id)) then
      -- close_period מאשר רק חברי דירה; כאן הקריאה פנימית, ולכן מנקים את המשתמש לרגע
      perform set_config('app.user_id', '', true);
      perform close_period(v_apt.id, 'join');
      perform set_config('app.user_id', v_uid::text, true);
    end if;
    insert into apartment_members (apartment_id, user_id) values (v_apt.id, v_uid);
    delete from former_members where apartment_id = v_apt.id and user_id = v_uid;
    for m in select user_id from apartment_members where apartment_id = v_apt.id and user_id <> v_uid loop
      perform notify(m.user_id, 'members', v_name || ' הצטרף/ה לדירה',
        'מעכשיו ההוצאות, השכירות והמשימות מתחלקות גם איתו/ה', '/expenses');
    end loop;
    if v_apt.landlord_id is not null then
      perform notify(v_apt.landlord_id, 'members', v_name || ' הצטרף/ה לדירה', v_apt.address, '/rent');
    end if;
  elsif v_role = 'landlord' then
    if v_apt.landlord_id is not null and v_apt.landlord_id <> v_uid then
      raise exception 'לדירה זו כבר משויך משכיר';
    end if;
    update apartments set landlord_id = v_uid where id = v_apt.id;
  else
    raise exception 'רק שוכרים ומשכירים יכולים להצטרף לדירה';
  end if;
  return v_apt.id;
end $$;

-- ---------- חובות פתוחים גם אחרי עזיבה ----------
alter table public.settlements add column paid_via text;  -- null = סומן ידנית

drop policy "settlements: read" on public.settlements;
create policy "settlements: read" on public.settlements for select to authenticated
  using (public.is_member(apartment_id) or auth.uid() in (from_user, to_user));
drop policy "settlements: mark paid" on public.settlements;
create policy "settlements: mark paid" on public.settlements for update to authenticated
  using (auth.uid() in (from_user, to_user));

create or replace function public.settlement_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- בהדגמה לא עבר כסף, ולכן מי שאמור/ה לקבל אותו יכול/ה להחזיר את החוב לפתוח
  if old.paid_via = 'demo' and auth.uid() = old.to_user and new.paid_at is null then
    new.paid_via := null;
    update payments set settlement_id = null where settlement_id = old.id;
    return new;
  end if;
  if old.paid_via is not null then raise exception 'תשלום שבוצע באפליקציה לא ניתן לשינוי ידני'; end if;
  return new;
end $$;
create trigger settlements_guard before update on public.settlements
  for each row execute function public.settlement_guard();

-- מי שעזב לא רואה את הדירה ואת הפרופילים, ולכן מקבל כאן רק את ההעברות שלו
create or replace function public.former_debts() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'address', a.address, 'amount', s.amount,
           'from_me', s.from_user = auth.uid(), 'other_name', p.full_name, 'premium', is_premium(a.id)) order by s.amount desc), '[]'::jsonb)
    from settlements s
    join apartments a on a.id = s.apartment_id
    join profiles p on p.id = case when s.from_user = auth.uid() then s.to_user else s.from_user end
   where s.paid_at is null and auth.uid() in (s.from_user, s.to_user) and not is_member(s.apartment_id);
$$;

-- ---------- תשלומים ----------
-- נכתב רק ע"י השרת, אחרי שספק התשלומים אישר. provider = 'demo' → לא עבר כסף
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles on delete set null,
  apartment_id uuid not null references public.apartments on delete cascade,
  settlement_id uuid unique references public.settlements on delete set null,
  kind text not null check (kind in ('premium','settlement')),
  amount numeric(10,2) not null check (amount > 0),
  provider text not null,
  provider_ref text not null unique,
  created_at timestamptz not null default now()
);
alter table public.payments enable row level security;
revoke all on public.payments from authenticated;

create or replace function public.record_premium(p_user uuid, p_apartment uuid, p_amount numeric, p_provider text, p_ref text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_until timestamptz; m record;
begin
  select premium_until into v_until from apartments where id = p_apartment for update;
  if not exists (select 1 from apartment_members where apartment_id = p_apartment and user_id = p_user) then
    raise exception 'אין הרשאה';
  end if;
  if v_until > now() + interval '7 days' then raise exception 'הפרימיום כבר פעיל. אפשר לחדש בשבוע האחרון'; end if;
  insert into payments (user_id, apartment_id, kind, amount, provider, provider_ref)
    values (p_user, p_apartment, 'premium', p_amount, p_provider, p_ref);
  update apartments set premium_until = greatest(coalesce(v_until, now()), now()) + interval '30 days'
    where id = p_apartment returning premium_until into v_until;
  for m in select user_id from apartment_members where apartment_id = p_apartment and user_id <> p_user loop
    perform notify(m.user_id, 'members', 'הדירה שודרגה לפרימיום ⭐', 'סריקת קבלות, תשלום חובות, תזכורות ויומן משותף פתוחים לכולם', '/premium');
  end loop;
  return v_until;
end $$;

create or replace function public.record_settlement_payment(p_user uuid, p_settlement uuid, p_provider text, p_ref text)
returns void language plpgsql security definer set search_path = public as $$
declare s settlements; v_name text;
begin
  select * into s from settlements where id = p_settlement and from_user = p_user for update;
  if not found then raise exception 'החוב לא נמצא'; end if;
  if s.paid_at is not null then raise exception 'החוב כבר שולם'; end if;
  if not is_premium(s.apartment_id) then raise exception 'תשלום באפליקציה זמין בפרימיום'; end if;
  insert into payments (user_id, apartment_id, settlement_id, kind, amount, provider, provider_ref)
    values (p_user, s.apartment_id, s.id, 'settlement', s.amount, p_provider, p_ref);
  update settlements set paid_at = now(), paid_via = p_provider where id = s.id;
  select full_name into v_name from profiles where id = p_user;
  perform notify(s.to_user, 'expense',
    case when p_provider = 'demo' then 'תשלום בהדגמה (לא עבר כסף)' else 'קיבלת תשלום' end,
    v_name || ' · ' || s.amount || ' ₪', '/expenses');
end $$;

-- ---------- יומן משותף (שוכרים בלבד) ----------
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 80),
  event_date date not null check (event_date between '2020-01-01' and '2100-01-01'),
  event_time time,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index on public.calendar_events (apartment_id, event_date);
alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from authenticated;
grant select, delete on public.calendar_events to authenticated;
grant insert (apartment_id, title, event_date, event_time) on public.calendar_events to authenticated;
-- כשהפרימיום נגמר האירועים נשארים לקריאה ולמחיקה
create policy "calendar: read" on public.calendar_events for select to authenticated using (public.is_member(apartment_id));
create policy "calendar: delete" on public.calendar_events for delete to authenticated using (public.is_member(apartment_id));
create policy "calendar: add (premium)" on public.calendar_events for insert to authenticated
  with check (public.is_member(apartment_id) and public.is_premium(apartment_id));

-- קישור מנוי אישי ליומן חיצוני. נשמר רק ה-hash; עזיבת הדירה מוחקת את הקישור
create table public.calendar_feeds (
  apartment_id uuid not null,
  user_id uuid not null,
  token_hash text not null unique,
  primary key (apartment_id, user_id),
  foreign key (apartment_id, user_id) references public.apartment_members on delete cascade
);
alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from authenticated;

create or replace function public.create_calendar_link(p_apartment uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not is_member(p_apartment) then raise exception 'אין הרשאה'; end if;
  if not is_premium(p_apartment) then raise exception 'חיבור ליומן זמין בפרימיום'; end if;
  insert into calendar_feeds (apartment_id, user_id, token_hash)
    values (p_apartment, auth.uid(), encode(sha256(v_token::bytea), 'hex'))
    on conflict (apartment_id, user_id) do update set token_hash = excluded.token_hash;
  return v_token;
end $$;

create or replace function public.calendar_feed(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_apt uuid; v_from date := current_date - 60;
begin
  select f.apartment_id into v_apt from calendar_feeds f where f.token_hash = encode(sha256(p_token::bytea), 'hex');
  if v_apt is null or not is_premium(v_apt) then return null; end if;
  return coalesce((select jsonb_agg(x) from (
    select 'event-' || id as uid, title, to_char(event_date, 'YYYYMMDD') as day,
           to_char((event_date + event_time) at time zone 'Asia/Jerusalem' at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"') as start
      from calendar_events where apartment_id = v_apt and event_date >= v_from
    union all
    select 'task-' || t.id, 'משימה: ' || t.title || coalesce(' (' || p.full_name || ')', ''), to_char(t.due_date, 'YYYYMMDD'), null
      from tasks t left join profiles p on p.id = t.assigned_to
     where t.apartment_id = v_apt and t.status = 'pending' and t.due_date >= v_from
    union all
    select 'bill-' || id, 'לתשלום: ' || title || ' · ' || amount || ' ₪', to_char(due_date, 'YYYYMMDD'), null
      from landlord_bills where apartment_id = v_apt and not paid and due_date >= v_from
    order by day limit 500) x), '[]'::jsonb);
end $$;

-- ---------- תזכורות אוטומטיות (פרימיום), פעם ביום ----------
create or replace function public.send_premium_reminders(p_today date default null) returns void
language plpgsql security definer set search_path = public as $$
declare r record; v_today date := coalesce(p_today, (now() at time zone 'Asia/Jerusalem')::date);
begin
  -- חוב שלא שולם: כל 3 ימים, עד חודשיים
  for r in select s.from_user, s.amount, p.full_name, v_today - (b.ended_at at time zone 'Asia/Jerusalem')::date as days
             from settlements s join billing_periods b on b.id = s.period_id join profiles p on p.id = s.to_user
            where s.paid_at is null and is_premium(s.apartment_id) loop
    if r.days between 1 and 60 and r.days % 3 = 0 then
      perform notify(r.from_user, 'reminders', 'תזכורת: העברה שממתינה', 'להעביר ' || r.amount || ' ₪ ל' || r.full_name, '/expenses');
    end if;
  end loop;

  -- שכירות: ב-1 וב-5 לחודש, למי שלא סומן ששילם
  if extract(day from v_today) in (1, 5) then
    for r in select m.user_id, round(a.rent_amount / count(*) over (partition by a.id), 2) as share,
                    exists (select 1 from rent_payments x where x.apartment_id = a.id and x.tenant_id = m.user_id
                             and x.month = date_trunc('month', v_today)::date) as paid
               from apartments a join apartment_members m on m.apartment_id = a.id
              where a.rent_amount > 0 and is_premium(a.id) loop
      if not r.paid then
        perform notify(r.user_id, 'reminders', 'תזכורת: שכר דירה', 'החלק שלך החודש: ' || r.share || ' ₪', '/bills');
      end if;
    end loop;
  end if;

  -- חשבון לתשלום ואירוע ביומן: יום לפני
  for r in select m.user_id, 'מחר לתשלום: ' || b.title as title, b.amount || ' ₪' as body, '/bills' as link
             from landlord_bills b join apartment_members m using (apartment_id)
            where not b.paid and b.due_date = v_today + 1 and is_premium(b.apartment_id)
           union all
           select m.user_id, 'מחר ביומן: ' || e.title, coalesce(to_char(e.event_time, 'HH24:MI'), 'כל היום'), '/calendar'
             from calendar_events e join apartment_members m using (apartment_id)
            where e.event_date = v_today + 1 and is_premium(e.apartment_id)
           union all
           select m.user_id, 'הפרימיום מסתיים בעוד 3 ימים', 'אפשר לחדש בכל רגע', '/premium'
             from apartments a join apartment_members m on m.apartment_id = a.id
            where (a.premium_until at time zone 'Asia/Jerusalem')::date = v_today + 3 loop
    perform notify(r.user_id, 'reminders', r.title, r.body, r.link);
  end loop;
end $$;

-- ---------- זמן אמת ----------
create trigger live_calendar after insert or update or delete on public.calendar_events
  for each row execute function public.live_notify();
create trigger live_settlements after insert or update or delete on public.settlements
  for each row execute function public.live_notify();

-- ---------- הרשאות הפעלה ----------
revoke execute on function public.period_has_expenses(uuid) from public, authenticated;
revoke execute on function public.settlement_guard() from public, authenticated;
revoke execute on function public.leave_apartment(uuid), public.former_debts(), public.create_calendar_link(uuid) from public;
grant execute on function public.leave_apartment(uuid), public.former_debts(), public.create_calendar_link(uuid) to authenticated;
revoke execute on function public.record_premium(uuid, uuid, numeric, text, text),
  public.record_settlement_payment(uuid, uuid, text, text), public.calendar_feed(text),
  public.send_premium_reminders(date) from public, authenticated;
grant execute on function public.record_premium(uuid, uuid, numeric, text, text),
  public.record_settlement_payment(uuid, uuid, text, text), public.calendar_feed(text),
  public.send_premium_reminders(date) to app_rw;
