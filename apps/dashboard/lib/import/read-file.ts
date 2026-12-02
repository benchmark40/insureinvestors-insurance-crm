/**
 * Browser-side spreadsheet reading. Returns every sheet as rows of strings.
 * Dates become "YYYY-MM-DD"; numbers are kept as plain digits.
 */

export type ParsedSheet = { name: string; headers: string[]; rows: string[][]; headerRow: number };

function cellToString(c: unknown): string {
  if (c === null || c === undefined) return "";
  if (c instanceof Date) {
    if (Number.isNaN(c.getTime())) return "";
    return c.toISOString().slice(0, 10);
  }
  if (typeof c === "boolean") return c ? "Yes" : "No";
  return String(c).trim();
}

function toSheet(name: string, data: unknown[][]): ParsedSheet | null {
  const rows = data
    .map((r) => r.map(cellToString))
    .filter((r) => r.some((v) => v !== ""));
  // Header = first row with at least three filled cells (AMS360 reports have none above it,
  // but other exports often put a title or report criteria first).
  const hi = rows.findIndex((r) => r.filter((v) => v !== "").length >= 3);
  if (hi < 0) return null;
  const width = Math.max(...rows.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => rows[hi]?.[i] || `Column ${i + 1}`);
  return { name, headers, rows: rows.slice(hi + 1), headerRow: hi + 1 };
}

export async function readSpreadsheet(file: File): Promise<ParsedSheet[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const Papa = (await import("papaparse")).default;
    const text = await file.text();
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: true });
    const s = toSheet(file.name, parsed.data);
    return s ? [s] : [];
  }
  if (lower.endsWith(".xls")) {
    throw new Error("Old .xls files aren't supported. Open it in Excel and save as .xlsx or CSV.");
  }
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  const sheets = await readXlsxFile(file);
  return sheets
    .map((s) => toSheet(s.sheet, s.data as unknown[][]))
    .filter((s): s is ParsedSheet => s !== null)
    .sort((a, b) => b.rows.length - a.rows.length);
}
