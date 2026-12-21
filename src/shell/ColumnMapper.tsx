import { useId } from 'react';
import { missingRequiredColumns, type ColumnDef, type ColumnMapping } from './columns';

export interface ColumnMapperProps {
  slotTitle: string;
  headers: string[];
  columns: ColumnDef[];
  mapping: ColumnMapping;
  onChange: (mapping: ColumnMapping) => void;
}

/** Lets the user check and fix how source headers map onto the canonical fields. */
export function ColumnMapper({ slotTitle, headers, columns, mapping, onChange }: ColumnMapperProps) {
  const id = useId();
  const missing = missingRequiredColumns(mapping, columns);

  return (
    <details className="card mapper" open={missing.length > 0}>
      <summary>
        Column mapping for {slotTitle}{' '}
        {missing.length > 0 ? (
          <span className="chip chip-danger">{missing.length} required missing</span>
        ) : (
          <span className="chip chip-ok">All required columns mapped</span>
        )}
      </summary>
      <p className="muted">Headers are matched automatically by name and common alternatives. Change any match that looks wrong.</p>
      <div className="mapper-grid">
        {columns.map((col) => {
          const value = mapping[col.key] ?? '';
          const isMissing = col.required && value === '';
          const selectId = `${id}-${col.key}`;
          return (
            <div className="field" key={col.key}>
              <label className="field-label" htmlFor={selectId}>
                {col.label} {col.required ? <span className="req" aria-hidden="true">*</span> : <span className="muted">(optional)</span>}
                {col.required ? <span className="visually-hidden"> (required)</span> : null}
              </label>
              <select
                id={selectId}
                value={value}
                aria-invalid={isMissing}
                onChange={(e) => onChange({ ...mapping, [col.key]: e.target.value })}
              >
                <option value="">{col.required ? 'Not mapped' : 'Not mapped (skip)'}</option>
                {headers.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
      {missing.length > 0 ? (
        <p className="missing-list" role="alert">
          Missing required {missing.length === 1 ? 'column' : 'columns'}: {missing.map((m) => m.label).join(', ')}. Pick the
          matching header above.
        </p>
      ) : null}
    </details>
  );
}
