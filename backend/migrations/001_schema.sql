-- ============================================================
-- 001 — טבלאות, פונקציות וטריגרים
-- ============================================================


-- ---------- משתמשים ----------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  role text check (role in ('tenant','landlord','seeker')),
  preferences_json jsonb not null default '{}'::jsonb,
  notification_prefs jsonb not null default
    '{"messages":true,"expense":true,"tasks":true,"monthly_summary":true,"issues":true,"apartment_match":true}'::jsonb,
  created_at timestamptz not null default now()
);

-- יצירת פרופיל אוטומטית בהרשמה
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, phone)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'full_name', ''),
          new.email,
          new.raw_user_meta_data->>'phone');
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- דירות ----------
create table public.apartments (
  id uuid primary key default gen_random_uuid(),
  address text not null,
  landlord_id uuid references public.profiles on delete set null,
  rent_amount numeric(10,2) not null default 0,
  contract_path text,
  rules_json jsonb not null default '{}'::jsonb,
  invite_code text not null unique default upper(substr(md5(random()::text), 1, 6)),
  task_mode text not null default 'auto' check (task_mode in ('auto','free')),
  rr_index int not null default 0,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

create table public.apartment_members (
  apartment_id uuid not null references public.apartments on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (apartment_id, user_id)
);
create index on public.apartment_members (user_id);

-- ---------- תקופות קיזוז והוצאות (קבוצה פנימית) ----------
create table public.billing_periods (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  kind text check (kind in ('monthly','reset')),
  closed_by uuid references public.profiles on delete set null
);
-- תקופה פתוחה אחת בלבד לכל דירה
create unique index one_open_period on public.billing_periods (apartment_id) where ended_at is null;

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments on delete cascade,
  period_id uuid references public.billing_periods on delete cascade,
  created_by uuid not null references public.profiles on delete cascade,
  amount numeric(10,2) not null check (amount > 0),
  category text not null default 'כללי',
  description text not null default '',
  receipt_path text,
  created_at timestamptz not null default now()
);
create index on public.expenses (period_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments on delete cascade,
  period_id uuid not null references public.billing_periods on delete cascade,
  from_user uuid not null references public.profiles on delete cascade,
  to_user uuid not null references public.profiles on delete cascade,
  amount numeric(10,2) not null,
  paid_at timestamptz
);

-- ---------- משימות ותורנויות ----------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments on delete cascade,
  title text not null,
  assigned_to uuid references public.profiles on delete set null,
  due_date date not null default current_date,
  status text not null default 'pending' check (status in ('pending','done')),
  recurrence text not null default 'none' check (recurrence in ('none','daily','weekly')),
  created_by uuid references public.profiles on delete set null,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------- תקלות ----------
