import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const root = resolve(".");
const runner = resolve("scripts/preflight-pdfx-kura.mjs");
const profiles = [["pdfx-1a", "x1a"], ["pdfx-3", "x3"], ["pdfx-4", "x4"]];

function execute({
  report = { compliant: true, findings: 0, engine: "Kura test double" },
  exitCode = 0,
  negativeReport = { compliant: false, findings: 1, engine: "Kura test double" },
  negativeExitCode = 1,
  omitFixture = null,
  omitNegativeFixture = null,
  hang = false,
  timeoutMs = 180_000,
} = {}) {
  const temporary = mkdtempSync(join(tmpdir(), "pdfx-kura-test-"));
  const fixtures = join(temporary, "fixtures");
  mkdirSync(fixtures);
  for (const [profile] of profiles) {
    if (profile !== omitFixture) writeFileSync(join(fixtures, profile + ".pdf"), "%PDF-test");
    if (profile !== omitNegativeFixture) writeFileSync(join(fixtures, profile + "-invalid.pdf"), "%PDF-invalid-test");
  }
  const log = join(temporary, "calls.jsonl");
  const cli = join(temporary, "fake-kura.cjs");
  writeFileSync(cli, `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync(process.env.KURA_TEST_LOG, JSON.stringify(args) + "\\n");
const isNegative = args[args.length - 1].endsWith("-invalid.pdf");
process.stdout.write(isNegative ? process.env.KURA_TEST_NEGATIVE_STDOUT : process.env.KURA_TEST_STDOUT);
process.stderr.write("fake Kura diagnostic");
if (process.env.KURA_TEST_HANG === "1") setInterval(() => {}, 1000);
else process.exitCode = Number(isNegative ? process.env.KURA_TEST_NEGATIVE_EXIT : process.env.KURA_TEST_EXIT);
`);
  chmodSync(cli, 0o755);
  const env = {
    ...process.env,
    PDFX_FIXTURE_DIRECTORY: fixtures,
    KURA_CLI: cli,
    KURA_TEST_LOG: log,
    KURA_TEST_EXIT: String(exitCode),
    KURA_TEST_STDOUT: typeof report === "string" ? report : JSON.stringify(report),
    KURA_TEST_NEGATIVE_EXIT: String(negativeExitCode),
    KURA_TEST_NEGATIVE_STDOUT: typeof negativeReport === "string" ? negativeReport : JSON.stringify(negativeReport),
    KURA_TEST_HANG: hang ? "1" : "0",
    PDFX_PREFLIGHT_TIMEOUT_MS: String(timeoutMs),
  };
  const result = spawnSync(process.execPath, [runner], { cwd: root, env, encoding: "utf8" });
  const calls = existsSync(log)
    ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
    : [];
  return { temporary, fixtures, result, calls };
}



test("Kura rechaza límites de timeout inválidos antes de invocar el CLI", () => {
  const run = execute({ timeoutMs: 600001 });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /PDFX_PREFLIGHT_TIMEOUT_MS debe ser un entero/);
    assert.equal(run.calls.length, 0);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura termina el proceso externo cuando supera el timeout configurado", () => {
  // Allow Node.js startup and the first log write before forcing the child timeout.
  const run = execute({ hang: true, timeoutMs: 1000 });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /no se pudo ejecutar/);
    assert.match(run.result.stderr, /ETIMEDOUT/);
    assert.equal(run.calls.length, 1);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura acepta los tres fixtures válidos y rechaza los tres negativos", () => {
  const run = execute();
  try {
    assert.equal(run.result.status, 0, run.result.stderr);
    for (const [profile, level] of profiles) {
      assert.match(run.result.stdout, new RegExp("PASS Kura valid fixture " + profile));
      assert.match(run.result.stdout, new RegExp("PASS Kura rejected negative fixture " + profile));
      const valid = JSON.parse(readFileSync(join(run.fixtures, "kura-" + profile + ".json"), "utf8"));
      const invalid = JSON.parse(readFileSync(join(run.fixtures, "kura-" + profile + "-invalid.json"), "utf8"));
      assert.equal(valid.compliant, true);
      assert.equal(valid.findings, 0);
      assert.equal(invalid.compliant, false);
      assert.ok(invalid.findings > 0);
      assert.equal(readFileSync(join(run.fixtures, "kura-" + profile + ".stderr.txt"), "utf8"), "fake Kura diagnostic");
      assert.equal(readFileSync(join(run.fixtures, "kura-" + profile + "-invalid.stderr.txt"), "utf8"), "fake Kura diagnostic");
    }
    assert.match(run.result.stdout, /not independent normative certification/);
    assert.equal(run.calls.length, 6);
    for (let i = 0; i < profiles.length; i++) {
      const [profile, level] = profiles[i];
      assert.deepEqual(run.calls[i], ["--check", "--level", level, join(run.fixtures, profile + ".pdf")]);
      assert.deepEqual(run.calls[i + 3], ["--check", "--level", level, join(run.fixtures, profile + "-invalid.pdf")]);
    }
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura rechaza un fixture positivo que declara incumplimientos", () => {
  const run = execute({ report: { compliant: false, findings: 2, engine: "Kura test double" } });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /Kura no confirmó pdfx-1a.pdf/);
    assert.match(run.result.stderr, /findings=2/);
    assert.equal(run.calls.length, 1);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura conserva el informe cuando el CLI devuelve un código de error en fixture positivo", () => {
  const run = execute({ exitCode: 2 });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /pdfx-1a.pdf fue rechazado por Kura/);
    assert.match(run.result.stderr, /código 2/);
    assert.equal(run.calls.length, 1);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura rechaza respuestas positivas que no son JSON y conserva la salida original", () => {
  const raw = "Kura could not parse document";
  const run = execute({ report: raw });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /no devolvió JSON válido/);
    assert.equal(readFileSync(join(run.fixtures, "kura-pdfx-1a.json"), "utf8"), raw);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura informa del fixture positivo ausente antes de invocar el CLI", () => {
  const run = execute({ omitFixture: "pdfx-3" });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /falta el fixture requerido para pdfx-3.pdf/);
    assert.equal(run.calls.length, 1);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura informa del fixture negativo ausente después de comprobar los positivos", () => {
  const run = execute({ omitNegativeFixture: "pdfx-3" });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /falta el fixture requerido para pdfx-3-invalid.pdf/);
    assert.equal(run.calls.length, 4);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura debe rechazar realmente un fixture negativo", () => {
  const run = execute({
    negativeReport: { compliant: true, findings: 0, engine: "Kura test double" },
    negativeExitCode: 0,
  });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /Kura no rechazó correctamente el fixture negativo pdfx-1a-invalid.pdf/);
    assert.equal(run.calls.length, 4);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura informa cuando el ejecutable configurado no existe", () => {
  const temporary = mkdtempSync(join(tmpdir(), "pdfx-kura-missing-cli-"));
  try {
    const fixtures = join(temporary, "fixtures");
    mkdirSync(fixtures);
    for (const [profile] of profiles) {
      writeFileSync(join(fixtures, profile + ".pdf"), "%PDF-test");
      writeFileSync(join(fixtures, profile + "-invalid.pdf"), "%PDF-invalid-test");
    }
    const env = {
      ...process.env,
      PDFX_FIXTURE_DIRECTORY: fixtures,
      KURA_CLI: join(temporary, "missing-kura"),
    };
    const result = spawnSync(process.execPath, [runner], { cwd: root, env, encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /no se pudo ejecutar/);
    assert.match(result.stderr, /ENOENT/);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
