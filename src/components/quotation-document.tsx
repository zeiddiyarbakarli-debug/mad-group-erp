import { forwardRef } from "react";
import { useLanguage } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { documentParagraphs, type QuotationDocumentData } from "@/lib/quotation-pdf";
import { scheduleAmounts } from "@/lib/quotation-math";

export const QuotationDocument = forwardRef<
  HTMLDivElement,
  { data: QuotationDocumentData; header?: string; footer?: string }
>(function QuotationDocument({ data, header, footer }, ref) {
  const { t, language, localize, dir } = useLanguage();
  const money = (value: number | null | undefined) =>
    formatMoney(value ?? 0, data.currency ?? "USD", language);
  const schedule = data.payment_schedule ?? [];
  const amounts = scheduleAmounts(data.selling_total ?? 0, schedule);
  const block = {
    padding: "10px 0",
    borderBottom: "1px solid #ddd",
    overflowWrap: "anywhere" as const,
  };
  return (
    <div
      ref={ref}
      dir={dir}
      data-testid="quotation-document"
      style={{ background: "#fff", color: "#000", padding: 28, lineHeight: 1.8, fontSize: 14 }}
    >
      <h1 dir="ltr" style={{ fontSize: 28, fontWeight: 700 }}>
        MAD Group
      </h1>
      <div data-pdf-block style={block}>
        <h2 style={{ fontSize: 22, fontWeight: 700 }}>{t("qDocument")}</h2>
        <p dir="ltr">
          {data.quotation_number} · {t("qVersion")} {data.version}
        </p>
        {header && <p>{header}</p>}
      </div>
      <div data-pdf-block style={block}>
        <p>
          {t("qClient")}: {data.client_name || "—"}
        </p>
        <p>
          {t("project")}: {localize(data.project_name_ar, data.project_name_en)} · {t("unit")}:{" "}
          {data.unit_number}
        </p>
        <p>
          {t("date")}: {data.quote_date} · {t("qValidUntil")}: {data.valid_until || "—"}
        </p>
        <p>
          {t("area")}: {data.area_sqm} {t("qSqm")} · {t("currency")}: {data.currency}
        </p>
        <p>
          {t("status")}:{" "}
          {data.status === "draft"
            ? t("draft")
            : data.status === "sent"
              ? t("sent")
              : data.status === "approved"
                ? t("approved")
                : data.status === "rejected"
                  ? t("rejected")
                  : data.status === "expired"
                    ? t("expired")
                    : t("superseded")}
        </p>
      </div>
      <h3 data-pdf-block style={{ ...block, fontWeight: 700 }}>
        {t("qSpecifications")}
      </h3>
      {(data.items ?? []).flatMap((item, index) => {
        const paragraphs = documentParagraphs(item.specification);
        return [
          <div key={`${index}-line`} data-pdf-block style={block}>
            <strong>
              {index + 1}. {localize(item.category_ar, item.category_en)} ·{" "}
              {localize(item.name_ar, item.name_en)}
            </strong>
            <p>
              {t("quantity")}: {item.quantity} {item.unit}
            </p>
            {paragraphs[0] && <p style={{ whiteSpace: "pre-wrap" }}>{paragraphs[0]}</p>}
          </div>,
          ...paragraphs.slice(1).map((part, n) => (
            <p key={`${index}-${n}`} data-pdf-block style={{ ...block, whiteSpace: "pre-wrap" }}>
              {part}
            </p>
          )),
        ];
      })}
      <div data-pdf-block style={block}>
        <strong>
          {t("total")}: {money(data.selling_total)}
        </strong>
        <p>
          {t("qPerSqm")}: {money(data.selling_price_per_sqm)}
        </p>
      </div>
      {schedule.length > 0 && (
        <h3 data-pdf-block style={{ ...block, fontWeight: 700 }}>
          {t("qSchedule")}
        </h3>
      )}
      {schedule.map((item, i) => (
        <div key={i} data-pdf-block style={block}>
          {localize(item.label_ar, item.label_en)} · {item.percent}% · {money(amounts[i])} ·{" "}
          {t("qOffsetDays")}: {item.offset_days ?? 0}
        </div>
      ))}
      {[
        { title: t("qPreferences"), value: data.design_preferences },
        { title: t("qTerms"), value: data.terms },
      ].map(
        ({ title, value }) =>
          value && (
            <section key={title}>
              {documentParagraphs(value).map((part, i) => (
                <div key={i} data-pdf-block style={{ ...block, whiteSpace: "pre-wrap" }}>
                  {i === 0 && (
                    <strong>
                      {title}
                      <br />
                    </strong>
                  )}
                  {part}
                </div>
              ))}
            </section>
          ),
      )}
      <div data-pdf-block style={block}>
        {footer && <p>{footer}</p>}
        <p>{t("qSignature")}: __________________</p>
      </div>
    </div>
  );
});
