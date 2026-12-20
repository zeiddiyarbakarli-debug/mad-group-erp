const cell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** CSV text with a byte-order mark so Arabic opens correctly in spreadsheet apps. */
export function toCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]) {
  return `\uFEFF${[headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const downloadCsv = (
  filename: string,
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
) => downloadBlob(new Blob([toCsv(headers, rows)], { type: "text/csv;charset=utf-8" }), filename);
