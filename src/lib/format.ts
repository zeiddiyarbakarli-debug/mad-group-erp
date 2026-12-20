import type { Language } from "./i18n";

export type DigitFormat = "western" | "arabic-indic";

let systemDigits: DigitFormat = "western";
/** System-wide default from Settings; a person's own choice on this device wins over it. */
export const setSystemDigits = (format: DigitFormat) => {
  systemDigits = format;
};
export const setOwnDigits = (format: DigitFormat) => {
  try {
    window.localStorage.setItem("mad-digits", format);
  } catch {
    /* preference only */
  }
};

export const storedFormat = (): DigitFormat => {
  try {
    const saved = window.localStorage.getItem("mad-digits");
    if (saved === "arabic-indic" || saved === "western") return saved;
    return systemDigits;
  } catch {
    return systemDigits;
  }
};

const localeFor = (language: Language, digits: DigitFormat) => {
  const useArabicIndic = digits === "arabic-indic";
  if (language === "ar") return useArabicIndic ? "ar-SY" : "ar-SY-u-nu-latn";
  return "en-US";
};

export function formatNumber(
  value: number | string | null | undefined,
  language: Language,
  maximumFractionDigits = 0,
  digits?: DigitFormat,
) {
  const digitSetting = digits ?? storedFormat();
  return new Intl.NumberFormat(localeFor(language, digitSetting), { maximumFractionDigits }).format(
    Number(value ?? 0),
  );
}

export function formatMoney(
  value: number | string | null | undefined,
  currency: "USD" | "SYP",
  language: Language,
  digits?: DigitFormat,
) {
  const formatted = formatNumber(value, language, 0, digits);
  if (currency === "USD") return language === "ar" ? `${formatted} $` : `$${formatted}`;
  return language === "ar" ? `${formatted} ل.س` : `${formatted} SYP`;
}

export function formatDate(
  value: string | null | undefined,
  language: Language,
  digits?: DigitFormat,
) {
  if (!value) return "—";
  const digitSetting = digits ?? storedFormat();
  return new Intl.DateTimeFormat(localeFor(language, digitSetting), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function formatDateTime(
  value: string | null | undefined,
  language: Language,
  digits?: DigitFormat,
) {
  if (!value) return "—";
  const digitSetting = digits ?? storedFormat();
  return new Intl.DateTimeFormat(localeFor(language, digitSetting), {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export const todayIso = () => new Date().toISOString().slice(0, 10);
