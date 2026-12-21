import { useState } from 'react';
import { copyText, downloadCsv, downloadMarkdown } from './download';

export interface ExportItem {
  filename: string;
  label: string;
  kind: 'csv' | 'markdown';
  build: () => string;
}

/** Download CSV or Markdown files and copy Markdown, all built with Blob URLs in memory. */
export function ExportBar({ items, copyMarkdown }: { items: ExportItem[]; copyMarkdown?: () => string }) {
  const [status, setStatus] = useState('');

  return (
    <div>
      <div className="button-row">
        {items.map((item) => (
          <button
            key={item.filename}
            type="button"
            className={`btn ${item.kind === 'markdown' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              const content = item.build();
              if (item.kind === 'csv') downloadCsv(item.filename, content);
              else downloadMarkdown(item.filename, content);
              setStatus(`Downloaded ${item.filename}.`);
            }}
          >
            {item.label}
          </button>
        ))}
        {copyMarkdown ? (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={async () => {
              const ok = await copyText(copyMarkdown());
              setStatus(ok ? 'Markdown report copied to the clipboard.' : 'Copy failed. Use the download button instead.');
            }}
          >
            Copy Markdown report
          </button>
        ) : null}
      </div>
      <p className="export-status" role="status">
        {status}
      </p>
    </div>
  );
}
