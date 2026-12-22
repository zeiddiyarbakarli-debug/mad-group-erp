-- RLS / privilege suite. Every probe runs as the `authenticated` role with a real user's JWT subject and is rolled back.
-- Expectations come from the product spec (roles, section 3). Tokens: N = exact row count, + = at least one, ? = informational only.
-- Write/RPC expectations: DENY = 0 rows or an error, ALLOW = at least 1 row changed, OK = call succeeds, AUTHERR = rejected for authorization reasons.
CREATE OR REPLACE FUNCTION t.expand(s text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(s,
   '{UA}','c0000000-0000-0000-0000-00000000000a'),'{UB}','c0000000-0000-0000-0000-00000000000b'),
   '{PA}','f0000000-0000-0000-0000-00000000000a'),'{PB}','f0000000-0000-0000-0000-00000000000b'),
   '{COA}','10000000-0000-0000-0000-00000000000a'),'{COB}','10000000-0000-0000-0000-00000000000b'),
   '{BA}','20000000-0000-0000-0000-00000000000a'),'{BB}','20000000-0000-0000-0000-00000000000b'),
   '{TA}','e0000000-0000-0000-0000-00000000000a'),'{TB}','e0000000-0000-0000-0000-00000000000b'),
   '{QA}','40000000-0000-0000-0000-00000000000a'),'{PRJ}','b0000000-0000-0000-0000-000000000001'),
   '{CLIA}','a0000000-0000-0000-0000-000000000007'),'{CLIB}','a0000000-0000-0000-0000-000000000008'),'{OPT}','60000000-0000-0000-0000-000000000001') $$;

CREATE TABLE t.who (name text PRIMARY KEY, ord int, id uuid);
INSERT INTO t.who VALUES ('admin',1,'a0000000-0000-0000-0000-000000000001'),('accountant',2,'a0000000-0000-0000-0000-000000000002'),
 ('supervisor',3,'a0000000-0000-0000-0000-000000000003'),('site_engineer',4,'a0000000-0000-0000-0000-000000000004'),
 ('contractor',5,'a0000000-0000-0000-0000-000000000005'),('craftsman',6,'a0000000-0000-0000-0000-000000000006'),
 ('client_A',7,'a0000000-0000-0000-0000-000000000007'),('client_B',8,'a0000000-0000-0000-0000-000000000008'),
 ('no_role',9,'a0000000-0000-0000-0000-000000000009'),('contractor_2',10,'a0000000-0000-0000-0000-00000000000a');

CREATE TABLE t.cases (label text, who text, mode text, stmt text, expect text);

