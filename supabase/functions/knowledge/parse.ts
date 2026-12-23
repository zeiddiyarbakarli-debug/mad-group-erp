import { strFromU8, unzipSync } from "fflate";
import { getDocumentProxy } from "unpdf";

/**
 * Reads a file without any AI: the text with its place in the file, and values that match strict patterns.
 * Pure code, shared by the worker and the unit tests.
 */
export type Chunk = { locator: string; content: string };
export type Claim = {
  kind: "price" | "dimension" | "date" | "power" | "ip_rating" | "warranty";
  value: string;
  unit: string | null;
  evidence: string;
  locator: string;
};
export type Parsed = {
  state: "ready" | "needs_ocr" | "unsupported";
  kind: string;
  pages: number | null;
  /** Pages without readable text. */
  unread: number;
  chunks: Chunk[];
  claims: Claim[];
};

const MAX_CHUNKS = 1500;
const MAX_UNZIPPED = 60_000_000;
const CHUNK = 1200;
type Part = { locator: string; text: string };

const clean = (t: string) =>
  t
    .normalize("NFKC")
    // Characters the database refuses, and direction marks that would hide a match.
    .replace(
      // eslint-disable-next-line no-control-regex
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,
      "",
    )
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Pieces of at most CHUNK characters, cut at a line or a space. */
function chunks(parts: Part[]): Chunk[] {
  const out: Chunk[] = [];
  for (const p of parts) {
    let rest = clean(p.text);
    while (rest && out.length < MAX_CHUNKS) {
      let end = rest.length;
      if (end > CHUNK) {
        const cut = Math.max(rest.lastIndexOf("\n", CHUNK), rest.lastIndexOf(" ", CHUNK));
        end = cut > CHUNK / 2 ? cut : CHUNK;
      }
      const content = rest.slice(0, end).trim();
      if (content) out.push({ locator: p.locator.slice(0, 200), content });
      rest = rest.slice(end).trim();
    }
  }
  return out;
}

