-- The knowledge queue and who may read extracted text. Runs after 30_engineer.sql, on the scratch database only.
SELECT set_config('request.jwt.claim.sub','',false);
INSERT INTO public.fs_projects (id,title) VALUES ('f0000000-0000-0000-0000-0000000000a1','K');
INSERT INTO storage.objects (id,bucket_id,name,owner_id,version,metadata) VALUES
 ('b0000000-0000-0000-0000-0000000000a1','project-files','studio/f0000000-0000-0000-0000-0000000000a1/a.pdf',null,'1','{"mimetype":"application/pdf","size":100}'),
 ('b0000000-0000-0000-0000-0000000000a2','project-files','studio/f0000000-0000-0000-0000-0000000000a1/copy.pdf',null,'1','{"size":100}'),
 ('b0000000-0000-0000-0000-0000000000a3','site-media','x.png',null,'1','{}');
INSERT INTO public.fs_drawings (fs_project_id,drawing_number,title,discipline,file_path,file_name) VALUES ('f0000000-0000-0000-0000-0000000000a1','A-1','Plan A','architectural','studio/f0000000-0000-0000-0000-0000000000a1/a.pdf','a.pdf');

DO $$ DECLARE j jsonb; j2 jsonb; d public.kn_documents; t uuid; i integer; n integer;
  r constant jsonb := '{"state":"ready","kind":"quotation","pages":1,"unread":0,"sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","chunks":[{"locator":"p. 1","content":"عرض سعر للأرضيات الرخامية 25 USD"}],"claims":[{"kind":"price","value":"25","unit":"USD","evidence":"25 USD","locator":"p. 1"}]}';
BEGIN
  IF (SELECT count(*) FROM public.kn_documents WHERE object_id::text LIKE 'b0000000-0000-0000-0000-0000000000a%') <> 2 THEN RAISE EXCEPTION 'only private buckets are read'; END IF;
  DELETE FROM public.kn_documents WHERE object_id::text NOT LIKE 'b0000000-0000-0000-0000-0000000000a%';
  -- a pass works once, an expired one never
  INSERT INTO public.kn_tickets DEFAULT VALUES RETURNING id INTO t;
  IF NOT public.kn_take(t) OR public.kn_take(t) THEN RAISE EXCEPTION 'pass is not single use'; END IF;
  INSERT INTO public.kn_tickets (expires_at) VALUES (now() - interval '1 second') RETURNING id INTO t;
  IF public.kn_take(t) THEN RAISE EXCEPTION 'expired pass accepted'; END IF;
  -- two files, two workers, nothing left for the third
  j := public.kn_claim(); j2 := public.kn_claim();
  IF j->>'job' = j2->>'job' OR public.kn_claim() IS NOT NULL THEN RAISE EXCEPTION 'one file was handed out twice'; END IF;
  -- a result is saved once
  IF NOT public.kn_done((j->>'job')::uuid,1,r) OR public.kn_done((j->>'job')::uuid,1,r) THEN RAISE EXCEPTION 'result saved twice'; END IF;
  IF NOT public.kn_done((j2->>'job')::uuid,1,r) THEN RAISE EXCEPTION 'second file not saved'; END IF;
  SELECT * INTO d FROM public.kn_documents WHERE object_id = 'b0000000-0000-0000-0000-0000000000a1';
  IF d.source IS DISTINCT FROM 'drawing' OR d.fs_project_id <> 'f0000000-0000-0000-0000-0000000000a1' OR d.state <> 'ready' THEN RAISE EXCEPTION 'file is not linked to its record: %', d; END IF;
  -- reading the row does not queue it again; a replaced file does, and the running result of the old one is refused
  UPDATE storage.objects SET created_at = now() WHERE id = 'b0000000-0000-0000-0000-0000000000a2';
  IF public.kn_claim() IS NOT NULL THEN RAISE EXCEPTION 'queued without a change'; END IF;
  UPDATE storage.objects SET version = '2' WHERE id = 'b0000000-0000-0000-0000-0000000000a2'; j := public.kn_claim();
  UPDATE storage.objects SET version = '3' WHERE id = 'b0000000-0000-0000-0000-0000000000a2';
  IF public.kn_done((j->>'job')::uuid,1,r) THEN RAISE EXCEPTION 'text of a replaced file was saved'; END IF;
  -- a failing file waits longer each time and is set aside after five tries
  FOR i IN 1..5 LOOP
    UPDATE public.kn_jobs SET run_after = now() WHERE state = 'queued';
    j := public.kn_claim();
    IF (j->>'attempt')::int <> i THEN RAISE EXCEPTION 'attempt % expected, got %', i, j; END IF;
    PERFORM public.kn_fail((j->>'job')::uuid, i, 'READ_Error');
    SELECT extract(epoch FROM run_after - now()) / 60 INTO n FROM public.kn_jobs WHERE id = (j->>'job')::uuid;
    IF i < 5 AND n <> 4 ^ (i - 1) THEN RAISE EXCEPTION 'waiting time after try % is %', i, n; END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.kn_jobs WHERE id = (j->>'job')::uuid AND state = 'dead') OR (SELECT state FROM public.kn_documents WHERE object_id = 'b0000000-0000-0000-0000-0000000000a2') <> 'failed' THEN RAISE EXCEPTION 'not set aside'; END IF;
  -- a worker that disappears loses its claim, and a person can start the file again
  PERFORM set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-000000000001',true);
  PERFORM public.kn_retry((SELECT id FROM public.kn_documents WHERE object_id = 'b0000000-0000-0000-0000-0000000000a2'));
  j := public.kn_claim(); UPDATE public.kn_jobs SET claimed_until = now() - interval '1 second' WHERE id = (j->>'job')::uuid; j2 := public.kn_claim();
  IF j->>'job' <> j2->>'job' OR (j2->>'attempt')::int <> 2 OR public.kn_done((j->>'job')::uuid,1,r) OR NOT public.kn_done((j->>'job')::uuid,2,r) THEN RAISE EXCEPTION 'lost worker is not replaced'; END IF;
  -- without a connected worker nothing is sent
  IF public.kn_kick() <> 0 THEN RAISE EXCEPTION 'sent without a worker'; END IF;
