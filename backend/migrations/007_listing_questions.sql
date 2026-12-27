-- ============================================================
-- 007 — שאלות על מודעה שסוכן המודעה לא ידע לענות עליהן
-- ============================================================
create table public.listing_questions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings on delete cascade,
  asker_id uuid not null default auth.uid() references public.profiles on delete cascade,
  question text not null check (char_length(trim(question)) between 1 and 500),
  answer text check (char_length(trim(answer)) between 1 and 1000),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index on public.listing_questions (listing_id, created_at);
create index on public.listing_questions (asker_id);
alter table public.listing_questions enable row level security;

-- asker_id לא נחשף גם למפרסם: מי שמחפש דירה נשאר אנונימי (המפרסם יכול להיות המשכיר הנוכחי שלו)
revoke all on public.listing_questions from authenticated;
grant select (id, listing_id, question, answer, created_at, answered_at) on public.listing_questions to authenticated;
grant insert (listing_id, question) on public.listing_questions to authenticated;
grant update (answer) on public.listing_questions to authenticated;

create policy "questions: asker or publisher reads" on public.listing_questions for select to authenticated
  using (asker_id = auth.uid()
    or exists (select 1 from public.listings l where l.id = listing_id and l.publisher_id = auth.uid()));
create policy "questions: ask about an open listing" on public.listing_questions for insert to authenticated
  with check (asker_id = auth.uid()
    and exists (select 1 from public.listings l where l.id = listing_id and l.closed_at is null and l.publisher_id <> auth.uid()));
-- תשובה נכתבת פעם אחת, על ידי המפרסם בלבד
create policy "questions: publisher answers once" on public.listing_questions for update to authenticated
  using (answer is null and exists (select 1 from public.listings l where l.id = listing_id and l.publisher_id = auth.uid()))
  with check (answer is not null and exists (select 1 from public.listings l where l.id = listing_id and l.publisher_id = auth.uid()));

create or replace function public.listing_question_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.answered_at := now();
  elsif (select count(*) from listing_questions
          where listing_id = new.listing_id and asker_id = new.asker_id and answer is null) >= 5 then
    raise exception 'כבר שלחת 5 שאלות שמחכות לתשובה. אפשר להמשיך אחרי שהמפרסם יענה';
  end if;
  return new;
end $$;
create trigger listing_questions_before before insert or update on public.listing_questions
  for each row execute function public.listing_question_before();

create or replace function public.listing_question_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare l record;
begin
  select publisher_id, city into l from listings where id = new.listing_id;
  if tg_op = 'INSERT' then
    perform notify(l.publisher_id, 'messages', 'שאלה על המודעה שלך: ' || l.city, left(new.question, 120), '/search');
  else
    perform notify(new.asker_id, 'messages', 'תשובה לשאלה שלך: ' || l.city, left(new.answer, 120), '/search');
  end if;
  return null;
end $$;
create trigger listing_questions_notify after insert or update on public.listing_questions
  for each row execute function public.listing_question_notify();
revoke execute on function public.listing_question_before() from public, authenticated;
revoke execute on function public.listing_question_notify() from public, authenticated;
