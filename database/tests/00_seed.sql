-- Test seed for the RLS suite. Run as the database owner (RLS bypassed) on a scratch database only.
INSERT INTO storage.buckets (id,name,public) VALUES ('project-files','project-files',false),('site-photos','site-photos',false) ON CONFLICT DO NOTHING;
INSERT INTO auth.users (id,email) VALUES
 ('a0000000-0000-0000-0000-000000000001','admin@t'),('a0000000-0000-0000-0000-000000000002','acct@t'),
 ('a0000000-0000-0000-0000-000000000003','sup@t'),('a0000000-0000-0000-0000-000000000004','eng@t'),
 ('a0000000-0000-0000-0000-000000000005','con@t'),('a0000000-0000-0000-0000-000000000006','cra@t'),
 ('a0000000-0000-0000-0000-000000000007','clia@t'),('a0000000-0000-0000-0000-000000000008','clib@t'),
 ('a0000000-0000-0000-0000-000000000009','stranger@t'),('a0000000-0000-0000-0000-00000000000a','con2@t');
INSERT INTO public.user_roles (user_id,role) VALUES
 ('a0000000-0000-0000-0000-000000000001','super_admin'),('a0000000-0000-0000-0000-000000000002','accountant'),
 ('a0000000-0000-0000-0000-000000000003','engineering_supervisor'),('a0000000-0000-0000-0000-000000000004','site_engineer'),
 ('a0000000-0000-0000-0000-000000000005','contractor'),('a0000000-0000-0000-0000-000000000006','craftsman'),
 ('a0000000-0000-0000-0000-000000000007','client'),('a0000000-0000-0000-0000-000000000008','client'),
 ('a0000000-0000-0000-0000-00000000000a','contractor');
INSERT INTO public.projects (id,code,name_ar,name_en) VALUES ('b0000000-0000-0000-0000-000000000001','P1','مشروع','Project');
INSERT INTO public.units (id,project_id,unit_number,floor,area_sqm,status) VALUES
 ('c0000000-0000-0000-0000-00000000000a','b0000000-0000-0000-0000-000000000001','A-1',1,100,'sold'),
 ('c0000000-0000-0000-0000-00000000000b','b0000000-0000-0000-0000-000000000001','B-1',1,100,'sold');
INSERT INTO public.unit_clients (unit_id,client_id) VALUES
 ('c0000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000007'),
 ('c0000000-0000-0000-0000-00000000000b','a0000000-0000-0000-0000-000000000008');
INSERT INTO public.stages (id,project_id,unit_id,kind,name_ar,name_en,sort_order,weight) VALUES
 ('d0000000-0000-0000-0000-00000000000a','b0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-00000000000a','finishing','م','SA',1,100),
 ('d0000000-0000-0000-0000-00000000000b','b0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-00000000000b','finishing','م','SB',1,100);
INSERT INTO public.tasks (id,stage_id,title_ar,title_en,assignee_id) VALUES
 ('e0000000-0000-0000-0000-00000000000a','d0000000-0000-0000-0000-00000000000a','م','TA','a0000000-0000-0000-0000-000000000005'),
 ('e0000000-0000-0000-0000-00000000000b','d0000000-0000-0000-0000-00000000000b','م','TB',NULL);
INSERT INTO public.task_costs (task_id) VALUES ('e0000000-0000-0000-0000-00000000000a');
INSERT INTO public.payments (id,unit_id,label_ar,label_en,amount,currency,due_date) VALUES
 ('f0000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-00000000000a','د','PA',1000,'USD',current_date+10),
 ('f0000000-0000-0000-0000-00000000000b','c0000000-0000-0000-0000-00000000000b','د','PB',1000,'USD',current_date+10);
INSERT INTO public.change_orders (id,unit_id,title_ar,title_en,currency,amount,workflow_status) VALUES
 ('10000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-00000000000a','ت','COA','USD',100,'sent'),
 ('10000000-0000-0000-0000-00000000000b','c0000000-0000-0000-0000-00000000000b','ت','COB','USD',100,'sent');
INSERT INTO public.blueprints (id,unit_id,title_ar,title_en,discipline,version,file_path) VALUES
 ('20000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-00000000000a','م','BA','architectural','V1','c0000000-0000-0000-0000-00000000000a/a.pdf'),
 ('20000000-0000-0000-0000-00000000000b','c0000000-0000-0000-0000-00000000000b','م','BB','architectural','V1','c0000000-0000-0000-0000-00000000000b/b.pdf');
