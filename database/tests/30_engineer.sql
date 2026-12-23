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
INSERT INTO public.me_agent_runs (id,fs_project_id,created_by,acts_for) VALUES ('f0000000-0000-0000-0000-000000000009','f0000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001');
INSERT INTO public.me_agent_tasks (id,run_id,seq,batch,key,agent,title,brief,status) VALUES ('f0000000-0000-0000-0000-00000000000b','f0000000-0000-0000-0000-000000000009',1,1,'a','architect','T','{}','running');

CREATE TABLE t.eng (label text, who text, mode text, stmt text, expect text);
INSERT INTO t.eng
-- outsiders see nothing in any Studio or MAD ENGINEER table
SELECT 'read '||tablename, w.name, 'r', 'select 1 from public.'||tablename, '0' FROM pg_tables, t.who w
 WHERE schemaname='public' AND (tablename LIKE 'fs\_%' OR tablename LIKE 'me\_%') AND tablename <> 'me_tickets' AND w.name NOT IN ('admin','accountant','supervisor')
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
  ('stop',$$public.me_agent_stop('f0000000-0000-0000-0000-000000000009')$$)) x(l,q)
-- handing out steps, saving them, money and passes belong to the worker; nobody who signs in may call them
UNION ALL SELECT 'worker '||x.l, w.name, 'x', x.q, 'NO' FROM t.who w, (VALUES
  ('next',$$public.me_team_next('f0000000-0000-0000-0000-000000000009','w')$$),
  ('beat',$$public.me_step_beat('f0000000-0000-0000-0000-000000000009')$$),
  ('lead save',$$public.me_lead_save('f0000000-0000-0000-0000-000000000009','{}','[]','done','e')$$),
  ('task save',$$public.me_task_save('f0000000-0000-0000-0000-000000000009','{}','[]','running','e')$$),
  ('retry',$$public.me_step_retry('f0000000-0000-0000-0000-000000000009','[]','x')$$),
  ('reserve',$$public.me_agent_reserve('f0000000-0000-0000-0000-000000000009','p','m','internal',0.1)$$),
  ('settle',$$public.me_agent_settle('f0000000-0000-0000-0000-000000000009','m',0,0,0,0,0,0)$$),
  ('reclaim',$$public.me_reclaim('f0000000-0000-0000-0000-000000000009')$$),
  ('ready',$$public.me_ready_tasks('f0000000-0000-0000-0000-000000000009')$$),
  ('waiting',$$public.me_waiting()$$), ('kick',$$public.me_kick()$$), ('report',$$public.me_worker_report('{}')$$),
  ('take',$$public.me_take('f0000000-0000-0000-0000-000000000009')$$)) x(l,q)
UNION ALL SELECT 'raise '||x.l, w.name, 'w', x.q, 'NO' FROM t.who w, (VALUES
  ('a limit','update public.me_limits set month_usd=20'), ('the worker','update public.me_worker set state=''{}'''),
  ('a step','update public.me_agent_steps set outcome=''saved'''), ('a pass','insert into public.me_tickets default values')) x(l,q)