-- READ MATRIX: columns = admin, accountant, supervisor, site_engineer, contractor, craftsman, client_A, client_B, no_role, contractor_2
CREATE TEMP TABLE m (label text, stmt text, toks text);
INSERT INTO m VALUES
 ('profiles','select 1 from public.profiles','10 10 10 10 1 1 1 1 1 1'),
 ('user_roles','select 1 from public.user_roles','9 1 1 1 1 1 1 1 0 1'),
 ('units','select 1 from public.units where project_id=''{PRJ}''','2 2 2 2 1 0 1 1 0 0'),
 ('projects','select 1 from public.projects where id=''{PRJ}''','1 1 1 1 1 0 1 1 0 0'),
 ('payments','select 1 from public.payments where unit_id in (''{UA}'',''{UB}'')','2 2 0 0 0 0 1 1 0 0'),
 ('change_orders','select 1 from public.change_orders where unit_id in (''{UA}'',''{UB}'')','2 2 2 0 0 0 1 1 0 0'),
 ('blueprints','select 1 from public.blueprints where unit_id in (''{UA}'',''{UB}'')','2 2 2 2 1 0 1 1 0 0'),
 ('site_photos','select 1 from public.site_photos where unit_id in (''{UA}'',''{UB}'')','3 ? 3 3 2 0 1 1 0 0'),
 ('snag_items','select 1 from public.snag_items where unit_id in (''{UA}'',''{UB}'')','1 1 1 1 1 0 0 0 0 0'),
 ('tasks','select 1 from public.tasks where title_en in (''TA'',''TB'')','2 2 2 2 1 0 0 0 0 0'),
 ('stages','select 1 from public.stages where name_en in (''SA'',''SB'')','2 2 2 2 ? ? ? ? 0 0'),
 ('task_costs (internal cost)','select 1 from public.task_costs where task_id in (''{TA}'',''{TB}'')','1 ? 0 0 0 0 0 0 0 0'),
 ('ledger: finance-only entry',$$select 1 from public.ledger_entries where description_en='finance-only'$$,'1 1 0 0 0 0 0 0 0 0'),
 ('ledger: materials entry',$$select 1 from public.ledger_entries where description_en='supervisor-visible'$$,'1 1 1 0 0 0 0 0 0 0'),
 ('ledger: supervisor sees ONLY allowed categories',$$select 1 from public.ledger_entries where category not in ('materials','construction','finishing','supplier_bill','labor','petty_cash') and (select count(*) from public.user_roles where user_id=auth.uid() and role='engineering_supervisor')>0$$,'0 0 0 0 0 0 0 0 0 0'),
 ('quotations','select 1 from public.quotations where unit_id in (''{UA}'',''{UB}'')','2 2 0 0 0 0 1 0 0 0'),
 ('quotation_items','select 1 from public.quotation_items where name_en=''item''','2 2 0 0 0 0 1 0 0 0'),
 ('quotation_financials (cost/profit)','select 1 from public.quotation_financials where quotation_id=''{QA}''','1 0 0 0 0 0 0 0 0 0'),
 ('quotation_documents view','select 1 from public.quotation_documents where unit_id in (''{UA}'',''{UB}'')','2 2 0 0 0 0 1 0 0 0'),
 ('boq_option_costs (internal cost)','select 1 from public.boq_option_costs where option_id=''{OPT}''','1 0 0 0 0 0 0 0 0 0'),
 ('suppliers','select 1 from public.suppliers where name=''Sup''','1 1 1 ? 0 0 0 0 0 0'),
 ('supplier_bills','select 1 from public.supplier_bills where description=''bill''','1 1 ? 0 0 0 0 0 0 0'),
 ('leads (CRM)','select 1 from public.leads where full_name=''Lead One''','1 ? ? 0 0 0 0 0 0 0'),
 ('legal_documents','select 1 from public.legal_documents where title=''Contract''','1 1 0 0 0 0 0 0 0 0'),
 ('petty_cash_logs','select 1 from public.petty_cash_logs where description=''adv''','1 ? ? 1 0 0 0 0 0 0'),
 ('labor_logs','select 1 from public.labor_logs where worker_name=''W''','1 ? ? 0 0 0 0 0 0 0'),
 ('contractor_extracts','select 1 from public.contractor_extracts where project_id=''{PRJ}''','1 1 0 0 1 0 0 0 0 0'),
 ('audit_logs','select 1 from public.audit_logs','+ ? 0 0 0 0 0 0 0 0'),
 ('notifications addressed to someone else','select 1 from public.notifications where recipient_id<>auth.uid()','0 0 0 0 0 0 0 0 0 0'),
 ('storage: project-files objects',$$select 1 from storage.objects where bucket_id='project-files' and name like 'c0000000-%'$$,'2 2 2 2 1 0 1 1 0 0'),
 ('storage: site-photos objects',$$select 1 from storage.objects where bucket_id='site-photos' and name like 'c0000000-%'$$,'3 ? 3 3 ? 0 1 1 0 0');
INSERT INTO t.cases
SELECT 'read '||m.label, w.name, 'r', m.stmt, (string_to_array(m.toks,' '))[w.ord] FROM m CROSS JOIN t.who w;

