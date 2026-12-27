-- ============================================================
-- 002 — Row-Level Security
-- קבוצה פנימית (שוכרים בלבד): הוצאות, תקופות, קיזוזים, משימות, צ'אט פנימי
-- קבוצת שוכרים-משכיר: דירה/חוזה, תקלות, שכירות, חשבונות, צ'אט מול המשכיר
-- ============================================================

-- הרשאות בסיס (כמו ב-Supabase): הטבלאות פתוחות ל-authenticated, ה-RLS וה-revoke למטה מצמצמים
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

alter table public.profiles           enable row level security;
alter table public.apartments         enable row level security;
alter table public.apartment_members  enable row level security;
alter table public.billing_periods    enable row level security;
alter table public.expenses           enable row level security;
alter table public.settlements        enable row level security;
alter table public.tasks              enable row level security;
alter table public.maintenance_issues enable row level security;
alter table public.rent_payments      enable row level security;
alter table public.landlord_bills     enable row level security;
alter table public.messages           enable row level security;
alter table public.notifications      enable row level security;
alter table public.listings           enable row level security;

-- ---------- profiles ----------
create policy "profiles: read self or apartment peers" on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_apartment(id));
create policy "profiles: update self" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------- apartments ----------
create policy "apartments: read" on public.apartments for select to authenticated
  using (public.can_view_apartment(id));
create policy "apartments: update" on public.apartments for update to authenticated
  using (public.can_view_apartment(id));
-- עמודות רגישות (landlord_id, invite_code, rr_index) ניתנות לשינוי רק דרך פונקציות
revoke update on public.apartments from authenticated;
grant update (address, rent_amount, contract_path, rules_json, task_mode) on public.apartments to authenticated;
-- יצירה רק דרך create_apartment()
revoke insert on public.apartments from authenticated;

-- ---------- apartment_members ----------
create policy "members: read" on public.apartment_members for select to authenticated
  using (public.can_view_apartment(apartment_id));
create policy "members: leave" on public.apartment_members for delete to authenticated
  using (user_id = auth.uid());
revoke insert on public.apartment_members from authenticated;

-- ---------- קבוצה פנימית — המשכיר אינו מורשה ----------
create policy "periods: members" on public.billing_periods for select to authenticated
  using (public.is_member(apartment_id));

create policy "expenses: read" on public.expenses for select to authenticated
  using (public.is_member(apartment_id));
create policy "expenses: insert" on public.expenses for insert to authenticated
  with check (public.is_member(apartment_id) and created_by = auth.uid());
create policy "expenses: update own" on public.expenses for update to authenticated
  using (created_by = auth.uid() and public.is_member(apartment_id));
create policy "expenses: delete own" on public.expenses for delete to authenticated
  using (created_by = auth.uid() and public.is_member(apartment_id));

create policy "settlements: read" on public.settlements for select to authenticated
  using (public.is_member(apartment_id));
create policy "settlements: mark paid" on public.settlements for update to authenticated
  using (public.is_member(apartment_id) and auth.uid() in (from_user, to_user));
revoke update on public.settlements from authenticated;
grant update (paid_at) on public.settlements to authenticated;

create policy "tasks: members all" on public.tasks for all to authenticated
  using (public.is_member(apartment_id)) with check (public.is_member(apartment_id));

-- ---------- תקלות ----------
create policy "issues: read" on public.maintenance_issues for select to authenticated
  using (public.can_view_apartment(apartment_id));
create policy "issues: tenant reports" on public.maintenance_issues for insert to authenticated
  with check (public.is_member(apartment_id) and reported_by = auth.uid());
create policy "issues: update" on public.maintenance_issues for update to authenticated
  using (public.is_landlord(apartment_id) or (public.is_member(apartment_id) and reported_by = auth.uid()));

-- ---------- שכירות ----------
create policy "rent: read" on public.rent_payments for select to authenticated
  using (public.can_view_apartment(apartment_id));
create policy "rent: insert" on public.rent_payments for insert to authenticated
  with check (public.is_landlord(apartment_id)
              or (public.is_member(apartment_id) and tenant_id = auth.uid() and confirmed_by_landlord = false));
create policy "rent: landlord update" on public.rent_payments for update to authenticated
  using (public.is_landlord(apartment_id));
create policy "rent: delete" on public.rent_payments for delete to authenticated
  using (public.is_landlord(apartment_id) or (tenant_id = auth.uid() and confirmed_by_landlord = false));

-- ---------- חשבונות שהעלה המשכיר ----------
create policy "bills: read" on public.landlord_bills for select to authenticated
  using (public.can_view_apartment(apartment_id));
create policy "bills: landlord write" on public.landlord_bills for all to authenticated
  using (public.is_landlord(apartment_id)) with check (public.is_landlord(apartment_id));

-- ---------- הודעות ----------
create policy "messages: read" on public.messages for select to authenticated
  using ((channel = 'internal' and public.is_member(apartment_id))
      or (channel = 'landlord' and public.can_view_apartment(apartment_id))
      or (channel = 'listing' and auth.uid() in (sender_id, receiver_id)));
create policy "messages: send" on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and (
       (channel = 'internal' and public.is_member(apartment_id))
    or (channel = 'landlord' and public.can_view_apartment(apartment_id))
    or (channel = 'listing' and receiver_id is not null)));

-- ---------- התראות ----------
create policy "notifications: own" on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "notifications: mark read" on public.notifications for update to authenticated
  using (user_id = auth.uid());
create policy "notifications: delete own" on public.notifications for delete to authenticated
  using (user_id = auth.uid());

-- ---------- מודעות ----------
create policy "listings: public read" on public.listings for select to authenticated using (true);
create policy "listings: publisher write" on public.listings for all to authenticated
  using (publisher_id = auth.uid()) with check (publisher_id = auth.uid());

-- ---------- פונקציות ----------
revoke execute on function public.run_monthly_close() from public, authenticated;
revoke execute on function public.send_task_reminders(boolean) from public, authenticated;
revoke execute on function public.notify(uuid, text, text, text, text) from public, authenticated;
revoke execute on function public.next_assignee(uuid) from public, authenticated;