END $$;

CREATE TABLE t.kn (label text, who text, mode text, stmt text, expect text);
INSERT INTO t.kn
SELECT 'read '||x, w.name, 'r', 'select 1 from public.'||x, CASE WHEN w.name IN ('admin','accountant','supervisor') THEN '+' ELSE '0' END FROM unnest(array['kn_documents','kn_chunks','kn_claims']) x, t.who w
UNION ALL SELECT 'read jobs', w.name, 'r', 'select 1 from public.kn_jobs', CASE WHEN w.name IN ('admin','supervisor') THEN '+' ELSE '0' END FROM t.who w
UNION ALL SELECT 'search', w.name, 'r', $$select * from public.kn_search('ارضيات رخام')$$, CASE WHEN w.name IN ('admin','accountant','supervisor') THEN '1' ELSE '0' END FROM t.who w
UNION ALL SELECT 'search is safe', w.name, 'r', $$select * from public.kn_search(''' & | :* ( <')$$, '0' FROM t.who w
UNION ALL SELECT 'retry', w.name, 'x', $$public.kn_retry((select id from public.kn_documents limit 1))$$, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'verify a value', w.name, 'x', $$public.kn_decide((select id from public.kn_claims limit 1),'verified','seen')$$, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'worker '||x, w.name, 'x', x, 'NO' FROM t.who w, unnest(array['public.kn_claim()','public.kn_kick()','public.kn_link(null)',$$public.kn_take(gen_random_uuid())$$,$$public.kn_done(gen_random_uuid(),1,'{}')$$,$$public.kn_fail(gen_random_uuid(),1,'x')$$]) x
UNION ALL SELECT 'edit '||x.l, 'admin', 'w', x.q, 'NO' FROM (VALUES
  ('text',$$update public.kn_chunks set content='x'$$),('claim',$$update public.kn_claims set status='verified', decision_note='abc'$$),
  ('document',$$delete from public.kn_documents$$),('pass',$$insert into public.kn_tickets default values$$),('worker',$$select 1 from public.kn_worker$$)) x(l,q);
CREATE TEMP TABLE knr AS SELECT k.*, t.probe(w.id, k.mode, k.stmt) got FROM t.kn k JOIN t.who w ON w.name = k.who;
SELECT label, who, expect, got, 'FAIL' FROM knr WHERE NOT CASE expect WHEN 'NO' THEN got LIKE 'ERR:%' WHEN '+' THEN got ~ '^[1-9]' ELSE got = expect END;
SELECT 'KNOWLEDGE PROBES ' || count(*) FROM knr;

-- deleting the file removes everything taken from it
DELETE FROM storage.objects WHERE id::text LIKE 'b0000000-0000-0000-0000-0000000000a%';
SELECT 'FAIL text left after deletion' WHERE EXISTS (SELECT 1 FROM public.kn_documents) OR EXISTS (SELECT 1 FROM public.kn_chunks) OR EXISTS (SELECT 1 FROM public.kn_claims) OR EXISTS (SELECT 1 FROM public.kn_jobs);
