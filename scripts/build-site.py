#!/usr/bin/env python3
"""Builds public/site.html and database/site_seed.sql from scripts/site/*.
Texts written as {{key|ar|en}} (keyed = editable from Admin > Website) or {{|ar|en}} (static)."""
import json, re, html, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = root / "scripts" / "site"

ITEMS = {
 "service": [
  ("building", "التطوير العقاري", "Real estate development", "نعمل على تحديد متطلبات المشروع ونطاقه، وتنظيم تفاصيله بما يراعي طبيعة الاستخدام واحتياجات التنفيذ.", "We define the requirements and scope of a project and organise its details around the intended use and the needs of construction.", "من تصور المشروع إلى تنظيم متطلباته.", "From project concept to organised requirements."),
  ("tools", "التشطيبات", "Finishing", "تنظيم وتنفيذ أعمال التشطيب وفق المواد والمواصفات المعتمدة، مع تنسيق البنود ومتابعتها حتى اكتمال الأعمال.", "We organise and carry out finishing works to approved materials and specifications, coordinating each item and following it through to completion.", "عناية بالتفاصيل التي تصنع المساحة.", "Care for the details that shape a space."),
  ("clipboard", "إدارة المشاريع", "Project management", "تنظيم المهام والجدول والتكاليف والتغييرات، ومتابعة تقدم الأعمال وتوثيق الملاحظات حتى التسليم.", "We organise tasks, schedule, costs and changes, follow the progress of the works and document notes through to handover.", "رؤية واحدة لكل مرحلة.", "One view of every stage."),
 ],
 "why": [
  ("", "نطاق العمل", "Scope", "تحديد ما يشمله المشروع، وما يتطلبه من أعمال وكميات.", "What the project includes, and the works and quantities it requires."),
  ("", "التكلفة", "Cost", "تفاصيل مالية مفهومة تساعد على معرفة قيمة كل بند وخياراته.", "Financial detail you can read: the value of each item and its options."),
  ("", "التنفيذ", "Execution", "مراحل عمل مترابطة يمكن معرفة تقدمها ومراجعة تفاصيلها.", "Connected stages whose progress can be followed and whose details can be reviewed."),
  ("", "التغييرات", "Changes", "توثيق التعديلات ومراجعة أثرها على التكلفة والمدة قبل اعتمادها.", "Amendments are documented, and their effect on cost and time is reviewed before approval."),
 ],
 "step": [
  ("", "دراسة الاحتياج", "Needs study", "فهم متطلبات المشروع، ومعاينة الموقع، وتحديد الأعمال المطلوبة والأولويات.", "Understanding the project's requirements, visiting the site, and defining the required works and priorities."),
  ("", "إعداد العرض", "Proposal", "تحديد نطاق الأعمال والكميات والمواد المقترحة والتكاليف ضمن عرض فني ومالي.", "Setting out the scope, quantities, proposed materials and costs in a technical and financial proposal."),
  ("", "اعتماد الخطة", "Plan approval", "الاتفاق على نطاق التنفيذ والتكلفة والجدول الزمني وآلية الدفعات.", "Agreeing the scope of execution, cost, schedule and payment mechanism."),
  ("", "التنفيذ والمتابعة", "Execution and follow-up", "تنفيذ الأعمال وفق الخطة المعتمدة، ومتابعة تقدم المراحل وتوثيق التحديثات والملاحظات.", "Carrying out the works to the approved plan, following the progress of each stage and documenting updates and notes."),
  ("", "المراجعة والتسليم", "Review and handover", "مراجعة الأعمال المنفذة، واستكمال الملاحظات المتفق عليها، ثم تسليم المشروع.", "Reviewing the completed works, closing the agreed notes, then handing the project over."),
 ],
 "project": [
  ("tower", "برج ماروتا A12", "Marota Tower A12", "مشروع ضمن بيئة عمرانية متعددة الاستخدامات، ويُعرض من خلاله تنظيم تفاصيل المشروع ومراحله ونطاق الأعمال المرتبطة به.", "A project within a mixed-use urban setting, through which the organisation of the project's details, stages and associated scope of works is shown.", "برج سكني وتجاري", "Residential and commercial tower", "مدينة ماروتا، دمشق", "Marota City, Damascus"),
  ("complex", "مجمع البوليفارد B04", "Boulevard Complex B04", "مشروع يعكس أهمية التنسيق بين مختلف الأعمال والمراحل، مع تنظيم تفاصيل التنفيذ ومتابعة البنود المرتبطة بالمشروع.", "A project that reflects the importance of coordinating the different works and stages, with execution details organised and the project's items tracked.", "مجمع", "Complex", "مدينة ماروتا، دمشق", "Marota City, Damascus"),
 ],
 "faq": [
  ("", "من أين نبدأ إذا كان لدي مشروع؟", "Where do we start if I have a project?", "بمحادثة نفهم فيها فكرة المشروع ومتطلباته، ثم نعاين الموقع ونحدد الأعمال المطلوبة والأولويات.", "With a conversation about the idea and requirements, followed by a site visit to define the works needed and the priorities."),
  ("", "ما الذي يحدده العرض الفني والمالي؟", "What does the technical and financial proposal set out?", "نطاق الأعمال، والكميات، والمواد المقترحة، وتكلفة كل بند، بحسب طبيعة المشروع.", "The scope of works, quantities, proposed materials and the cost of each item, according to the nature of the project."),
  ("", "كيف تُحدَّد الدفعات؟", "How are payments determined?", "تُتفق مع العميل قبل البدء، وترتبط بمراحل التنفيذ المعتمدة.", "They are agreed with the client before work begins and tied to the approved stages of execution."),
  ("", "ماذا لو تغيّر نطاق العمل أثناء التنفيذ؟", "What if the scope changes during execution?", "يُوثَّق التعديل، ويُوضَّح أثره على التكلفة والمدة، ولا يُنفَّذ قبل الموافقة عليه.", "The change is documented, its effect on cost and time is explained, and it is not carried out until approved."),
  ("", "كيف أتابع تقدم الأعمال؟", "How do I follow the progress of the works?", "عبر تحديثات موثقة لكل مرحلة. وتعرض بوابة العملاء تصوراً لهذه التجربة، وهي حالياً نسخة تجريبية.", "Through documented updates for each stage. The client portal shows how this experience works, and is currently a demo."),
 ],
}

