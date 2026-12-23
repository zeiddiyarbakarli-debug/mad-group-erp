// Draws the invented test sheets in data/. Run only to change them: node scripts/benchmark/draw.cjs (needs Playwright).
const { chromium } = require("playwright");
const path = require("path");
const S = 100; // pixels per metre
const O = 110; // margin
const x = (m) => O + m * S;
const line = (a, b, c, d, w = 8, color = "#000") =>
  `<line x1="${x(a)}" y1="${x(b)}" x2="${x(c)}" y2="${x(d)}" stroke="${color}" stroke-width="${w}"/>`;
const text = (a, b, t, size = 20, extra = "") =>
  `<text x="${x(a)}" y="${x(b)}" font-size="${size}" text-anchor="middle" ${extra}>${t}</text>`;
// A door is a gap with a leaf and a swing; a window is a white band with a middle line.
const doorH = (a, y, w = 0.9) =>
  line(a, y, a + w, y, 12, "#fff") +
  line(a, y, a, y + w, 3) +
  `<path d="M ${x(a)} ${x(y + w)} A ${w * S} ${w * S} 0 0 0 ${x(a + w)} ${x(y)}" fill="none" stroke="#000" stroke-width="1.5"/>`;
// Swings the other way, into the flat.
const doorIn = (a, y, w = 0.9) =>
  line(a, y, a + w, y, 12, "#fff") +
  line(a, y, a, y - w, 3) +
  `<path d="M ${x(a)} ${x(y - w)} A ${w * S} ${w * S} 0 0 1 ${x(a + w)} ${x(y)}" fill="none" stroke="#000" stroke-width="1.5"/>`;
const doorV = (a, y, w = 0.9) =>
  line(a, y, a, y + w, 12, "#fff") +
  line(a, y, a + w, y, 3) +
  `<path d="M ${x(a + w)} ${x(y)} A ${w * S} ${w * S} 0 0 1 ${x(a)} ${x(y + w)}" fill="none" stroke="#000" stroke-width="1.5"/>`;
const win = (a, b, c, d) =>
  line(a, b, c, d, 10, "#fff") +
  line(a, b, c, d, 2) +
  (b === d
    ? line(a, b - 0.05, c, b - 0.05, 2) + line(a, b + 0.05, c, b + 0.05, 2)
    : line(a - 0.05, b, a - 0.05, d, 2) + line(a + 0.05, b, a + 0.05, d, 2));
const dimH = (a, b, y, t) =>
  line(a, y, b, y, 1.5) +
  line(a, y - 0.08, a, y + 0.08, 3) +
  line(b, y - 0.08, b, y + 0.08, 3) +
  text((a + b) / 2, y - 0.08, t, 18);
const dimV = (a, b, xx, t) =>
  line(xx, a, xx, b, 1.5) +
  line(xx - 0.08, a, xx + 0.08, a, 3) +
  line(xx - 0.08, b, xx + 0.08, b, 3) +
  `<text x="${x(xx) - 8}" y="${x((a + b) / 2)}" font-size="18" text-anchor="middle" transform="rotate(-90 ${x(xx) - 8} ${x((a + b) / 2)})">${t}</text>`;
const walls =
  line(0, 0, 10, 0) +
  line(0, 8, 10, 8) +
  line(0, 0, 0, 8) +
  line(10, 0, 10, 8) +
  line(0, 5, 10, 5) +
  line(6, 0, 6, 5) +
  line(4, 5, 4, 8) +
  line(7.5, 5, 7.5, 8);
const openings =
  doorH(4.6, 5) +
  doorH(6.4, 5) +
  doorV(4, 6.2) +
  doorV(7.5, 6.2) +
  doorIn(5.2, 8) +
  win(1, 0, 3, 0) +
  win(0, 1.5, 0, 3.5) +
  win(7.2, 0, 8.8, 0) +
  win(1.2, 8, 2.6, 8);
const names = () =>
  [
    [3, 2.4, "LIVING ROOM", "صالون"],
    [8, 2.4, "BEDROOM", "غرفة نوم"],
    [2, 6.7, "KITCHEN", "مطبخ"],
    [5.9, 6.75, "HALL", "موزع"],
    [8.9, 7.3, "BATH", "حمام"],
  ]
    .map(([a, y, en, ar]) => text(a, y - 0.12, en) + text(a, y + 0.16, ar, 20, 'direction="rtl"'))
    .join("");
const sheet = (body, title) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1230" height="1090" font-family="DejaVu Sans, Arial"><rect width="100%" height="100%" fill="#fff"/>${body}<text x="1200" y="1070" font-size="16" text-anchor="end">${title}</text></svg>`;
const plan = (top2) =>
  sheet(
    walls +
      openings +
      names() +
      dimH(0, 6, -0.35, "6.00") +
      dimH(6, 10, -0.35, top2) +
      dimH(0, 10, -0.75, "10.00") +
      dimH(0, 4, 8.55, "4.00") +
      dimH(4, 7.5, 8.55, "3.50") +
      dimH(7.5, 10, 8.55, "2.50") +
      dimV(0, 5, -0.45, "5.00") +
      dimV(5, 8, -0.45, "3.00"),
    "INVENTED TEST SHEET - SCALE 1:50 - DIMENSIONS IN METRES",
  );
const at = (a, b, inner) =>
  `<g transform="translate(${x(a)} ${x(b)})" stroke="#000" stroke-width="2.5" fill="#fff">${inner}</g>`;
