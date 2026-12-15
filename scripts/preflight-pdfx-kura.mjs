import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const directory = resolve(process.env.PDFX_FIXTURE_DIRECTORY || ".tmp/pdfx");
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
for (const [profile, level] of profiles) {
  const pdf = resolve(directory, profile + ".pdf");
  if (!available.has(profile + ".pdf") || !existsSync(pdf) || !statSync(pdf).isFile()) {
    fail("falta el fixture requerido para " + profile + ": " + pdf);
  }

  const result = spawnSync(executable, ["--check", "--level", level, pdf], {
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) {
    fail("no se pudo ejecutar " + executable + " para " + profile + ": " + result.error.message);
  }

  const stdout = result.stdout || "";
  const stderr = result.stderr || "";
  const reportPath = resolve(directory, "kura-" + profile + ".json");
  writeFileSync(reportPath, stdout, "utf8");
  if (stderr) writeFileSync(resolve(directory, "kura-" + profile + ".stderr.txt"), stderr, "utf8");

  if (result.status !== 0) {
    fail(
      profile + " fue rechazado por Kura (código " + result.status + ").\n" +
      (stdout.trim() ? "Informe:\n" + stdout.trim() + "\n" : "") +
      (stderr.trim() ? "Diagnóstico:\n" + stderr.trim() : "Kura no devolvió diagnóstico por stderr."),
    );
  }

  let report;
  try {
    report = JSON.parse(stdout);
  } catch (error) {
    fail(
      "Kura no devolvió JSON válido para " + profile + "; el resultado sin procesar se conservó en " +
      reportPath + ". " + error.message,
    );
  }
  if (!report || report.compliant !== true || report.findings !== 0) {
    fail(
      "Kura no confirmó " + profile + ": compliant=" + String(report?.compliant) +
      ", findings=" + String(report?.findings) + ". Informe: " + reportPath + "\n" +
      JSON.stringify(report, null, 2),
    );
  }

  process.stdout.write(
    "PASS Kura cross-check " + profile + ": " +
    String(report.engine || "engine no identificado") + ", findings=0; informe " + reportPath + "\n",
  );
}
process.stdout.write("PASS: Kura no encontró hallazgos en los tres fixtures PDF/X. Este contraste no constituye certificación normativa independiente.\n");