create table public.maintenance_issues (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments on delete cascade,
  reported_by uuid references public.profiles on delete set null,
  title text not null,
  description text not null default '',
  photo_path text,
  status text not null default 'open'
    check (status in ('open','in_progress','technician_sent','closed')),
  receipt_path text,
  receipt_amount numeric(10,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- שכירות וחשבונות (שוכרים + משכיר) ----------
create table public.rent_payments (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments on delete cascade,
  tenant_id uuid not null references public.profiles on delete cascade,
  month date not null,                         -- היום הראשון בחודש
  amount numeric(10,2) not null,
  paid_at timestamptz not null default now(),
  confirmed_by_landlord boolean not null default false,
  unique (apartment_id, tenant_id, month)
);

create table public.landlord_bills (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references public.apartments on delete cascade,
  title text not null,
  amount numeric(10,2) not null,
  file_path text,
  due_date date,
  paid boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- צ'אט ----------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid references public.apartments on delete cascade,
  listing_id uuid,
  channel text not null check (channel in ('internal','landlord','listing')),
  sender_id uuid references public.profiles on delete set null,  -- null = סוכן AI
  receiver_id uuid references public.profiles on delete set null,
  content text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.messages (apartment_id, channel, created_at);

-- ---------- התראות ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

-- ---------- לוח מודעות (שלב הבא — מוכן במבנה) ----------
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid references public.apartments on delete cascade,
  publisher_id uuid references public.profiles on delete cascade,
  publisher_type text not null check (publisher_type in ('landlord','tenants')),
  price numeric(10,2) not null,
  description text not null default '',
  hard_constraints_json jsonb not null default '{}'::jsonb,
  soft_constraints_json jsonb not null default '{}'::jsonb,
  is_premium boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================
-- פונקציות עזר להרשאות (security definer כדי למנוע רקורסיה ב-RLS)
-- ============================================================
create or replace function public.is_member(apt uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from apartment_members where apartment_id = apt and user_id = auth.uid());
$$;

create or replace function public.is_landlord(apt uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from apartments where id = apt and landlord_id = auth.uid());
$$;

create or replace function public.can_view_apartment(apt uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_member(apt) or public.is_landlord(apt);
$$;

create or replace function public.shares_apartment(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from apartments a
    where (a.landlord_id = other or exists (select 1 from apartment_members m where m.apartment_id = a.id and m.user_id = other))
      and public.can_view_apartment(a.id)
  );
$$;

-- שליחת התראה בכפוף להעדפות המשתמש
create or replace function public.notify(p_user uuid, p_type text, p_title text, p_body text, p_link text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = p_user
             and coalesce((notification_prefs->>p_type)::boolean, true)) then
    insert into notifications (user_id, type, title, body, link) values (p_user, p_type, p_title, p_body, p_link);
  end if;
end $$;

-- ============================================================
-- יצירת דירה / הצטרפות
-- ============================================================
create or replace function public.create_apartment(p_address text, p_rent numeric default 0)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_role text; v_id uuid;
begin
  select role into v_role from profiles where id = auth.uid();
  if v_role is null then raise exception 'יש לבחור תפקיד תחילה'; end if;

  insert into apartments (address, rent_amount, created_by, landlord_id)
  values (p_address, coalesce(p_rent, 0), auth.uid(), case when v_role = 'landlord' then auth.uid() end)
  returning id into v_id;

  if v_role = 'tenant' then
    insert into apartment_members (apartment_id, user_id) values (v_id, auth.uid());
  end if;
  insert into billing_periods (apartment_id) values (v_id);
  return v_id;
end $$;

create or replace function public.join_apartment(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_role text; v_apt apartments;
begin
  select role into v_role from profiles where id = auth.uid();
  select * into v_apt from apartments where invite_code = upper(trim(p_code));
  if not found then raise exception 'קוד הזמנה שגוי'; end if;

  if v_role = 'tenant' then
    insert into apartment_members (apartment_id, user_id) values (v_apt.id, auth.uid())
    on conflict do nothing;
  elsif v_role = 'landlord' then
    if v_apt.landlord_id is not null and v_apt.landlord_id <> auth.uid() then
      raise exception 'לדירה זו כבר משויך משכיר';
    end if;
    update apartments set landlord_id = auth.uid() where id = v_apt.id;
  else
    raise exception 'רק שוכרים ומשכירים יכולים להצטרף לדירה';
  end if;
  return v_apt.id;
end $$;

-- ============================================================
-- הוצאות: שיוך אוטומטי לתקופה הפתוחה (הוצאה "שנשכחה" עוברת לחודש הבא)
-- ============================================================
create or replace function public.expense_set_period() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_period uuid;
begin
  select id into v_period from billing_periods where apartment_id = new.apartment_id and ended_at is null;
  if v_period is null then
    insert into billing_periods (apartment_id) values (new.apartment_id) returning id into v_period;
  end if;
  new.period_id := v_period;
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end $$;

create trigger expenses_period before insert on public.expenses
  for each row execute function public.expense_set_period();

-- אסור לערוך/למחוק הוצאה בתקופה סגורה
create or replace function public.expense_guard_closed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from billing_periods where id = old.period_id and ended_at is not null) then
    raise exception 'לא ניתן לשנות הוצאה בתקופה שכבר קוזזה';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.period_id := old.period_id;
  return new;
end $$;

create trigger expenses_guard before update or delete on public.expenses
  for each row execute function public.expense_guard_closed();

-- התראה לשאר השותפים על הוצאה חדשה
create or replace function public.expense_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record; v_name text;
begin
  select full_name into v_name from profiles where id = new.created_by;
  for m in select user_id from apartment_members where apartment_id = new.apartment_id and user_id <> new.created_by loop
    perform notify(m.user_id, 'expense', 'הוצאה חדשה',
      coalesce(nullif(v_name, ''), 'שותף/ה') || ' הוסיף/ה ' || new.amount || ' ₪ — ' || coalesce(nullif(new.description,''), new.category), '/expenses');
  end loop;
  return new;
end $$;

create trigger expenses_notify after insert on public.expenses
  for each row execute function public.expense_notify();

-- ============================================================
-- קיזוז: סגירת התקופה, חישוב "מי מעביר למי" ופתיחת תקופה חדשה
-- אלגוריתם חמדני: החייב הגדול ביותר משלם לנושה הגדול ביותר
-- ============================================================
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
      case when p_kind = 'monthly' then 'סיכום קיזוז חודשי' else 'בוצע איפוס מאזן' end,
      coalesce(v_summary, 'אין העברות — המאזן שלך מאופס'), '/expenses');
  end loop;

  return v_period;
end $$;

-- מופעל יומית ע"י pg_cron; סוגר רק ביום האחרון של החודש (שעון ישראל)
create or replace function public.run_monthly_close() returns void
language plpgsql security definer set search_path = public as $$
declare a record; v_today date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  if v_today <> (date_trunc('month', v_today) + interval '1 month - 1 day')::date then return; end if;
  for a in select id from apartments loop
    perform close_period(a.id, 'monthly');
  end loop;
end $$;

-- ============================================================
-- משימות: סבב אוטומטי (Round-Robin) ומשימות חוזרות
-- ============================================================
create or replace function public.next_assignee(p_apartment uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_n int; v_idx int; v_user uuid;
begin
  select count(*) into v_n from apartment_members where apartment_id = p_apartment;
  if v_n = 0 then return null; end if;
  update apartments set rr_index = rr_index + 1 where id = p_apartment returning rr_index - 1 into v_idx;
  select user_id into v_user from apartment_members where apartment_id = p_apartment
   order by joined_at, user_id offset (v_idx % v_n) limit 1;
  return v_user;
end $$;

create or replace function public.task_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  if new.assigned_to is null and (select task_mode from apartments where id = new.apartment_id) = 'auto' then
    new.assigned_to := next_assignee(new.apartment_id);
  end if;
  return new;
end $$;

create trigger tasks_assign before insert on public.tasks
  for each row execute function public.task_before_insert();

-- סימון משימה חוזרת כבוצעה יוצר את המופע הבא
create or replace function public.task_after_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'done' and old.status = 'pending' and new.recurrence <> 'none' then
    insert into tasks (apartment_id, title, due_date, recurrence, created_by)
    values (new.apartment_id, new.title,
            greatest(current_date, new.due_date) + case new.recurrence when 'daily' then 1 else 7 end,
            new.recurrence, new.created_by);
  end if;
  return new;
end $$;

create trigger tasks_recur after update on public.tasks
  for each row execute function public.task_after_done();

create or replace function public.task_set_done_at() returns trigger
language plpgsql as $$
begin
  new.done_at := case when new.status = 'done' then coalesce(old.done_at, now()) else null end;
  return new;
end $$;

create trigger tasks_done_at before update on public.tasks
  for each row execute function public.task_set_done_at();

-- תזכורות בוקר/ערב (מופעל ע"י pg_cron)
create or replace function public.send_task_reminders(p_evening boolean) returns void
language plpgsql security definer set search_path = public as $$
declare t record; v_today date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  for t in select * from tasks where status = 'pending' and due_date <= v_today and assigned_to is not null loop
    perform notify(t.assigned_to, 'tasks',
      case when p_evening then 'המשימה עדיין פתוחה' else 'משימה להיום' end,
      t.title, '/tasks');
  end loop;
end $$;

-- ============================================================
-- תקלות: עדכון זמן + התראה על שינוי סטטוס
-- ============================================================
create or replace function public.issue_on_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record; v_label text;
begin
  new.updated_at := now();
  if new.status <> old.status then
    v_label := case new.status when 'open' then 'פתוחה' when 'in_progress' then 'בטיפול'
                               when 'technician_sent' then 'נשלח בעל מקצוע' else 'טופלה' end;
    for m in select user_id from apartment_members where apartment_id = new.apartment_id loop
      perform notify(m.user_id, 'issues', 'עדכון תקלה: ' || new.title, 'סטטוס: ' || v_label, '/issues');
    end loop;
  end if;
  return new;
end $$;

create trigger issues_update before update on public.maintenance_issues
  for each row execute function public.issue_on_update();

create or replace function public.issue_on_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_landlord uuid;
begin
  select landlord_id into v_landlord from apartments where id = new.apartment_id;
  if v_landlord is not null then
    perform notify(v_landlord, 'issues', 'תקלה חדשה דווחה', new.title, '/issues');
  end if;
  return new;
end $$;

create trigger issues_insert after insert on public.maintenance_issues
  for each row execute function public.issue_on_insert();

-- ============================================================
-- הודעות: התראה לנמענים
-- ============================================================
create or replace function public.message_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record; v_name text; v_landlord uuid;
begin
  if new.apartment_id is null then return new; end if;
  select coalesce(full_name, 'עוזר AI') into v_name from profiles where id = new.sender_id;
  v_name := coalesce(v_name, 'עוזר AI');
  for m in select user_id from apartment_members where apartment_id = new.apartment_id
            and user_id is distinct from new.sender_id loop
    perform notify(m.user_id, 'messages', 'הודעה מ' || v_name, left(new.content, 120),
      case when new.channel = 'internal' then '/chat' else '/chat?c=landlord' end);
  end loop;
  if new.channel = 'landlord' then
    select landlord_id into v_landlord from apartments where id = new.apartment_id;
    if v_landlord is not null and v_landlord is distinct from new.sender_id then
      perform notify(v_landlord, 'messages', 'הודעה מ' || v_name, left(new.content, 120), '/chat');
    end if;
  end if;
  return new;
end $$;

create trigger messages_notify after insert on public.messages
  for each row execute function public.message_notify();
