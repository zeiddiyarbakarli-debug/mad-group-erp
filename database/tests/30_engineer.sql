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

INSERT INTO public.me_checks (id,fs_project_id,title,criterion,source,created_by) VALUES
 ('f0000000-0000-0000-0000-000000000006','f0000000-0000-0000-0000-000000000001','Check','flat','drawing','a0000000-0000-0000-0000-000000000001'),
 ('f0000000-0000-0000-0000-000000000007','f0000000-0000-0000-0000-000000000001','No criterion',null,null,'a0000000-0000-0000-0000-000000000001');
INSERT INTO public.fs_projects (id,title,status) VALUES ('f0000000-0000-0000-0000-000000000008','Locked','converted');
INSERT INTO public.fs_projects (id,title) VALUES ('f0000000-0000-0000-0000-00000000000a','Agent');
INSERT INTO public.me_agent_runs (id,fs_project_id,created_by) VALUES ('f0000000-0000-0000-0000-000000000009','f0000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000001');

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
UNION ALL SELECT 'save plan', w.name, 'x', $$public.me_save_plan('f0000000-0000-0000-0000-000000000001','{"rooms":[],"openings":[],"points":[]}',0)$$, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'inspect', w.name, 'x', $$public.me_inspect('f0000000-0000-0000-0000-000000000006','pass','seen')$$, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'set criterion', w.name, 'x', $$public.me_set_criterion('f0000000-0000-0000-0000-000000000007','flat','drawing')$$, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'add check', w.name, 'w', $$insert into public.me_checks (fs_project_id,title) values ('f0000000-0000-0000-0000-000000000001','New')$$, CASE WHEN w.name IN ('admin','supervisor') THEN '1' ELSE 'NO' END FROM t.who w
UNION ALL SELECT 'agent '||x.l, w.name, 'x', x.q, CASE WHEN w.name IN ('admin','supervisor') THEN 'OK' ELSE 'NO' END FROM t.who w, (VALUES
  ('start',$$public.me_agent_start('f0000000-0000-0000-0000-000000000001','x')$$),
  ('claim',$$public.me_agent_claim('f0000000-0000-0000-0000-000000000009')$$),
  ('save',$$public.me_agent_save('f0000000-0000-0000-0000-000000000009',0,'{}','[]','done','none')$$),
  ('stop',$$public.me_agent_stop('f0000000-0000-0000-0000-000000000009')$$),
  ('charge',$$public.me_agent_charge('f0000000-0000-0000-0000-000000000009','m',1,0,0,1,0.1)$$)) x(l,q)
