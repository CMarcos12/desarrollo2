import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

const directory = resolve(process.env.PDFX_FIXTURE_DIRECTORY || ".tmp/pdfx");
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
const fixtures = readdirSync(directory).filter((name) => name.endsWith(".pdf"));
for (const [profile, variable] of profiles) {
  const pdf = resolve(directory, profile + ".pdf");
  if (!fixtures.includes(profile + ".pdf") || !existsSync(pdf)) {
    throw new Error("Falta fixture PDF/X generado: " + pdf);
  }
  const kfpx = requiredPath(variable, profile);
  // --analyze disables all fixups: this is validation-only and must never
  // rewrite the generated fixture while collecting compliance findings.
  const result = spawnSync(cli, [
    "--analyze", "--noprogress", "--uncompressimg", "--timeout=180",
    kfpx, pdf,
  ], { encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (result.error) throw new Error("No se pudo ejecutar callas para " + profile + ": " + result.error.message);
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
  // callas return codes: 0=no hits, 1=info, 2=warning, 3=error.
  // In strict mode warnings are failures; only 0 and informational-only 1 pass.
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(
      "callas rechazó " + profile + " (código " + result.status + "). " +
      "Solo se aceptan 0 (sin hallazgos) y 1 (solo informativos); 2 o 3 indican advertencias/errores y los demás códigos un fallo de ejecución.\n" +
      (output ? "Hallazgos y diagnóstico de callas:\n" + output : "callas no devolvió detalles de hallazgos."),
    );
  }
  process.stdout.write("PASS callas " + profile + " (return code " + result.status + ")\n");
  if (output) process.stdout.write(output + "\n");
}
process.stdout.write("PASS: los tres fixtures PDF/X superaron los perfiles independientes callas configurados.\n");
