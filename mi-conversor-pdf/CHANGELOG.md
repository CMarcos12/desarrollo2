# Changelog

All notable changes in the audit branch are documented here.

## Unreleased — initial technical audit

- Added CI on GitHub Actions for TypeScript compilation and conversion smoke tests.
- Added dual ESM and CommonJS build outputs and conditional package exports.
- Added automated tests for the public ESM and CommonJS entry points.
- Hardened the DOCX ZIP reader with archive structure validation, duplicate-entry rejection, supported-method checks, and decompressed-size limits.
- Added ZIP regression tests for stored/deflate entries, malformed archives, false size declarations, oversized entries, duplicates, inconsistent local headers, and unsupported compression methods.
- Documented that the library requires Node.js core modules and is not directly browser-compatible.
- Documented outstanding PDF/A, PDF/X, layout, and real-Word-document validation work.

This audit does not claim official PDF/A or PDF/X conformance.
