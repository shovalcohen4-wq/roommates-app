-- ============================================================
-- 009 — תפקיד מחפש/ת דירה, התראות התאמה, הקפצת מודעה, Push ומדדים
-- ============================================================

-- ---------- מחפש/ת דירה ----------
-- התפקיד חזר (005 ביטלה אותו): חשבון בלי דירה, שרק מחפש. מי שמצא/ה דירה הופך/ת לשוכר/ת ומצטרף/ת עם קוד
create or replace function public.listing_defaults() returns trigger
language plpgsql set search_path = public as $$
declare v_role text;
begin
  new.publisher_id := auth.uid();
  select role, full_name into v_role, new.contact_name from profiles where id = auth.uid();
  if v_role = 'seeker' then raise exception 'מודעות מפרסמים שוכרים ומשכירים'; end if;
  new.contact_name := coalesce(new.contact_name, '');
  new.publisher_type := case when v_role = 'landlord' then 'landlord' else 'tenants' end;
  new.is_premium := false;
  return new;
end $$;

-- ---------- התאמת מודעה להעדפות ----------
-- אותו חישוב כמו passesHard + matchScore ב-frontend/src/lib/match.ts — לשנות את שניהם יחד.
-- null = לא מתאים (תנאי חובה), או שלא הוגדרו העדפות. ההעדפות הן JSON חופשי של המשתמש, ולכן ערך פגום = null
create or replace function public.listing_match(l public.listings, p jsonb) returns int
language plpgsql stable set search_path = public as $$
declare
  v_sum numeric := 0; v_weight numeric := 0; v_hard boolean;
  v_budget numeric; v_rooms numeric; v_entry date; v_city text;
begin
  if (coalesce((p->>'noSmoking')::boolean, false) and l.smoking)
    or (coalesce((p->>'pets')::boolean, false) and not l.pets)
    or (coalesce((p->>'parking')::boolean, false) and not l.parking) then return null; end if;
  v_hard := coalesce((p->>'noSmoking')::boolean, false) or coalesce((p->>'pets')::boolean, false) or coalesce((p->>'parking')::boolean, false);
  v_budget := (p->>'budget')::numeric; v_rooms := (p->>'rooms')::numeric;
  v_entry := nullif(p->>'entry', '')::date; v_city := trim(coalesce(p->>'city', ''));

  if v_budget > 0 then
    v_sum := v_sum + 45 * case when l.price <= v_budget then 100 else greatest(0, 100 - (l.price - v_budget) / v_budget * 250) end;
    v_weight := v_weight + 45;
  end if;
  if v_entry is not null then
    v_sum := v_sum + 25 * greatest(0, 100 - coalesce(abs(l.entry_date - v_entry), 0) * 2.5);
    v_weight := v_weight + 25;
  end if;
  if v_city <> '' then
    v_sum := v_sum + 20 * case when position(v_city in l.city) > 0 then 100 else 40 end;
    v_weight := v_weight + 20;
  end if;
  if v_rooms > 0 then
    v_sum := v_sum + 10 * case when l.rooms >= v_rooms then 100 else 50 end;
    v_weight := v_weight + 10;
  end if;
  -- הוגדרו רק תנאי חובה, והמודעה עומדת בהם
  if v_weight = 0 then return case when v_hard then 100 end; end if;
  return round(v_sum / v_weight);
exception when others then return null;
end $$;

create or replace function public.listing_match_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  -- מפרסם שמעלה הרבה מודעות ברצף לא מציף את המחפשים
  if (select count(*) from listings where publisher_id = new.publisher_id and created_at > now() - interval '1 day') > 5 then return null; end if;
  for r in select user_id, listing_match(new, prefs) as score from search_preferences where user_id <> new.publisher_id loop
    if r.score >= 70 then
      perform notify(r.user_id, 'apartment_match', 'דירה חדשה שמתאימה לך: ' || new.city,
        new.rooms::float8 || ' חדרים · ' || new.price::float8 || ' ₪ · ' || r.score || '% התאמה', '/search');
    end if;
  end loop;
  return null;
end $$;
create trigger listings_match after insert on public.listings
  for each row execute function public.listing_match_notify();

-- ---------- הקפצת מודעה (תשלום חד-פעמי) ----------
alter table public.payments alter column apartment_id drop not null,
  add column listing_id uuid references public.listings on delete set null,
  drop constraint payments_kind_check,
  add constraint payments_kind_check check (kind in ('premium','settlement','boost')),
  add constraint payments_apartment_check check (kind = 'boost' or apartment_id is not null);

