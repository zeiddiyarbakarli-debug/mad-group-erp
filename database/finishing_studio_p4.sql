-- Studio phase 8: PRIVATE bucket for product images (catalog photos are not public web assets).
-- Paths: products/<sku>.webp (full) and thumbs/<sku>.webp (list thumbnail). Read: studio readers; write: studio writers.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-catalog', 'studio-catalog', false, 5242880, array['image/webp','image/jpeg','image/png'])
on conflict (id) do nothing;
create policy fs_catalog_select on storage.objects for select to authenticated
  using (bucket_id = 'studio-catalog' and (select public.fs_can_read((select auth.uid()))));
create policy fs_catalog_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'studio-catalog' and (select public.fs_can_write((select auth.uid()))));
create policy fs_catalog_update on storage.objects for update to authenticated
  using (bucket_id = 'studio-catalog' and (select public.fs_can_write((select auth.uid()))))
  with check (bucket_id = 'studio-catalog' and (select public.fs_can_write((select auth.uid()))));
create policy fs_catalog_delete on storage.objects for delete to authenticated
  using (bucket_id = 'studio-catalog' and (select public.fs_can_write((select auth.uid()))));
