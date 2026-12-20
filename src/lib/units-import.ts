export type UnitStatus = "available" | "reserved" | "sold";
export type UnitDraft = {
  unit_number: string;
  floor: number;
  area_sqm: number;
  orientation_ar: string | null;
  orientation_en: string | null;
  price_usd: number | null;
  price_syp: number | null;
  status: UnitStatus;
};
export type UnitRowError =
  | "missingNumber"
  | "badFloor"
  | "badArea"
  | "badPrice"
  | "badStatus"
  | "duplicateInFile"
  | "duplicateExisting";
export type CsvRowResult = {
  line: number;
  raw: string[];
  draft: UnitDraft | null;
  errors: UnitRowError[];
};
export const UNIT_CSV_HEADER = [
  "unit_number",
  "floor",
  "area_sqm",
  "orientation_ar",
  "orientation_en",
  "price_usd",
  "price_syp",
  "status",
] as const;

/** Floors x units-per-floor generator, e.g. prefix "A-", floor 3, index 2 -> "A-302". */
export function generateUnits(input: {
  prefix: string;
  floorFrom: number;
  floorTo: number;
  perFloor: number;
  area: number;
}): UnitDraft[] {
  const { prefix, floorFrom, floorTo, perFloor, area } = input;
  if (!Number.isInteger(floorFrom) || !Number.isInteger(floorTo) || !Number.isInteger(perFloor))
    return [];
  if (
    floorTo < floorFrom ||
    perFloor < 1 ||
    perFloor > 99 ||
    floorTo - floorFrom > 200 ||
    !(area > 0)
  )
    return [];
  const drafts: UnitDraft[] = [];
  for (let floor = floorFrom; floor <= floorTo; floor += 1) {
    for (let index = 1; index <= perFloor; index += 1) {
      drafts.push({
        unit_number: `${prefix}${floor}${String(index).padStart(2, "0")}`,
        floor,
        area_sqm: area,
        orientation_ar: null,
        orientation_en: null,
        price_usd: null,
        price_syp: null,
        status: "available",
      });
    }
  }
  return drafts;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const clean = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      cell = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

const optionalAmount = (value: string | undefined): number | null | "bad" => {
  if (value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : "bad";
};

export function validateUnitsCsv(text: string, existingNumbers: ReadonlySet<string>) {
  const lines = parseCsv(text);
  const header = (lines[0] ?? []).map((value) => value.toLowerCase());
  const headerOk = UNIT_CSV_HEADER.every((name, index) => header[index] === name);
  if (!headerOk)
    return {
      headerOk: false as const,
      rows: [] as CsvRowResult[],
      valid: [] as UnitDraft[],
      hasErrors: true,
    };
  const seen = new Set<string>();
  const rows: CsvRowResult[] = lines.slice(1).map((raw, index) => {
    const errors: UnitRowError[] = [];
    const number = raw[0] ?? "";
    const floor = Number(raw[1]);
    const area = Number(raw[2]);
    const usd = optionalAmount(raw[5]);
    const syp = optionalAmount(raw[6]);
    const status = (raw[7] || "available").toLowerCase();
    if (!number) errors.push("missingNumber");
    if (raw[1] === undefined || raw[1] === "" || !Number.isInteger(floor)) errors.push("badFloor");
    if (!(area > 0)) errors.push("badArea");
    if (usd === "bad" || syp === "bad") errors.push("badPrice");
    if (!["available", "reserved", "sold"].includes(status)) errors.push("badStatus");
    const key = number.toLowerCase();
    if (number && seen.has(key)) errors.push("duplicateInFile");
    if (number && existingNumbers.has(key)) errors.push("duplicateExisting");
    if (number) seen.add(key);
    const draft: UnitDraft | null = errors.length
      ? null
      : {
          unit_number: number,
          floor,
          area_sqm: area,
          orientation_ar: raw[3] || null,
          orientation_en: raw[4] || null,
          price_usd: usd === "bad" ? null : usd,
          price_syp: syp === "bad" ? null : syp,
          status: status as UnitStatus,
        };
    return { line: index + 2, raw, draft, errors };
  });
  const valid = rows.flatMap((row) => (row.draft ? [row.draft] : []));
  return {
    headerOk: true as const,
    rows,
    valid,
    hasErrors: rows.length === 0 || rows.some((row) => row.errors.length > 0),
  };
}
