# Automated CI checks

The GitHub Actions workflow `.github/workflows/mi-conversor-pdf-ci.yml` currently checks:

1. ESM and CommonJS TypeScript builds.
2. ZIP reader regression tests, including malformed and oversized archive cases and CRC32 content integrity.
3. PDF generation from TXT, CSV, JSON, and one DOCX smoke fixture.
4. PDF generation from every DOCX file bundled in `pruebas/`.
5. ICC regression tests: grayscale-to-RGB and RGB-to-grayscale transforms, pixel buffers, malformed profile lengths, tag tables, offsets, truncated TRCs/LUTs, mft2 XYZ PCS, mBA transforms, and 1D/2D CLUT interpolation.
6. PDF/X regression tests: reject missing CMYK output profiles and reject RGB profiles supplied as CMYK.
7. Image decoder regression tests using the actual bundled PNG, BMP, GIF, baseline/progressive/grayscale/RGB/CMYK JPEG, and ICC fixtures.

Latest full run before CRC32 coverage: 33 tests passed, 0 failed; TypeScript ESM/CommonJS builds, all image fixtures, and all bundled DOCX conversion smoke tests succeeded.

veraPDF reports (`isCompliant=true` for every file): PDF/A-1b text, PDF/A-2b text, PDF/A-3b text, DOCX→PDF/A-2b, and multilingual JSON→PDF/A-2b. The reports are uploaded as the `verapdf-diagnostic-reports` workflow artifact.

The five listed PDF/A samples have `isCompliant=true` in veraPDF. This is evidence for those specific files, not certification of every possible document. PDF/X still requires an external preflight validator, and visual fidelity against Microsoft Word remains to be audited.