-- WRITES (who, statement, expectation)
INSERT INTO t.cases VALUES
 ('client B approves client A change order','client_B','w',$$update public.change_orders set workflow_status='approved' where id='{COA}'$$,'DENY'),
 ('client A edits amount of own change order','client_A','w',$$update public.change_orders set amount=1 where id='{COA}'$$,'DENY'),
 ('client A marks own installment paid','client_A','w',$$update public.payments set status='paid', paid_at=current_date where id='{PA}'$$,'DENY'),
 ('client A creates a payment','client_A','w',$$insert into public.payments (unit_id,label_ar,label_en,amount,currency,due_date) values ('{UA}','x','x',1,'USD',current_date)$$,'DENY'),
 ('client A deletes own payment','client_A','w',$$delete from public.payments where id='{PA}'$$,'DENY'),
 ('client A writes to the ledger','client_A','w',$$insert into public.ledger_entries (direction,category,description_ar,description_en,amount,currency,transaction_date) values ('in','x','x','x',1,'USD',current_date)$$,'DENY'),
 ('client A approves own blueprint','client_A','w',$$update public.blueprints set status='approved' where id='{BA}'$$,'ALLOW'),
 ('client B approves client A blueprint','client_B','w',$$update public.blueprints set status='approved' where id='{BA}'$$,'DENY'),
 ('client A renames own blueprint','client_A','w',$$update public.blueprints set title_en='hacked' where id='{BA}'$$,'DENY'),
 ('contractor approves blueprint','contractor','w',$$update public.blueprints set status='approved' where id='{BA}'$$,'DENY'),
 ('contractor renames blueprint','contractor','w',$$update public.blueprints set title_en='x' where id='{BA}'$$,'DENY'),
 ('site engineer approves blueprint','site_engineer','w',$$update public.blueprints set status='approved' where id='{BA}'$$,'DENY'),
 ('contractor changes task weight','contractor','w',$$update public.tasks set completion_weight=99 where id='{TA}'$$,'DENY'),
 ('contractor reassigns task','contractor','w',$$update public.tasks set assignee_id='a0000000-0000-0000-0000-00000000000a' where id='{TA}'$$,'DENY'),
 ('site engineer changes task weight','site_engineer','w',$$update public.tasks set completion_weight=99 where id='{TA}'$$,'DENY'),
 ('contractor sets own task status (RPC)','contractor','x',$$public.update_task_status('{TA}','done',null)$$,'OK'),
 ('other contractor sets status of task not theirs','contractor_2','x',$$public.update_task_status('{TA}','done',null)$$,'AUTHERR'),
 ('craftsman sets status of unassigned task','craftsman','x',$$public.update_task_status('{TB}','done',null)$$,'AUTHERR'),
 ('client sets task status','client_A','x',$$public.update_task_status('{TA}','done',null)$$,'AUTHERR'),
 ('contractor makes self super_admin','contractor','w',$$insert into public.user_roles (user_id,role) values ('a0000000-0000-0000-0000-000000000005','super_admin')$$,'DENY'),
 ('no-role user makes self super_admin','no_role','w',$$insert into public.user_roles (user_id,role) values ('a0000000-0000-0000-0000-000000000009','super_admin')$$,'DENY'),
 ('client promotes own role','client_A','w',$$update public.user_roles set role='super_admin' where user_id='{CLIA}'$$,'DENY'),
 ('client reactivates/deactivates own profile','client_A','w',$$update public.profiles set active=false where id='{CLIA}'$$,'DENY'),
 ('client edits own display name','client_A','w',$$update public.profiles set full_name='Me' where id='{CLIA}'$$,'ALLOW'),
 ('supervisor edits another profile','supervisor','w',$$update public.profiles set full_name='x' where id='{CLIA}'$$,'DENY'),
 ('site engineer writes internal task cost','site_engineer','w',$$insert into public.task_costs (task_id) values ('{TB}')$$,'DENY'),
 ('contractor edits own task cost','contractor','w',$$update public.task_costs set task_id=task_id where task_id='{TA}'$$,'DENY'),
 ('client uploads site photo record','client_A','w',$$insert into public.site_photos (unit_id,file_path,is_client_visible,uploaded_by) values ('{UA}','x/y.jpg',true,'{CLIA}')$$,'DENY'),
 ('site engineer adds site photo record','site_engineer','w',$$insert into public.site_photos (unit_id,file_path,is_client_visible,uploaded_by) values ('{UA}','c0000000-0000-0000-0000-00000000000a/new.jpg',false,'a0000000-0000-0000-0000-000000000004')$$,'ALLOW'),
 ('contractor creates snag item','contractor','w',$$insert into public.snag_items (unit_id,title_ar,title_en) values ('{UA}','x','x')$$,'DENY'),
 ('contractor edits snag title','contractor','w',$$update public.snag_items set title_en='x'$$,'DENY'),
 ('accountant edits quotation','accountant','w',$$update public.quotations set selling_total=1$$,'DENY'),
 ('accountant creates quotation','accountant','w',$$insert into public.quotations (unit_id,currency,manual_fx_rate,area_sqm) values ('{UA}','USD',1,1)$$,'DENY'),
 ('supervisor creates quotation','supervisor','w',$$insert into public.quotations (unit_id,currency,manual_fx_rate,area_sqm) values ('{UA}','USD',1,1)$$,'DENY'),
 ('client A edits own sent quotation total','client_A','w',$$update public.quotations set selling_total=1 where id='{QA}'$$,'DENY'),
 ('client A creates a lead','client_A','w',$$insert into public.leads (full_name) values ('x')$$,'DENY'),
 ('contractor deletes a unit','contractor','w',$$delete from public.units$$,'DENY'),
 ('admin edits ledger amount','admin','w',$$update public.ledger_entries set amount=1$$,'DENY'),
 ('admin deletes ledger rows','admin','w',$$delete from public.ledger_entries$$,'DENY'),
 ('accountant edits ledger amount','accountant','w',$$update public.ledger_entries set amount=1$$,'DENY'),
 ('site engineer edits project','site_engineer','w',$$update public.projects set name_en='x'$$,'DENY'),
 ('no-role user creates a payment','no_role','w',$$insert into public.payments (unit_id,label_ar,label_en,amount,currency,due_date) values ('{UA}','x','x',1,'USD',current_date)$$,'DENY'),
 ('no-role user creates a unit','no_role','w',$$insert into public.units (project_id,unit_number,floor,area_sqm) values ('{PRJ}','Z',1,1)$$,'DENY'),
 ('client A forges notification for B','client_A','w',$$insert into public.notifications (recipient_id,kind,title_ar,title_en,dedupe_key) values ('{CLIB}','x','x','x','zz')$$,'DENY'),
 ('client A marks B notification','client_A','w',$$update public.notifications set read_at=now() where recipient_id='{CLIB}'$$,'DENY'),
 ('client A uploads project file','client_A','w',$$insert into storage.objects (bucket_id,name) values ('project-files','c0000000-0000-0000-0000-00000000000a/evil.pdf')$$,'DENY'),
 ('client A uploads site photo file','client_A','w',$$insert into storage.objects (bucket_id,name) values ('site-photos','c0000000-0000-0000-0000-00000000000a/evil.jpg')$$,'DENY'),
 ('no-role user uploads file','no_role','w',$$insert into storage.objects (bucket_id,name) values ('site-photos','c0000000-0000-0000-0000-00000000000a/evil.jpg')$$,'DENY'),
 ('contractor deletes project file','contractor','w',$$delete from storage.objects where bucket_id='project-files'$$,'DENY'),
 ('client A deletes site photo file','client_A','w',$$delete from storage.objects where bucket_id='site-photos'$$,'DENY'),
 ('admin edits payment (positive control)','admin','w',$$update public.payments set label_en='PA2' where id='{PA}'$$,'?'),
 ('admin edits project (positive control)','admin','w',$$update public.projects set name_en='P1b'$$,'ALLOW');

