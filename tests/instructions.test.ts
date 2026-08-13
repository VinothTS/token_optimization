import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import { createInstructionAnalyzer } from "../src/instructions";

const config = createDefaultConfig();

test("duplicate global instructions detected", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": "- Keep responses concise.\n- Keep responses concise.\n",
    ".github/copilot-instructions.md": "- Keep responses concise.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.duplicateFindings.length > 0, true);
});

test("conflicting instructions detected", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": "- Always be detailed.\n- Be concise.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.conflictingFindings.length > 0, true);
});

test("verbose repeated rule identified", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": `- ${"Very long repeated rule ".repeat(200)}\n`
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.globalToPathSpecificCandidates.length > 0, true);
});

test("path-specific candidate identified", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": "- For every Spark job, use special shuffle settings.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.globalToPathSpecificCandidates.length > 0, true);
});

test("skill candidate identified", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": "- Always use this exact workflow when working with Spark jobs.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.skillCandidates.length > 0, true);
});

test("clean instructions produce minimal findings", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": "- Keep responses concise.\n",
    ".github/copilot-instructions.md": "- Prefer deterministic tools first.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.duplicateFindings.length, 0);
  assert.equal(report.conflictingFindings.length, 0);
});

test("estimated token reduction reported", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": "- Keep responses concise.\n- Keep responses concise.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.estimatedRemovableTokens.exact, false);
});

test("source code files are not scanned", async () => {
  const workspace = await createWorkspace({
    "src/app.ts": "const secret = 1;\n",
    "AGENTS.md": "- Keep responses concise.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.filesAnalyzed.includes("src/app.ts"), false);
});

test("sensitive files excluded", async () => {
  const workspace = await createWorkspace({
    ".env": "SECRET=true\n",
    "AGENTS.md": "- Keep responses concise.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.filesAnalyzed.includes(".env"), false);
});

test("no instruction file automatically modified", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": "- Keep responses concise.\n"
  });
  const before = await fs.readFile(path.join(workspace, "AGENTS.md"), "utf8");

  await createInstructionAnalyzer(config).analyze(workspace);
  const after = await fs.readFile(path.join(workspace, "AGENTS.md"), "utf8");

  assert.equal(after, before);
});

test("analysis stays inside workspace", async () => {
  const workspace = await createWorkspace({
    "AGENTS.md": "- Keep responses concise.\n"
  });

  const report = await createInstructionAnalyzer(config).analyze(workspace);

  assert.equal(report.filesAnalyzed.every((file) => !file.startsWith("..")), true);
});

async function createWorkspace(files: Record<string, string>): Promise<string> {
  const workspace = await fs.mkdtemp(
    path.join(os.tmpdir(), "token-optimizer-instructions-")
  );

  for (const [relativePath, content] of Object.entries(files)) {
    const target = path.join(workspace, relativePath);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }

  return workspace;
}
