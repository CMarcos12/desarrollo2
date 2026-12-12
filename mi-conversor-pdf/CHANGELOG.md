# Changelog

All notable changes in the audit branch are documented here.

## Unreleased — initial technical audit

- Added CI on GitHub Actions for TypeScript compilation and conversion smoke tests.
- Added dual ESM and CommonJS build outputs and conditional package exports.
- Added automated tests for the public ESM and CommonJS entry points.
- Hardened the DOCX ZIP reader with archive structure validation, duplicate-entry rejection, supported-method checks, and decompressed-size limits.\n- Hardened ICC profile parsing with declared-size, tag-table, tag-offset, tag-size, and tone-curve bounds checks; duplicate ICC tags and singular RGB matrices are rejected.\n- Added direct grayscale ICC conversion in both directions (gray ↔ RGB), including byte-buffer conversion.\n- Added 1D and 2D CLUT interpolation, bounded LUT table reads, mft2 XYZ PCS decoding, and corrected mBA curve/CLUT channel handling.\n- PDF/X creation now requires a parseable CMYK ICC output profile; a condition identifier alone is no longer accepted as a substitute.
- Added ZIP regression tests for stored/deflate entries, malformed archives, false size declarations, oversized entries, duplicates, inconsistent local headers, and unsupported compression methods.
- Documented that the library requires Node.js core modules and is not directly browser-compatible.
- Documented outstanding PDF/A, PDF/X, layout, and real-Word-document validation work.

This audit does not claim official PDF/A or PDF/X conformance.
