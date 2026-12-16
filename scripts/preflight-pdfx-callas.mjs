import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const directory = resolve(process.env.PDFX_FIXTURE_DIRECTORY || ".tmp/pdfx");
const timeoutMs = Number(process.env.PDFX_PREFLIGHT_TIMEOUT_MS ?? 180_000);
if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 600_000) {
  throw new Error("PDFX_PREFLIGHT_TIMEOUT_MS debe ser un entero entre 1 y 600000 milisegundos.");
}
const profiles = [
  ["pdfx-1a", "PDFX_1A_PROFILE"],
  ["pdfx-3", "PDFX_3_PROFILE"],
  ["pdfx-4", "PDFX_4_PROFILE"],
];

function requiredPath(name, label) {
  const value = process.env[name];
  if (!value) {
    throw new Error("Falta " + name + ": configura la ruta al perfil KFPX de callas para " + label + ".");
  }
  const path = resolve(value);
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error(name + " no es un archivo existente: " + path);
  return path;
}

const executable = process.env.PDFTOOLBOX_CLI;
if (!executable) {
  throw new Error("Falta PDFTOOLBOX_CLI. Instala y activa callas pdfToolbox CLI; este preflight independiente requiere licencia.");
}
const cli = resolve(executable);
if (!existsSync(cli) || !statSync(cli).isFile()) throw new Error("PDFTOOLBOX_CLI no es un archivo existente: " + cli);

if (!existsSync(directory) || !statSync(directory).isDirectory()) {
  throw new Error("No existe el directorio de fixtures PDF/X o no es un directorio: " + directory);
}
const fixtures = new Set(readdirSync(directory));

function runCallas(profile, kfpx, invalid = false) {
  const suffix = invalid ? "-invalid" : "";
  const fileName = profile + suffix + ".pdf";
  const pdf = resolve(directory, fileName);
  if (!fixtures.has(fileName) || !existsSync(pdf) || !statSync(pdf).isFile()) {
    throw new Error("Falta fixture PDF/X generado: " + pdf);
  }
  // --analyze disables all fixups: callas must never rewrite the fixtures.
  const result = spawnSync(cli, [
    "--analyze", "--noprogress", "--uncompressimg", "--timeout=180",
    kfpx, pdf,
  ], { encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: timeoutMs });
  if (result.error) throw new Error("No se pudo ejecutar callas para " + fileName + ": " + result.error.message);
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
  // Keep machine-readable evidence for every fixture, including failures.
  // CI uploads these reports so independent findings remain reviewable after the run.
  const reportPath = resolve(directory, "callas-report-" + profile + suffix + ".json");
  writeFileSync(reportPath, JSON.stringify({
    engine: "callas pdfToolbox CLI",
    profile,
    fixture: fileName,
    profileFile: kfpx,
    exitCode: result.status,
    signal: result.signal || null,
    expected: invalid ? "reject" : "accept",
    stdout: result.stdout || "",
    stderr: result.stderr || "",
  }, null, 2) + "\n", "utf8");

  // callas return codes: 0=no hits, 1=info, 2=warning, 3=error.
  if (!invalid) {
    if (result.status !== 0 && result.status !== 1) {
      throw new Error(
        "callas rechazó " + fileName + " (código " + result.status + "). " +
        "Solo se aceptan 0 (sin hallazgos) y 1 (solo informativos); 2 o 3 indican advertencias/errores y los demás códigos un fallo de ejecución.\n" +
        (output ? "Hallazgos y diagnóstico de callas:\n" + output : "callas no devolvió detalles de hallazgos."),
      );
    }
    process.stdout.write("PASS callas valid fixture " + profile + " (return code " + result.status + ")\n");
  } else {
    if (result.status !== 2 && result.status !== 3) {
      throw new Error(
        "callas no rechazó el fixture negativo " + fileName + " (código " + result.status + "). " +
        "Se esperaba 2 (warning) o 3 (error).\n" +
        (output ? "Diagnóstico de callas:\n" + output : "callas no devolvió detalles de hallazgos."),
      );
    }
    process.stdout.write("PASS callas rejected negative fixture " + profile + " (return code " + result.status + ")\n");
  }
  if (output) process.stdout.write(output + "\n");
}

const configuredProfiles = profiles.map(([profile, variable]) => [profile, requiredPath(variable, profile)]);
for (const [profile, kfpx] of configuredProfiles) runCallas(profile, kfpx, false);
for (const [profile, kfpx] of configuredProfiles) runCallas(profile, kfpx, true);

process.stdout.write("PASS: callas accepted all valid PDF/X fixtures and rejected all negative fixtures.\n");
