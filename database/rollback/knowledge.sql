-- Removes the knowledge queue, its texts and claims. Uploaded files are not touched.
-- If the worker was connected, first run: select cron.unschedule('knowledge');  and delete the Edge Function "knowledge".
drop trigger if exists kn_object_added on storage.objects;
drop trigger if exists kn_object_changed on storage.objects;
drop function public.kn_search(text,uuid,integer), public.kn_decide(uuid,text,text), public.kn_retry(uuid), public.kn_kick(), public.kn_fail(uuid,integer,text),
  public.kn_done(uuid,integer,jsonb), public.kn_claim(), public.kn_take(uuid), public.kn_link(uuid[]), public.kn_on_object();
drop table public.kn_worker, public.kn_tickets, public.kn_claims, public.kn_chunks, public.kn_jobs, public.kn_documents;
drop function public.kn_can_manage(uuid), public.kn_norm(text);
-- The wider list of file types stays: files of these types may exist, and the Studio needs DXF, DWG and WebP.
