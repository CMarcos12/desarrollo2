# Automated CI checks

The GitHub Actions workflow `.github/workflows/mi-conversor-pdf-ci.yml` checks:

1. TypeScript builds for ESM and CommonJS.
2. `npm pack` includes ESM output, CommonJS output, declarations, and README; the generated `.tgz` is uploaded as the `mi-conversor-pdf-package` artifact.
3. ZIP reader regression tests for stored/deflate entries, malformed archives, size limits, duplicate entries, inconsistent headers, unsupported methods, and CRC32 integrity.
4. ICC profile tests for grayscale/RGB and CMYK transforms, malformed profiles, tone curves, mft2, mBA, and 1D/2D CLUTs.
5. PDF/X output-intent tests for PDF/X-1a, PDF/X-3 and PDF/X-4, including rejection of missing or non-CMYK output profiles; all three generated samples pass qpdf structural checks.
6. Real bundled PNG, BMP, GIF, baseline/progressive/grayscale/RGB/CMYK JPEG, and ICC image fixtures.
7. TXT, CSV, JSON, and every bundled DOCX conversion; generated PDFs are checked with qpdf.
8. PDF/A generation and veraPDF validation.
9. Multilingual text extraction with Poppler across eleven writing systems.
10. Table pagination regression: oversized rows split across pages, headers repeat, and blank rows move when they do not fit.
11. DOCX section header/footer regression: each section selects its own default header and footer, and omitted references inherit from the preceding section.
12. DOCX first-page/even-page header and footer references: `w:titlePg`, `w:evenAndOddHeaders`, and all six default/first/even header/footer relationships are parsed and tested for loading.
13. DOCX package relationship paths: parent-relative media paths and percent-encoded names resolve to ZIP entries; attempts to traverse above the package root are rejected.

Latest verified suite: **44 tests passed, 0 failed** (GitHub Actions run `48980834801`). The suite includes first-page/even-page DOCX header/footer relationship parsing and selection metadata, per-section default header/footer selection and inheritance, and safe relative/encoded resource resolution. This includes section-orientation inheritance, invalid multi-column layout, per-section DOCX header/footer selection and inheritance, and safe resolution of relative/encoded DOCX resource paths. ESM/CommonJS builds, package contents, image fixtures, and all bundled DOCX conversion smoke tests succeeded.

veraPDF returned `isCompliant=true` for all eleven PDF/A fixtures: text in PDF/A-1b, 2b, and 3b; all seven bundled DOCX fixtures converted to PDF/A-2b; and the multilingual JSON fixture converted to PDF/A-2b. Reports are uploaded as the `verapdf-diagnostic-reports` workflow artifact.

Poppler successfully extracted test strings in Latin, Chinese, Japanese, Devanagari, Bengali, Thai, Tamil, Korean, Hebrew, and Greek. qpdf structural checks passed for generated PDF files.

These results establish conformance for the tested files only. They do not certify every possible input. PDF/X still requires an external preflight validator, and visual fidelity against Microsoft Word remains to be audited. The DOCX header/footer regression verifies relationship parsing, inheritance and variant content loading, not pixel-level layout fidelity or all page-parity/restart-numbering cases.
