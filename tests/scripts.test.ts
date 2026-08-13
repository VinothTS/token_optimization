import assert from "node:assert/strict";
import { execPath } from "node:process";
import test from "node:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

import { DeterministicTaskClassifier } from "../src/classifier";
import { DeterministicFirstDecisionEngine } from "../src/decision";
import {
  CapabilityScriptMatcher,
  InMemoryScriptRegistry,
  type ScriptDefinition,
  type ScriptResult,
  SecureScriptExecutor,
  ScriptExecutionError,
  ScriptRegistryError,
  createBuiltInScriptRegistry
} from "../src/scripts";

const classifier = new DeterministicTaskClassifier();
const engine = new DeterministicFirstDecisionEngine();

test("registered script executes", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "a.txt"), "customer_id=1\n");

  const executor = new SecureScriptExecutor(createBuiltInScriptRegistry());
  const result = await executor.execute(
    "repository_search",
    { query: "customer_id" },
    { workspaceRoot: workspace }
  );

  assert.equal(result.success, true);
  assert.match(result.stdout, /a\.txt:1/);
});

test("unknown script rejected", async () => {
  const workspace = await createWorkspace();
  const executor = new SecureScriptExecutor(createBuiltInScriptRegistry());

  await assert.rejects(
    () =>
      executor.execute(
        "duplicate_detection",
        {},
        { workspaceRoot: workspace }
      ),
    (error: unknown) =>
      error instanceof ScriptExecutionError &&
      error.message.includes("Unknown script")
  );
});

test("disabled script rejected", async () => {
  const workspace = await createWorkspace();
  const registry = new InMemoryScriptRegistry([
    createProcessScript({
      id: "repository_search",
      capability: "REPOSITORY_SEARCH",
      enabled: false
    })
  ]);
  const executor = new SecureScriptExecutor(registry);

  await assert.rejects(
    () =>
      executor.execute(
        "repository_search",
        {},
        { workspaceRoot: workspace }
      ),
    (error: unknown) =>
      error instanceof ScriptExecutionError &&
      error.message.includes("disabled")
  );
});

test("duplicate registration rejected", () => {
  const script = createProcessScript({
    id: "repository_search",
    capability: "REPOSITORY_SEARCH"
  });

  assert.throws(
    () => new InMemoryScriptRegistry([script, script]),
    (error: unknown) =>
      error instanceof ScriptRegistryError &&
      error.message.includes("Duplicate script registration")
  );
});

test("command injection attempt rejected", async () => {
  const workspace = await createWorkspace();
  const executor = new SecureScriptExecutor(createBuiltInScriptRegistry());

  await assert.rejects(
    () =>
      executor.execute(
        "repository_search",
        { query: "customer_id; rm -rf /" },
        { workspaceRoot: workspace }
      ),
    (error: unknown) =>
      error instanceof ScriptExecutionError &&
      error.message.includes("Unsafe or invalid value")
  );
});

test("path traversal rejected", async () => {
  const workspace = await createWorkspace();
  const executor = new SecureScriptExecutor(createBuiltInScriptRegistry());

  await assert.rejects(
    () =>
      executor.execute(
        "file_statistics",
        { path: "../outside.txt" },
        { workspaceRoot: workspace }
      ),
    (error: unknown) =>
      error instanceof ScriptExecutionError &&
      error.message.includes("escapes the workspace")
  );
});

test("symlink escape rejected", async () => {
  const workspace = await createWorkspace();
  const outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-outside-"));
  const outsideFile = path.join(outsideDir, "secret.txt");
  await fs.writeFile(outsideFile, "secret\n");
  await fs.symlink(outsideFile, path.join(workspace, "linked-secret.txt"));
  const executor = new SecureScriptExecutor(createBuiltInScriptRegistry());

  await assert.rejects(
    () =>
      executor.execute(
        "file_statistics",
        { path: "linked-secret.txt" },
        { workspaceRoot: workspace }
      ),
    (error: unknown) =>
      error instanceof ScriptExecutionError &&
      error.message.includes("symbolic link")
  );
});

test("valid workspace path accepted", async () => {
  const workspace = await createWorkspace();
  const filePath = path.join(workspace, "nested", "data.txt");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, "hello\nworld\n");

  const executor = new SecureScriptExecutor(createBuiltInScriptRegistry());
  const result = await executor.execute(
    "file_statistics",
    { path: "nested/data.txt" },
    { workspaceRoot: workspace }
  );

  assert.equal(result.success, true);
  assert.match(result.stdout, /nested\/data\.txt/);
});

