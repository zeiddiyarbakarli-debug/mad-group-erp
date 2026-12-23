export const BLUEPRINT_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;
export const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Detects the real file type from its first bytes, so a renamed file is not trusted. */
export function sniffMime(bytes: Uint8Array): string | null {
  const at = (i: number) => bytes[i] ?? -1;
  if (at(0) === 0x25 && at(1) === 0x50 && at(2) === 0x44 && at(3) === 0x46)
    return "application/pdf";
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return "image/png";
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg";
  if (
    at(0) === 0x52 &&
    at(1) === 0x49 &&
    at(2) === 0x46 &&
    at(3) === 0x46 &&
    at(8) === 0x57 &&
    at(9) === 0x45 &&
    at(10) === 0x42 &&
    at(11) === 0x50
  )
    return "image/webp";
  return null;
}

export type FileCheck =
  { ok: true; mime: string } | { ok: false; reason: "empty" | "tooLarge" | "badType" };

export function checkFileBytes(
  size: number,
  head: Uint8Array,
  allowed: readonly string[],
): FileCheck {
  if (size === 0) return { ok: false, reason: "empty" };
  if (size > MAX_FILE_BYTES) return { ok: false, reason: "tooLarge" };
  const mime = sniffMime(head);
  if (!mime || !allowed.includes(mime)) return { ok: false, reason: "badType" };
  return { ok: true, mime };
}

export async function checkFile(file: File, allowed: readonly string[]): Promise<FileCheck> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return checkFileBytes(file.size, head, allowed);
}

/** Office files begin like any zip file, so the ending is needed as well. The background reader checks the content. */
export const OFFICE_TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;
export function sniffOffice(name: string, bytes: Uint8Array): string | null {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  const ending = name.toLowerCase().split(".").pop();
  return zip && (ending === "xlsx" || ending === "docx") ? OFFICE_TYPES[ending] : null;
}
export const isOffice = (mime: string | null | undefined) =>
  Object.values(OFFICE_TYPES).some((x) => x === mime);

/** Receipts, invoices and quotations: PDF, pictures, Excel and Word. */
export async function checkAttachment(file: File): Promise<FileCheck> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const office = sniffOffice(file.name, head);
  if (!office) return checkFileBytes(file.size, head, BLUEPRINT_TYPES);
  return file.size > MAX_FILE_BYTES
    ? { ok: false, reason: "tooLarge" }
    : { ok: true, mime: office };
}

export function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-80);
}

/** Files always live in a folder named after their unit; the backend checks this. */
export function storagePath(unitId: string, fileName: string) {
  return `${unitId}/${crypto.randomUUID()}-${safeFileName(fileName)}`;
}

export function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
