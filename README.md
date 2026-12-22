# Safe IAM PowerShell Script Generator (-WhatIf Edition)

A 100% client-side, zero-upload browser demo that writes PowerShell scripts for routine identity and access management tasks in Active Directory or Entra ID (Microsoft Graph PowerShell). Every script runs as a dry run by default and only makes changes when run with `-Execute`.

This is a practical demo of safer scripting practice for movers, leavers, group reports and group clean-up, using fictional **Taff Valley Services** sample data. The tool never runs PowerShell itself: it only writes the script text in this browser tab.

Live demo: [https://rhysj.wales/tools/safe-powershell-generator/](https://rhysj.wales/tools/safe-powershell-generator/)

## Privacy & Security Guarantees

- **100% local execution:** the script is built in browser memory from the options you choose.
- **Zero network requests:** no backend, telemetry, analytics, CDN fonts or CDN scripts. Fonts fall back to clean system fonts.
- **Strict Content Security Policy (CSP):** `index.html` enforces `default-src 'self'; connect-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self';`.
- **No browser persistence:** nothing is written to `localStorage`, `sessionStorage`, `IndexedDB` or cookies. Refreshing the page clears everything.
- **Downloads use Blob URLs only**, created in memory.
- **Offline Check pill** in the header reflects `navigator.onLine`.
- **Theme follows your system** light or dark setting. There is no per-app theme toggle.

## Features

- Six templates, each for Active Directory or Entra ID.
- Editable input CSV name and column names. Only simple column names (letters, digits and underscores) are written into the script, so a crafted column name cannot inject code.
- Safety options: transcript log, rollback snapshot with a matching rollback script, and a confirmation prompt before each change when executing. Dry run is always the default.
- Protected accounts list for the leaver disable template.
- Optional input CSV: drop a file to use its name and check its columns. It stays in the browser and is never copied into the script.
- **Load Taff Valley Services demo data** button, which loads the mover clean-up demo (12 rows) and shows the script straight away.
- Plain-English explanation of each block, and a safety checklist.
- Copy script, Download .ps1, Download rollback .ps1 and Download sample input CSV.

## Templates

| ID | Template | Built-in guard |
|---|---|---|
| PSG-01 | Mover clean-up: remove old department groups, add new ones | Snapshot of current groups before changes |
| PSG-02 | Leaver or stale-account disable | Skips accounts on a protected-accounts list |
| PSG-03 | Bulk group membership report | Read-only, exports CSV |
| PSG-04 | Group decommission: list members, then remove the group | Exports members first; never deletes without -Execute |
| PSG-05 | Bulk access grant from a request CSV | Checks the group exists before adding |
| PSG-06 | AD or Entra user and group export for audit | Read-only |

## Safety rules built into every script

- `[CmdletBinding(SupportsShouldProcess = $true)]` with `[switch]$Execute`, and `$WhatIfPreference = -not $Execute`, so running the script without `-Execute` only shows what would change.
- Transcript logging to a timestamped file in `iam-script-logs` (optional).
- A before-state snapshot exported to CSV, plus a separate rollback script that is also a dry run by default, for PSG-01, PSG-02, PSG-04 and PSG-05 (optional).
- Input CSV checks: the file must exist and contain the expected columns.
- Values placed in the script are written as single-quoted PowerShell literals with quotes doubled, so they cannot expand variables or become commands. Filter values read from the CSV are escaped at run time.
- No stored credentials: Active Directory uses your current Windows sign-in, and Entra ID uses `Connect-MgGraph` with the least scopes the task needs.

## Samples

The sample input CSVs and generated scripts for every template and platform are committed under [`samples/`](./samples):

- `samples/input/*-ad.csv` and `samples/input/*-entra.csv`: fictional Taff Valley Services input files. Entra samples use `@taffvalley.example` addresses.
- `samples/output/*.ps1`: the generated script for each template and platform.
- `samples/output/*-rollback.ps1`: the matching rollback script where one applies.

All 20 committed scripts parse cleanly with the PowerShell 7 parser.

## Files

- `index.html`: CSP and page shell.
- `src/App.tsx`: form, script view, explanations and downloads.
- `src/shell/`: shared zero-upload tool shell, copied verbatim from `iam-three-way-access-reconciler`.
- `src/templates/catalogue.ts`: the six templates and their sample data.
- `src/generator.ts`: script, rollback, explanation and checklist builders.
- `src/generator.test.ts`: Vitest tests for every template and platform.
- `scripts/build-samples.mjs`: regenerates the samples (`npm run samples`).

## Local Development

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

### Testing & Production Build

```bash
# Run the Vitest unit test suite
npm test

# Type-check with TypeScript (strict mode) and build the production bundle
npm run build

# Preview the built static site locally
npm run preview

# Regenerate the sample inputs and outputs
npm run samples
```

## Deployment

The live demo is published at [https://rhysj.wales/tools/safe-powershell-generator/](https://rhysj.wales/tools/safe-powershell-generator/). `vite.config.ts` uses a relative base path (`base: './'`), so the built `dist/` bundle works when dropped under that path.

## Before running a generated script

Review the script, run it without `-Execute` first in a test environment, and check the dry run output and transcript before adding `-Execute`.

## Ideas for later

- Add a template for bulk attribute updates with a before-state snapshot.
- Add PowerShell 5.1 compatibility notes next to each template.
