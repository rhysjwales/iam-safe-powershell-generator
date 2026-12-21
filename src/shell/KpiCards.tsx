export type KpiTone = 'neutral' | 'ok' | 'warn' | 'medium' | 'danger' | 'info';

export interface Kpi {
  label: string;
  value: string | number;
  hint?: string;
  tone?: KpiTone;
}

/** Headline counts and percentages, with tabular numerals so figures line up. */
export function KpiCards({ items, label = 'Summary figures' }: { items: Kpi[]; label?: string }) {
  return (
    <ul className="kpi-grid" aria-label={label}>
      {items.map((kpi) => (
        <li className={`kpi${kpi.tone && kpi.tone !== 'neutral' ? ` kpi-${kpi.tone}` : ''}`} key={kpi.label}>
          <p className="kpi-label">{kpi.label}</p>
          <p className="kpi-value">{kpi.value}</p>
          {kpi.hint ? <p className="kpi-hint">{kpi.hint}</p> : null}
        </li>
      ))}
    </ul>
  );
}
