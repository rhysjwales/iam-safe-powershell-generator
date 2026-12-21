/**
 * Column definitions and alias matching for the shared ColumnMapper.
 */

export interface ColumnDef {
  /** Canonical field name used by the rules, for example "EmployeeId". */
  key: string;
  label: string;
  required: boolean;
  /** Alternative header names seen in real exports. The key itself is always an alias. */
  aliases: string[];
  hint?: string;
}

/** Canonical field key to the source header chosen (or empty string when unmapped). */
export type ColumnMapping = Record<string, string>;

/** Lowercases and strips everything except letters and digits, so "Employee ID" equals "employee_id". */
export function normaliseHeader(header: string): string {
  return header
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Auto-matches canonical columns to source headers by alias list.
 * Exact normalised matches win; each source header is used at most once.
 */
export function autoMapColumns(headers: string[], columns: ColumnDef[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const used = new Set<string>();
  const normalised = headers.map((h) => ({ header: h, norm: normaliseHeader(h) }));

  for (const col of columns) {
    const aliases = [col.key, col.label, ...col.aliases].map(normaliseHeader).filter((a) => a !== '');
    let match: string | undefined;
    for (const alias of aliases) {
      const hit = normalised.find((h) => !used.has(h.header) && h.norm === alias);
      if (hit) {
        match = hit.header;
        break;
      }
    }
    if (match) used.add(match);
    mapping[col.key] = match ?? '';
  }
  return mapping;
}

/** Required columns that have no mapped source header. */
export function missingRequiredColumns(mapping: ColumnMapping, columns: ColumnDef[]): ColumnDef[] {
  return columns.filter((c) => c.required && !(mapping[c.key] ?? '').trim());
}

/** Reads a canonical field from a parsed row using the mapping. */
export function readField(row: Record<string, string>, mapping: ColumnMapping, key: string): string {
  const header = mapping[key];
  if (!header) return '';
  return (row[header] ?? '').trim();
}