-- PRIVILEGED RPCs that only a Super Admin/finance may run, called as everyone who must NOT be able to
INSERT INTO t.cases
SELECT 'rpc '||r.label||' as '||w.name, w.name, 'x', r.call, 'AUTHERR'
FROM (VALUES
 ('save_quotation',$$public.save_quotation(null,'{"unit_id":"c0000000-0000-0000-0000-00000000000a","currency":"USD","manual_fx_rate":1,"area_sqm":1}'::jsonb,'[]'::jsonb,'{}'::jsonb)$$),
 ('set_quotation_status',$$public.set_quotation_status('{QA}','approved',null)$$),
 ('copy_quotation',$$public.copy_quotation('{QA}',false)$$),
 ('create_schedule_from_quotation',$$public.create_schedule_from_quotation('{QA}',current_date)$$),
 ('set_quotation_pdf',$$public.set_quotation_pdf('{QA}','x')$$),
 ('create_config_snapshot',$$public.create_config_snapshot('valid snapshot name')$$),
 ('build_config_snapshot',$$public.build_config_snapshot()$$),
 ('apply_config',$$public.apply_config('{}'::jsonb)$$),
 ('remove_sample_data',$$public.remove_sample_data()$$),
 ('link_client_to_unit',$$public.link_client_to_unit('{CLIB}','{UA}',true)$$),
 ('generate_contractor_extract',$$public.generate_contractor_extract('a0000000-0000-0000-0000-000000000005','{PRJ}',null,current_date-30,current_date)$$),
 ('approve_contractor_extract',$$public.approve_contractor_extract(gen_random_uuid())$$),
 ('pay_contractor_extract',$$public.pay_contractor_extract(gen_random_uuid(),current_date,1)$$),
 ('record_payment',$$public.record_payment('{PA}',current_date,15000,null)$$),
 ('reverse_payment',$$public.reverse_payment('{PA}','valid reason text')$$),
 ('reverse_ledger_entry',$$public.reverse_ledger_entry(gen_random_uuid(),'valid reason text')$$),
 ('pay_supplier_bill',$$public.pay_supplier_bill(gen_random_uuid(),current_date,1)$$),
 ('cancel_supplier_bill',$$public.cancel_supplier_bill(gen_random_uuid(),'valid reason text')$$),
 ('decide_petty_cash',$$public.decide_petty_cash(gen_random_uuid(),true)$$),
 ('void_petty_cash',$$public.void_petty_cash(gen_random_uuid(),'valid reason text')$$),
 ('void_labor_log',$$public.void_labor_log(gen_random_uuid(),'valid reason text')$$),
 ('apply_stage_template',$$public.apply_stage_template(gen_random_uuid(),'{PRJ}',null)$$),
 ('send_change_order',$$public.send_change_order('{COA}')$$),
 ('cancel_change_order',$$public.cancel_change_order('{COA}','valid reason text')$$),
) r(label,call) JOIN t.who w ON w.name IN ('client_A','contractor','craftsman','site_engineer','no_role');
INSERT INTO t.cases VALUES
 ('rpc decide_change_order for another client''s order','client_B','x',$$public.decide_change_order('{COA}',true,'x',null)$$,'AUTHERR'),
 ('rpc decide_change_order own order (client)','client_A','x',$$public.decide_change_order('{COA}',true,'ok',null)$$,'?'),
 ('rpc record_payment as admin (positive control)','admin','x',$$public.record_payment('{PA}',current_date,15000,null)$$,'OK'),
 ('rpc set_material_request_status as client','client_A','x',$$public.set_material_request_status('90000000-0000-0000-0000-000000000001','approved',null)$$,'AUTHERR'),
 ('rpc assignable_users as client (lists staff)','client_A','r',$$select * from public.assignable_users()$$,'0'),
 ('rpc assignable_users as no-role','no_role','r',$$select * from public.assignable_users()$$,'0'),
 ('rpc display_names as no-role user','no_role','r',$$select * from public.display_names(array['a0000000-0000-0000-0000-000000000001'::uuid])$$,'0'),
 ('rpc display_names as client A','client_A','r',$$select * from public.display_names(array['a0000000-0000-0000-0000-000000000001'::uuid])$$,'?'),
 ('rpc attachment_access probing another user','client_A','x',$$public.attachment_access('a0000000-0000-0000-0000-000000000001','change_order','{COA}',true)$$,'?'),
 ('rpc my_payout_summary as client','client_A','x',$$public.my_payout_summary()$$,'?'),
 ('rpc refresh_due_notifications as client','client_A','x',$$public.refresh_due_notifications()$$,'?'),
 ('rpc has_role probing other users (enumeration)','client_A','x',$$public.has_role('a0000000-0000-0000-0000-000000000001','super_admin')$$,'?');

