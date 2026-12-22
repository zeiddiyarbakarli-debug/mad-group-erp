CREATE TABLE IF NOT EXISTS public.site_content (
  key text PRIMARY KEY,
  section text NOT NULL DEFAULT 'general',
  sort integer NOT NULL DEFAULT 0,
  ar text NOT NULL DEFAULT '',
  en text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_content_public_read ON public.site_content FOR SELECT TO anon, authenticated USING (published = true);
CREATE POLICY site_content_admin_read ON public.site_content FOR SELECT TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY site_content_admin_insert ON public.site_content FOR INSERT TO authenticated WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY site_content_admin_update ON public.site_content FOR UPDATE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin')) WITH CHECK (public.has_role((select auth.uid()), 'super_admin'));
CREATE POLICY site_content_admin_delete ON public.site_content FOR DELETE TO authenticated USING (public.has_role((select auth.uid()), 'super_admin'));
GRANT SELECT ON public.site_content TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_content TO authenticated;
GRANT ALL ON public.site_content TO service_role;
CREATE OR REPLACE FUNCTION public.site_content_touch() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); NEW.updated_by = auth.uid(); RETURN NEW; END $$;
CREATE TRIGGER site_content_touch BEFORE UPDATE ON public.site_content FOR EACH ROW EXECUTE FUNCTION public.site_content_touch();
INSERT INTO public.site_content(key,section,sort,ar,en) VALUES
('t01','hero',1,'مدينة ماروتا · دمشق','Marota City · Damascus'),
('t02','hero',2,'تطوير عقاري وتشطيبات في مدينة ماروتا','Real estate development and finishing in Marota City'),
('t03','hero',3,'نبني ونشطّب مشاريع سكنية وتجارية في دمشق. يُكتب السعر بنداً بنداً قبل أن نبدأ، وتُربط كل دفعة بمرحلة من مراحل العمل.','We build and finish residential and commercial projects in Damascus. The price is written item by item before we start, and every payment is tied to a stage of the work.'),
('t04','hero',4,'اطلب عرض سعر','Request a quotation'),
('t05','hero',5,'بوابة العملاء','Client portal'),
('t06','services',6,'ماذا نعمل','What we do'),
('t07','services',7,'نعمل في ثلاثة مجالات، ولكل منها طريقة واضحة في التسعير والمتابعة.','We work in three areas, each with a clear way of pricing and tracking the work.'),
('t08','services',8,'التطوير العقاري','Real estate development'),
('t09','services',9,'أبراج ومجمعات سكنية وتجارية في مدينة ماروتا. نعرف في كل لحظة أي وحدة متاحة وأيها محجوزة أو مباعة.','Residential and commercial towers and complexes in Marota City. At any moment we know which units are available, reserved or sold.'),
('t10','services',10,'التشطيبات','Finishing'),
('t11','services',11,'عزل وتبليط وكهرباء وميكانيك وواجهات. لكل بند كمية وسعر مكتوبان في عرض السعر.','Insulation, tiling, electrical, mechanical and facades. Every item has a quantity and a price written in the quotation.'),
('t12','services',12,'إدارة المشاريع','Project management'),
('t13','services',13,'لكل مشروع مراحل ومهام ومواعيد ومسؤول عن كل مهمة. وأي تغيير في العمل يُسجَّل بأمر تغيير قبل تنفيذه.','Every project has stages, tasks, dates and an owner for each task. Any change to the work is recorded as a change order before it is carried out.'),
('t14','process',14,'كيف نشتغل','How we work'),
('t15','process',15,'من الاتفاق على السعر إلى تسليم الوحدة.','From agreeing the price to handing over the unit.'),
('t16','process',16,'عرض السعر','Quotation'),
('t17','process',17,'جدول كميات بند بند، مع خيارات المواد وتكلفة كل خيار. يصلك بملف PDF.','A bill of quantities item by item, with material options and the cost of each. It reaches you as a PDF.'),
('t18','process',18,'الدفعات','Payments'),
('t19','process',19,'تُربط كل دفعة بمرحلة من العمل. نسجّلها بالدولار أو بالليرة السورية، ولا نخلط بين العملتين.','Each payment is tied to a stage of the work. We record it in dollars or Syrian pounds and never mix the two.'),
('t20','process',20,'التنفيذ','Construction'),
('t21','process',21,'تتابع كل مرحلة ونسبة إنجازها، ونرفع لك صوراً من الموقع.','You follow each stage and its completion rate, and we upload photos from site.'),
('t22','process',22,'التسليم','Handover'),
('t23','process',23,'نراجع الملاحظات المفتوحة ونغلقها قبل تسليم الوحدة.','We review open issues and close them before the unit is handed over.'),
('t24','projects',24,'المشاريع','Projects'),
('t25','projects',25,'مشروعان في مدينة ماروتا.','Two projects in Marota City.'),
('t26','projects',26,'برج سكني وتجاري','Residential and commercial tower'),
('t27','projects',27,'برج ماروتا A12','Marota Tower A12'),
('t28','projects',28,'مدينة ماروتا، دمشق','Marota City, Damascus'),
('t29','projects',29,'مجمع','Complex'),
('t30','projects',30,'مجمع البوليفارد B04','Boulevard Complex B04'),
('t31','projects',31,'مدينة ماروتا، دمشق','Marota City, Damascus'),
('t32','projects',32,'بوابة العملاء','Client portal'),
('t33','projects',33,'إن كنت عميلاً عندنا، سجّل دخولك لترى وحدتك ودفعاتك ومراحل العمل وصور الموقع.','If you are our client, sign in to see your unit, your payments, the stages of work and site photos.'),
('t34','projects',34,'تسجيل الدخول','Sign in'),
('t35','contact',35,'تواصل معنا','Contact'),
('t36','contact',36,'لطلب عرض سعر أو للسؤال عن وحدة، اتصل بنا أو راسلنا.','To ask for a quotation or about a unit, call or write to us.'),
('t37','contact',37,'الهاتف','Phone'),
('t38','contact',38,'البريد الإلكتروني','Email'),
('t39','contact',39,'العنوان','Address'),
('c_phone','contact',40,'[+963 ___ ___ ___]','[+963 ___ ___ ___]'),
('c_email','contact',41,'[name@madgroup.tech]','[name@madgroup.tech]'),
('c_addr','contact',42,'مدينة ماروتا، دمشق [أضف العنوان]','Marota City, Damascus [add address]')
ON CONFLICT (key) DO NOTHING;
