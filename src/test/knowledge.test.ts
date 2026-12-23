import { strToU8, zipSync } from "fflate";
import { jsPDF } from "jspdf";
import { describe, expect, it } from "vitest";
import { classify, findClaims, parseFile } from "../../supabase/functions/knowledge/parse";
import { work, type Ports } from "../../supabase/functions/knowledge/work";

const bytes = (t: string) => strToU8(t);
const xlsx = (rows: string) =>
  zipSync({
    "xl/workbook.xml": strToU8(
      '<workbook><sheets><sheet name="أسعار &amp; مواد" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    "xl/sharedStrings.xml": strToU8(
      "<sst><si><t>بلاط 60x60 cm</t></si><si><r><t>25</t></r><r><t> USD</t></r></si></sst>",
    ),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${rows}</sheetData></worksheet>`),
  });

describe("reading files without AI", () => {
  it("keeps the page of every text and marks pages without text", async () => {
    const doc = new jsPDF();
    doc.text("Quotation 2026-03-01: porcelain 60 x 60 cm, 25.50 USD, warranty 5 years", 10, 20);
    doc.addPage();
    const r = await parseFile(new Uint8Array(doc.output("arraybuffer")));
    expect(r).toMatchObject({ state: "ready", kind: "quotation", pages: 2, unread: 1 });
    expect(r.chunks[0]!.locator).toBe("p. 1");
    const found = r.claims.map((c) => [c.kind, c.value, c.unit]);
    expect(found).toContainEqual(["price", "25.50", "USD"]);
    expect(found).toContainEqual(["dimension", "60 × 60", "cm"]);
    expect(found).toContainEqual(["warranty", "5", "years"]);
    expect(found).toContainEqual(["date", "2026-03-01", null]);
    expect(r.claims.every((c) => c.evidence.length > 3 && c.locator === "p. 1")).toBe(true);
  });

  it("says a scan needs OCR instead of returning nothing", async () => {
    const doc = new jsPDF();
    doc.rect(10, 10, 50, 50);
    expect((await parseFile(new Uint8Array(doc.output("arraybuffer")))).state).toBe("needs_ocr");
    expect((await parseFile(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]))).state).toBe("needs_ocr");
  });

  it("reads sheets with their rows, shared and inline text", async () => {
    const r = await parseFile(
      xlsx(
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"/><c r="C1" t="s"><v>1</v></c></row><row r="7"><c r="A7" t="inlineStr"><is><t>رخام</t></is></c><c r="B7"><v>12.5</v></c></row>',
      ),
    );
    expect(r.chunks).toEqual([
      { locator: "أسعار & مواد!1-7", content: "بلاط 60x60 cm | 25 USD\nرخام | 12.5" },
    ]);
    expect(r.kind).toBe("table");
  });

  it("reads Word paragraphs, DXF texts by layer and IFC names", async () => {
    const docx = await parseFile(
      zipSync({
        "word/document.xml": strToU8(
          '<w:document><w:p w:id="1"><w:r><w:t>عقد</w:t></w:r><w:r><w:t xml:space="preserve"> تشطيب</w:t></w:r></w:p></w:document>',
        ),
      }),
    );
    expect(docx.chunks[0]).toEqual({ locator: "§1-1", content: "عقد تشطيب" });
    expect(docx.kind).toBe("contract");
    const dxf = await parseFile(
      bytes(
        "0\nSECTION\n2\nENTITIES\n0\nMTEXT\n8\nROOMS\n1\n{\\fArial|b0;LIVING}\\P5.00 x 4.00 m\n0\nLINE\n8\nWALLS\n0\nENDSEC\n0\nEOF",
      ),
    );
    expect(dxf).toMatchObject({ kind: "drawing", state: "ready" });
    expect(dxf.chunks).toEqual([{ locator: "layer ROOMS", content: "LIVING\n5.00 x 4.00 m" }]);
    const ifc = await parseFile(
      bytes(
        "ISO-10303-21;\nDATA;\n#5=IFCSPACE('0123456789012345678901',#2,'101','\\X2\\063506270644\\X0\\',$);\n#6= IFCRELAGGREGATES('0123456789012345678902',#2,'x',$);\nENDSEC;",
      ),
    );
    expect(ifc.chunks).toEqual([{ locator: "IFC SPACE", content: "101 صال" }]);
  });

  it("trusts the content, not the name, and refuses what it cannot read", async () => {
    expect((await parseFile(bytes("AC1032 binary"))).state).toBe("unsupported");
    expect((await parseFile(zipSync({ "a.txt": strToU8("x") }))).state).toBe("unsupported");
    expect((await parseFile(new Uint8Array([65, 0, 0, 66]))).state).toBe("unsupported");
    // Windows Arabic
    expect((await parseFile(new Uint8Array([0xc8, 0xe1, 0xc7, 0xd8]))).chunks[0]!.content).toBe(
      "بلاط",
    );
  });

  it("cuts long text into pieces and cleans characters the database refuses", async () => {
    const r = await parseFile(bytes(`a\u0007b\u200f ${"كلمة ".repeat(2000)}`));
    expect(r.chunks.length).toBeGreaterThan(5);
    expect(r.chunks.every((c) => c.content.length <= 1200)).toBe(true);
    expect(r.chunks[0]!.content.startsWith("ab كلمة")).toBe(true);
  });

  it("does not read areas, codes or phone numbers as prices or dimensions", () => {
    const of = (content: string) =>
      findClaims([{ locator: "x", content }]).map((c) => `${c.kind} ${c.value} ${c.unit}`);
    expect(of("Area 20 m2, tel 0912345678, code A-60")).toEqual([]);
    expect(of("السعر 1,250,000 ل.س")).toEqual(["price 1250000 SYP"]);
    expect(of("$25 per m2")).toEqual(["price 25 USD"]);
    expect(of("120*60*2 سم")).toEqual(["dimension 120 × 60 × 2 cm"]);
    expect(of("LED 12W IP65")).toEqual(["power 12 W", "ip_rating IP65 null"]);
    expect(classify("nothing special")).toBe("other");
  });
});

describe("the worker", () => {
  const ticket = "11111111-1111-4111-8111-111111111111";
  const ports = (
    over: Partial<Ports> = {},
    job: unknown = { job: "j", attempt: 2, bucket: "b", path: "p", bytes: 5 },
  ) => {
    const calls: [string, Record<string, unknown>][] = [];
    const answers: Record<string, unknown> = {
      kn_take: true,
      kn_claim: job,
      kn_done: true,
      kn_fail: "queued",
    };
    return {
      calls,
      rpc: async (n: string, a: Record<string, unknown>) => (calls.push([n, a]), answers[n]),
      download: async () => bytes("مواصفات 5 kW"),
      ...over,
    };
  };

  it("does nothing without a valid one-time pass", async () => {
    const p = ports();
    expect(await work(undefined, p)).toBe("refused");
    expect(p.calls).toEqual([]);
    const q = ports({ rpc: async () => false });
    expect(await work(ticket, q)).toBe("refused");
  });

  it("saves the result with a fingerprint under its own attempt", async () => {
    const p = ports();
    expect(await work(ticket, p)).toBe("done");
    const [name, args] = p.calls.at(-1)!;
    expect(name).toBe("kn_done");
    expect(args).toMatchObject({
      _job: "j",
      _attempt: 2,
      _result: { kind: "specification", state: "ready" },
    });
    expect((args["_result"] as { sha256: string }).sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("reports a failure without repeating the file's text", async () => {
    const p = ports({
      download: async () => Promise.reject(new Error("secret text from the file")),
    });
    expect(await work(ticket, p)).toBe("failed: queued");
    expect(p.calls.at(-1)).toEqual(["kn_fail", { _job: "j", _attempt: 2, _error: "READ_Error" }]);
    const big = ports({}, { job: "j", attempt: 1, bucket: "b", path: "p", bytes: 99_000_000 });
    await work(ticket, big);
    expect(big.calls.at(-1)![1]["_error"]).toBe("FILE_TOO_LARGE");
  });

  it("has nothing to do when the queue is empty", async () => {
    expect(await work(ticket, ports({}, null))).toBe("nothing");
  });
});