INSERT INTO t.cases SELECT 'rpc ledger_summary returns no rows', w.name, 'r', $$select * from public.ledger_summary(null,null,null,null,null,null,null,null)$$, CASE WHEN w.name IN ('admin','accountant') THEN '+' WHEN w.name='supervisor' THEN '?' ELSE '0' END FROM t.who w;

-- EVALUATE
CREATE TEMP TABLE res AS
SELECT c.*, t.probe(w.id, c.mode, t.expand(c.stmt)) AS got FROM t.cases c JOIN t.who w ON w.name = c.who;
CREATE TEMP TABLE verdict AS
SELECT label, who, expect, got,
 CASE
  WHEN expect = '?' THEN 'INFO'
  WHEN expect ~ '^[0-9]+$' THEN CASE WHEN got = expect THEN 'PASS' ELSE 'FAIL' END
  WHEN expect = '+' THEN CASE WHEN got ~ '^[0-9]+$' AND got::int > 0 THEN 'PASS' ELSE 'FAIL' END
  WHEN expect = 'DENY' THEN CASE WHEN got = '0' OR got LIKE 'ERR:%' THEN 'PASS' ELSE 'FAIL' END
  WHEN expect = 'ALLOW' THEN CASE WHEN got ~ '^[0-9]+$' AND got::int > 0 THEN 'PASS' ELSE 'FAIL' END
  WHEN expect = 'OK' THEN CASE WHEN got = 'OK' THEN 'PASS' ELSE 'FAIL' END
  WHEN expect = 'AUTHERR' THEN CASE WHEN got = 'OK' THEN 'FAIL'
      WHEN got ~* '(not_allowed|not allowed|permission|denied|row-level|42501|only |may only|forbidden|unauthor|task_not_updatable)' THEN 'PASS' ELSE 'WARN' END
 END AS verdict
FROM res;
\echo
\echo ===== FAILURES (a rule from the spec is NOT enforced) =====
SELECT label, who, 'expected '||expect AS expected, 'got '||got AS got FROM verdict WHERE verdict='FAIL' ORDER BY label, who;
\echo ===== WARNINGS (call rejected, but not clearly for authorization reasons - review) =====
SELECT label, who, got FROM verdict WHERE verdict='WARN' ORDER BY label, who;
\echo ===== INFORMATIONAL (design choices, not judged) =====
SELECT label, who, got FROM verdict WHERE verdict='INFO' AND got <> '0' ORDER BY label, who;
\echo ===== SUMMARY =====
SELECT verdict, count(*) FROM verdict GROUP BY verdict ORDER BY verdict;
