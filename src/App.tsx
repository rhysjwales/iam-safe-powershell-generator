import { useMemo, useState } from 'react';
import { AppShell } from './shell/AppShell';
import { downloadCsv, downloadText, copyText, readFileAsText } from './shell/download';
import { parseCsv } from './shell/csvParser';
import { demoConfig, generateScript } from './generator';
import { DEMO_PROTECTED_ACCOUNTS, TEMPLATES, defaultColumns, templateFor } from './templates/catalogue';
import type { Platform, SafetyOptions, TaskId } from './templates/types';

const TOOL_NAME = 'Safe IAM PowerShell Generator';

export function App() {
  const demo = demoConfig();
  const [task, setTask] = useState<TaskId>(demo.task);
  const [platform, setPlatform] = useState<Platform>(demo.platform);
  const [inputCsv, setInputCsv] = useState(demo.inputCsv);
  const [columns, setColumns] = useState<Record<string, string>>(demo.columns);
  const [safety, setSafety] = useState<SafetyOptions>(demo.safety);
  const [protectedText, setProtectedText] = useState(DEMO_PROTECTED_ACCOUNTS.join('\n'));
  const [uploaded, setUploaded] = useState<{ name: string; headers: string[]; rows: number; text: string } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const template = templateFor(task);

  const changeTask = (next: TaskId) => {
    setTask(next);
    setInputCsv(templateFor(next).defaultCsv);
    setColumns(defaultColumns(next, platform));
  };
  const changePlatform = (next: Platform) => {
    setPlatform(next);
    setColumns(defaultColumns(task, next));
  };

  const loadDemo = () => {
    const d = demoConfig();
    setTask(d.task);
    setPlatform(d.platform);
    setInputCsv(d.inputCsv);
    setColumns(d.columns);
    setSafety(d.safety);
    setProtectedText(DEMO_PROTECTED_ACCOUNTS.join('\n'));
    setUploaded(null);
    setUploadError(null);
    setStatus('Loaded the Taff Valley Services mover clean-up demo (12 rows).');
  };

  const protectedAccounts = protectedText
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => s !== '');

  const result = useMemo(
    () => generateScript({ task, platform, inputCsv, columns, safety, protectedAccounts }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [task, platform, inputCsv, JSON.stringify(columns), JSON.stringify(safety), protectedText],
  );

  const onUpload = async (file: File) => {
    try {
      const text = await readFileAsText(file);
      const parsed = parseCsv(text);
      setUploaded({ name: file.name, headers: parsed.headers, rows: parsed.rows.length, text });
      setUploadError(null);
      if (template.columns.length > 0) {
        setInputCsv(`./${file.name}`);
        const next = { ...columns };
        for (const c of template.columns) {
          const wanted = (next[c.key] || c.defaultName).toLowerCase().replace(/[^a-z0-9]/g, '');
          const hit = parsed.headers.find((h) => h.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
          if (hit) next[c.key] = hit;
        }
        setColumns(next);
      }
    } catch {
      setUploadError('The file could not be read as CSV.');
      setUploaded(null);
    }
  };

  const missingInUpload =
    uploaded && template.columns.length > 0
      ? template.columns.map((c) => columns[c.key] || c.defaultName).filter((name) => !uploaded.headers.includes(name))
      : [];

  return (
    <AppShell toolName={TOOL_NAME}>
      <div className="tool-intro">
        <p className="kicker">IAM demo tool</p>
        <h1>Safe IAM PowerShell Generator (-WhatIf Edition)</h1>
        <p className="lead">
          Build PowerShell scripts for routine Active Directory or Entra ID tasks, with dry run by default, transcript
          logging, before-state snapshots and rollback scripts built in. A practical demo of safer scripting for movers,
          leavers, group reports and group clean-up. Nothing is run here: the script is only generated in this browser tab.
        </p>
        <div className="button-row">
          <button type="button" className="btn btn-primary" onClick={loadDemo}>
            Load Taff Valley Services demo data
          </button>
        </div>
      </div>

      <section className="section" aria-labelledby="form-heading">
        <h2 id="form-heading">1. Choose the task and options</h2>
        <div className="field-grid">
          <div className="field">
            <label className="field-label" htmlFor="task">
              Task
            </label>
            <select id="task" value={task} onChange={(e) => changeTask(e.target.value as TaskId)}>
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id}: {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="platform">
              Platform
            </label>
            <select id="platform" value={platform} onChange={(e) => changePlatform(e.target.value as Platform)}>
              <option value="ad">Active Directory</option>
              <option value="entra">Entra ID (Microsoft Graph PowerShell)</option>
            </select>
          </div>
          {template.columns.length > 0 ? (
            <div className="field">
              <label className="field-label" htmlFor="input-csv">
                Input CSV name
              </label>
              <input id="input-csv" type="text" value={inputCsv} onChange={(e) => setInputCsv(e.target.value)} />
            </div>
          ) : null}
          {template.columns.map((c) => (
            <div className="field" key={c.key}>
              <label className="field-label" htmlFor={`col-${c.key}`}>
                {c.label}
              </label>
              <input
                id={`col-${c.key}`}
                type="text"
                value={columns[c.key] ?? c.defaultName}
                onChange={(e) => setColumns((prev) => ({ ...prev, [c.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 12 }}>
          {template.description} Built-in guard: {template.guard}.
        </p>

        <fieldset style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 16, marginTop: 16 }}>
          <legend style={{ fontWeight: 600, padding: '0 6px' }}>Safety options</legend>
          <p className="muted" style={{ marginTop: 0 }}>
            Dry run is always the default. The script only makes changes when run with -Execute.
          </p>
          {(
            [
              ['transcript', 'Write a transcript log'],
              ['rollbackSnapshot', 'Export a rollback snapshot and generate a rollback script'],
              ['confirmPrompt', 'Ask for confirmation before each change when executing'],
            ] as Array<[keyof SafetyOptions, string]>
          ).map(([key, label]) => (
            <label key={key} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44 }}>
              <input type="checkbox" checked={safety[key]} onChange={(e) => setSafety((s) => ({ ...s, [key]: e.target.checked }))} />
              {label}
            </label>
          ))}
        </fieldset>

        {task === 'PSG-02' ? (
          <div className="field" style={{ marginTop: 16, maxWidth: 480 }}>
            <label className="field-label" htmlFor="protected">
              Protected accounts (one per line)
            </label>
            <textarea id="protected" rows={4} value={protectedText} onChange={(e) => setProtectedText(e.target.value)} />
          </div>
        ) : null}

        {template.columns.length > 0 ? (
          <div className="card" style={{ marginTop: 16 }}>
            <h3>Optional input CSV</h3>
            <p className="muted">
              Drop a CSV to use its file name and check its columns. It stays in the browser and is never added to the script.
            </p>
            <label className="btn btn-secondary file-trigger" style={{ position: "relative", overflow: "hidden" }}>
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                aria-label="Choose an optional input CSV"
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onUpload(f);
                  e.target.value = '';
                }}
              />
              <span>Choose file</span>
            </label>
            {uploaded ? (
              <p style={{ marginTop: 12 }}>
                <strong>{uploaded.name}</strong>: {uploaded.rows} rows, columns {uploaded.headers.join(', ')}.
                {missingInUpload.length > 0 ? (
                  <span className="error-text"> Missing expected column(s): {missingInUpload.join(', ')}.</span>
                ) : (
                  <span> All expected columns are present.</span>
                )}
              </p>
            ) : null}
            {uploadError ? (
              <p className="error-text" role="alert">
                {uploadError}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="section" aria-labelledby="script-heading">
        <h2 id="script-heading">2. Generated script</h2>
        {result.warnings.length > 0 ? (
          <div className="notice notice-warn" role="status">
            {result.warnings.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
        ) : null}
        <pre
          className="mono"
          tabIndex={0}
          aria-label="Generated PowerShell script"
          style={{
            background: 'var(--surface-deep)',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 16,
            overflowX: 'auto',
            whiteSpace: 'pre',
            fontSize: 14,
            lineHeight: 1.5,
          }}
        >
          <code style={{ background: 'none', padding: 0 }}>{result.script}</code>
        </pre>
        <div className="button-row" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              const ok = await copyText(result.script);
              setStatus(ok ? 'Script copied to the clipboard.' : 'Copy failed. Use the download button instead.');
            }}
          >
            Copy script
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              downloadText(result.fileName, '\uFEFF' + result.script, 'text/plain;charset=utf-8');
              setStatus(`Downloaded ${result.fileName}.`);
            }}
          >
            Download .ps1
          </button>
          {result.rollbackScript ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const name = result.fileName.replace(/\.ps1$/, '-rollback.ps1');
                downloadText(name, '\uFEFF' + result.rollbackScript, 'text/plain;charset=utf-8');
                setStatus(`Downloaded ${name}.`);
              }}
            >
              Download rollback .ps1
            </button>
          ) : null}
          {uploaded ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                downloadCsv(uploaded.name, uploaded.text);
                setStatus(`Downloaded ${uploaded.name}.`);
              }}
            >
              Download uploaded CSV
            </button>
          ) : result.sampleCsv ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                downloadCsv(result.sampleCsvName, result.sampleCsv);
                setStatus(`Downloaded ${result.sampleCsvName}.`);
              }}
            >
              Download sample input CSV
            </button>
          ) : null}
        </div>
        <p className="export-status" role="status">
          {status}
        </p>
      </section>

      {result.rollbackScript ? (
        <section className="section" aria-labelledby="rollback-heading">
          <h2 id="rollback-heading">3. Rollback script</h2>
          <pre
            className="mono"
            tabIndex={0}
            aria-label="Generated rollback script"
            style={{
              background: 'var(--surface-deep)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 16,
              overflowX: 'auto',
              whiteSpace: 'pre',
              fontSize: 14,
              lineHeight: 1.5,
            }}
          >
            <code style={{ background: 'none', padding: 0 }}>{result.rollbackScript}</code>
          </pre>
        </section>
      ) : null}

      <section className="section" aria-labelledby="explain-heading">
        <h2 id="explain-heading">What each block does</h2>
        <div className="slot-grid">
          {result.explanation.map((b) => (
            <div className="card" key={b.title}>
              <h3>{b.title}</h3>
              <p style={{ margin: 0 }}>{b.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="safety-heading">
        <h2 id="safety-heading">Safety checklist</h2>
        <div className="table-wrap" role="region" aria-label="Safety checklist" tabIndex={0}>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Guard</th>
                <th scope="col">Status</th>
                <th scope="col">Note</th>
              </tr>
            </thead>
            <tbody>
              {result.checklist.map((c) => (
                <tr key={c.label}>
                  <td>{c.label}</td>
                  <td>
                    <span className={`chip ${c.on ? 'chip-ok' : 'chip-neutral'}`}>{c.on ? 'On' : 'Off'}</span>
                  </td>
                  <td className="muted">{c.note ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section" aria-labelledby="templates-heading">
        <h2 id="templates-heading">Templates</h2>
        <div className="table-wrap" role="region" aria-label="Templates" tabIndex={0}>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Template</th>
                <th scope="col">Built-in guard</th>
              </tr>
            </thead>
            <tbody>
              {TEMPLATES.map((t) => (
                <tr key={t.id}>
                  <td className="mono">{t.id}</td>
                  <td>{t.name}</td>
                  <td>{t.guard}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
