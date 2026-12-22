#!/usr/bin/env python3
"""Builds public/site.html and database/site_seed.sql from scripts/site/*.
Texts written as {{key|ar|en}} (keyed = editable from Admin > Website) or {{|ar|en}} (static)."""
import json, re, html, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = root / "scripts" / "site"

ITEMS = {
 "service": [
  ("building", "التطوير العقاري", "Real estate development", "تطوير المشاريع والوحدات السكنية والتجارية، وتنظيم متطلبات المشروع ومساحاته ومراحله، مع الاهتمام بالتفاصيل التي تحقق الاستخدام الأمثل للمساحات.", "Development of residential and commercial projects and units, organising the requirements, spaces and stages of the project, with attention to the details that make the best use of space."),
  ("tools", "التشطيبات والأعمال الفنية", "Finishing and technical works", "تنفيذ أعمال التشطيب الداخلي والخارجي وفق نطاق العمل المتفق عليه، بما يشمل العزل والتبليط والأعمال الكهربائية والميكانيكية والواجهات، مع تنسيق الأعمال والمواد ضمن مراحل التنفيذ.", "Interior and exterior finishing carried out according to the agreed scope of work, including insulation, tiling, electrical and mechanical works and facades, with works and materials coordinated within the stages of execution."),
  ("clipboard", "إدارة المشاريع", "Project management", "تنظيم مراحل المشروع والمهام والجدول الزمني، ومتابعة تقدم الأعمال، وتوثيق الملاحظات والتعديلات، بما يتيح رؤية واضحة لمسار المشروع من البداية حتى التسليم.", "Organising the stages, tasks and schedule of a project, following the progress of the works and documenting notes and changes, giving a clear view of the project's course from start to handover."),
 ],
 "why": [
  ("", "وضوح نطاق العمل", "A clear scope of work", "تحديد الأعمال والكميات والتفاصيل المطلوبة قبل البدء، لتكون جميع الأطراف على تصور واضح لما سيتم تنفيذه.", "The works, quantities and required details are defined before starting, so all parties have a clear picture of what will be carried out."),
  ("", "شفافية التكاليف", "Cost transparency", "عرض البنود والكميات والمواد والتكاليف بصورة منظمة تساعد العميل على فهم الخيارات المتاحة.", "Items, quantities, materials and costs are presented in an organised way that helps the client understand the available options."),
  ("", "متابعة مراحل التنفيذ", "Following the stages of execution", "تنظيم العمل على مراحل، مع إتاحة متابعة التقدم والمستجدات والملاحظات المتعلقة بالمشروع.", "Work is organised in stages, with progress, developments and project notes available to follow."),
  ("", "توثيق التفاصيل", "Documented details", "تسجيل الملاحظات والتغييرات والتحديثات المهمة، حتى تبقى تفاصيل المشروع واضحة ومرجعية.", "Notes, changes and important updates are recorded, so the details of the project stay clear and can be referred back to."),
 ],
 "step": [
  ("", "دراسة الاحتياج والمعاينة", "Needs study and site visit", "فهم متطلبات العميل، ودراسة طبيعة المشروع والمساحات والأعمال المطلوبة، وتحديد نطاق العمل الأولي.", "Understanding the client's requirements, studying the nature of the project, its spaces and the required works, and defining the initial scope of work."),
  ("", "العرض الفني والمالي", "Technical and financial proposal", "إعداد عرض واضح يتضمن جدول الكميات، وتفاصيل الأعمال، والمواد المقترحة، وخيارات التنفيذ، وتكلفة البنود.", "Preparing a clear proposal with the bill of quantities, details of the works, proposed materials, execution options and the cost of each item."),
  ("", "الاتفاق وجدول الدفعات", "Agreement and payment schedule", "اعتماد نطاق العمل والتكلفة والجدول الزمني، وتحديد الدفعات وفق مراحل المشروع والاتفاق المبرم.", "Approving the scope of work, cost and schedule, and setting the payments according to the project stages and the agreement signed."),
  ("", "التنفيذ والمتابعة", "Execution and follow-up", "البدء بتنفيذ الأعمال وفق الخطة المعتمدة، مع متابعة تقدم كل مرحلة وتوثيق التحديثات والصور والملاحظات.", "Starting the works according to the approved plan, following the progress of each stage and documenting updates, photos and notes."),
  ("", "المراجعة والتسليم", "Review and handover", "مراجعة الأعمال المنفذة، وحصر الملاحظات المتبقية، ومعالجتها وفق الاتفاق، ثم استكمال إجراءات التسليم.", "Reviewing the completed works, listing the remaining notes, resolving them as agreed, then completing the handover procedures."),
 ],
 "project": [
  ("tower", "برج ماروتا A12", "Marota Tower A12", "مشروع ضمن بيئة عمرانية متعددة الاستخدامات، ويُعرض من خلاله تنظيم تفاصيل المشروع ومراحله ونطاق الأعمال المرتبطة به.", "A project within a mixed-use urban setting, through which the organisation of the project's details, stages and associated scope of works is shown.", "برج سكني وتجاري", "Residential and commercial tower", "مدينة ماروتا، دمشق", "Marota City, Damascus"),
  ("complex", "مجمع البوليفارد B04", "Boulevard Complex B04", "مشروع يعكس أهمية التنسيق بين مختلف الأعمال والمراحل، مع تنظيم تفاصيل التنفيذ ومتابعة البنود المرتبطة بالمشروع.", "A project that reflects the importance of coordinating the different works and stages, with execution details organised and the project's items tracked.", "مجمع", "Complex", "مدينة ماروتا، دمشق", "Marota City, Damascus"),
 ],
 "faq": [
  ("", "ما الخدمات التي تقدمها MAD Group؟", "What services does MAD Group provide?", "نقدم خدمات التطوير العقاري والتشطيبات وإدارة المشاريع، وفق نطاق العمل ومتطلبات كل مشروع.", "We provide real estate development, finishing and project management services, according to the scope of work and requirements of each project."),
  ("", "ماذا يتضمن عرض السعر؟", "What does a price proposal include?", "يتضمن العرض تفاصيل الأعمال والكميات والمواد المقترحة والتكاليف، وفق طبيعة المشروع ونطاقه.", "The proposal includes the details of the works, quantities, proposed materials and costs, according to the nature and scope of the project."),
  ("", "كيف يتم تنظيم الدفعات؟", "How are payments organised?", "يتم تحديد جدول الدفعات بالاتفاق مع العميل وربطه بمراحل العمل وفق الشروط المتفق عليها.", "The payment schedule is set by agreement with the client and linked to the stages of work according to the agreed terms."),
  ("", "هل يمكن متابعة تقدم المشروع؟", "Can I follow the progress of the project?", "تعتمد آلية المتابعة على تنظيم مراحل التنفيذ والتحديثات المتعلقة بالأعمال، وتعرض بوابة العملاء تصوراً لهذه التجربة.", "Follow-up relies on organising the stages of execution and the updates about the works, and the client portal presents a view of this experience."),
  ("", "ماذا يحدث عند طلب تعديلات أثناء التنفيذ؟", "What happens if changes are requested during execution?", "تتم مراجعة التعديل وتوضيح تأثيره على نطاق الأعمال والتكلفة والمدة قبل اعتماده.", "The change is reviewed and its effect on the scope of works, cost and duration is explained before it is approved."),
 ],
}