test("timeout enforced", async () => {
  const workspace = await createWorkspace();
  const registry = new InMemoryScriptRegistry([
    {
      ...createProcessScript({
        id: "file_search",
        capability: "FILE_SEARCH",
        processArguments: [
          "-e",
          "setTimeout(() => process.stdout.write('done'), 250)"
        ]
      }),
      executable: execPath,
      timeoutMs: 50,
      maxOutputSize: 2048
    }
  ]);
  const executor = new SecureScriptExecutor(registry);

  const result = await executor.execute(
    "file_search",
    {},
    { workspaceRoot: workspace }
  );

  assert.equal(result.success, false);
  assert.equal(result.exitCode, -1);
  assert.match(result.stderr, /timed out/i);
});

test("output limit enforced", async () => {
  const workspace = await createWorkspace();
  const registry = new InMemoryScriptRegistry([
    {
      ...createProcessScript({
        id: "file_listing",
        capability: "FILE_LISTING",
        processArguments: [
          "-e",
          "process.stdout.write('abcdefghijklmnopqrstuvwxyz')"
        ]
      }),
      executable: execPath,
      maxOutputSize: 20
    }
  ]);
  const executor = new SecureScriptExecutor(registry);

  const result = await executor.execute(
    "file_listing",
    {},
    { workspaceRoot: workspace }
  );

  assert.equal(result.truncated, true);
  assert.ok(result.stdout.length <= 20);
});

test("stderr preserved", async () => {
  const workspace = await createWorkspace();
  const registry = new InMemoryScriptRegistry([
    {
      ...createProcessScript({
        id: "line_count",
        capability: "LINE_COUNTING",
        processArguments: [
          "-e",
          "process.stderr.write('problem\\n'); process.exit(2)"
        ]
      }),
      executable: execPath
    }
  ]);
  const executor = new SecureScriptExecutor(registry);

  const result = await executor.execute(
    "line_count",
    {},
    { workspaceRoot: workspace }
  );

  assert.equal(result.success, false);
  assert.match(result.stderr, /problem/);
});

test("non-zero exit code preserved", async () => {
  const workspace = await createWorkspace();
  const registry = new InMemoryScriptRegistry([
    {
      ...createProcessScript({
        id: "file_listing",
        capability: "FILE_LISTING",
        processArguments: ["-e", "process.exit(5)"]
      }),
      executable: execPath
    }
  ]);
  const executor = new SecureScriptExecutor(registry);

  const result = await executor.execute(
    "file_listing",
    {},
    { workspaceRoot: workspace }
  );

  assert.equal(result.success, false);
  assert.equal(result.exitCode, 5);
});

test("phase 3 capability maps correctly", () => {
  const registry = createBuiltInScriptRegistry();
  const matcher = new CapabilityScriptMatcher(registry);
  const decision = engine.decide(
    classifier.classify("Find all references to customer_id")
  );

  const match = matcher.matchDecision(decision);

  assert.deepEqual(match, {
    available: true,
    capability: "REPOSITORY_SEARCH",
    scriptId: "repository_search"
  });
});

test("file content is not unnecessarily loaded into ai-facing structures", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(
    path.join(workspace, "secret.txt"),
    "TOP_SECRET_VALUE\n"
  );

  const executor = new SecureScriptExecutor(createBuiltInScriptRegistry());
  const result = await executor.execute(
    "file_statistics",
    { path: "secret.txt" },
    { workspaceRoot: workspace }
  );

  assert.equal("fileContents" in (result as ScriptResult & { fileContents?: string }), false);
  assert.doesNotMatch(result.stdout, /TOP_SECRET_VALUE/);
});

test("repository search accepts a direct file path", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(
    path.join(workspace, "single.txt"),
    "customer_id=1\n"
  );

  const executor = new SecureScriptExecutor(createBuiltInScriptRegistry());
  const result = await executor.execute(
    "repository_search",
    { query: "customer_id", path: "single.txt" },
    { workspaceRoot: workspace }
  );

  assert.equal(result.success, true);
  assert.match(result.stdout, /single\.txt:1/);
});

function createProcessScript(
  overrides: Partial<ScriptDefinition> & {
    id: ScriptDefinition["id"];
    capability: ScriptDefinition["capability"];
  }
): ScriptDefinition {
  const script: ScriptDefinition = {
    id: overrides.id,
    description: "test process script",
    capability: overrides.capability,
    executable: execPath,
    allowedArguments: [],
    enabled: overrides.enabled ?? true,
    timeoutMs: overrides.timeoutMs ?? 1_000,
    maxOutputSize: overrides.maxOutputSize ?? 256,
    provider: overrides.provider ?? "builtin",
    runtime: overrides.runtime ?? "process"
  };

  if (overrides.processArguments) {
    return {
      ...script,
      processArguments: overrides.processArguments,
      description: overrides.description ?? script.description,
      executable: overrides.executable ?? script.executable,
      allowedArguments: overrides.allowedArguments ?? script.allowedArguments
    };
  }

  return {
    ...script,
    description: overrides.description ?? script.description,
    executable: overrides.executable ?? script.executable,
    allowedArguments: overrides.allowedArguments ?? script.allowedArguments
  };
}

async function createWorkspace(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-scripts-"));
}
