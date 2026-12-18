import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

test("the published library has no mandatory runtime dependencies", () => {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.equal(manifest.dependencies, undefined,
    "MIConversorPDF must remain usable without installing third-party runtime packages");
});

test("the verification workflow does not require a licensed PDF validator", () => {
  const workflowDir = join(root, ".github", "workflows");
  const workflows = readdirSync(workflowDir).filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"));
  assert.ok(workflows.length > 0, "CI workflow files must exist");
  for (const name of workflows) {
    const content = readFileSync(join(workflowDir, name), "utf8");
    assert.doesNotMatch(content, /callas|pdftoolbox/i,
      `${name} must not introduce a Callas/pdfToolbox licensing requirement`);
  }
});
