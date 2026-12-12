# Automated CI checks

The GitHub Actions workflow `.github/workflows/mi-conversor-pdf-ci.yml` currently checks:

1. ESM and CommonJS TypeScript builds.
2. ZIP reader regression tests, including malformed and oversized archive cases.
3. PDF generation from TXT, CSV, JSON, and one DOCX smoke fixture.
4. PDF generation from every DOCX file bundled in `pruebas/`.\n5. ICC regression tests: grayscale-to-RGB and RGB-to-grayscale transforms, pixel buffers, malformed profile lengths, tag tables, offsets, truncated TRCs/LUTs, mft2 XYZ PCS, mBA transforms, and 1D/2D CLUT interpolation.\n6. PDF/X regression tests: reject missing CMYK output profiles and reject RGB profiles supplied as CMYK.\n\nLatest full run: 17 tests passed, 0 failed; TypeScript ESM/CommonJS builds and all conversion smoke tests succeeded.

These checks establish that the build and the listed conversion paths execute in the CI environment. They do not establish visual fidelity against Microsoft Word or official PDF/A/PDF/X conformance.
