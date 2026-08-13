import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import {
  DeterministicContextAnalyzer,
  DeterministicContextOptimizationEngine,
  DeterministicContextReducer,
  DeterministicContextSelector,
  DeterministicTokenEstimator,
  type ContextItem,
  createContextBudget,
  createDeterministicContextOptimizer
} from "../src/context";
import { ScriptExecutionError } from "../src/scripts";

const config = createDefaultConfig();
const estimator = new DeterministicTokenEstimator();

function createEngine() {
  return new DeterministicContextOptimizationEngine(
    new DeterministicContextAnalyzer(config.contextOptimization),
    new DeterministicContextSelector(estimator),
    new DeterministicContextReducer(estimator)
  );
}

test("small file can be selected directly", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "small.ts"), "export const x = 1;\n");

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: ["small.ts"]
  });

  assert.equal(result.items.length, 1);
  assert.match(result.items[0]!.content, /export const x = 1/);
});

test("large file plus relevant function selects targeted range", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(
    path.join(workspace, "service.ts"),
    buildLargeCodeFile()
  );

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: ["service.ts"],
    symbolName: "targetWorker"
  });

  assert.equal(result.items.some((item) => item.content.includes("function targetWorker")), true);
  assert.equal(result.items.every((item) => !item.content.includes("function unrelatedWorkerThree")), true);
});

test("irrelevant functions excluded", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "service.ts"), buildLargeCodeFile());

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: ["service.ts"],
    symbolName: "targetWorker"
  });

  const combined = result.items.map((item) => item.content).join("\n");
  assert.doesNotMatch(combined, /unrelatedWorkerThree/);
});

test("surrounding lines included", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(
    path.join(workspace, "control.ts"),
    [
      "export function wrapper() {",
      "  const before = true;",
      "  const target = calculate();",
      "  if (target) {",
      "    return after();",
      "  }",
      "}"
    ].join("\n")
  );

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: ["control.ts"],
    query: "const target"
  });

  assert.match(result.items[0]!.content, /const before = true/);
  assert.match(result.items[0]!.content, /return after\(\)/);
});

test("relevant imports retained when needed", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(
    path.join(workspace, "imports.ts"),
    [
      "import { NeededType } from './types';",
      "import { UnusedType } from './unused';",
      "",
      "export function target(input: NeededType) {",
      "  return input.value;",
      "}"
    ].join("\n")
  );

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: ["imports.ts"],
    symbolName: "target"
  });

  assert.equal(result.items.some((item) => item.type === "IMPORT_RANGE"), true);
  const imports = result.items.find((item) => item.type === "IMPORT_RANGE")!;
  assert.match(imports.content, /NeededType/);
  assert.doesNotMatch(imports.content, /UnusedType/);
});

test("duplicate context removed", () => {
  const reducer = new DeterministicContextReducer(estimator);
  const item = createItem("a.ts", "same", 1, 1);

  const result = reducer.reduce([item, item], createContextBudget(config));

  assert.equal(result.items.length, 1);
});

test("overlapping ranges merged", () => {
  const reducer = new DeterministicContextReducer(estimator);
  const result = reducer.reduce(
    [
      createItem("a.ts", "line1\nline2", 1, 2),
      createItem("a.ts", "line2\nline3", 2, 3)
    ],
    createContextBudget(config)
  );

  assert.equal(result.items.length, 1);
  assert.match(result.items[0]!.content, /line3/);
});

test("repeated log lines reduced", () => {
  const reducer = new DeterministicContextReducer(estimator);
  const repeated = createItem(
    "app.log",
    "ERROR duplicate\nERROR duplicate\nERROR duplicate\nINFO stable",
    1,
    4,
    "LOG_RANGE"
  );

  const result = reducer.reduce([repeated], createContextBudget(config));
  const occurrences = result.items[0]!.content.match(/ERROR duplicate/g) ?? [];
  assert.equal(occurrences.length <= 2, true);
});

