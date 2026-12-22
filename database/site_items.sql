-- Applied to Supabase project kgnqsonykmrisibnoifi (migration "site_items_and_media").
-- Editable lists for the public website: services, process steps, projects (+ images bucket).
CREATE TABLE IF NOT EXISTS public.site_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('service','step','project')),
  sort integer NOT NULL DEFAULT 0,
  title_ar text NOT NULL DEFAULT '', title_en text NOT NULL DEFAULT '',
  body_ar text NOT NULL DEFAULT '', body_en text NOT NULL DEFAULT '',
  tag_ar text NOT NULL DEFAULT '', tag_en text NOT NULL DEFAULT '',
  loc_ar text NOT NULL DEFAULT '', loc_en text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT 'building',
  image_url text,
  published boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS site_items_kind_sort_idx ON public.site_items (kind, sort);
ALTER TABLE public.site_items ENABLE ROW LEVEL SECURITY;
-- anon must never hit a policy that calls has_role (it cannot execute it): keep public read separate.
CREATE POLICY site_items_public_read ON public.site_items FOR SELECT TO anon, authenticated USING (published = true);
CREATE POLICY site_items_admin_read ON public.site_items FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY site_items_admin_insert ON public.site_items FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY site_items_admin_update ON public.site_items FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY site_items_admin_delete ON public.site_items FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
GRANT SELECT ON public.site_items TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_items TO authenticated;
GRANT ALL ON public.site_items TO service_role;
CREATE TRIGGER site_items_touch BEFORE UPDATE ON public.site_items FOR EACH ROW EXECUTE FUNCTION public.site_content_touch();
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('site-media','site-media',true,5242880,ARRAY['image/jpeg','image/png','image/webp']) ON CONFLICT (id) DO NOTHING;
CREATE POLICY site_media_admin_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='site-media' AND public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY site_media_admin_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id='site-media' AND public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY site_media_admin_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id='site-media' AND public.has_role((select auth.uid()), 'super_admin'));
-- Seed rows were copied from site_content (t08..t31) at migration time.
CREATE POLICY site_media_admin_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id='site-media' AND public.has_role((select auth.uid()), 'super_admin'));
