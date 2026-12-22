-- Studio starter data: category names with label fields, and assembly step titles. No technical values, products or prices.
-- Runs after finishing_studio.sql. Production migration: `finishing_studio_seed`.
insert into public.fs_catalog_categories (code,name_ar,name_en,sort_order,field_schema) values
('tiles','بلاط وسيراميك وبورسلان','Tiles, ceramic & porcelain',10,'[{"key":"size","label_ar":"المقاس","label_en":"Size","type":"text"},{"key":"thickness","label_ar":"السماكة","label_en":"Thickness","type":"text"},{"key":"pei","label_ar":"مقاومة الاحتكاك","label_en":"Abrasion class","type":"text"}]'),
('paint','دهانات','Paints',20,'[{"key":"type","label_ar":"النوع","label_en":"Type","type":"text"},{"key":"coverage","label_ar":"التغطية","label_en":"Coverage","type":"text"}]'),
('doors','أبواب','Doors',30,'[{"key":"size","label_ar":"المقاس","label_en":"Size","type":"text"},{"key":"core","label_ar":"المادة","label_en":"Material","type":"text"}]'),
('kitchen','مطابخ','Kitchens',40,'[]'),
('sanitary','أدوات صحية وخلاطات','Sanitary ware & mixers',50,'[]'),
('lighting','إنارة','Lighting',60,'[{"key":"power","label_ar":"الاستطاعة","label_en":"Power","type":"text"},{"key":"color_temp","label_ar":"حرارة اللون","label_en":"Colour temperature","type":"text"}]'),
('electrical','تمديدات وتجهيزات كهربائية','Electrical',70,'[]'),
('plumbing','تمديدات صحية','Plumbing',80,'[]'),
('flooring','أرضيات (باركيه وغيرها)','Flooring',90,'[]'),
('ceilings','أسقف وجبس','Ceilings & gypsum',100,'[]'),
('furniture','أثاث','Furniture',110,'[]'),
('smart_home','منزل ذكي','Smart home',120,'[]')
on conflict (code) do nothing;

insert into public.fs_assemblies (code,trade,name_ar,name_en,description) values
('WALL-PLASTER','plaster','لياسة جدران','Wall plastering','Template only. Every specification is entered per project and confirmed by an engineer.'),
('WET-WATERPROOF','waterproofing','عزل المناطق الرطبة','Wet-area waterproofing','Template only. Products and thicknesses require engineering approval.'),
('FLOOR-TILE','tiling','تركيب بلاط الأرضيات','Floor tiling','Template only.'),
('WALL-TILE','tiling','تركيب بلاط الجدران','Wall tiling','Template only.'),
('ELEC-ROUGH','electrical','تمديدات كهربائية','Electrical first fix','Template only. Cable sizes and breaker ratings come from the approved electrical design.'),
('PLUMB-ROUGH','plumbing','تمديدات صحية','Plumbing first fix','Template only. Pipe diameters come from the approved plumbing design.'),
('PAINT-WALL','paint','دهان جدران','Wall painting','Template only.'),
('CEIL-GYPSUM','ceilings','أسقف جبس','Gypsum ceilings','Template only.')
on conflict (code) do nothing;

insert into public.fs_assembly_steps (assembly_id,seq,title_ar,title_en)
select a.id, s.seq, s.ar, s.en from public.fs_assemblies a join (values
('WALL-PLASTER',1,'تجهيز السطح','Surface preparation'),('WALL-PLASTER',2,'تثبيت الزوايا والأدلة','Fix corner beads and guides'),('WALL-PLASTER',3,'تطبيق اللياسة','Apply plaster'),('WALL-PLASTER',4,'المعالجة والتسوية','Curing and finishing'),
('WET-WATERPROOF',1,'تجهيز السطح','Surface preparation'),('WET-WATERPROOF',2,'معالجة الزوايا والتقاطعات','Treat corners and joints'),('WET-WATERPROOF',3,'تطبيق طبقات العزل','Apply waterproofing layers'),('WET-WATERPROOF',4,'اختبار الغمر','Flood test'),
('FLOOR-TILE',1,'فحص المناسيب','Check levels'),('FLOOR-TILE',2,'التركيب','Laying'),('FLOOR-TILE',3,'الترويب','Grouting'),('FLOOR-TILE',4,'التنظيف والحماية','Cleaning and protection'),
('WALL-TILE',1,'تحديد التقسيم','Set out layout'),('WALL-TILE',2,'التركيب','Fixing'),('WALL-TILE',3,'الترويب','Grouting'),
('ELEC-ROUGH',1,'تحديد النقاط','Mark points'),('ELEC-ROUGH',2,'تمديد المواسير والعلب','Conduits and boxes'),('ELEC-ROUGH',3,'سحب الكابلات','Cable pulling'),('ELEC-ROUGH',4,'الفحص والاختبار','Inspection and testing'),
('PLUMB-ROUGH',1,'تحديد النقاط','Mark points'),('PLUMB-ROUGH',2,'تمديد الأنابيب','Pipe installation'),('PLUMB-ROUGH',3,'اختبار الضغط','Pressure test'),
('PAINT-WALL',1,'معجون وتجهيز','Putty and preparation'),('PAINT-WALL',2,'طبقة أساس','Primer'),('PAINT-WALL',3,'طبقات الدهان','Finish coats'),
('CEIL-GYPSUM',1,'تحديد المناسيب','Set levels'),('CEIL-GYPSUM',2,'الهيكل المعدني','Framing'),('CEIL-GYPSUM',3,'تركيب الألواح','Board fixing'),('CEIL-GYPSUM',4,'المعجنة والتشطيب','Jointing and finishing')
) as s(code,seq,ar,en) on s.code=a.code
on conflict (assembly_id,seq) do nothing;