test("error and stack trace preserved", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(
    path.join(workspace, "app.log"),
    [
      "2026-08-12 INFO start",
      "2026-08-12 ERROR Failure happened",
      "TypeError: boom",
      "    at main (app.ts:10:2)",
      "Caused by: Error: root",
      "    at child (child.ts:2:1)"
    ].join("\n")
  );

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: ["app.log"],
    sourceType: "LOG",
    errorText: "Failure happened"
  });

  const combined = result.items.map((item) => item.content).join("\n");
  assert.match(combined, /TypeError: boom/);
  assert.match(combined, /Caused by: Error: root/);
  assert.match(combined, /at main/);
});

test("large log does not return entire log", async () => {
  const workspace = await createWorkspace();
  const lines = Array.from({ length: 200 }, (_, index) =>
    index === 120 ? "2026-08-12 ERROR critical failure" : `2026-08-12 INFO ${index}`
  );
  await fs.writeFile(path.join(workspace, "huge.log"), lines.join("\n"));

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: ["huge.log"],
    sourceType: "LOG",
    errorText: "critical failure"
  });

  assert.equal(result.items[0]!.content.split(/\r?\n/).length < 200, true);
});

test("required context not silently removed", () => {
  const reducer = new DeterministicContextReducer(estimator);
  const required = createItem("big.ts", "x".repeat(4000), 1, 200, "FILE_RANGE", true);

  const result = reducer.reduce(
    [required],
    {
      ...createContextBudget(config),
      maximumEstimatedTokens: 100,
      reservedResponseBudget: 10
    }
  );

  assert.equal(result.items.length, 1);
  assert.equal(result.overBudget, true);
});

test("over-budget required context marks compression recommended", () => {
  const reducer = new DeterministicContextReducer(estimator);
  const required = createItem("big.ts", "x".repeat(4000), 1, 200, "FILE_RANGE", true);

  const result = reducer.reduce(
    [required],
    {
      ...createContextBudget(config),
      maximumEstimatedTokens: 100,
      reservedResponseBudget: 0
    }
  );

  assert.equal(result.compressionRecommended, true);
});

test("token estimate clearly identified as estimated", () => {
  const estimate = estimator.estimate("abcdef");

  assert.equal(estimate.exact, false);
  assert.equal(estimate.method, "chars_div_4");
});

test("workspace path accepted", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "ok.ts"), "export const ok = true;\n");

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: ["ok.ts"]
  });

  assert.equal(result.items.length, 1);
});

test("path traversal rejected", async () => {
  const workspace = await createWorkspace();

  await assert.rejects(
    () =>
      createEngine().optimize({
        workspaceRoot: workspace,
        paths: ["../outside.ts"]
      }),
    (error: unknown) =>
      error instanceof ScriptExecutionError &&
      error.message.includes("escapes the workspace")
  );
});

test("sensitive file excluded by default", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, ".env"), "API_KEY=secret");

  const result = await createEngine().optimize({
    workspaceRoot: workspace,
    paths: [".env"]
  });

  assert.equal(result.items.length, 0);
  assert.deepEqual(result.excludedSources, [".env"]);
});

test("no llm dependency exists", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "x.ts"), "export const x = 1;\n");

  const result = await createDeterministicContextOptimizer(config).optimize({
    workspaceRoot: workspace,
    paths: ["x.ts"]
  });

  assert.equal(
    JSON.stringify(result).toLowerCase().includes("llm"),
    false
  );
});

function createItem(
  sourcePath: string,
  content: string,
  startLine: number,
  endLine: number,
  type: ContextItem["type"] = "FILE_RANGE",
  required = true
): ContextItem {
  return {
    type,
    sourcePath,
    content,
    startLine,
    endLine,
    estimatedTokens: estimator.estimate(content).estimatedTokens,
    estimated: true,
    relevance: 0.9,
    required,
    reason: "test item"
  };
}

function buildLargeCodeFile(): string {
  return [
    "import { UsefulType } from './types';",
    "import { IgnoredType } from './ignored';",
    "",
    "export function unrelatedWorkerOne() {",
    "  return 1;",
    "}",
    "",
    "export function targetWorker(input: UsefulType) {",
    "  const local = input.value + 1;",
    "  return local;",
    "}",
    "",
    "export function unrelatedWorkerThree() {",
    "  return 3;",
    "}"
  ].join("\n");
}

async function createWorkspace(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-context-"));
}
