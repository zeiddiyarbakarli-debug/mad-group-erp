-- Access probes for MAD ENGINEER and the Studio. Runs after the feature SQL, on the scratch database only.
INSERT INTO public.fs_projects (id,title) VALUES ('f0000000-0000-0000-0000-000000000001','T');
INSERT INTO public.fs_rooms (id,fs_project_id,name_ar) VALUES ('f0000000-0000-0000-0000-000000000002','f0000000-0000-0000-0000-000000000001','غ');
INSERT INTO public.fs_boq_items (fs_project_id,item_code,description,unit) VALUES ('f0000000-0000-0000-0000-000000000001','T1','x','m2');
INSERT INTO public.me_runs (fs_project_id,engine_version,report,created_by) VALUES ('f0000000-0000-0000-0000-000000000001','t','{}','a0000000-0000-0000-0000-000000000001');
INSERT INTO public.me_facts (id,fs_project_id,section,key,version,label,value,source,confidence,origin,created_by) VALUES
 ('f0000000-0000-0000-0000-000000000003','f0000000-0000-0000-0000-000000000001','identity','a',1,'A','1','survey','low','person','a0000000-0000-0000-0000-000000000001'),
 ('f0000000-0000-0000-0000-000000000004','f0000000-0000-0000-0000-000000000001','identity','a',2,'A','2','survey','low','person','a0000000-0000-0000-0000-000000000001');
INSERT INTO public.me_references (id,code,title,kind,discipline,publisher,market,content,created_by) VALUES
 ('f0000000-0000-0000-0000-000000000005','T-1','Test','internal','finishing','MAD','SY','test content','a0000000-0000-0000-0000-000000000001');

CREATE TABLE t.eng (label text, who text, mode text, stmt text, expect text);
INSERT INTO t.eng
-- outsiders see nothing in any Studio or MAD ENGINEER table
SELECT 'read '||tablename, w.name, 'r', 'select 1 from public.'||tablename, '0' FROM pg_tables, t.who w
 WHERE schemaname='public' AND (tablename LIKE 'fs\_%' OR tablename LIKE 'me\_%') AND w.name NOT IN ('admin','accountant','supervisor')
UNION ALL SELECT 'read '||x, w.name, 'r', 'select 1 from public.'||x, '+' FROM unnest(array['fs_projects','fs_rooms','fs_boq_items','me_runs','me_facts','me_references']) x, t.who w WHERE w.name IN ('admin','accountant','supervisor')
UNION ALL SELECT 'record fact', w.name, 'x', $$public.me_record_fact('f0000000-0000-0000-0000-000000000001','identity','n','N','1','survey','low')$$, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'approve fact', w.name, 'x', $$public.me_decide_fact('f0000000-0000-0000-0000-000000000004',true)$$, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'verify reference', w.name, 'x', $$public.me_decide_reference('f0000000-0000-0000-0000-000000000005','verified','checked')$$, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'save run', w.name, 'w', $$insert into public.me_runs (fs_project_id,engine_version,report) values ('f0000000-0000-0000-0000-000000000001','t','{}')$$, CASE WHEN w.name IN ('admin','supervisor') THEN '1' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'write room', w.name, 'w', $$insert into public.fs_rooms (fs_project_id,name_ar) values ('f0000000-0000-0000-0000-000000000001','x')$$, CASE WHEN w.name IN ('admin','supervisor') THEN '1' ELSE 'NO' END FROM t.who w
UNION ALL SELECT * FROM (VALUES
 ('run in another name','admin','w',$$insert into public.me_runs (fs_project_id,engine_version,report,created_by) values ('f0000000-0000-0000-0000-000000000001','t','{}','a0000000-0000-0000-0000-000000000003')$$,'NO'),
 ('direct fact insert','admin','w',$$insert into public.me_facts (fs_project_id,section,key,version,label,value,source,confidence,origin,created_by) values ('f0000000-0000-0000-0000-000000000001','identity','z',1,'Z','1','survey','low','person','a0000000-0000-0000-0000-000000000001')$$,'NO'),
 ('edit fact','admin','w',$$update public.me_facts set value='9'$$,'NO'),
 ('delete fact','admin','w',$$delete from public.me_facts$$,'NO'),
 ('edit run','admin','w',$$update public.me_runs set report='{}'$$,'NO'),
 ('insert verified reference','admin','w',$$insert into public.me_references (code,title,kind,discipline,publisher,market,content,status,decided_by) values ('T-2','Test','internal','finishing','MAD','SY','test content','verified','a0000000-0000-0000-0000-000000000001')$$,'NO'),
 ('approve an outdated fact','admin','x',$$public.me_decide_fact('f0000000-0000-0000-0000-000000000003',true)$$,'NO'),
 ('reject without a reason','admin','x',$$public.me_decide_fact('f0000000-0000-0000-0000-000000000004',false)$$,'NO'),
 ('fact without a source','admin','x',$$public.me_record_fact('f0000000-0000-0000-0000-000000000001','identity','n','N','1','','low')$$,'NO')) v;

CREATE TEMP TABLE eng AS SELECT e.*, t.probe(w.id, e.mode, e.stmt) got FROM t.eng e JOIN t.who w ON w.name = e.who;
\echo ===== ENGINEER AND STUDIO PROBES
SELECT label, who, expect, got, 'FAIL' AS verdict FROM eng WHERE NOT CASE expect
  WHEN 'NO' THEN got LIKE 'ERR:%' WHEN '+' THEN got ~ '^[1-9]' ELSE got = expect END;
SELECT 'ENGINEER PROBES ' || count(*) FROM eng;

-- the same fact twice is one version; a changed one is a new version
SELECT set_config('request.jwt.claim.sub','a0000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE a uuid; b uuid; c uuid; f constant uuid := 'f0000000-0000-0000-0000-000000000001'; BEGIN
  a := public.me_record_fact(f,'identity','v','V','1','survey','low');
  b := public.me_record_fact(f,'identity','v','V','1','survey','low');
  c := public.me_record_fact(f,'identity','v','V','2','survey','low');
  IF a IS NULL OR b IS NOT NULL OR (SELECT version FROM public.me_facts WHERE id=c) <> 2 THEN RAISE EXCEPTION 'fact versions are wrong'; END IF;
END $$;
SELECT 'ENGINEER VERSIONS OK';
