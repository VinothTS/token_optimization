import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import { createAnalyticsService, type OptimizationEvent } from "../src/analytics";
import { createLessonsLearnedEngine } from "../src/lessons";

const baseConfig = createDefaultConfig();

function event(overrides: Partial<OptimizationEvent> = {}): OptimizationEvent {
  return {
    timestamp: Date.now(),
    taskType: "CODE_SEARCH",
    complexity: "SIMPLE",
    deterministicCandidate: true,
    executionPath: "DETERMINISTIC",
    recommendedModelTier: "NONE",
    scriptsUsed: [],
    providersUsed: [],
    MCPsRecommended: [],
    contextBeforeEstimate: { value: 100, quality: "ESTIMATED" },
    contextAfterEstimate: { value: 10, quality: "ESTIMATED" },
    estimatedTokensAvoided: { value: 90, quality: "ESTIMATED" },
    taskBoundaryDetected: false,
    durationMs: 10,
    success: true,
    ...overrides
  };
}

test("repeated search pattern produces recommendation", async () => {
  const service = await analyticsWithEvents([
    event({ scriptsUsed: ["repository_search"] }),
    event({ scriptsUsed: ["repository_search"] }),
    event({ scriptsUsed: ["repository_search"] })
  ]);

  const report = await createLessonsLearnedEngine(service, enabledConfig()).analyze();

  assert.equal(report.recommendations.some((item) => item.type === "CREATE_SCRIPT"), true);
});

test("one-off task produces no recommendation", async () => {
  const service = await analyticsWithEvents([event({ scriptsUsed: ["repository_search"] })]);
  const report = await createLessonsLearnedEngine(service, enabledConfig()).analyze();

  assert.equal(report.recommendations.length, 0);
});

test("repeated log filtering produces workflow recommendation", async () => {
  const service = await analyticsWithEvents([
    event({ scriptsUsed: ["log_filter"] }),
    event({ scriptsUsed: ["log_filter"] }),
    event({ scriptsUsed: ["log_filter"] })
  ]);
  const report = await createLessonsLearnedEngine(service, enabledConfig()).analyze();

  assert.equal(report.recommendations.some((item) => item.type === "CREATE_WORKFLOW"), true);
});

test("repeated advanced-model recommendation for simple tasks suggests lower tier", async () => {
  const service = await analyticsWithEvents([
    event({ taskType: "DOCUMENTATION", complexity: "SIMPLE", recommendedModelTier: "ADVANCED", deterministicCandidate: false, executionPath: "ADVANCED_MODEL" }),
    event({ taskType: "FORMATTING", complexity: "SIMPLE", recommendedModelTier: "ADVANCED", deterministicCandidate: false, executionPath: "ADVANCED_MODEL" }),
    event({ taskType: "DOCUMENTATION", complexity: "SIMPLE", recommendedModelTier: "ADVANCED", deterministicCandidate: false, executionPath: "ADVANCED_MODEL" })
  ]);
  const report = await createLessonsLearnedEngine(service, enabledConfig()).analyze();

  assert.equal(report.recommendations.some((item) => item.type === "REDUCE_MODEL_TIER"), true);
});

test("repeated excessive mcp use suggests smaller mcp set", async () => {
  const service = await analyticsWithEvents([
    event({ MCPsRecommended: ["jira", "snowflake"] }),
    event({ MCPsRecommended: ["jira", "snowflake"] }),
    event({ MCPsRecommended: ["jira", "snowflake"] })
  ]);
  const report = await createLessonsLearnedEngine(service, enabledConfig()).analyze();

  assert.equal(report.recommendations.some((item) => item.type === "REDUCE_MCP_SET"), true);
});

test("recommendations respect configured threshold", async () => {
  const cfg = enabledConfig();
  cfg.lessonsLearned.minimumPatternFrequency = 4;
  const service = await analyticsWithEvents([
    event({ scriptsUsed: ["repository_search"] }),
    event({ scriptsUsed: ["repository_search"] }),
    event({ scriptsUsed: ["repository_search"] })
  ]);
  const report = await createLessonsLearnedEngine(service, cfg).analyze();

  assert.equal(report.recommendations.length, 0);
});

test("recommendations ranked by frequency and saving", async () => {
  const service = await analyticsWithEvents([
    event({ scriptsUsed: ["repository_search"], estimatedTokensAvoided: { value: 50, quality: "ESTIMATED" } }),
    event({ scriptsUsed: ["repository_search"], estimatedTokensAvoided: { value: 50, quality: "ESTIMATED" } }),
    event({ scriptsUsed: ["repository_search"], estimatedTokensAvoided: { value: 50, quality: "ESTIMATED" } }),
    event({ scriptsUsed: ["log_filter"], estimatedTokensAvoided: { value: 10, quality: "ESTIMATED" } }),
    event({ scriptsUsed: ["log_filter"], estimatedTokensAvoided: { value: 10, quality: "ESTIMATED" } }),
    event({ scriptsUsed: ["log_filter"], estimatedTokensAvoided: { value: 10, quality: "ESTIMATED" } })
  ]);
  const report = await createLessonsLearnedEngine(service, enabledConfig()).analyze();

  const [firstRecommendation, secondRecommendation] = report.recommendations;
  assert.ok(firstRecommendation);
  assert.ok(secondRecommendation);
  assert.equal(firstRecommendation.estimatedSaving >= secondRecommendation.estimatedSaving, true);
});

test("no scripts automatically created", async () => {
  const service = await analyticsWithEvents([
    event({ scriptsUsed: ["repository_search"] }),
    event({ scriptsUsed: ["repository_search"] }),
    event({ scriptsUsed: ["repository_search"] })
  ]);
  const report = await createLessonsLearnedEngine(service, enabledConfig()).analyze();

  assert.equal(report.recommendations.every((item) => !item.suggestedAction.includes("created automatically")), true);
});

function enabledConfig() {
  return {
    ...createDefaultConfig(),
    analytics: { ...createDefaultConfig().analytics, enabled: true },
    lessonsLearned: {
      ...createDefaultConfig().lessonsLearned,
      enabled: true
    }
  };
}

async function analyticsWithEvents(events: readonly OptimizationEvent[]) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-lessons-"));
  const service = createAnalyticsService(enabledConfig(), path.join(dir, "analytics.json"));
  for (const item of events) {
    await service.record(item);
  }
  return service;
}
