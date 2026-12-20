DROP POLICY IF EXISTS project_files_select ON storage.objects;
CREATE POLICY project_files_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'project-files'
    AND (
      EXISTS (
        SELECT 1 FROM public.blueprints b
        WHERE b.file_path = objects.name
          AND public.can_access_unit((select auth.uid()), b.unit_id)
      )
      OR (owner_id = (select auth.uid())::text AND (select public.is_manager((select auth.uid()))))
    )
  );

DROP POLICY IF EXISTS site_photos_select ON storage.objects;
CREATE POLICY site_photos_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'site-photos'
    AND (
      EXISTS (
        SELECT 1 FROM public.site_photos p
        WHERE p.file_path = objects.name
          AND (
            (select public.is_manager((select auth.uid())))
            OR (select public.has_role((select auth.uid()), 'site_engineer'))
            OR (p.is_client_visible AND public.is_unit_client((select auth.uid()), p.unit_id))
            OR (
              ((select public.has_role((select auth.uid()), 'contractor')) OR (select public.has_role((select auth.uid()), 'craftsman')))
              AND public.can_access_unit((select auth.uid()), p.unit_id)
            )
          )
      )
      OR (owner_id = (select auth.uid())::text AND (select public.is_active_user((select auth.uid()))))
    )
  );