# Security Policy

## Client-side privacy model

The Safe IAM PowerShell Generator is a static site. Scripts are built in browser memory from the options you choose, and any optional CSV you load is read with `FileReader`. Nothing is uploaded, stored or logged.

- The Content Security Policy in `index.html` is `default-src 'self'; connect-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self';`, which blocks outbound connections.
- No `localStorage`, `sessionStorage`, `IndexedDB` or cookies are used.
- No analytics, external fonts or external scripts are loaded.
- Exports are created as in-memory Blob URLs. CSV exports prefix values that start with `=`, `+`, `-` or `@` with an apostrophe to reduce spreadsheet formula injection risk.

## Checking it yourself

1. Open the browser developer tools and the Network tab.
2. Choose templates or load the demo data.
3. Confirm no requests are made after the page has loaded, and that Application storage is empty.

## Reporting a security issue

Please use the contact form on [rhysj.wales](https://rhysj.wales/contact/) rather than a public issue if you find a problem.
