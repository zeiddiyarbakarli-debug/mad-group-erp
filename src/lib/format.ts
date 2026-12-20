import type { Language } from "./i18n";

export function formatNumber(value: number | string | null | undefined, language: Language, maximumFractionDigits = 0) {
  return new Intl.NumberFormat(language === "ar" ? "ar-SY" : "en-US", { maximumFractionDigits }).format(Number(value ?? 0));
}

export function formatMoney(value: number | string | null | undefined, currency: "USD" | "SYP", language: Language) {
  const formatted = formatNumber(value, language);
  if (currency === "USD") return language === "ar" ? `${formatted} $` : `$${formatted}`;
  return language === "ar" ? `${formatted} ل.س` : `${formatted} SYP`;
}

export function formatDate(value: string | null | undefined, language: Language) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(language === "ar" ? "ar-SY" : "en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}