UNION ALL SELECT 'read passes', w.name, 'r', 'select 1 from public.me_tickets', 'NO' FROM t.who w
UNION ALL SELECT 'read '||x, w.name, 'r', 'select 1 from public.'||x, '+' FROM unnest(array['me_limits','me_worker']) x, t.who w WHERE w.name IN ('admin','accountant','supervisor')
UNION ALL SELECT 'read tasks', w.name, 'r', 'select 1 from public.me_agent_tasks', '+' FROM t.who w WHERE w.name IN ('admin','accountant','supervisor')
UNION ALL SELECT * FROM (VALUES
 ('agent run on a locked file','admin','x',$$public.me_agent_start('f0000000-0000-0000-0000-000000000008','x')$$,'NO'),
 ('agent without a text','admin','x',$$public.me_agent_start('f0000000-0000-0000-0000-000000000001',' ')$$,'NO'),
 ('direct task insert','admin','w',$$insert into public.me_agent_tasks (run_id,seq,batch,key,agent,title,brief) values ('f0000000-0000-0000-0000-000000000009',9,1,'z','architect','t','{}')$$,'NO'),
 ('edit a task result','admin','w',$$update public.me_agent_tasks set result='{}'$$,'NO'),
 ('edit agent costs','admin','w',$$update public.me_agent_calls set cost_usd=0$$,'NO'),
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
-- Expects an error with exactly this text.
CREATE FUNCTION t.no(_sql text, _want text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  EXECUTE _sql;
  RAISE EXCEPTION 'allowed: %', _sql USING errcode = 'P0002';
EXCEPTION WHEN sqlstate 'P0001' THEN IF sqlerrm <> _want THEN RAISE EXCEPTION '% instead of %: %', sqlerrm, _want, _sql USING errcode = 'P0002'; END IF; END $$;
CREATE FUNCTION t.nxt(_run uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT public.me_team_next(_run,'w') $$;
CREATE FUNCTION t.die(_lease uuid) RETURNS void LANGUAGE sql AS $$ -- the worker of this step disappeared
  UPDATE public.me_agent_tasks SET claimed_until = now() - interval '1 second' WHERE lease=_lease;
  UPDATE public.me_agent_runs SET claimed_until = now() - interval '1 second' WHERE lease=_lease; $$;
-- one step at a time, one open run per file, dependencies in order, an answer continues the run
DO $$ DECLARE f constant uuid := 'f0000000-0000-0000-0000-000000000001'; r uuid; u jsonb; a uuid; b uuid; c uuid; q uuid; x uuid; y uuid; BEGIN
  r := public.me_agent_start(f,' first ');
  PERFORM t.no(format('select public.me_agent_start(%L,''x'')',f),'RUN_ACTIVE');
  u := t.nxt(r); a := (u->>'lease')::uuid;
  IF u->>'unit' <> 'lead' THEN RAISE EXCEPTION 'the lead must begin'; END IF;
  PERFORM t.no(format('select t.nxt(%L)',r),'BUSY');
  PERFORM public.me_lead_save(a,array['{"z":1,"a":2}'],'[]','running','p:m','[{"key":"plan","agent":"architect","title":"P","brief":{},"depends_on":[]},{"key":"str","agent":"structural","title":"S","brief":{},"depends_on":[]},{"key":"qty","agent":"quantities","title":"Q","brief":{},"depends_on":["plan"]},{"key":"cost","agent":"cost","title":"C","brief":{},"depends_on":["qty"]},{"key":"qa","agent":"quality","title":"A","brief":{},"depends_on":["plan","str","qty","cost"]}]');
  PERFORM t.no(format('select public.me_lead_save(%L,''{}'',''[]'',''done'',null)',a),'NOT_RUNNING');
  -- two independent tasks side by side, the third waits
  IF (SELECT n FROM public.me_waiting() WHERE run=r) <> 2 THEN RAISE EXCEPTION 'two could start'; END IF;
  u := t.nxt(r); a := (u->>'lease')::uuid; b := (t.nxt(r)->>'lease')::uuid;
  PERFORM t.no(format('select t.nxt(%L)',r),'BUSY');
  PERFORM public.me_task_save(b,'{}','[]','done','p:m','{"status":"complete"}',null);
  PERFORM public.me_task_save(a,array['{"b":1}'],'[{"k":"plan"}]','done','p:m','{"status":"complete"}',1);
  u := t.nxt(r); c := (u->>'lease')::uuid;
  IF u->'task'->>'key' <> 'qty' OR u->'inputs'->0->>'key' <> 'plan' THEN RAISE EXCEPTION 'task order is wrong: %', u; END IF;
  -- a blocked task blocks what needs it, and quality still runs
  PERFORM public.me_task_save(c,'{}','[]','blocked','p:m','{"status":"blocked"}');
  u := t.nxt(r); q := (u->>'lease')::uuid;
  IF u->'task'->>'key' <> 'qa' OR (SELECT status FROM public.me_agent_tasks WHERE run_id=r AND key='cost') <> 'blocked' THEN RAISE EXCEPTION 'blocking is wrong: %', u; END IF;
  -- after a stop the step under way can no longer save, but what its call cost is still recorded
  x := public.me_agent_reserve(q,'p','m','confidential',0.9);
  PERFORM public.me_agent_stop(r);
  IF public.me_step_beat(q) OR public.me_agent_settle(x,'m',1,0,0,1,0.1,10,true,'late') OR t.nxt(r) IS NOT NULL THEN RAISE EXCEPTION 'a stopped step went on'; END IF;
  PERFORM t.no(format('select public.me_task_save(%L,''{}'',''[]'',''done'',''p:m'',''{}'')',q),'NOT_RUNNING');
  PERFORM t.no(format('select public.me_agent_reserve(%L,''p'',''m'',''confidential'',0)',q),'NOT_RUNNING');
  PERFORM public.me_agent_say(r,'second');

  -- a worker that disappears without an open call is replaced, and the one that comes back late can save nothing
  u := t.nxt(r); a := (u->>'lease')::uuid; PERFORM t.die(a);
  u := t.nxt(r); b := (u->>'lease')::uuid;
  IF u->'task'->>'key' <> 'qa' OR (SELECT attempts FROM public.me_agent_tasks WHERE lease=b) <> 2 OR (SELECT outcome FROM public.me_agent_steps WHERE id=a) <> 'lost' THEN RAISE EXCEPTION 'not taken over'; END IF;
  PERFORM t.no(format('select public.me_task_save(%L,''{}'',''[]'',''done'',''p:m'',''{}'')',a),'NOT_RUNNING');
  -- an answer that arrived is handed to the next worker, and nothing is asked to be paid again
  x := public.me_agent_reserve(b,'p','m','confidential',0.9);
  IF NOT public.me_agent_settle(x,'m',1,0,0,1,0.25,10,true,'{"answer":1}') THEN RAISE EXCEPTION 'alive'; END IF;
  PERFORM t.no(format('select public.me_agent_settle(%L,''m'',1,0,0,1,0,10)',x),'NOT_RESERVED');
  PERFORM t.die(b); u := t.nxt(r); c := (u->>'lease')::uuid;
  IF u->'task'->>'pending' <> '{"answer":1}' OR NOT (SELECT resumed FROM public.me_agent_steps WHERE id=c) THEN RAISE EXCEPTION 'the answer is lost'; END IF;
  -- a paid call without a known end: the run waits for a person, and the call counts with its highest cost
  x := public.me_agent_reserve(c,'p','m','confidential',0.5); PERFORM t.die(c);
  u := t.nxt(r); -- on its own, because one statement does not see its own changes
  IF u IS NOT NULL OR (SELECT status FROM public.me_agent_runs WHERE id=r) <> 'waiting' OR (SELECT state||cost_usd FROM public.me_agent_calls WHERE id=x) <> 'lost0.500000' THEN RAISE EXCEPTION 'a paid call could be repeated'; END IF;
  PERFORM public.me_agent_say(r);
  -- its answer comes after all: the true cost replaces the highest one
  PERFORM public.me_agent_settle(x,'m',1,0,0,1,0.05,10);
  -- a free call that broke off is simply repeated
  u := t.nxt(r); a := (u->>'lease')::uuid; PERFORM public.me_agent_reserve(a,'local','m','confidential',0); PERFORM t.die(a);
  u := t.nxt(r); a := (u->>'lease')::uuid;
  IF a IS NULL THEN RAISE EXCEPTION 'a free call was not repeated'; END IF;
  -- later tries wait longer and longer; a wait for the budget does not count
  PERFORM public.me_step_retry(a,'[]','rate',false);
  IF (SELECT attempts FROM public.me_agent_tasks WHERE run_id=r AND key='qa') <> 1 THEN RAISE EXCEPTION 'the budget wait counted'; END IF;
  PERFORM t.no(format('select t.nxt(%L)',r),'BUSY');
  FOR i IN 2..5 LOOP
    UPDATE public.me_agent_tasks SET run_after = now() WHERE run_id=r;
    a := (t.nxt(r)->>'lease')::uuid;
    IF public.me_step_retry(a,'[]','rate') <> (CASE i WHEN 5 THEN 'failed' ELSE 'running' END) THEN RAISE EXCEPTION 'tries are wrong at %', i; END IF;
  END LOOP;
  IF (SELECT run_after - now() FROM public.me_agent_tasks WHERE run_id=r AND key='qa') <> interval '256 minutes' THEN RAISE EXCEPTION 'waiting time is wrong'; END IF;
  -- a step that brings down every worker is given up after five
  PERFORM public.me_agent_say(r);
  FOR i IN 1..5 LOOP PERFORM t.die((t.nxt(r)->>'lease')::uuid); END LOOP;
  u := t.nxt(r); a := (u->>'lease')::uuid;
  IF u->>'unit' <> 'lead' OR (SELECT result->>'reason' FROM public.me_agent_tasks WHERE run_id=r AND key='qa') <> 'STOPPED' THEN RAISE EXCEPTION 'endless crashes: %', u; END IF;
  -- the same for the lead, then the run stops
  FOR i IN 1..5 LOOP PERFORM t.die(a); a := (t.nxt(r)->>'lease')::uuid; END LOOP;
  IF a IS NOT NULL OR (SELECT status FROM public.me_agent_runs WHERE id=r) <> 'failed' THEN RAISE EXCEPTION 'the lead crashed endlessly'; END IF;
  -- the team loses its access with the person it works for
  PERFORM public.me_agent_say(r); UPDATE public.me_agent_runs SET acts_for = (SELECT min(ur.user_id::text)::uuid FROM public.user_roles ur WHERE NOT public.fs_can_write(ur.user_id)) WHERE id=r;
  u := t.nxt(r); -- on its own, because one statement does not see its own changes
  IF u IS NOT NULL OR (SELECT log->-1->>'why' FROM public.me_agent_runs WHERE id=r) <> 'access' THEN RAISE EXCEPTION 'works without access'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.me_agent_runs WHERE id=r AND messages[1]::jsonb = '{"role":"user","content":"first"}' AND messages[2] = '{"z":1,"a":2}' AND messages[3]::jsonb->>'content' = 'second' AND cardinality(messages)=3)
    OR (public.me_agent_spent(r)->>'run')::numeric <> 0.40 THEN RAISE EXCEPTION 'conversation or cost is wrong: %', public.me_agent_spent(r); END IF;
END $$;
-- money: the database limits hold whatever the worker says, side by side calls cannot pass them together, one run cannot use the budget of others
DO $$ DECLARE f constant uuid := 'f0000000-0000-0000-0000-000000000001'; r uuid; a uuid; x uuid; BEGIN
  DELETE FROM public.me_agent_calls;
  UPDATE public.me_agent_runs SET status='stopped' WHERE status IN ('running','waiting');
  r := public.me_agent_start(f,'money'); a := (t.nxt(r)->>'lease')::uuid;
  PERFORM t.no(format('select public.me_agent_reserve(%L,''p'',''m'',''confidential'',5.01,''{"run":100,"month":1000}'')',a),'LIMIT_run');
  PERFORM t.no(format('select public.me_agent_reserve(%L,''p'',''m'',''confidential'',0.2,''{"provider":0.1}'')',a),'LIMIT_provider');
  PERFORM t.no(format('select public.me_agent_reserve(%L,''p'',''m'',''confidential'',-1)',a),'BAD_COST');
  PERFORM t.no(format('select public.me_agent_reserve(%L,''p'',''m'',''confidential'',''NaN'')',a),'BAD_COST');
  -- 4.5 of 5 is set aside, so 1 more waits until the true cost is known; 4.9 more could never fit
  x := public.me_agent_reserve(a,'p','m','confidential',4.5);
  PERFORM t.no(format('select public.me_agent_reserve(%L,''p'',''m'',''confidential'',1)',a),'BUSY');
  PERFORM public.me_agent_settle(x,'m',1,0,0,1,0.5,10);
  PERFORM t.no(format('select public.me_agent_reserve(%L,''p'',''m'',''confidential'',4.9)',a),'LIMIT_run');
  -- a refused call costs nothing
  x := public.me_agent_reserve(a,'p','m','confidential',1); PERFORM public.me_agent_settle(x,'m',0,0,0,0,0,10,false);
  IF (public.me_agent_spent(r)->>'run')::numeric <> 0.5 THEN RAISE EXCEPTION 'a refused call was charged'; END IF;
  -- the month is used up by other runs: nothing paid starts any more, a local call still does
  UPDATE public.me_limits SET month_usd = 15;
  INSERT INTO public.me_agent_calls (model,input_tokens,cache_write_tokens,cache_read_tokens,output_tokens,cost_usd,created_by,provider) VALUES ('m',0,0,0,0,14.4,'a0000000-0000-0000-0000-000000000001','other');
  PERFORM t.no(format('select public.me_agent_reserve(%L,''p'',''m'',''confidential'',0.2)',a),'LIMIT_month');
  PERFORM public.me_agent_reserve(a,'local','m','confidential',0);
  BEGIN UPDATE public.me_limits SET month_usd=21; RAISE EXCEPTION 'the month was raised' USING errcode='P0002'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE public.me_limits SET run_usd=6; RAISE EXCEPTION 'the run was raised' USING errcode='P0002'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
-- a pass works once and not after its time
DO $$ DECLARE a uuid; BEGIN
  INSERT INTO public.me_tickets DEFAULT VALUES RETURNING id INTO a;
  IF public.me_take(a) IS NULL OR public.me_take(a) IS NOT NULL THEN RAISE EXCEPTION 'pass'; END IF;
  INSERT INTO public.me_tickets (expires_at) VALUES (now()) RETURNING id INTO a;
  IF public.me_take(a) IS NOT NULL OR public.me_kick() <> 0 THEN RAISE EXCEPTION 'old pass'; END IF;
END $$;
SELECT 'ENGINEER VERSIONS OK';
