-- ============================================================
-- 005 — חיפוש דירה כפיצ'ר בתוך החשבון (לא כתפקיד נפרד)
-- ============================================================

-- "מחפש/ת דירה" כבר אינו תפקיד: מי שבחר בו הופך לשוכר/ת, שיכול גם לחפש
update public.profiles set role = 'tenant' where role = 'seeker';

-- ---------- מודעות ----------
alter table public.listings
  add column city text not null check (char_length(trim(city)) between 1 and 80),
  add column rooms numeric(3,1) not null check (rooms between 1 and 20),
  add column entry_date date,
  add column contact_name text not null default '',
  add column contact_phone text not null check (contact_phone ~ '^[0-9+][0-9 -]{6,19}$'),
  add constraint listings_price_positive check (price > 0),
  add constraint listings_description_length check (char_length(description) <= 1000);
create index on public.listings (created_at desc);

-- זהות המפרסם נקבעת בשרת ולא לפי מה שהלקוח שולח
create or replace function public.listing_defaults() returns trigger
language plpgsql set search_path = public as $$
declare v_role text;
begin
  new.publisher_id := auth.uid();
  select role, full_name into v_role, new.contact_name from profiles where id = auth.uid();
  new.contact_name := coalesce(new.contact_name, '');
  new.publisher_type := case when v_role = 'landlord' then 'landlord' else 'tenants' end;
  new.is_premium := false;
  return new;
end $$;

create trigger listings_defaults before insert on public.listings
  for each row execute function public.listing_defaults();

-- הלקוח רשאי למלא רק את פרטי המודעה; אין עריכה — מוחקים ומפרסמים מחדש
revoke insert, update on public.listings from authenticated;
grant insert (city, rooms, price, entry_date, description, contact_phone) on public.listings to authenticated;
