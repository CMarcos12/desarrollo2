import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const root = resolve(".");
const runner = resolve("scripts/preflight-pdfx-callas.mjs");
const profiles = ["pdfx-1a", "pdfx-3", "pdfx-4"];

function execute(positiveExitCode = 0, omitFixtures = false, negativeExitCode = 2, omitNegativeFixture = false, hang = false, timeoutMs = 180_000) {
  const temporary = mkdtempSync(join(tmpdir(), "pdfx-callas-test-"));
  const fixtures = join(temporary, "fixtures");
  if (!omitFixtures) {
    mkdirSync(fixtures);
    for (const profile of profiles) {
      writeFileSync(join(fixtures, profile + ".pdf"), "%PDF-test");
      if (profile !== omitNegativeFixture) writeFileSync(join(fixtures, profile + "-invalid.pdf"), "%PDF-invalid-test");
    }
  }
  const log = join(temporary, "calls.jsonl");
  const cli = join(temporary, "fake-pdftoolbox.mjs");
  writeFileSync(cli, `#!/usr/bin/env node
import { appendFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(process.env.CALLAS_TEST_LOG, JSON.stringify(args) + "\\n");
const isNegative = args[args.length - 1].endsWith("-invalid.pdf");
process.stdout.write("fixture finding: sample diagnostic result\\n");
process.stderr.write("fixture diagnostic: sample detail\\n");
if (process.env.CALLAS_TEST_HANG === "1") setInterval(() => {}, 1000);
else process.exitCode = Number(isNegative ? process.env.CALLAS_TEST_NEGATIVE_EXIT : process.env.CALLAS_TEST_EXIT);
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
    CALLAS_TEST_EXIT: String(positiveExitCode),
    CALLAS_TEST_NEGATIVE_EXIT: String(negativeExitCode),
    CALLAS_TEST_HANG: hang ? "1" : "0",
    PDFX_PREFLIGHT_TIMEOUT_MS: String(timeoutMs),
  };
  for (const name of ["PDFX_1A_PROFILE", "PDFX_3_PROFILE", "PDFX_4_PROFILE"]) writeFileSync(env[name], "fixture profile");
  const result = spawnSync(process.execPath, [runner], { cwd: root, env, encoding: "utf8" });
  const calls = existsSync(log)
    ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
    : [];
  return { temporary, result, calls, fixtures };
}

function assertReports(run) {
  for (const profile of profiles) {
    for (const suffix of ["", "-invalid"]) {
      const path = join(run.fixtures, "callas-report-" + profile + suffix + ".json");
      assert.ok(existsSync(path), "debe conservarse el informe de " + profile + suffix);
      const report = JSON.parse(readFileSync(path, "utf8"));
      assert.equal(report.engine, "callas pdfToolbox CLI");
      assert.equal(report.profile, profile);
      assert.equal(report.fixture, profile + suffix + ".pdf");
      assert.equal(report.expected, suffix ? "reject" : "accept");
      assert.equal(typeof report.exitCode, "number");
      assert.match(report.stdout, /fixture finding/);
      assert.match(report.stderr, /fixture diagnostic/);
    }
  }
}



test("callas rechaza límites de timeout inválidos antes de invocar el CLI", () => {
  const run = execute(0, false, 2, false, false, 0);
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /PDFX_PREFLIGHT_TIMEOUT_MS debe ser un entero/);
    assert.equal(run.calls.length, 0);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("callas termina el proceso externo cuando supera el timeout configurado", () => {
  const run = execute(0, false, 2, false, true, 1000);
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /No se pudo ejecutar callas/);
    assert.match(run.result.stderr, /ETIMEDOUT/);
    assert.equal(run.calls.length, 1);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("callas acepta positivos y rechaza negativos para los tres perfiles", () => {
  const run = execute(0, false, 2);
  try {
    assert.equal(run.result.status, 0, run.result.stderr);
    for (const profile of profiles) {
      assert.match(run.result.stdout, new RegExp("PASS callas valid fixture " + profile));
      assert.match(run.result.stdout, new RegExp("PASS callas rejected negative fixture " + profile));
    }
    assert.equal(run.calls.length, 6);
    assertReports(run);
    for (let i = 0; i < profiles.length; i++) {
      const positive = run.calls[i];
      const negative = run.calls[i + 3];
      for (const args of [positive, negative]) {
        assert.ok(args.includes("--analyze"), "callas debe ejecutarse sin fixups");
        assert.ok(args.includes("--uncompressimg"), "callas debe analizar los datos de imagen");
        assert.ok(!args.includes("--nohits"), "no se deben ocultar los hallazgos");
        assert.ok(!args.includes("--nosummary"), "no se debe ocultar el resumen");
        assert.equal(args.at(-2), join(run.temporary, profiles[i] + ".kfpx"));
      }
      assert.equal(positive.at(-1), join(run.fixtures, profiles[i] + ".pdf"));
      assert.equal(negative.at(-1), join(run.fixtures, profiles[i] + "-invalid.pdf"));
    }
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("callas acepta códigos informativos para los fixtures positivos", () => {
  const run = execute(1);
  try {
    assert.equal(run.result.status, 0, run.result.stderr);
    assert.match(run.result.stdout, /PASS callas valid fixture pdfx-1a \(return code 1\)/);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

for (const code of [2, 3, 100]) {
  test("callas falla de forma estricta en un fixture positivo (código " + code + ")", () => {
    const run = execute(code);
    try {
      assert.notEqual(run.result.status, 0);
      assert.match(run.result.stderr, /callas rechazó pdfx-1a.pdf/);
      assert.match(run.result.stderr, /fixture finding/);
      assert.match(run.result.stderr, /fixture diagnostic/);
      assert.equal(run.calls.length, 1, "debe detenerse en el primer perfil rechazado");
    } finally {
      rmSync(run.temporary, { recursive: true, force: true });
    }
  });
}

test("callas debe detectar al menos una advertencia o error en cada fixture negativo", () => {
  const run = execute(0, false, 0);
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /callas no rechazó el fixture negativo pdfx-1a-invalid.pdf/);
    assert.equal(run.calls.length, 4);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("callas informa cuando falta un fixture negativo", () => {
  const run = execute(0, false, 2, "pdfx-3");
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /Falta fixture PDF\/X generado: .*pdfx-3-invalid.pdf/);
    assert.equal(run.calls.length, 4);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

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