INSERT INTO public.site_photos (id,unit_id,file_path,is_client_visible) VALUES
 ('30000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-00000000000a/vis.jpg',true),
 ('30000000-0000-0000-0000-00000000000c','c0000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-00000000000a/hid.jpg',false),
 ('30000000-0000-0000-0000-00000000000b','c0000000-0000-0000-0000-00000000000b','c0000000-0000-0000-0000-00000000000b/vis.jpg',true);
INSERT INTO storage.objects (bucket_id,name) VALUES
 ('project-files','c0000000-0000-0000-0000-00000000000a/a.pdf'),('project-files','c0000000-0000-0000-0000-00000000000b/b.pdf'),
 ('site-photos','c0000000-0000-0000-0000-00000000000a/vis.jpg'),('site-photos','c0000000-0000-0000-0000-00000000000a/hid.jpg'),
 ('site-photos','c0000000-0000-0000-0000-00000000000b/vis.jpg');
INSERT INTO public.snag_items (unit_id,title_ar,title_en,assignee_id) VALUES ('c0000000-0000-0000-0000-00000000000a','م','SN','a0000000-0000-0000-0000-000000000005');
INSERT INTO public.ledger_entries (direction,category,description_ar,description_en,amount,currency,transaction_date) VALUES
 ('in','client_payment','x','finance-only',500,'USD',current_date),('out','materials','x','supervisor-visible',50,'USD',current_date);
INSERT INTO public.quotations (id,unit_id,client_id,currency,manual_fx_rate,area_sqm,status,selling_total) VALUES
 ('40000000-0000-0000-0000-00000000000a','c0000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-000000000007','USD',15000,100,'sent',5000),
 ('40000000-0000-0000-0000-00000000000b','c0000000-0000-0000-0000-00000000000b','a0000000-0000-0000-0000-000000000008','USD',15000,100,'draft',5000);
INSERT INTO public.quotation_items (quotation_id,name_en,quantity,unit_price) VALUES ('40000000-0000-0000-0000-00000000000a','item',1,5000),('40000000-0000-0000-0000-00000000000b','item',1,5000);
INSERT INTO public.quotation_financials (quotation_id,total_internal_cost,profit_margin_percentage) VALUES ('40000000-0000-0000-0000-00000000000a',3000,40);
INSERT INTO public.boq_categories (id,name_ar,name_en) VALUES ('50000000-0000-0000-0000-000000000001','ف','Cat');
INSERT INTO public.boq_options (id,category_id,name_ar,name_en) VALUES ('60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','خ','Opt');
INSERT INTO public.boq_option_costs (option_id,cost_usd) VALUES ('60000000-0000-0000-0000-000000000001',10);
INSERT INTO public.suppliers (id,name) VALUES ('70000000-0000-0000-0000-000000000001','Sup');
INSERT INTO public.supplier_bills (supplier_id,description,amount,currency) VALUES ('70000000-0000-0000-0000-000000000001','bill',100,'USD');
INSERT INTO public.leads (full_name) VALUES ('Lead One');
INSERT INTO public.legal_documents (title,document_type,file_path) VALUES ('Contract','contract','c0000000-0000-0000-0000-00000000000a/l.pdf');
INSERT INTO public.petty_cash_logs (project_id,entry_type,amount,currency,description,entry_date,holder_id) VALUES ('b0000000-0000-0000-0000-000000000001','advance',10,'USD','adv',current_date,'a0000000-0000-0000-0000-000000000004');
INSERT INTO public.labor_logs (project_id,worker_name,work_date,hours,amount,currency) VALUES ('b0000000-0000-0000-0000-000000000001','W',current_date,8,20,'USD');
INSERT INTO public.materials (id,sku,name_ar,name_en,unit) VALUES ('80000000-0000-0000-0000-000000000001','M1','م','Mat','pcs');
INSERT INTO public.contractor_extracts (contractor_id,project_id,period_start,period_end,status) VALUES ('a0000000-0000-0000-0000-000000000005','b0000000-0000-0000-0000-000000000001',current_date-30,current_date,'approved');
INSERT INTO public.notifications (recipient_id,kind,title_ar,title_en,dedupe_key) VALUES
 ('a0000000-0000-0000-0000-000000000007','t','x','for-clia','k1'),('a0000000-0000-0000-0000-000000000008','t','x','for-clib','k2');
INSERT INTO public.material_requests (id,material_id,quantity) VALUES ('90000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000001',5);
