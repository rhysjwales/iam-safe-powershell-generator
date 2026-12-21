// Regenerates samples/input and samples/output from the template catalogue.
// Usage: npm run samples
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { generateScript, demoConfig } = await server.ssrLoadModule('/src/generator.ts');
  const { TEMPLATES, defaultColumns, DEMO_PROTECTED_ACCOUNTS } = await server.ssrLoadModule('/src/templates/catalogue.ts');
  const inp = join(root, 'samples/input');
  const out = join(root, 'samples/output');
  rmSync(inp, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(inp, { recursive: true });
  mkdirSync(out, { recursive: true });
  const bom = '\uFEFF';
  for (const t of TEMPLATES) {
    for (const platform of ['ad', 'entra']) {
      const r = generateScript({
        task: t.id,
        platform,
        inputCsv: t.defaultCsv,
        columns: defaultColumns(t.id, platform),
        safety: { ...demoConfig().safety },
        protectedAccounts: [...DEMO_PROTECTED_ACCOUNTS],
      });
      if (r.sampleCsv) writeFileSync(join(inp, r.sampleCsvName.replace(/\.csv$/, `-${platform}.csv`)), bom + r.sampleCsv);
      writeFileSync(join(out, r.fileName), bom + r.script);
      if (r.rollbackScript) writeFileSync(join(out, r.fileName.replace(/\.ps1$/, '-rollback.ps1')), bom + r.rollbackScript);
    }
  }
  console.log('Samples written');
} finally {
  await server.close();
}