const NUM = String.raw`\d{1,3}(?:[,٬]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const CURRENCY: [RegExp, string][] = [
  [/^(\$|usd|us\$|دولار)/i, "USD"],
  [/^(syp|s\.p|ل\.س|ليرة)/i, "SYP"],
  [/^(€|eur|يورو)/i, "EUR"],
  [/^(aed|درهم)/i, "AED"],
];
const CUR = String.raw`us\$|\$|usd|€|eur|aed|syp|s\.p|ل\.س|ليرة|دولار|يورو|درهم`;
const PATTERNS: [
  Claim["kind"],
  RegExp,
  (m: RegExpMatchArray) => { value: string; unit: string | null },
][] = [
  [
    "price",
    new RegExp(`(?:(${CUR})\\s?(${NUM})|(${NUM})\\s?(${CUR}))(?![\\p{L}\\d])`, "giu"),
    (m) => ({
      value: (m[2] ?? m[3])!.replace(/[,٬]/g, ""),
      unit: CURRENCY.find(([r]) => r.test((m[1] ?? m[4])!))?.[1] ?? null,
    }),
  ],
  [
    "dimension",
    /(?<![\d.])(\d+(?:\.\d+)?)\s?[x×*]\s?(\d+(?:\.\d+)?)(?:\s?[x×*]\s?(\d+(?:\.\d+)?))?(?:\s?(mm|cm|m|مم|سم|م)(?![\p{L}\d²2]))?(?![\d.]*\d)/giu,
    (m) => ({
      value: [m[1], m[2], m[3]].filter(Boolean).join(" × "),
      unit: m[4] ? ({ مم: "mm", سم: "cm", م: "m" }[m[4]] ?? m[4].toLowerCase()) : null,
    }),
  ],
  [
    "date",
    /(?<!\d)(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})(?!\d)/g,
    (m) => ({ value: m[1]!, unit: null }),
  ],
  [
    "power",
    /(?<![\d.])(\d+(?:\.\d+)?)\s?(kw|w|watt|btu(?:\/h)?|واط)(?![\p{L}\d])/giu,
    (m) => ({ value: m[1]!, unit: /btu/i.test(m[2]!) ? "BTU/h" : /^k/i.test(m[2]!) ? "kW" : "W" }),
  ],
  [
    "ip_rating",
    /(?<![A-Z\d])IP\s?([0-6X][0-9X])(?!\d)/g,
    (m) => ({ value: `IP${m[1]}`, unit: null }),
  ],
  [
    "warranty",
    /(?:warranty|guarantee|ضمان|كفالة)[^\n\d]{0,25}(\d{1,2})\s?(years?|months?|سنوات|سنة|سنين|شهر|أشهر)/giu,
    (m) => ({ value: m[1]!, unit: /^(m|شهر|أشهر)/i.test(m[2]!) ? "months" : "years" }),
  ],
];

/** Every value carries the words around it, so a person can check it. */
export function findClaims(list: Chunk[], max = 300): Claim[] {
  const out: Claim[] = [];
  const seen = new Set<string>();
  for (const c of list)
    for (const [kind, re, read] of PATTERNS)
      for (const m of c.content.matchAll(re)) {
        if (out.length >= max) return out;
        const at = m.index!;
        const evidence = c.content
          .slice(Math.max(0, at - 80), at + m[0].length + 80)
          .replace(/\s+/g, " ")
          .trim();
        const claim = { kind, ...read(m), evidence, locator: c.locator };
        const key = [kind, claim.value, claim.unit, c.locator, evidence].join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(claim);
      }
  return out;
}

const KINDS: [string, RegExp][] = [
  ["invoice", /\binvoice\b|فاتورة/i],
  ["quotation", /\bquotation\b|\bprice offer\b|\bproforma\b|عرض سعر|عرض أسعار|عرض الأسعار/i],
  ["contract", /\bcontract\b|\bagreement\b|عقد|اتفاقية/i],
  ["specification", /\bspecifications?\b|\bdata ?sheet\b|مواصفات/i],
  ["catalog", /\bcatalogue?\b|\bcollection\b|كتالوج/i],
  ["drawing", /\bfloor plan\b|\bscale\b|\bsection\b|مسقط|مقياس الرسم|مخطط/i],
];
export const classify = (text: string) => KINDS.find(([, r]) => r.test(text))?.[0] ?? "other";

const XML: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unxml = (t: string) =>
  t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e: string) => {
    if (e[0] !== "#") return XML[e] ?? all;
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
const inner = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g"))].map((m) =>
    unxml(m[1]!),
  );

/** Opens only the wanted entries, and refuses an archive that would unpack to a huge size. */
function open(bytes: Uint8Array, want: RegExp) {
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!want.test(f.name)) return false;
      total += f.originalSize;
      if (total > MAX_UNZIPPED) throw new Error("ARCHIVE_TOO_LARGE");
      return true;
    },
  });
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strFromU8(v)]));
}

function sheets(bytes: Uint8Array): Part[] {
  const f = open(
    bytes,
    /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/,
  );
  const shared = [...(f["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    inner(m[1]!, "t").join(""),
  );
  const targets = new Map(
    [...(f["xl/_rels/workbook.xml.rels"] ?? "").matchAll(/<Relationship\s[^>]*>/g)].map((m) => [
      /\sId="([^"]+)"/.exec(m[0])?.[1],
      /\sTarget="([^"]+)"/.exec(m[0])?.[1]?.replace(/^\/?(xl\/)?/, ""),
    ]),
  );
  const parts: Part[] = [];
  for (const m of (f["xl/workbook.xml"] ?? "").matchAll(/<sheet\s[^>]*>/g)) {
    const name = unxml(/\sname="([^"]*)"/.exec(m[0])?.[1] ?? "");
    const xml = f[`xl/${targets.get(/\sr:id="([^"]+)"/.exec(m[0])?.[1])}`];
    if (!xml) continue;
    let rows: string[] = [];
    let from = "";
    let to = "";
    const flush = () => {
      if (rows.length) parts.push({ locator: `${name}!${from}-${to}`, text: rows.join("\n") });
      rows = [];
    };
    for (const row of xml.matchAll(/<row\s[^>]*?r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [...row[2]!.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].flatMap((c) => {
        const v = inner(c[2] ?? "", "v")[0];
        const text = /t="s"/.test(c[1]!)
          ? shared[Number(v)]
          : /t="inlineStr"/.test(c[1]!)
            ? inner(c[2] ?? "", "t").join("")
            : v;
        return text?.trim() ? [text.trim()] : [];
      });
      if (!cells.length) continue;
      if (!rows.length) from = row[1]!;
      to = row[1]!;
      rows.push(cells.join(" | "));
      if (rows.length === 20) flush();
    }
    flush();
  }
  return parts;
}

function word(bytes: Uint8Array): Part[] {
  const xml = open(bytes, /^word\/document\.xml$/)["word/document.xml"] ?? "";
  const paragraphs = [...xml.matchAll(/<w:p[ >]([\s\S]*?)<\/w:p>/g)].map((m) =>
    inner(m[1]!.replace(/<w:tab\/>/g, "<w:t> </w:t>"), "w:t").join(""),
  );
  const parts: Part[] = [];
  for (let i = 0; i < paragraphs.length; i += 15)
    parts.push({
      locator: `§${i + 1}-${Math.min(i + 15, paragraphs.length)}`,
      text: paragraphs.slice(i, i + 15).join("\n"),
    });
  return parts;
}

