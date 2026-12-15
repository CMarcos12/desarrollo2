import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const directory = resolve(".tmp/pdfx");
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
  if (!existsSync(path)) throw new Error(name + " no existe: " + path);
  return path;
}

const executable = process.env.PDFTOOLBOX_CLI;
if (!executable) {
  throw new Error("Falta PDFTOOLBOX_CLI. Instala y activa callas pdfToolbox CLI; este preflight independiente requiere licencia.");
}
const cli = resolve(executable);
if (!existsSync(cli)) throw new Error("No existe PDFTOOLBOX_CLI: " + cli);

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
    "--analyze", "--noprogress", "--nosummary", "--nohits", "--uncompressimg", "--timeout=180",
    kfpx, pdf,
  ], { encoding: "utf8", windowsHide: true });
  if (result.error) throw new Error("No se pudo ejecutar callas para " + profile + ": " + result.error.message);
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
  // callas return codes: 0=no hits, 1=info, 2=warning, 3=error.
  // In strict mode warnings are failures; only 0 and informational-only 1 pass.
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(
      "callas rechazó " + profile + " (código " + result.status + "). " +
      "Código 2 o superior indica advertencias/errores o fallo de ejecución.\n" + output,
    );
  }
  process.stdout.write("PASS callas " + profile + " (return code " + result.status + ")\n");
  if (output) process.stdout.write(output + "\n");
}
process.stdout.write("PASS: los tres fixtures PDF/X superaron los perfiles independientes callas configurados.\n");
