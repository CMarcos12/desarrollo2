import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const directory = resolve(process.env.PDFX_FIXTURE_DIRECTORY || ".tmp/pdfx");
const timeoutMs = Number(process.env.PDFX_PREFLIGHT_TIMEOUT_MS ?? 180_000);
if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 600_000) {
  fail("PDFX_PREFLIGHT_TIMEOUT_MS debe ser un entero entre 1 y 600000 milisegundos.");
}
const executable = process.env.KURA_CLI || "kura";
const profiles = [
  ["pdfx-1a", "x1a"],
  ["pdfx-3", "x3"],
  ["pdfx-4", "x4"],
];

function fail(message) {
  throw new Error("PDF/X Kura cross-check: " + message);
}

if (!existsSync(directory) || !statSync(directory).isDirectory()) {
  fail("no existe el directorio de fixtures PDF/X: " + directory);
}

const available = new Set(readdirSync(directory));

function checkFixture(profile, level, invalid = false) {
  const suffix = invalid ? "-invalid" : "";
  const fileName = profile + suffix + ".pdf";
  const pdf = resolve(directory, fileName);
  if (!available.has(fileName) || !existsSync(pdf) || !statSync(pdf).isFile()) {
    fail("falta el fixture requerido para " + fileName + ": " + pdf);
  }

  const result = spawnSync(executable, ["--check", "--level", level, pdf], {
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    timeout: timeoutMs,
  });
  if (result.error) {
    fail("no se pudo ejecutar " + executable + " para " + fileName + ": " + result.error.message);
  }

  const stdout = result.stdout || "";
  const stderr = result.stderr || "";
  const reportPath = resolve(directory, "kura-" + profile + suffix + ".json");
  const stderrPath = resolve(directory, "kura-" + profile + suffix + ".stderr.txt");
  writeFileSync(reportPath, stdout, "utf8");
  if (stderr) writeFileSync(stderrPath, stderr, "utf8");
  else if (existsSync(stderrPath)) unlinkSync(stderrPath);

  let report;
  try {
    report = JSON.parse(stdout);
  } catch (error) {
    fail(
      "Kura no devolvió JSON válido para " + fileName + "; la salida original se conservó en " +
      reportPath + ". " + error.message,
    );
  }

  if (!invalid) {
    if (result.status !== 0) {
      fail(
        fileName + " fue rechazado por Kura (código " + result.status + ").\n" +
        (stdout.trim() ? "Informe:\n" + stdout.trim() + "\n" : "") +
        (stderr.trim() ? "Diagnóstico:\n" + stderr.trim() : "Kura no devolvió diagnóstico por stderr."),
      );
    }
    if (!report || report.compliant !== true || report.findings !== 0) {
      fail(
        "Kura no confirmó " + fileName + ": compliant=" + String(report?.compliant) +
        ", findings=" + String(report?.findings) + ". Informe: " + reportPath + "\n" +
        JSON.stringify(report, null, 2),
      );
    }
    process.stdout.write(
      "PASS Kura valid fixture " + profile + ": " +
      String(report.engine || "engine no identificado") + ", findings=0; informe " + reportPath + "\n",
    );
    return;
  }

  if (result.status === 0 || !report || report.compliant !== false ||
      !Number.isInteger(report.findings) || report.findings < 1) {
    fail(
      "Kura no rechazó correctamente el fixture negativo " + fileName +
      ": exit=" + String(result.status) + ", compliant=" + String(report?.compliant) +
      ", findings=" + String(report?.findings) + ". Informe: " + reportPath + "\n" +
      JSON.stringify(report, null, 2),
    );
  }
  process.stdout.write(
    "PASS Kura rejected negative fixture " + profile + ": " +
    String(report.engine || "engine no identificado") + ", findings=" + report.findings +
    "; informe " + reportPath + "\n",
  );
}

for (const [profile, level] of profiles) checkFixture(profile, level, false);
for (const [profile, level] of profiles) checkFixture(profile, level, true);

process.stdout.write(
  "PASS: Kura accepted all valid PDF/X fixtures and rejected all negative fixtures. " +
  "This cross-check is not independent normative certification.\n",
);
