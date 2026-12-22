-- Invented data for the development database only. No real client, price or product. Never run on production.
INSERT INTO public.projects (id,code,name_ar,name_en) VALUES
 ('de000000-0000-4000-8000-000000000001','DEV-1','مشروع تجريبي','Sample project');
INSERT INTO public.units (id,project_id,unit_number,floor,area_sqm,status) VALUES
 ('de000000-0000-4000-8000-000000000011','de000000-0000-4000-8000-000000000001','DEV-101',1,100,'sold'),
 ('de000000-0000-4000-8000-000000000012','de000000-0000-4000-8000-000000000001','DEV-102',1,120,'sold');
INSERT INTO public.stages (id,project_id,unit_id,kind,name_ar,name_en,sort_order,weight) VALUES
 ('de000000-0000-4000-8000-000000000021','de000000-0000-4000-8000-000000000001','de000000-0000-4000-8000-000000000011','finishing','مرحلة تجريبية','Sample stage',1,100);
INSERT INTO public.tasks (id,stage_id,title_ar,title_en) VALUES
 ('de000000-0000-4000-8000-000000000031','de000000-0000-4000-8000-000000000021','مهمة تجريبية','Sample task');
INSERT INTO public.payments (unit_id,label_ar,label_en,amount,currency,due_date) VALUES
 ('de000000-0000-4000-8000-000000000011','دفعة تجريبية','Sample payment USD',1000,'USD',current_date+30),
 ('de000000-0000-4000-8000-000000000012','دفعة تجريبية','Sample payment SYP',1000000,'SYP',current_date+30);
INSERT INTO public.suppliers (id,name) VALUES ('de000000-0000-4000-8000-000000000041','Sample supplier');
INSERT INTO public.leads (full_name) VALUES ('Sample lead');

INSERT INTO public.fs_projects (id,title,client_name,tower,floor_label,gross_area_m2,currency) VALUES
 ('de000000-0000-4000-8000-000000000051','ملف تجريبي','Sample client','DEV','1',100,'USD');
INSERT INTO public.fs_rooms (fs_project_id,kind,name_ar,name_en,length_m,width_m,height_m,floor_area_m2,sort_order) VALUES
 ('de000000-0000-4000-8000-000000000051','living','صالون','Living room',5,4,3,20,1),
 ('de000000-0000-4000-8000-000000000051','bedroom','غرفة نوم','Bedroom',4,3,3,12,2);
INSERT INTO public.fs_products (category_id,name_ar,name_en,supplier_id)
SELECT id,'منتج تجريبي','Sample product (not real)','de000000-0000-4000-8000-000000000041' FROM public.fs_catalog_categories WHERE code='tiles';
INSERT INTO public.fs_boq_items (fs_project_id,item_code,description,unit,quantity,selling_unit_price) VALUES
 ('de000000-0000-4000-8000-000000000051','DEV-1','بند تجريبي بسعر غير حقيقي','m2',32,1);
