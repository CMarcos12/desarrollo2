import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const root = resolve(".");
const runner = resolve("scripts/preflight-pdfx-callas.mjs");
const profiles = ["pdfx-1a", "pdfx-3", "pdfx-4"];

function execute(fakeExitCode = 0, omitFixtures = false) {
  const temporary = mkdtempSync(join(tmpdir(), "pdfx-callas-test-"));
  const fixtures = join(temporary, "fixtures");
  if (!omitFixtures) {
    mkdirSync(fixtures);
    for (const profile of profiles) writeFileSync(join(fixtures, profile + ".pdf"), "%PDF-test");
  }
  const log = join(temporary, "calls.jsonl");
  const cli = join(temporary, "fake-pdftoolbox.mjs");
  writeFileSync(cli, `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
appendFileSync(process.env.CALLAS_TEST_LOG, JSON.stringify(process.argv.slice(2)) + "\\n");
process.stdout.write("fixture finding: sample informational result\\n");
process.stderr.write("fixture diagnostic: sample detail\\n");
process.exitCode = Number(process.env.CALLAS_TEST_EXIT || 0);
`);
  chmodSync(cli, 0o755);
  const env = {
    ...process.env,
    PDFX_FIXTURE_DIRECTORY: fixtures,
    PDFTOOLBOX_CLI: cli,
    PDFX_1A_PROFILE: join(temporary, "pdfx-1a.kfpx"),
    PDFX_3_PROFILE: join(temporary, "pdfx-3.kfpx"),
    PDFX_4_PROFILE: join(temporary, "pdfx-4.kfpx"),
    CALLAS_TEST_LOG: log,
    CALLAS_TEST_EXIT: String(fakeExitCode),
  };
  for (const name of ["PDFX_1A_PROFILE", "PDFX_3_PROFILE", "PDFX_4_PROFILE"]) writeFileSync(env[name], "fixture profile");
  const result = spawnSync(process.execPath, [runner], { cwd: root, env, encoding: "utf8" });
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];
  return { temporary, result, calls, fixtures };
}

test("callas preflight analiza los tres perfiles sin ocultar los hallazgos", () => {
  const run = execute(0);
  try {
    assert.equal(run.result.status, 0, run.result.stderr);
    assert.match(run.result.stdout, /PASS callas pdfx-1a/);
    assert.match(run.result.stdout, /PASS callas pdfx-3/);
    assert.match(run.result.stdout, /PASS callas pdfx-4/);
    assert.equal(run.calls.length, 3);
    for (let i = 0; i < profiles.length; i++) {
      const args = run.calls[i];
      assert.ok(args.includes("--analyze"), "callas debe ejecutarse sin fixups");
      assert.ok(args.includes("--uncompressimg"), "callas debe analizar los datos de imagen");
      assert.ok(!args.includes("--nohits"), "no se deben ocultar los hallazgos");
      assert.ok(!args.includes("--nosummary"), "no se debe ocultar el resumen");
      assert.equal(args.at(-2), join(run.temporary, profiles[i] + ".kfpx"));
      assert.equal(args.at(-1), join(run.fixtures, profiles[i] + ".pdf"));
    }
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

for (const code of [2, 3, 100]) {
  test("callas falla de forma estricta y conserva el diagnóstico (código " + code + ")", () => {
    const run = execute(code);
    try {
      assert.notEqual(run.result.status, 0);
      assert.match(run.result.stderr, /callas rechazó pdfx-1a/);
      assert.match(run.result.stderr, /fixture finding/);
      assert.match(run.result.stderr, /fixture diagnostic/);
      assert.equal(run.calls.length, 1, "debe detenerse en el primer perfil rechazado");
    } finally {
      rmSync(run.temporary, { recursive: true, force: true });
    }
  });
}

test("callas informa claramente cuando no existe el directorio de fixtures", () => {
  const run = execute(0, true);
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /No existe el directorio de fixtures PDF\/X/);
    assert.equal(run.calls.length, 0, "no debe invocar callas sin fixtures");
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});