/** Written texts of a DXF, by layer. Geometry is read by the plan tools, not here. */
function dxfTexts(text: string): Part[] {
  const lines = text.split(/\r?\n/);
  const layers = new Map<string, string[]>();
  let type = "";
  let layer = "0";
  let buffer = "";
  const flush = () => {
    if (/^(TEXT|MTEXT|ATTRIB)$/.test(type) && buffer.trim()) {
      const plain = buffer
        .replace(/\\U\+([\da-f]{4})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\P/g, "\n")
        .replace(/\\[ACFHLOQTWfp][^;]*;|[{}]|\\[LlOoKk]/g, "")
        .replace(/%%[cC]/g, "⌀");
      layers.set(layer, [...(layers.get(layer) ?? []), plain]);
    }
    buffer = "";
  };
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i]!.trim();
    const value = lines[i + 1]!;
    if (code === "0") {
      flush();
      type = value.trim();
      layer = "0";
    } else if (code === "8") layer = value.trim();
    else if (code === "1" || code === "3") buffer += value;
  }
  flush();
  return [...layers].map(([name, t]) => ({ locator: `layer ${name}`, text: t.join("\n") }));
}

/** Names of spaces, storeys and elements in an IFC file. */
function ifcNames(text: string): Part[] {
  const groups = new Map<string, Set<string>>();
  const decode = (t: string) =>
    t
      .replace(/''/g, "'")
      .replace(/\\X2\\([\dA-F]+)\\X0\\/g, (_, h: string) =>
        (h.match(/.{4}/g) ?? []).map((x) => String.fromCharCode(parseInt(x, 16))).join(""),
      );
  for (const m of text.matchAll(
    /^#\d+\s*=\s*IFC([A-Z0-9]+)\('[^']{22}',[^,]*,'((?:[^']|'')*)'(?:,(?:\$|'((?:[^']|'')*)'))?/gm,
  )) {
    if (/^(REL|PROPERTYSET|ELEMENTQUANTITY)/.test(m[1]!)) continue;
    const set = groups.get(m[1]!) ?? new Set<string>();
    set.add([decode(m[2]!), m[3] && decode(m[3])].filter(Boolean).join(" "));
    groups.set(m[1]!, set);
  }
  return [...groups].map(([type, names]) => ({
    locator: `IFC ${type}`,
    text: [...names].join("\n"),
  }));
}

async function pdf(bytes: Uint8Array): Promise<Part[]> {
  // The library takes over the memory it is given, so it gets a copy.
  const doc = await getDocumentProxy(bytes.slice());
  try {
    const parts: Part[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      const text = items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join("");
      parts.push({ locator: `p. ${n}`, text });
    }
    return parts;
  } finally {
    await doc.loadingTask.destroy();
  }
}

const starts = (b: Uint8Array, s: string) => [...s].every((c, i) => b[i] === c.charCodeAt(0));

export async function parseFile(bytes: Uint8Array): Promise<Parsed> {
  const make = (parts: Part[], kind: string | null, pages: number | null = null): Parsed => {
    const list = chunks(parts);
    const unread = parts.filter((p) => clean(p.text).length < 3).length;
    const text = list.map((c) => c.content).join("\n");
    return {
      state: list.length ? "ready" : "needs_ocr",
      kind: kind ?? classify(text.slice(0, 20_000)),
      pages,
      unread: pages === null ? 0 : unread,
      chunks: list,
      claims: findClaims(list),
    };
  };
  const none = (state: Parsed["state"], kind: string): Parsed => ({
    state,
    kind,
    pages: null,
    unread: 0,
    chunks: [],
    claims: [],
  });
  // The first bytes decide, not the name or the stated type.
  if (starts(bytes, "%PDF")) {
    const parts = await pdf(bytes);
    return make(parts, null, parts.length);
  }
  if (starts(bytes, "PK\x03\x04")) {
    const names = Object.keys(open(bytes, /^(xl\/workbook|word\/document)\.xml$/));
    if (names.includes("xl/workbook.xml")) {
      const r = make(sheets(bytes), null);
      return { ...r, state: "ready", kind: r.kind === "other" ? "table" : r.kind };
    }
    if (names.length) return { ...make(word(bytes), null), state: "ready" };
    return none("unsupported", "other");
  }
  if (starts(bytes, "AC10")) return none("unsupported", "drawing");
  if (
    starts(bytes, "\x89PNG") ||
    starts(bytes, "\xff\xd8\xff") ||
    (starts(bytes, "RIFF") && strFromU8(bytes.slice(8, 12)) === "WEBP")
  )
    return none("needs_ocr", "image");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Arabic Windows files from older office programs.
    text = new TextDecoder("windows-1256").decode(bytes);
  }
  if (text.slice(0, 4000).includes("\0")) return none("unsupported", "other");
  if (/^\s*0\s+SECTION/.test(text)) return { ...make(dxfTexts(text), "drawing"), state: "ready" };
  if (text.startsWith("ISO-10303-21")) return { ...make(ifcNames(text), "model"), state: "ready" };
  if (/^\s*(<\?xml|<svg)/.test(text)) return none("unsupported", "image");
  const lines = text.split(/\r?\n/);
  const parts: Part[] = [];
  for (let i = 0; i < lines.length; i += 20)
    parts.push({
      locator: `${i + 1}-${Math.min(i + 20, lines.length)}`,
      text: lines.slice(i, i + 20).join("\n"),
    });
  return { ...make(parts, null), state: "ready" };
}
