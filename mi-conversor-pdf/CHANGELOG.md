# Changelog

All notable changes to MiConversorPDF are documented here.

## Unreleased

### API and distribution
- Added conditional package exports for native ESM and CommonJS consumers.
- Added a separate CommonJS compilation target with .cjs runtime files and .d.cts declarations, avoiding Node.js interpretation ambiguity in packages whose default type is ESM.
- Added an interoperability smoke test that loads the package through its own conditional exports and checks representative PDF, DOCX, and ICC exports in both module systems.
- The ESM build remains the canonical TypeScript output in dist/; the CommonJS build is emitted under dist/cjs/.
