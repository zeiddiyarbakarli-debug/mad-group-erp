import { z } from "zod";

// Allow-list: printed data cannot include internal cost, margin or profit fields.
const text = z.string().nullable().optional();
const num = z.number().nullable().optional();
export const quotationDocumentSchema = z.object({
  quotation_number: text,
  version: num,
  status: text,
  quote_date: text,
  valid_until: text,
  client_name: text,
  currency: z.enum(["USD", "SYP"]).nullable(),
  area_sqm: num,
  unit_number: text,
  project_name_ar: text,
  project_name_en: text,
  selling_total: num,
  selling_price_per_sqm: num,
  terms: text,
  design_preferences: text,
  items: z
    .array(
      z.object({
        category_ar: text,
        category_en: text,
        name_ar: text,
        name_en: text,
        specification: text,
        quantity: num,
        unit: text,
      }),
    )
    .nullable()
    .default([]),
  payment_schedule: z
    .array(
      z.object({
        label_ar: text,
        label_en: text,
        percent: z.number(),
        offset_days: z.number().optional(),
      }),
    )
    .nullable()
    .default([]),
});
export type QuotationDocumentData = z.infer<typeof quotationDocumentSchema>;
export const documentParagraphs = (text: string | null | undefined) =>
  (text ?? "").match(/[\s\S]{1,500}(?:\s|$)|[\s\S]{1,500}/g) ?? [];

/** Capture each measured A4 page separately, never slice a row across pages. Browser event only. */
export async function downloadQuotationPdf(source: HTMLElement, filename: string) {
  await document.fonts.ready;
  const [{ default: capture }, { jsPDF }] = await Promise.all([
    import("html2canvas-pro"),
    import("jspdf"),
  ]);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:794px;background:#fff;color:#000;";
  host.dir = source.dir;
  host.style.fontFamily = getComputedStyle(source).fontFamily;
  document.body.append(host);
  const pages: HTMLElement[] = [];
  const newPage = () => {
    const page = document.createElement("div");
    page.style.cssText =
      "width:794px;height:1123px;box-sizing:border-box;padding:48px;position:relative;background:#fff;color:#000;font-size:14px;line-height:1.8;";
    const header = document.createElement("div");
    header.style.cssText =
      "font-size:28px;font-weight:700;border-bottom:2px solid #000;margin-bottom:20px;direction:ltr;";
    header.textContent = "MAD Group";
    page.append(header);
    host.append(page);
    pages.push(page);
    return page;
  };
  try {
    let page = newPage();
    const blocks = Array.from(source.querySelectorAll<HTMLElement>("[data-pdf-block]"));
    for (const block of blocks) {
      const clone = block.cloneNode(true) as HTMLElement;
      page.append(clone);
      if (clone.getBoundingClientRect().bottom - page.getBoundingClientRect().top > 1035) {
        clone.remove();
        page = newPage();
        page.append(clone);
        if (clone.getBoundingClientRect().bottom - page.getBoundingClientRect().top > 1035)
          throw new Error("PDF_BLOCK_TOO_LARGE");
      }
    }
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    pdf.setProperties({ title: filename, author: "MAD Group", subject: "Quotation" });
    for (const [index, element] of pages.entries()) {
      const footer = document.createElement("div");
      footer.style.cssText =
        "position:absolute;bottom:30px;left:48px;right:48px;border-top:1px solid #000;font-size:11px;direction:ltr;text-align:center";
      footer.textContent = `MAD Group · ${index + 1} / ${pages.length}`;
      element.append(footer);
      const canvas = await capture(element, {
        scale: 2,
        backgroundColor: "#ffffff",
        logging: false,
      });
      if (index > 0) pdf.addPage();
      pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, 210, 297);
    }
    pdf.save(`${filename.replace(/[^\w.-]/g, "_")}.pdf`);
    return pages.length;
  } finally {
    host.remove();
  }
}