css = (src / "site.css").read_text(encoding="utf8")
js = (src / "site.js").read_text(encoding="utf8")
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
        tag_ar, tag_en, loc_ar, loc_en = (r[5:9] + ("",) * 4)[:4] if kind == "project" else ("", "", "", "")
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
rows = [(k, s, a, e) for k, s, a, e in texts] + [("c_phone", "contact", "[+963 ___ ___ ___]", "[+963 ___ ___ ___]"), ("c_email", "contact", "[name@madgroup.tech]", "[name@madgroup.tech]"), ("c_addr", "contact", "مدينة ماروتا، دمشق [يُضاف العنوان التفصيلي]", "Marota City, Damascus [detailed address to be added]")]
sql.append(",\n".join(f"({q(k)},{q(s)},{i},{q(a)},{q(e)})" for i, (k, s, a, e) in enumerate(rows, 1)) + ";")
sql.append("INSERT INTO public.site_items(kind,sort,icon,title_ar,title_en,body_ar,body_en,tag_ar,tag_en,loc_ar,loc_en) VALUES")
sql.append(",\n".join("(%s)" % ",".join([q(r["kind"]), str(r["sort"])] + [q(r[f]) for f in ("icon", "title_ar", "title_en", "body_ar", "body_en", "tag_ar", "tag_en", "loc_ar", "loc_en")]) for r in seed) + ";")
(root / "database" / "site_seed.sql").write_text("\n".join(sql) + "\n", encoding="utf8")
print("texts", len(rows), "items", len(seed), "bytes", len(page))
