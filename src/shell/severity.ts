export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';

export const SEVERITIES: Severity[] = ['Critical', 'High', 'Medium', 'Low'];

export const SEVERITY_RANK: Record<Severity, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 };

export function severityChipClass(severity: Severity): string {
  switch (severity) {
    case 'Critical':
      return 'chip chip-danger';
    case 'High':
      return 'chip chip-warn';
    case 'Medium':
      return 'chip chip-medium';
    case 'Low':
    default:
      return 'chip chip-info';
  }
}