UNION ALL SELECT * FROM (VALUES
 ('agent run on a locked file','admin','x',$$public.me_agent_start('f0000000-0000-0000-0000-000000000008','x')$$,'NO'),
 ('agent save of an old turn','admin','x',$$public.me_agent_save('f0000000-0000-0000-0000-000000000009',5,'{}','[]','done','none')$$,'NO'),
 ('agent without a text','admin','x',$$public.me_agent_start('f0000000-0000-0000-0000-000000000001',' ')$$,'NO'),
 ('agent negative cost','admin','x',$$public.me_agent_charge('f0000000-0000-0000-0000-000000000009','m',1,0,0,1,-5)$$,'NO'),
 ('edit an agent run','admin','w',$$update public.me_agent_runs set messages='{}'$$,'NO'),
 ('delete agent costs','admin','w',$$delete from public.me_agent_calls$$,'NO'),
 ('plan over a newer one','admin','x',$$public.me_save_plan('f0000000-0000-0000-0000-000000000001','{"rooms":[],"openings":[],"points":[]}',3)$$,'NO'),
 ('plan of a locked file','admin','x',$$public.me_save_plan('f0000000-0000-0000-0000-000000000008','{"rooms":[],"openings":[],"points":[]}',0)$$,'NO'),
 ('malformed plan','admin','x',$$public.me_save_plan('f0000000-0000-0000-0000-000000000001','{}',0)$$,'NO'),
 ('direct plan insert','admin','w',$$insert into public.me_plans (fs_project_id,version,plan,created_by) values ('f0000000-0000-0000-0000-000000000001',1,'{"rooms":[],"openings":[],"points":[]}','a0000000-0000-0000-0000-000000000001')$$,'NO'),
 ('pass without a criterion','admin','x',$$public.me_inspect('f0000000-0000-0000-0000-000000000007','pass','seen')$$,'NO'),
 ('inspect without a note','admin','x',$$public.me_inspect('f0000000-0000-0000-0000-000000000006','pass','')$$,'NO'),
 ('insert a passed check','admin','w',$$insert into public.me_checks (fs_project_id,title,criterion,source,result) values ('f0000000-0000-0000-0000-000000000001','New','flat','drawing','pass')$$,'NO'),
 ('edit a check','admin','w',$$update public.me_checks set result='pass'$$,'NO'),
 ('delete a check','admin','w',$$delete from public.me_checks$$,'NO'),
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
-- plans count up, an unknown criterion stays open, a failed check can be inspected again and a passed one is final
DO $$ DECLARE f constant uuid := 'f0000000-0000-0000-0000-000000000001'; p constant jsonb := '{"rooms":[],"openings":[],"points":[]}'; c constant uuid := 'f0000000-0000-0000-0000-000000000006'; BEGIN
  IF public.me_save_plan(f,p,0) <> 1 OR public.me_save_plan(f,p,1) <> 2 THEN RAISE EXCEPTION 'plan versions are wrong'; END IF;
  PERFORM public.me_inspect(c,'fail','not flat'); PERFORM public.me_inspect(c,'pass','repaired');
  IF (SELECT jsonb_array_length(history) FROM public.me_checks WHERE id=c) <> 2 THEN RAISE EXCEPTION 'inspection history is wrong'; END IF;
  BEGIN PERFORM public.me_inspect(c,'fail','again'); RAISE EXCEPTION 'reopened'; EXCEPTION WHEN sqlstate 'P0001' THEN IF sqlerrm <> 'ALREADY_DECIDED' THEN RAISE; END IF; END;
END $$;
-- one step at a time, one open run per file, an answer continues the run, and costs add up
DO $$ DECLARE f constant uuid := 'f0000000-0000-0000-0000-000000000001'; r uuid; n integer := 0; BEGIN
  r := public.me_agent_start(f,' first ');
  BEGIN PERFORM public.me_agent_start(f,'x'); EXCEPTION WHEN sqlstate 'P0001' THEN IF sqlerrm = 'RUN_ACTIVE' THEN n := n + 1; END IF; END;
  PERFORM public.me_agent_claim(r);
  BEGIN PERFORM public.me_agent_claim(r); EXCEPTION WHEN sqlstate 'P0001' THEN IF sqlerrm = 'BUSY' THEN n := n + 1; END IF; END;
  PERFORM public.me_agent_save(r,0,array['{"z":1,"a":2}'],'[]','waiting','done');
  PERFORM public.me_agent_say(r,'second');
  PERFORM public.me_agent_charge(r,'m',1,0,0,1,0.25); PERFORM public.me_agent_charge(r,'m',1,0,0,1,0.5);
  IF n <> 2 OR NOT EXISTS (SELECT 1 FROM public.me_agent_runs WHERE id=r AND messages[1]::jsonb = '{"role":"user","content":"first"}' AND messages[2] = '{"z":1,"a":2}' AND messages[3]::jsonb->>'content' = 'second' AND status='running' AND audit='none' AND turn=2 AND jsonb_array_length(log)=2)
    OR (public.me_agent_spent(r)->>'run')::numeric <> 0.75 THEN RAISE EXCEPTION 'agent run is wrong'; END IF;
END $$;
SELECT 'ENGINEER VERSIONS OK';