create or replace function public.record_listing_boost(p_user uuid, p_listing uuid, p_amount numeric, p_provider text, p_ref text)
returns void language plpgsql security definer set search_path = public as $$
declare v_boosted boolean;
begin
  select is_premium into v_boosted from listings
    where id = p_listing and publisher_id = p_user and closed_at is null for update;
  if not found then raise exception 'המודעה לא נמצאה או שכבר נסגרה'; end if;
  if v_boosted then raise exception 'המודעה כבר מוקפצת'; end if;
  insert into payments (user_id, listing_id, kind, amount, provider, provider_ref)
    values (p_user, p_listing, 'boost', p_amount, p_provider, p_ref);
  update listings set is_premium = true where id = p_listing;
end $$;

-- ---------- התראות Push (גם כשהאפליקציה סגורה) ----------
alter table public.notifications add column pushed_at timestamptz;

create table public.push_subscriptions (
  endpoint text primary key check (char_length(endpoint) <= 1000),
  user_id uuid not null references public.profiles on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from authenticated;

-- מכשיר שהתחבר בו משתמש אחר עובר אליו, וכל משתמש מוגבל ל-10 מכשירים
create or replace function public.save_push(p_user uuid, p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into push_subscriptions (endpoint, user_id, p256dh, auth) values (p_endpoint, p_user, p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from push_subscriptions where user_id = p_user and endpoint not in (
    select endpoint from push_subscriptions where user_id = p_user order by created_at desc, endpoint limit 10);
  -- מה שהגיע לפני ההפעלה כבר מופיע באפליקציה
  update notifications set pushed_at = now() where user_id = p_user and pushed_at is null;
end $$;

-- p_user = null → הדפדפן הודיע שהמנוי כבר לא קיים
create or replace function public.drop_push(p_user uuid, p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and (p_user is null or user_id = p_user);
$$;

-- לוקח התראות שעוד לא נשלחו; העדכון מבטיח שכל אחת נשלחת פעם אחת גם אם רצים כמה שרתים
create or replace function public.claim_push(p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_subs jsonb; v_items jsonb;
begin
  select jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)) into v_subs
    from push_subscriptions where user_id = p_user;
  if v_subs is null then return null; end if;
  with c as (
    update notifications set pushed_at = now()
      where user_id = p_user and pushed_at is null and read_at is null and created_at > now() - interval '10 minutes'
      returning id, title, body, link)
  select jsonb_agg(to_jsonb(c)) into v_items from c;
  if v_items is null then return null; end if;
  return jsonb_build_object('subs', v_subs, 'items', v_items);
end $$;

-- ---------- מדדי הצלחה ----------
-- מספרים מצטברים בלבד: דירות שנרשמה בהן פעולה בשבוע (הוצאה, משימה שבוצעה או תקלה), והוצאות בחודש
create or replace function public.app_metrics() returns jsonb
language sql stable security definer set search_path = public as $$
  with today as (select (now() at time zone 'Asia/Jerusalem')::date as d),
  actions as (
    select apartment_id, (created_at at time zone 'Asia/Jerusalem')::date as d from expenses
    union all select apartment_id, (done_at at time zone 'Asia/Jerusalem')::date from tasks where done_at is not null
    union all select apartment_id, (created_at at time zone 'Asia/Jerusalem')::date from maintenance_issues),
  weeks as (select d - extract(dow from d)::int - 7 * i as w from today, generate_series(0, 7) i),
  months as (select (date_trunc('month', d) - make_interval(months => i))::date as m from today, generate_series(0, 5) i)
  select jsonb_build_object(
    'apartments', (select count(*) from apartments),
    'weekly_active', (select jsonb_agg(jsonb_build_object('week', w,
        'apartments', (select count(distinct apartment_id) from actions a where a.d >= w and a.d < w + 7)) order by w desc) from weeks),
    'monthly_expenses', (select jsonb_agg(jsonb_build_object('month', m, 'count', x.n, 'amount', x.s) order by m desc)
        from months, lateral (select count(*) as n, coalesce(sum(amount), 0) as s from expenses
          where (created_at at time zone 'Asia/Jerusalem')::date >= m
            and (created_at at time zone 'Asia/Jerusalem')::date < m + interval '1 month') x));
$$;

-- ---------- הרשאות הפעלה ----------
revoke execute on function public.listing_match(public.listings, jsonb), public.listing_match_notify() from public, authenticated;
revoke execute on function public.record_listing_boost(uuid, uuid, numeric, text, text), public.save_push(uuid, text, text, text),
  public.drop_push(uuid, text), public.claim_push(uuid), public.app_metrics() from public, authenticated;
grant execute on function public.record_listing_boost(uuid, uuid, numeric, text, text), public.save_push(uuid, text, text, text),
  public.drop_push(uuid, text), public.claim_push(uuid), public.app_metrics() to app_rw;