css = (src / "site.css").read_text(encoding="utf8")
js = (src / "site.js").read_text(encoding="utf8")
# Development database for every address except the live domain. Empty means no connection.
dev = dict(re.findall(r'^(SUPABASE_\w+)="?([^"\n]*)"?$', (root / ".env.development").read_text(encoding="utf8"), re.M))
dev_url, dev_key = dev.get("SUPABASE_URL", ""), dev.get("SUPABASE_PUBLISHABLE_KEY", "")
assert "kgnqsonykmrisibnoifi" not in dev_url, ".env.development points to the live database"
assert re.fullmatch(r"(https?://[\w.:-]+)?", dev_url) and re.fullmatch(r"[\w.-]*", dev_key), "unexpected value in .env.development"
js = js.replace("[[DEV_URL]]", dev_url).replace("[[DEV_KEY]]", dev_key)
tpl = (src / "site.tpl.html").read_text(encoding="utf8")

texts = []
pat = re.compile(r"\{\{([\w.]*)\|([^|{}]*)\|([^|{}]*)\}\}")
def sub(m):
    key, ar, en = m.group(1), m.group(2), m.group(3)
    if key:
        texts.append((key, key.split(".")[0], ar, en))
        return f'<span class="ar" data-k="{key}">{ar}</span><span class="en" data-k="{key}">{en}</span>'
    return f'<span class="ar">{ar}</span><span class="en">{en}</span>'
page = pat.sub(sub, tpl)
assert "{{" not in page, re.findall(r".{30}\{\{.{30}", page)

seed = []
for kind, rows in ITEMS.items():
    for n, r in enumerate(rows, 1):
        icon, tar, ten, bar, ben = r[:5]
        tag_ar, tag_en, loc_ar, loc_en = (r[5:9] + ("",) * 4)[:4] if kind == "project" else ((r[5], r[6], "", "") if kind == "service" else ("", "", "", ""))
        seed.append(dict(kind=kind, sort=n, icon=icon or "building", title_ar=tar, title_en=ten, body_ar=bar, body_en=ben,
                         tag_ar=tag_ar, tag_en=tag_en, loc_ar=loc_ar, loc_en=loc_en, image_url=None, published=True))

page = page.replace("[[CSS]]", css).replace("[[JS]]", js).replace("[[SEED]]", json.dumps(seed, ensure_ascii=False).replace("</", "<\\/"))
(root / "public" / "site.html").write_text(page, encoding="utf8")

def q(s): return "'" + s.replace("'", "''") + "'"
sql = ["-- Generated by scripts/build-site.py: replaces the website content with the current version.",
       "DELETE FROM public.site_content;", "DELETE FROM public.site_items;",
       "ALTER TABLE public.site_items DROP CONSTRAINT IF EXISTS site_items_kind_check;",
       "ALTER TABLE public.site_items ADD CONSTRAINT site_items_kind_check CHECK (kind IN ('service','step','project','why','faq'));",
       "INSERT INTO public.site_content(key,section,sort,ar,en) VALUES"]
rows = [(k, s, a, e) for k, s, a, e in texts] + [("c_phone", "contact", "", ""), ("c_email", "contact", "", ""), ("c_addr", "contact", "", "")]
sql.append(",\n".join(f"({q(k)},{q(s)},{i},{q(a)},{q(e)})" for i, (k, s, a, e) in enumerate(rows, 1)) + ";")
sql.append("INSERT INTO public.site_items(kind,sort,icon,title_ar,title_en,body_ar,body_en,tag_ar,tag_en,loc_ar,loc_en) VALUES")
sql.append(",\n".join("(%s)" % ",".join([q(r["kind"]), str(r["sort"])] + [q(r[f]) for f in ("icon", "title_ar", "title_en", "body_ar", "body_en", "tag_ar", "tag_en", "loc_ar", "loc_en")]) for r in seed) + ";")
(root / "database" / "site_seed.sql").write_text("\n".join(sql) + "\n", encoding="utf8")
print("texts", len(rows), "items", len(seed), "bytes", len(page))
