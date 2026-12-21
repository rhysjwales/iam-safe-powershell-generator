/**
 * CsvParser: small, dependency-free CSV reader and writer for the shared tool shell.
 * Handles quoted commas, escaped quotes, embedded newlines, CRLF or LF line endings,
 * a UTF-8 byte order mark, and comma, semicolon or tab delimiters (auto-detected).
 */

export type Delimiter = ',' | ';' | '\t';

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: Delimiter;
  /** 1-based line number in the source file for each data row (for messages). */
  lineNumbers: number[];
  warnings: string[];
}

export class CsvParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvParseError';
  }
}

const CANDIDATES: Delimiter[] = [',', ';', '\t'];

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Picks the delimiter that splits the first non-empty record into the most fields, ignoring quoted text. */
export function detectDelimiter(text: string): Delimiter {
  const src = stripBom(text);
  let best: Delimiter = ',';
  let bestCount = 0;
  for (const d of CANDIDATES) {
    const count = countInFirstRecord(src, d);
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

function countInFirstRecord(src: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"') {
      if (inQuotes && src[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delimiter) {
      count++;
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (count > 0 || src.slice(0, i).trim() !== '') return count;
    }
  }
  return count;
}

/** Splits CSV text into records of raw string fields. */
export function parseRecords(text: string, delimiter: Delimiter): { records: string[][]; lines: number[] } {
  const src = stripBom(text);
  const records: string[][] = [];
  const lines: number[] = [];
  let field = '';
  let record: string[] = [];
  let inQuotes = false;
  let line = 1;
  let recordStartLine = 1;
  let recordStarted = false;

  const endField = () => {
    record.push(field);
    field = '';
  };
  const endRecord = () => {
    endField();
    records.push(record);
    lines.push(recordStartLine);
    record = [];
    recordStarted = false;
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (!recordStarted) {
      recordStartLine = line;
      recordStarted = true;
    }
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line++;
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\r') {
      if (src[i + 1] === '\n') i++;
      line++;
      endRecord();
    } else if (ch === '\n') {
      line++;
      endRecord();
    } else {
      field += ch;
    }
  }
  if (inQuotes) {
    throw new CsvParseError('The file ends inside a quoted value. Check for a missing closing quote.');
  }
  if (recordStarted || field !== '' || record.length > 0) {
    endRecord();
  }
  return { records, lines };
}

function isBlankRecord(record: string[]): boolean {
  return record.every((f) => f.trim() === '');
}

/** Parses CSV text into header names and row objects keyed by header. */
export function parseCsv(text: string, forcedDelimiter?: Delimiter): ParsedCsv {
  const delimiter = forcedDelimiter ?? detectDelimiter(text);
  const { records, lines } = parseRecords(text, delimiter);
  const warnings: string[] = [];

  const headerIndex = records.findIndex((r) => !isBlankRecord(r));
  if (headerIndex === -1) {
    throw new CsvParseError('The file is empty.');
  }
  const headers = records[headerIndex].map((h) => h.trim());

  const seen = new Map<string, number>();
  const safeHeaders = headers.map((h, idx) => {
    const base = h === '' ? `Column ${idx + 1}` : h;
    const n = seen.get(base.toLowerCase()) ?? 0;
    seen.set(base.toLowerCase(), n + 1);
    if (n > 0) {
      warnings.push(`Duplicate column header "${base}" was renamed to "${base} (${n + 1})".`);
      return `${base} (${n + 1})`;
    }
    return base;
  });

  const rows: Record<string, string>[] = [];
  const lineNumbers: number[] = [];
  for (let i = headerIndex + 1; i < records.length; i++) {
    const rec = records[i];
    if (isBlankRecord(rec)) continue;
    if (rec.length > safeHeaders.length && rec.slice(safeHeaders.length).some((f) => f.trim() !== '')) {
      warnings.push(`Line ${lines[i]} has more values than there are headers; the extra values were ignored.`);
    }
    const row: Record<string, string> = {};
    safeHeaders.forEach((h, idx) => {
      row[h] = (rec[idx] ?? '').trim();
    });
    rows.push(row);
    lineNumbers.push(lines[i]);
  }

  return { headers: safeHeaders, rows, delimiter, lineNumbers, warnings };
}

/** Escapes one CSV field, quoting when needed and neutralising spreadsheet formulas. */
export function escapeCsvField(value: string | number | null | undefined, delimiter: Delimiter = ','): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes('"') || s.includes(delimiter) || s.includes('\n') || s.includes('\r') || s !== s.trim()) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export type CsvValue = string | number | null | undefined;

/** Builds CSV text (CRLF line endings) from a header list and row objects or arrays. */
export function toCsv(
  headers: string[],
  rows: Array<Record<string, CsvValue> | CsvValue[]>,
  delimiter: Delimiter = ',',
): string {
  const lines = [headers.map((h) => escapeCsvField(h, delimiter)).join(delimiter)];
  for (const row of rows) {
    const values = Array.isArray(row) ? row : headers.map((h) => row[h]);
    lines.push(values.map((v) => escapeCsvField(v, delimiter)).join(delimiter));
  }
  return lines.join('\r\n') + '\r\n';
}