const sym = {
  socket: (a, b) => at(a, b, '<path d="M -13 0 A 13 13 0 0 1 13 0 Z"/><line y2="-22" y1="-13"/>'),
  light: (a, b) => at(a, b, '<circle r="14"/><path d="M -10 -10 L 10 10 M -10 10 L 10 -10"/>'),
  water: (a, b) => at(a, b, '<path d="M 0 -15 L 13 11 L -13 11 Z" fill="#000"/>'),
  mystery: (a, b) =>
    at(a, b, '<rect x="-12" y="-12" width="24" height="24"/><circle r="5" fill="#000"/>'),
};
const points = [
  ["socket", 0.6, 0.5],
  ["socket", 5.4, 0.5],
  ["socket", 0.6, 4.4],
  ["socket", 3.4, 4.4],
  ["light", 2, 1.4],
  ["light", 4, 1.4],
  ["socket", 6.6, 0.5],
  ["socket", 9.4, 0.5],
  ["socket", 9.4, 4.4],
  ["light", 8, 1.4],
  ["socket", 0.6, 5.6],
  ["socket", 1.4, 5.6],
  ["socket", 2.2, 5.6],
  ["socket", 3.2, 5.6],
  ["socket", 0.6, 7.4],
  ["light", 2, 6.2],
  ["water", 3.2, 7.4],
  ["socket", 6.9, 7.6],
  ["light", 5.6, 6.3],
  ["socket", 9.5, 5.6],
  ["light", 8.8, 6.6],
  ["water", 9.5, 7.6],
  ["water", 8, 7.6],
  ["water", 9.5, 6.2],
  ["mystery", 7, 6.6],
];
const electrical = sheet(
  walls +
    openings +
    names() +
    points.map(([k, a, b]) => sym[k](a, b)).join("") +
    `<rect x="110" y="955" width="1000" height="70" fill="none" stroke="#000"/>` +
    text(0.7, 8.85, "LEGEND", 18) +
    sym.socket(2, 8.85) +
    text(3.1, 8.87, "SOCKET / مأخذ", 17) +
    sym.light(4.7, 8.8) +
    text(5.9, 8.87, "CEILING LIGHT", 17) +
    sym.water(7.5, 8.8) +
    text(8.6, 8.87, "WATER POINT", 17),
  "INVENTED TEST SHEET - SERVICES",
);
const page = (html, w, h) =>
  `<body style="margin:0;background:#fff;width:${w}px;height:${h}px;font:24px DejaVu Sans,Arial"><div style="padding:36px">${html}</div></body>`;
const product = page(
  `<h1 style="font-size:34px;margin:0 0 16px">TESTO GRIS 60</h1><p>Porcelain floor tile - INVENTED PRODUCT FOR TESTING</p><table style="border-collapse:collapse;font-size:24px" border="1" cellpadding="10">
<tr><td>Code</td><td>TG-6060-R10</td></tr><tr><td>Size</td><td>600 x 600 x 9 mm</td></tr><tr><td>Slip resistance</td><td>R10</td></tr><tr><td>Water absorption</td><td>0.4 %</td></tr><tr><td>Per box</td><td>4 pcs / 1.44 m²</td></tr><tr><td>Weight per box</td><td>29.5 kg</td></tr></table><p>Price and warranty: ask your dealer.</p>`,
  900,
  640,
);
const quote = page(
  `<h2 style="margin:0 0 12px">QUOTATION T-104 (INVENTED)</h2><p>Date: 2026-11-03 &nbsp; Currency: USD</p><table border="1" cellpadding="9" style="border-collapse:collapse;font-size:22px"><tr><th>No.</th><th>Item</th><th>Qty</th><th>Unit price</th><th>Total</th></tr>
<tr><td>1</td><td>Floor tile</td><td>42</td><td>18.50</td><td>777.00</td></tr><tr><td>2</td><td>Wall paint</td><td>120</td><td>3.25</td><td>390.00</td></tr><tr><td>3</td><td>Bath mixer</td><td>3</td><td>64.00</td><td>182.00</td></tr></table><p>Sum: 1,349.00 USD</p>`,
  900,
  520,
);
const arabic = page(
  `<div dir="rtl" style="line-height:1.9">يطبق العزل المائي على أرضية الحمام بالكامل<br>ارتفاع العزل على الجدار 30 سم<br>Flood test: 48 hours<br>لا يبدأ التبليط قبل نجاح الاختبار</div>`,
  900,
  300,
);
const letter = page(
  `<div style="line-height:1.8">Apartment 12, third floor<br>Handover date 15/03/2027<br>Contact on site: gate 4, intercom 0312<br>Keys: 3 sets, meter reading 004518</div>`,
  900,
  290,
);
(async () => {
  const b = await chromium.launch();
  const shot = async (name, html, width, height) => {
    const p = await b.newPage({ viewport: { width, height } });
    await p.setContent(html);
    await p.screenshot({ path: path.join(__dirname, "data", `${name}.png`) });
    await p.close();
  };
  const svg = (s) => `<body style="margin:0">${s}</body>`;
  await shot("plan", svg(plan("4.00")), 1230, 1090);
  await shot("plan-wrong", svg(plan("4.20")), 1230, 1090);
  await shot("services", svg(electrical), 1230, 1090);
  await shot("product", product, 900, 640);
  await shot("quotation", quote, 900, 520);
  await shot("arabic", arabic, 900, 300);
  await shot("letter", letter, 900, 290);
  await b.close();
})();
