import { describe, expect, it } from 'vitest';
import { CsvParseError, detectDelimiter, escapeCsvField, parseCsv, toCsv } from './csvParser';
import { autoMapColumns, missingRequiredColumns, type ColumnDef } from './columns';

describe('CsvParser', () => {
  it('parses quoted commas and escaped quotes', () => {
    const p = parseCsv('Name,Note\n"Morgan, Carys","Said ""hello"""\n');
    expect(p.rows).toEqual([{ Name: 'Morgan, Carys', Note: 'Said "hello"' }]);
  });

  it('handles CRLF and LF line endings, and keeps newlines inside quoted fields', () => {
    const crlf = parseCsv('A,B\r\n1,2\r\n3,4\r\n');
    const lf = parseCsv('A,B\n1,2\n3,4\n');
    expect(crlf.rows).toEqual(lf.rows);
    expect(crlf.rows).toHaveLength(2);
    const multi = parseCsv('A,B\r\n"line1\r\nline2",x\r\n');
    expect(multi.rows[0].A).toBe('line1\r\nline2');
  });

  it('strips a UTF-8 byte order mark from the first header', () => {
    const p = parseCsv('\uFEFFUserId,Name\n1,Carys\n');
    expect(p.headers).toEqual(['UserId', 'Name']);
    expect(p.rows[0].UserId).toBe('1');
  });

  it('detects and parses semicolon delimiters', () => {
    const text = 'IdentityName;AccountName;Note\nCarys Morgan;cmorgan;"a;b"\n';
    expect(detectDelimiter(text)).toBe(';');
    const p = parseCsv(text);
    expect(p.delimiter).toBe(';');
    expect(p.rows[0]).toEqual({ IdentityName: 'Carys Morgan', AccountName: 'cmorgan', Note: 'a;b' });
  });

  it('detects tab delimiters', () => {
    expect(detectDelimiter('A\tB\tC\n1\t2\t3')).toBe('\t');
  });

  it('skips blank lines and reports the source line number of each row', () => {
    const p = parseCsv('A,B\n\n1,2\n\n3,4\n');
    expect(p.rows).toHaveLength(2);
    expect(p.lineNumbers).toEqual([3, 5]);
  });

  it('fills missing trailing values with empty strings and warns on extra values', () => {
    const p = parseCsv('A,B,C\n1,2\n3,4,5,6\n');
    expect(p.rows[0]).toEqual({ A: '1', B: '2', C: '' });
    expect(p.warnings.some((w) => w.includes('more values'))).toBe(true);
  });

  it('renames duplicate headers', () => {
    const p = parseCsv('A,A\n1,2\n');
    expect(p.headers).toEqual(['A', 'A (2)']);
  });

  it('throws a clear error for an empty file or an unclosed quote', () => {
    expect(() => parseCsv('')).toThrow(CsvParseError);
    expect(() => parseCsv('A,B\n"open,2\n')).toThrow(/quoted value/);
  });

  it('writes CSV with quoting and neutralises spreadsheet formulas', () => {
    const csv = toCsv(['A', 'B'], [{ A: 'x,y', B: '=SUM(1)' }]);
    expect(csv).toBe('A,B\r\n"x,y",\'=SUM(1)\r\n');
    expect(escapeCsvField('plain')).toBe('plain');
  });

  it('round-trips values through toCsv and parseCsv', () => {
    const csv = toCsv(['A', 'B'], [{ A: 'quote " and, comma', B: 'semi;colon' }]);
    expect(parseCsv(csv).rows[0]).toEqual({ A: 'quote " and, comma', B: 'semi;colon' });
  });
});

describe('ColumnMapper auto-matching', () => {
  const cols: ColumnDef[] = [
    { key: 'EmployeeId', label: 'EmployeeId', required: true, aliases: ['employee number'] },
    { key: 'Email', label: 'Email', required: false, aliases: ['mail'] },
    { key: 'SamAccountName', label: 'SamAccountName', required: true, aliases: ['sam'] },
  ];

  it('matches aliases regardless of case, spaces and underscores', () => {
    const m = autoMapColumns(['Employee_ID', 'Mail', 'SAM Account Name'], cols);
    expect(m).toEqual({ EmployeeId: 'Employee_ID', Email: 'Mail', SamAccountName: 'SAM Account Name' });
    expect(missingRequiredColumns(m, cols)).toHaveLength(0);
  });

  it('flags missing required columns', () => {
    const m = autoMapColumns(['Email'], cols);
    expect(missingRequiredColumns(m, cols).map((c) => c.key)).toEqual(['EmployeeId', 'SamAccountName']);
  });
});
