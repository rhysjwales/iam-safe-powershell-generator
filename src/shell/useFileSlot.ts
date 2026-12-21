import { useCallback, useState } from 'react';
import { autoMapColumns, missingRequiredColumns, type ColumnDef, type ColumnMapping } from './columns';
import { CsvParseError, parseCsv, type ParsedCsv } from './csvParser';
import { readFileAsText } from './download';

export interface FileSlotState {
  fileName: string | null;
  parsed: ParsedCsv | null;
  mapping: ColumnMapping;
  error: string | null;
  isDemo: boolean;
}

const EMPTY: FileSlotState = { fileName: null, parsed: null, mapping: {}, error: null, isDemo: false };

/** State and loading logic for one input file slot (dropzone plus column mapping). */
export function useFileSlot(columns: ColumnDef[]) {
  const [state, setState] = useState<FileSlotState>(EMPTY);

  const loadText = useCallback(
    (fileName: string, text: string, isDemo = false) => {
      try {
        const parsed = parseCsv(text);
        if (parsed.rows.length === 0) {
          setState({ fileName, parsed: null, mapping: {}, error: 'The file has headers but no data rows.', isDemo });
          return;
        }
        setState({ fileName, parsed, mapping: autoMapColumns(parsed.headers, columns), error: null, isDemo });
      } catch (err) {
        const message = err instanceof CsvParseError ? err.message : 'The file could not be read as CSV.';
        setState({ fileName, parsed: null, mapping: {}, error: message, isDemo });
      }
    },
    [columns],
  );

  const loadFile = useCallback(
    async (file: File) => {
      if (!/\.(csv|txt)$/i.test(file.name) && file.type !== '' && !file.type.includes('csv') && !file.type.startsWith('text/')) {
        setState({ ...EMPTY, fileName: file.name, error: 'Please choose a CSV file.' });
        return;
      }
      try {
        const text = await readFileAsText(file);
        loadText(file.name, text, false);
      } catch {
        setState({ ...EMPTY, fileName: file.name, error: 'The file could not be read.' });
      }
    },
    [loadText],
  );

  const setMapping = useCallback((mapping: ColumnMapping) => setState((s) => ({ ...s, mapping })), []);
  const clear = useCallback(() => setState(EMPTY), []);

  const missing = state.parsed ? missingRequiredColumns(state.mapping, columns) : [];
  const ready = !!state.parsed && missing.length === 0;

  return { ...state, loadText, loadFile, setMapping, clear, missing, ready };
}

export type FileSlot = ReturnType<typeof useFileSlot>;
