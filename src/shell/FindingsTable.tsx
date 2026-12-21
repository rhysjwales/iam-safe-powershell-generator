import { useId, useMemo, useState } from 'react';
import { SEVERITIES, SEVERITY_RANK, severityChipClass, type Severity } from './severity';

export interface FindingRow {
  id: string;
  ruleId: string;
  severity: Severity;
  cells: Record<string, string>;
}

export interface FindingColumn {
  key: string;
  label: string;
}

export interface RuleOption {
  id: string;
  label: string;
}

export interface FindingsTableProps {
  rows: FindingRow[];
  columns: FindingColumn[];
  rules: RuleOption[];
  caption?: string;
}

type SortKey = 'ruleId' | 'severity' | string;

/** Filterable, searchable, sortable findings table inside a horizontal scroll wrapper. */
export function FindingsTable({ rows, columns, rules, caption = 'Findings' }: FindingsTableProps) {
  const id = useId();
  const [severity, setSeverity] = useState<Severity | 'All'>('All');
  const [rule, setRule] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('severity');
  const [sortAsc, setSortAsc] = useState(true);

  const counts = useMemo(() => {
    const c: Record<Severity, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
    rows.forEach((r) => {
      c[r.severity]++;
    });
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = rows.filter((r) => {
      if (severity !== 'All' && r.severity !== severity) return false;
      if (rule !== 'All' && r.ruleId !== rule) return false;
      if (q === '') return true;
      const hay = [r.ruleId, r.severity, ...Object.values(r.cells)].join(' ').toLowerCase();
      return hay.includes(q);
    });
    const value = (r: FindingRow): string | number => {
      if (sortKey === 'severity') return SEVERITY_RANK[r.severity];
      if (sortKey === 'ruleId') return r.ruleId;
      return r.cells[sortKey] ?? '';
    };
    return [...filtered].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      let cmp: number;
      if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
      else cmp = String(va).localeCompare(String(vb), 'en-GB', { numeric: true, sensitivity: 'base' });
      if (cmp === 0) cmp = a.ruleId.localeCompare(b.ruleId) || a.id.localeCompare(b.id, 'en-GB', { numeric: true });
      return sortAsc ? cmp : -cmp;
    });
  }, [rows, severity, rule, search, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const ariaSort = (key: SortKey): 'ascending' | 'descending' | 'none' =>
    sortKey === key ? (sortAsc ? 'ascending' : 'descending') : 'none';

  const indicator = (key: SortKey) => (
    <span className="sort-indicator" aria-hidden="true">
      {sortKey === key ? (sortAsc ? '\u25B2' : '\u25BC') : '\u2195'}
    </span>
  );

  return (
    <div>
      <div className="table-toolbar">
        <div className="segmented" role="group" aria-label="Filter by severity">
          {(['All', ...SEVERITIES] as Array<Severity | 'All'>).map((s) => (
            <button
              key={s}
              type="button"
              className="btn"
              aria-pressed={severity === s}
              onClick={() => setSeverity(s)}
            >
              {s} ({s === 'All' ? rows.length : counts[s]})
            </button>
          ))}
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-rule`}>
            Rule
          </label>
          <select id={`${id}-rule`} value={rule} onChange={(e) => setRule(e.target.value)}>
            <option value="All">All rules</option>
            {rules.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id}: {r.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-search`}>
            Search findings
          </label>
          <input
            id={`${id}-search`}
            type="search"
            value={search}
            placeholder="Name, account, detail..."
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <p className="muted" aria-live="polite">
        Showing {visible.length} of {rows.length} {rows.length === 1 ? 'finding' : 'findings'}.
      </p>
      <div className="table-wrap table-scroll-tall" role="region" aria-label={caption} tabIndex={0}>
        <table className="data-table">
          <caption className="visually-hidden">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" aria-sort={ariaSort('ruleId')}>
                <button type="button" className="sort-button" onClick={() => toggleSort('ruleId')}>
                  Rule {indicator('ruleId')}
                </button>
              </th>
              <th scope="col" aria-sort={ariaSort('severity')}>
                <button type="button" className="sort-button" onClick={() => toggleSort('severity')}>
                  Severity {indicator('severity')}
                </button>
              </th>
              {columns.map((c) => (
                <th scope="col" key={c.key} aria-sort={ariaSort(c.key)}>
                  <button type="button" className="sort-button" onClick={() => toggleSort(c.key)}>
                    {c.label} {indicator(c.key)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 2} className="muted">
                  {rows.length === 0 ? 'No findings.' : 'No findings match the current filters.'}
                </td>
              </tr>
            ) : (
              visible.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.ruleId}</td>
                  <td>
                    <span className={severityChipClass(r.severity)}>{r.severity}</span>
                  </td>
                  {columns.map((c) => (
                    <td key={c.key}>{r.cells[c.key] ?? ''}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
