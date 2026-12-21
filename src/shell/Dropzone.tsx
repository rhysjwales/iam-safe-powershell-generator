import { useId, useState, type DragEvent } from 'react';

export interface DropzoneProps {
  title: string;
  description: string;
  required: boolean;
  fileName: string | null;
  rowCount: number | null;
  error: string | null;
  onFile: (file: File) => void;
  onClear: () => void;
  accept?: string;
}

/**
 * One file slot: keyboard-accessible file picker (a real file input inside a styled label)
 * plus drag and drop. Files are read in memory only.
 */
export function Dropzone({
  title,
  description,
  required,
  fileName,
  rowCount,
  error,
  onFile,
  onClear,
  accept = '.csv,.txt,text/csv,text/plain',
}: DropzoneProps) {
  const id = useId();
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  };

  const classes = ['dropzone'];
  if (dragOver) classes.push('is-dragover');
  if (fileName && !error) classes.push('is-loaded');
  if (error) classes.push('is-error');

  return (
    <div
      className={classes.join(' ')}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      <div>
        <h3 className="dropzone-title" id={`${id}-title`}>
          {title}
        </h3>
        <p className="dropzone-meta">
          {required ? 'Required' : 'Optional'}. {description}
        </p>
      </div>
      {fileName ? (
        <p className="dropzone-file">
          <span className={`chip ${error ? 'chip-danger' : 'chip-ok'}`}>{error ? 'Problem' : 'Loaded'}</span>{' '}
          <strong>{fileName}</strong>
          {rowCount !== null && !error ? ` (${rowCount} ${rowCount === 1 ? 'row' : 'rows'})` : ''}
        </p>
      ) : (
        <p className="dropzone-file muted">Drop a CSV file here, or choose one.</p>
      )}
      {error ? (
        <p className="error-text" role="alert">
          {error}
        </p>
      ) : null}
      <div className="button-row">
        <label className="btn btn-secondary file-trigger">
          <input
            type="file"
            accept={accept}
            aria-labelledby={`${id}-title ${id}-action`}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onFile(file);
              e.target.value = '';
            }}
          />
          <span id={`${id}-action`}>{fileName ? 'Replace file' : 'Choose file'}</span>
        </label>
        {fileName ? (
          <button type="button" className="btn btn-danger" onClick={onClear}>
            Remove<span className="visually-hidden"> {title}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
