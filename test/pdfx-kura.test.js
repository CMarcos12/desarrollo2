import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const root = resolve(".");
const runner = resolve("scripts/preflight-pdfx-kura.mjs");
const profiles = [["pdfx-1a", "x1a"], ["pdfx-3", "x3"], ["pdfx-4", "x4"]];

function execute({ report = { compliant: true, findings: 0, engine: "Kura test double" }, exitCode = 0, omitFixture = null } = {}) {
  const temporary = mkdtempSync(join(tmpdir(), "pdfx-kura-test-"));
  const fixtures = join(temporary, "fixtures");
  mkdirSync(fixtures);
  for (const [profile] of profiles) {
    if (profile !== omitFixture) writeFileSync(join(fixtures, profile + ".pdf"), "%PDF-test");
  }
  const log = join(temporary, "calls.jsonl");
  const cli = join(temporary, "fake-kura.cjs");
  writeFileSync(cli, `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
appendFileSync(process.env.KURA_TEST_LOG, JSON.stringify(process.argv.slice(2)) + "\\n");
process.stdout.write(process.env.KURA_TEST_STDOUT);
process.stderr.write("fake Kura diagnostic");
process.exitCode = Number(process.env.KURA_TEST_EXIT);
`);
  chmodSync(cli, 0o755);
  const env = {
    ...process.env,
    PDFX_FIXTURE_DIRECTORY: fixtures,
    KURA_CLI: cli,
    KURA_TEST_LOG: log,
    KURA_TEST_EXIT: String(exitCode),
    KURA_TEST_STDOUT: typeof report === "string" ? report : JSON.stringify(report),
  };
  const result = spawnSync(process.execPath, [runner], { cwd: root, env, encoding: "utf8" });
  const calls = existsSync(log)
    ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
    : [];
  return { temporary, fixtures, result, calls };
}

test("Kura valida los tres perfiles y conserva informes JSON reproducibles", () => {
  const run = execute();
  try {
    assert.equal(run.result.status, 0, run.result.stderr);
    assert.match(run.result.stdout, /PASS Kura cross-check pdfx-1a/);
    assert.match(run.result.stdout, /PASS Kura cross-check pdfx-3/);
    assert.match(run.result.stdout, /PASS Kura cross-check pdfx-4/);
    assert.match(run.result.stdout, /no constituye certificación normativa independiente/);
    assert.equal(run.calls.length, 3);
    for (let i = 0; i < profiles.length; i++) {
      const [profile, level] = profiles[i];
      assert.deepEqual(run.calls[i], ["--check", "--level", level, join(run.fixtures, profile + ".pdf")]);
      const saved = JSON.parse(readFileSync(join(run.fixtures, "kura-" + profile + ".json"), "utf8"));
      assert.equal(saved.compliant, true);
      assert.equal(saved.findings, 0);
      assert.equal(readFileSync(join(run.fixtures, "kura-" + profile + ".stderr.txt"), "utf8"), "fake Kura diagnostic");
    }
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura rechaza un informe no conforme aunque el proceso termine con código cero", () => {
  const run = execute({ report: { compliant: false, findings: 2, engine: "Kura test double" } });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /Kura no confirmó pdfx-1a/);
    assert.match(run.result.stderr, /findings=2/);
    assert.equal(run.calls.length, 1);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura conserva el informe cuando el CLI devuelve un código de error", () => {
  const run = execute({ exitCode: 2, report: { compliant: false, findings: 1 } });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /pdfx-1a fue rechazado por Kura/);
    assert.match(run.result.stderr, /código 2/);
    assert.equal(readFileSync(join(run.fixtures, "kura-pdfx-1a.json"), "utf8"), JSON.stringify({ compliant: false, findings: 1 }));
    assert.equal(run.calls.length, 1);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura rechaza respuestas que no son JSON y conserva la salida original", () => {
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

test("Kura informa del fixture ausente antes de invocar el CLI", () => {
  const run = execute({ omitFixture: "pdfx-3" });
  try {
    assert.notEqual(run.result.status, 0);
    assert.match(run.result.stderr, /falta el fixture requerido para pdfx-3/);
    assert.equal(run.calls.length, 1);
  } finally {
    rmSync(run.temporary, { recursive: true, force: true });
  }
});

test("Kura informa cuando el ejecutable configurado no existe", () => {
  const temporary = mkdtempSync(join(tmpdir(), "pdfx-kura-missing-cli-"));
  try {
    const fixtures = join(temporary, "fixtures");
    mkdirSync(fixtures);
    for (const [profile] of profiles) writeFileSync(join(fixtures, profile + ".pdf"), "%PDF-test");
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
