-- אורחים ומצב שקט: בין השותפים בלבד, המשכיר לא רואה.

create table public.guest_visits (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null,
  host_id uuid not null default auth.uid(),
  guest_name text not null check (char_length(trim(guest_name)) between 1 and 60),
  starts_on date not null check (starts_on between '2020-01-01' and '2100-01-01'),
  arrives_at time,
  nights int not null default 0 check (nights between 0 and 30),
  created_at timestamptz not null default now(),
  -- מי שעוזב/ת את הדירה לא מביא/ה אליה יותר אורחים
  foreign key (apartment_id, host_id) references public.apartment_members on delete cascade
);
create index on public.guest_visits (apartment_id, starts_on);

create table public.quiet_times (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null,
  user_id uuid not null default auth.uid(),
  reason text not null check (char_length(trim(reason)) between 1 and 120),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint quiet_length check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours'),
  foreign key (apartment_id, user_id) references public.apartment_members on delete cascade
);
create index on public.quiet_times (apartment_id, ends_at);

-- קוראים כל השותפים; מוסיפים ומוחקים רק בשם עצמך (host_id / user_id נקבעים במסד)
alter table public.guest_visits enable row level security;
alter table public.quiet_times enable row level security;
revoke all on public.guest_visits, public.quiet_times from authenticated;
grant select, delete on public.guest_visits, public.quiet_times to authenticated;
grant insert (apartment_id, guest_name, starts_on, arrives_at, nights) on public.guest_visits to authenticated;
grant insert (apartment_id, reason, starts_at, ends_at) on public.quiet_times to authenticated;

create policy "guests: read" on public.guest_visits for select to authenticated using (public.is_member(apartment_id));
create policy "guests: add own" on public.guest_visits for insert to authenticated with check (public.is_member(apartment_id) and host_id = auth.uid());
create policy "guests: delete own" on public.guest_visits for delete to authenticated using (host_id = auth.uid() and public.is_member(apartment_id));
create policy "quiet: read" on public.quiet_times for select to authenticated using (public.is_member(apartment_id));
create policy "quiet: add own" on public.quiet_times for insert to authenticated with check (public.is_member(apartment_id) and user_id = auth.uid());
create policy "quiet: delete own" on public.quiet_times for delete to authenticated using (user_id = auth.uid() and public.is_member(apartment_id));

-- מתי האורח בדירה: משעת ההגעה (או מתחילת היום) ועד סוף היום, ובלינה עד הצהריים ביום העזיבה.
-- זהה ל-visitRange ב-frontend/src/lib/house.ts
create or replace function public.visit_range(p_on date, p_at time, p_nights int) returns tstzrange
language sql stable set search_path = public as $$
  select tstzrange((p_on + coalesce(p_at, '00:00')) at time zone 'Asia/Jerusalem',
    (case when p_nights = 0 then (p_on + 1)::timestamp else p_on + p_nights + time '12:00' end) at time zone 'Asia/Jerusalem')
$$;

create or replace function public.guest_added() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record; v_name text; v_range tstzrange := visit_range(new.starts_on, new.arrives_at, new.nights);
begin
  if upper(v_range) <= now() then return new; end if; -- רישום של ביקור שכבר היה
  select full_name into v_name from profiles where id = new.host_id;
  for m in select user_id from apartment_members where apartment_id = new.apartment_id and user_id <> new.host_id loop
    perform notify(m.user_id, 'guests', v_name || ' מביא/ה אורח/ת: ' || trim(new.guest_name),
      to_char(new.starts_on, 'FMDD.FMMM') || coalesce(' בשעה ' || to_char(new.arrives_at, 'HH24:MI'), '') || ' · '
        || case new.nights when 0 then 'בלי לינה' when 1 then 'לילה אחד' else new.nights || ' לילות' end
        || case when exists (select 1 from quiet_times q where q.apartment_id = new.apartment_id and q.user_id = m.user_id
             and tstzrange(q.starts_at, q.ends_at) && v_range and q.ends_at > now()) then ' · חופף למצב השקט שלך' else '' end,
      '/guests');
  end loop;
  return new;
end $$;
create trigger guest_added after insert on public.guest_visits for each row execute function public.guest_added();

create or replace function public.quiet_added() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record; v_name text; v_from timestamp := new.starts_at at time zone 'Asia/Jerusalem'; v_to timestamp := new.ends_at at time zone 'Asia/Jerusalem';
begin
  if new.ends_at <= now() then raise exception 'שעת הסיום כבר עברה'; end if;
  if new.starts_at > now() + interval '60 days' then raise exception 'אפשר לקבוע מצב שקט עד 60 יום מראש'; end if;
  select full_name into v_name from profiles where id = new.user_id;
  for m in select user_id from apartment_members where apartment_id = new.apartment_id and user_id <> new.user_id loop
    perform notify(m.user_id, 'quiet', '🤫 ' || v_name || ': מצב שקט '
        || case when new.starts_at > now() then to_char(v_from, 'FMDD.FMMM HH24:MI') || ' עד ' else 'עד ' end || to_char(v_to, 'HH24:MI'),
      trim(new.reason) || ' · בלי רעש ובלי אורחים'
        || case when exists (select 1 from guest_visits g where g.apartment_id = new.apartment_id and g.host_id = m.user_id
             and visit_range(g.starts_on, g.arrives_at, g.nights) && tstzrange(new.starts_at, new.ends_at)) then ' · רשום לך אורח בזמן הזה' else '' end,
      '/quiet');
  end loop;
  return new;
end $$;
create trigger quiet_added after insert on public.quiet_times for each row execute function public.quiet_added();
revoke execute on function public.guest_added(), public.quiet_added() from public, authenticated;

create trigger live_guests after insert or delete on public.guest_visits for each row execute function public.live_notify();
create trigger live_quiet after insert or delete on public.quiet_times for each row execute function public.live_notify();
