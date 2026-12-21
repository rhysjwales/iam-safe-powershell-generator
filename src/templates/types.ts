export type TaskId = 'PSG-01' | 'PSG-02' | 'PSG-03' | 'PSG-04' | 'PSG-05' | 'PSG-06';
export type Platform = 'ad' | 'entra';

export interface SafetyOptions {
  transcript: boolean;
  rollbackSnapshot: boolean;
  confirmPrompt: boolean;
}

export interface GeneratorConfig {
  task: TaskId;
  platform: Platform;
  /** Input CSV file name the script reads at run time. */
  inputCsv: string;
  /** Canonical column key to the column name used in the CSV. */
  columns: Record<string, string>;
  safety: SafetyOptions;
  /** PSG-02 only: accounts the script must never disable. */
  protectedAccounts: string[];
}

export interface ColumnSpec {
  key: string;
  defaultName: string;
  label: string;
}

export interface TemplateInfo {
  id: TaskId;
  name: string;
  guard: string;
  readOnly: boolean;
  defaultCsv: string;
  columns: ColumnSpec[];
  sampleHeaders: string[];
  sampleRows: string[][];
  description: string;
}

export interface ExplanationBlock {
  title: string;
  text: string;
}

export interface ChecklistItem {
  label: string;
  on: boolean;
  note?: string;
}

export interface GeneratedScript {
  script: string;
  rollbackScript: string | null;
  sampleCsv: string;
  sampleCsvName: string;
  fileName: string;
  explanation: ExplanationBlock[];
  checklist: ChecklistItem[];
  warnings: string[];
}
