-- Website contact form submissions: anyone may INSERT (length-limited), only super_admin may read/update/delete.
create table if not exists public.site_inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 3 and 120),
  phone text not null check (char_length(phone) between 7 and 30),
  email text check (email is null or char_length(email) <= 160),
  service text check (service is null or char_length(service) <= 30),
  location text check (location is null or char_length(location) <= 160),
  details text not null check (char_length(details) between 10 and 2000),
  handled boolean not null default false
);
alter table public.site_inquiries enable row level security;
revoke all on public.site_inquiries from anon, authenticated;
grant insert on public.site_inquiries to anon, authenticated;
grant select, update, delete on public.site_inquiries to authenticated;
grant all on public.site_inquiries to service_role;
drop policy if exists site_inquiries_public_insert on public.site_inquiries;
create policy site_inquiries_public_insert on public.site_inquiries for insert to anon, authenticated with check (handled = false);
drop policy if exists site_inquiries_admin_read on public.site_inquiries;
create policy site_inquiries_admin_read on public.site_inquiries for select to authenticated using (has_role((select auth.uid()), 'super_admin'::app_role));
drop policy if exists site_inquiries_admin_update on public.site_inquiries;
create policy site_inquiries_admin_update on public.site_inquiries for update to authenticated using (has_role((select auth.uid()), 'super_admin'::app_role)) with check (has_role((select auth.uid()), 'super_admin'::app_role));
drop policy if exists site_inquiries_admin_delete on public.site_inquiries;
create policy site_inquiries_admin_delete on public.site_inquiries for delete to authenticated using (has_role((select auth.uid()), 'super_admin'::app_role));
