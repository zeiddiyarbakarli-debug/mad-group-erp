import type { Database } from "@/integrations/supabase/types";
import type { TranslationKey } from "@/lib/i18n";

export type TableName = keyof Database["public"]["Tables"];
export type Row<T extends TableName> = Database["public"]["Tables"][T]["Row"];
export type PaymentStatusRow = Database["public"]["Views"]["payments_status"]["Row"];
export type NameRow = { id: string; full_name: string; full_name_ar: string | null };

const known: Record<string, TranslationKey> = {
  LAST_SUPER_ADMIN: "lastSuperAdmin",
  CANNOT_DEACTIVATE_SELF: "errSelfDeactivate",
  ISSUE_NOTE_REQUIRED: "errIssueNote",
  NOTE_TOO_LONG: "errIssueNote",
  TASK_NOT_UPDATABLE: "errNotAllowed",
  NOT_ALLOWED: "errNotAllowed",
  BLUEPRINT_NOT_PENDING: "errNotAllowed",
  PAYMENT_LOCKED: "errPaymentLocked",
  USE_RECORD_PAYMENT: "errPaymentLocked",
  PAYMENT_NOT_PENDING: "errPaymentState",
  PAYMENT_NOT_PAID: "errPaymentState",
  EXCEEDS_UNIT_PRICE: "errExceedsPrice",
  REASON_REQUIRED: "errReasonRequired",
  STAGE_HAS_PROGRESS: "errStageHasProgress",
  UNIT_ALREADY_LINKED: "errUnitLinked",
  NOT_A_CLIENT: "errNotClient",
  TEMPLATE_EMPTY: "errTemplateEmpty",
  UNIT_REQUIRED: "errUnitRequired",
  UNIT_NOT_ALLOWED: "errUnitNotAllowed",
  INVALID_PAID_DATE: "errPaidDate",
  INVALID_FX_RATE: "errFxRate",
  LEDGER_IMMUTABLE: "errLedgerImmutable",
  LEDGER_SYSTEM_ENTRY: "errLedgerSystem",
  LEDGER_ALREADY_REVERSED: "errAlreadyReversed",
  ALREADY_VOIDED: "errAlreadyReversed",
  INVALID_AMOUNT: "vPositive",
  CHANGE_ORDER_LOCKED: "errLocked",
  CHANGE_ORDER_STATE: "errState",
  CHANGE_ORDER_PAID: "errChangeOrderPaid",
  QUOTATION_LOCKED: "errLocked",
  QUOTATION_STATE: "errState",
  QUOTATION_EMPTY: "errQuotationEmpty",
  SCHEDULE_NOT_100: "errSchedule100",
  SCHEDULE_EXISTS: "errScheduleExists",
  INVALID_AREA: "vPositive",
  EXTRACT_STATE: "errState",
  REQUEST_STATE: "errState",
  NO_PAYABLE_TASKS: "errNoPayableTasks",
  INVALID_PERIOD: "errPeriod",
  BILL_LOCKED: "errLocked",
  INSUFFICIENT_STOCK: "errInsufficientStock",
  STOCK_READ_ONLY: "errNotAllowed",
  INVALID_QUANTITY: "vPositive",
  INVALID_CONFIRMATION: "errState",
  HOLDER_REQUIRED: "vRequired",
  CANNOT_RESTRICT_ADMIN: "lastSuperAdmin",
  CONFIG_INVALID: "errConfigInvalid",
};

/** Maps a backend failure to a translated, user-readable message key. */
export function errorKey(error: unknown): TranslationKey {
  const e = (error ?? {}) as { message?: string; code?: string };
  const message = e.message ?? "";
  for (const [code, key] of Object.entries(known)) if (message.includes(code)) return key;
  if (e.code === "23503") return "errHasDependencies";
  if (e.code === "23505") return "errDuplicate";
  if (e.code === "42501" || /only update|may only|permission denied/i.test(message))
    return "errNotAllowed";
  if (typeof navigator !== "undefined" && !navigator.onLine) return "errNetwork";
  if (/failed to fetch|network|load failed/i.test(message)) return "errNetwork";
  return "errSave";
}
