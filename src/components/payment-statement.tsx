import type { PaymentStatusRow } from "@/lib/db";
import { formatDate, formatMoney } from "@/lib/format";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { sumByCurrency } from "@/lib/payments";

const statusKey: Record<string, TranslationKey> = {
  paid: "paid",
  pending: "pending",
  overdue: "overdueStatus",
  cancelled: "cancelled",
};

/** Printable A4 payment statement (black and white). Hidden on screen; shown only when printing. */
export function PaymentStatement({
  unitNumber,
  projectName,
  payments,
}: {
  unitNumber: string;
  projectName: string;
  payments: PaymentStatusRow[];
}) {
  const { t, language, localize } = useLanguage();
  const paid = sumByCurrency(payments.filter((payment) => payment.computed_status === "paid"));
  const remaining = sumByCurrency(
    payments.filter(
      (payment) => payment.computed_status === "pending" || payment.computed_status === "overdue",
    ),
  );
  return (
    <div className="print-sheet print-only" aria-hidden>
      <div className="print-header">
        <p className="print-brand" dir="ltr">
          MAD Group
        </p>
        <p>
          {t("statement")} · {projectName} · <span dir="ltr">{unitNumber}</span>
        </p>
        <p>{formatDate(new Date().toISOString(), language)}</p>
      </div>
      <table>
        <thead>
          <tr>
            <th>{t("installment")}</th>
            <th>{t("dueDate")}</th>
            <th>{t("amount")}</th>
            <th>{t("status")}</th>
            <th>{t("paidOn")}</th>
            <th>{t("fxRate")}</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id}>
              <td>{localize(payment.label_ar, payment.label_en)}</td>
              <td>{formatDate(payment.due_date, language)}</td>
              <td>{formatMoney(payment.amount, payment.currency ?? "USD", language)}</td>
              <td>{t(statusKey[payment.computed_status ?? "pending"] ?? "pending")}</td>
              <td>{formatDate(payment.paid_at, language)}</td>
              <td>{payment.paid_fx_rate ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ marginTop: "10pt" }}>
        {t("paid")}: {formatMoney(paid.USD, "USD", language)} ·{" "}
        {formatMoney(paid.SYP, "SYP", language)}
      </p>
      <p>
        {t("remaining")}: {formatMoney(remaining.USD, "USD", language)} ·{" "}
        {formatMoney(remaining.SYP, "SYP", language)}
      </p>
      <p style={{ marginTop: "6pt", fontSize: "8pt" }}>{t("currencyNote")}</p>
      <div className="print-footer">
        <span dir="ltr">MAD Group</span>
        <span className="page-number" />
      </div>
    </div>
  );
}
