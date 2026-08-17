import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import {
  aggregateRunMetrics,
  createAnalyticsService,
  createLeadershipSummary,
  createRunMetric,
  renderMetricsSummary,
  type OptimizationEvent
} from "../src/analytics";

const baseConfig = createDefaultConfig();

function event(overrides: Partial<OptimizationEvent> = {}): OptimizationEvent {
  return {
    timestamp: Date.now(),
    taskType: "CODE_SEARCH",
    complexity: "SIMPLE",
    deterministicCandidate: true,
    executionPath: "DETERMINISTIC",
    recommendedModelTier: "NONE",
    scriptsUsed: ["repository_search"],
    providersUsed: [],
    MCPsRecommended: [],
    contextBeforeEstimate: { value: 100, quality: "ESTIMATED" },
    contextAfterEstimate: { value: 20, quality: "ESTIMATED" },
    estimatedTokensAvoided: { value: 80, quality: "ESTIMATED" },
    taskBoundaryDetected: false,
    durationMs: 10,
    success: true,
    ...overrides
  };
}

test("optimization event recorded", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(event());
  const events = await service.listEvents();

  assert.equal(events.length, 1);
});

test("estimated vs measured metric preserved", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(
    event({
      estimatedTokensAvoided: { value: 100, quality: "MEASURED" }
    })
  );
  const metrics = await service.getMetrics();

  assert.equal(metrics.estimatedTokensAvoided.quality, "MEASURED");
});

test("AI-required run recording", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(
    event({
      deterministicCandidate: false,
      executionPath: "STANDARD_MODEL",
      recommendedModelTier: "STANDARD",
      runMetric: createRunMetric({
        workspaceRoot: "/workspace",
        taskType: "DEBUGGING",
        deterministicCandidate: false,
        llmRequired: true,
        executionPath: "STANDARD_MODEL",
        modelTier: "STANDARD",
        platformRecommendation: "GITHUB_COPILOT",
        contextBeforeEstimatedTokens: 200,
        contextAfterEstimatedTokens: 80,
        estimatedTokensAvoided: 120,
        candidateFiles: 4,
        filesInspected: 4,
        filesSelected: 2,
        filesSkipped: 2,
        optimizationApplied: true,
        optimizationStrategy: "CONTEXT_OPTIMIZATION",
        contextItemsBefore: 4,
        contextItemsAfter: 2,
        recommendedMcpCount: 1,
        selectedMcpCount: 1,
        totalOptimizationLatencyMs: 120,
        classificationLatencyMs: 5,
        repositoryDiscoveryLatencyMs: 30,
        contextOptimizationLatencyMs: 60,
        routingLatencyMs: 10
      })
    })
  );

  const [run] = await service.getRunMetrics();
  assert.equal(run?.llmRequired.value, true);
  assert.equal(run?.avoidedLlmInvocation.value, false);
  assert.equal(run?.estimatedReductionPercent.quality, "DERIVED");
});

test("deterministic run recording keeps context metrics unavailable", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(
    event({
      runMetric: createRunMetric({
        workspaceRoot: "/workspace",
        taskType: "CODE_SEARCH",
        deterministicCandidate: true,
        llmRequired: false,
        executionPath: "DETERMINISTIC",
        modelTier: "NONE",
        platformRecommendation: "NONE",
        capability: "REPOSITORY_SEARCH",
        optimizationApplied: true,
        optimizationStrategy: "DETERMINISTIC_EXECUTION",
        candidateFiles: 0,
        filesInspected: 0,
        filesSelected: 0,
        filesSkipped: 0,
        recommendedMcpCount: 0,
        totalOptimizationLatencyMs: 15
      })
    })
  );

  const [run] = await service.getRunMetrics();
  assert.equal(run?.deterministicExecution.value, true);
  assert.equal(run?.avoidedLlmInvocation.value, true);
  assert.equal(run?.contextBeforeEstimatedTokens.value, null);
  assert.equal(run?.contextBeforeEstimatedTokens.quality, "UNAVAILABLE");
});

test("source code not stored", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(event());
  const raw = await fs.readFile(storagePath, "utf8");

  assert.equal(raw.includes("function example"), false);
});

test("prompt text not stored", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(event());
  const raw = await fs.readFile(storagePath, "utf8");

  assert.equal(raw.includes("please refactor"), false);
});

test("terminal contents not stored", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(event());
  const raw = await fs.readFile(storagePath, "utf8");

  assert.equal(raw.includes("stack trace"), false);
});

test("privacy-safe serialization hashes workspace identity", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(
    event({
      runMetric: createRunMetric({
        workspaceRoot: "/Users/testuser/private-project",
        taskType: "CODE_SEARCH",
        deterministicCandidate: true,
        llmRequired: false,
        executionPath: "DETERMINISTIC",
        modelTier: "NONE",
        platformRecommendation: "NONE",
        optimizationApplied: true,
        optimizationStrategy: "DETERMINISTIC_EXECUTION",
        candidateFiles: 0,
        filesInspected: 0,
        filesSelected: 0,
        filesSkipped: 0,
        recommendedMcpCount: 0,
        totalOptimizationLatencyMs: 10
      })
    })
  );

  const raw = await fs.readFile(storagePath, "utf8");
  assert.equal(raw.includes("/Users/testuser/private-project"), false);
});

test("storage bounded", async () => {
  const storagePath = await tempFile("analytics.json");
  const config = {
    ...baseConfig,
    analytics: {
      ...baseConfig.analytics,
      enabled: true,
      maximumEvents: 2
    }
  };
  const service = createAnalyticsService(config, storagePath);
  const now = Date.now();

  await service.record(event({ timestamp: now - 2 }));
  await service.record(event({ timestamp: now - 1 }));
  await service.record(event({ timestamp: now }));

  const events = await service.listEvents();
  assert.equal(events.length, 2);
});

test("corrupted persisted data handled safely", async () => {
  const storagePath = await tempFile("analytics.json");
  await fs.writeFile(storagePath, "{not-json", "utf8");
  const service = analyticsService(storagePath);

  const events = await service.listEvents();
  assert.deepEqual(events, []);
});

test("malformed historical metric ignored safely", async () => {
  const storagePath = await tempFile("analytics.json");
  await fs.writeFile(
    storagePath,
    JSON.stringify({
      events: [
        event(),
        { invalid: true }
      ]
    }),
    "utf8"
  );
  const service = analyticsService(storagePath);

  const events = await service.listEvents();
  const runs = await service.getRunMetrics();

  assert.equal(events.length, 1);
  assert.equal(runs.length, 1);
});

test("history clear works", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(event());
  await service.clearHistory();

  const events = await service.listEvents();
  assert.deepEqual(events, []);
});

test("analytics disabled means no persistence", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = createAnalyticsService({
    ...baseConfig,
    analytics: {
      ...baseConfig.analytics,
      enabled: false
    }
  }, storagePath);

  await service.record(event());

  await assert.rejects(() => fs.readFile(storagePath, "utf8"));
});

test("explicit analytics disable is respected", () => {
  const service = createAnalyticsService({
    ...baseConfig,
    analytics: {
      ...baseConfig.analytics,
      enabled: false
    }
  }, "/tmp/unused-analytics.json");

  assert.equal(service.getStatus().enabled, false);
  assert.equal(service.getStatus().reason, "ANALYTICS_DISABLED");
});

test("zero denominator aggregation stays unavailable", () => {
  const aggregation = aggregateRunMetrics([]);
  assert.equal(aggregation.averageEstimatedReductionPercent, null);
  assert.equal(aggregation.avoidedLlmInvocationPercent, null);
  assert.equal(aggregation.metricsCoveragePercent, null);
});

test("median and p95 aggregation computed", () => {
  const aggregation = aggregateRunMetrics([
    runMetric({ totalOptimizationLatencyMs: 10 }),
    runMetric({ totalOptimizationLatencyMs: 20 }),
    runMetric({ totalOptimizationLatencyMs: 30 }),
    runMetric({ totalOptimizationLatencyMs: 40 }),
    runMetric({ totalOptimizationLatencyMs: 100 })
  ]);

  assert.equal(aggregation.medianOptimizerLatencyMs, 30);
  assert.equal(aggregation.p95OptimizerLatencyMs, 100);
});

test("model-tier and execution-path aggregation computed", () => {
  const aggregation = aggregateRunMetrics([
    runMetric({ modelTier: "NONE", executionPath: "DETERMINISTIC", llmRequired: false }),
    runMetric({ modelTier: "LIGHTWEIGHT", executionPath: "LIGHTWEIGHT_MODEL", llmRequired: true }),
    runMetric({ modelTier: "ADVANCED", executionPath: "ADVANCED_MODEL", llmRequired: true })
  ]);

  assert.equal(aggregation.modelRoutingCounts.NONE, 1);
  assert.equal(aggregation.modelRoutingCounts.LIGHTWEIGHT, 1);
  assert.equal(aggregation.executionPathCounts.ADVANCED_MODEL, 1);
});

test("LLM avoidance and MCP aggregation computed", () => {
  const aggregation = aggregateRunMetrics([
    runMetric({
      llmRequired: false,
      executionPath: "DETERMINISTIC",
      modelTier: "NONE",
      availableMcpCount: 4,
      recommendedMcpCount: 1,
      selectedMcpCount: 1
    }),
    runMetric({
      llmRequired: true,
      executionPath: "STANDARD_MODEL",
      modelTier: "STANDARD",
      availableMcpCount: 4,
      recommendedMcpCount: 2,
      selectedMcpCount: 2
    })
  ]);

  assert.equal(aggregation.avoidedLlmInvocationCount, 1);
  assert.equal(aggregation.averageAvailableMcpCount, 4);
  assert.equal(aggregation.averageRecommendedMcpCount, 1.5);
  assert.equal(aggregation.estimatedMcpReductionPercent, 62.5);
});

test("office routing metrics aggregate correctly", () => {
  const aggregation = aggregateRunMetrics([
    runMetric({
      taskType: "OFFICE_RELATED",
      llmRequired: false,
      executionPath: "OFFICE_REDIRECT",
      modelTier: "NONE",
      platformRecommendation: "M365_COPILOT",
      officeTaskDetected: true,
      officeCategory: "EXCEL",
      officeRoutingEnabled: true,
      officeRoutingApplied: true,
      officeRoutingSource: "TEAM_POLICY",
      officeRoutingEnforced: true,
      officeRedirected: true
    }),
    runMetric({
      taskType: "OFFICE_RELATED",
      llmRequired: false,
      executionPath: "OFFICE_REDIRECT",
      modelTier: "NONE",
      platformRecommendation: "M365_COPILOT",
      officeTaskDetected: true,
      officeCategory: "WORD",
      officeRoutingEnabled: true,
      officeRoutingApplied: true,
      officeRoutingSource: "DEVELOPER_SETTING",
      officeRoutingEnforced: false,
      officeRedirected: true
    }),
    runMetric({
      officeTaskDetected: true,
      officeCategory: "POWERPOINT",
      officeRoutingEnabled: true,
      officeRoutingApplied: false,
      officeRoutingSource: "DEVELOPER_SETTING",
      officeRoutingEnforced: false,
      officeRedirected: false
    })
  ]);

  assert.equal(aggregation.officeTasksDetected, 3);
  assert.equal(aggregation.officeTasksRedirected, 2);
  assert.equal(aggregation.officeRoutingBypassed, 1);
  assert.equal(aggregation.officeTeamPolicyRedirects, 1);
  assert.equal(aggregation.officeDeveloperSettingRedirects, 1);
  assert.equal(Math.round(aggregation.officeRedirectRate ?? 0), 67);
});

test("office routing zero denominator is safe", () => {
  const aggregation = aggregateRunMetrics([]);

  assert.equal(aggregation.officeTasksDetected, 0);
  assert.equal(aggregation.officeRedirectRate, null);
});

test("office routing metadata is privacy safe", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(
    event({
      taskType: "OFFICE_RELATED",
      executionPath: "OFFICE_REDIRECT",
      recommendedModelTier: "NONE",
      runMetric: runMetric({
        taskType: "OFFICE_RELATED",
        llmRequired: false,
        executionPath: "OFFICE_REDIRECT",
        modelTier: "NONE",
        platformRecommendation: "M365_COPILOT",
        officeTaskDetected: true,
        officeCategory: "EXCEL",
        officeRoutingEnabled: true,
        officeRoutingApplied: true,
        officeRoutingSource: "TEAM_POLICY",
        officeRoutingEnforced: true,
        officeRedirected: true
      })
    })
  );

  const raw = await fs.readFile(storagePath, "utf8");
  assert.equal(raw.includes("Create an Excel workbook for the budget"), false);
  assert.equal(raw.includes("quarterly revenue document contents"), false);
  assert.equal(raw.includes("\"officeCategory\""), true);
});

test("metrics summary includes office routing aggregate data", () => {
  const aggregation = aggregateRunMetrics([
    runMetric({
      taskType: "OFFICE_RELATED",
      llmRequired: false,
      executionPath: "OFFICE_REDIRECT",
      modelTier: "NONE",
      platformRecommendation: "M365_COPILOT",
      officeTaskDetected: true,
      officeCategory: "EXCEL",
      officeRoutingEnabled: true,
      officeRoutingApplied: true,
      officeRoutingSource: "TEAM_POLICY",
      officeRoutingEnforced: true,
      officeRedirected: true
    })
  ]);

  const summary = renderMetricsSummary({
    aggregation,
    summary: createLeadershipSummary(aggregation),
    analyticsStatus: {
      enabled: true,
      collectLocalMetrics: true,
      localStorageEnabled: true,
      reason: "READY"
    },
    storedRunCount: 1
  });

  assert.match(summary, /Office Routing/);
  assert.match(summary, /Office-related Tasks Detected: 1/);
  assert.match(summary, /Team-policy Enforced Redirects: 1/);
  assert.match(summary, /M365 Copilot/);
});

test("aggregate export is metadata-only by default", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);
  await service.record(
    event({
      runMetric: runMetric({
        contextBeforeEstimatedTokens: 200,
        contextAfterEstimatedTokens: 50,
        estimatedTokensAvoided: 150
      })
    })
  );

  const payload = await service.exportMetrics();
  const raw = JSON.stringify(payload);

  assert.equal(payload.schemaVersion, 1);
  assert.equal("runs" in payload, false);
  assert.equal(raw.includes("please refactor"), false);
});

test("leadership summary quality labels preserved", () => {
  const summary = createLeadershipSummary(
    aggregateRunMetrics([
      runMetric({
        contextBeforeEstimatedTokens: 200,
        contextAfterEstimatedTokens: 100,
        estimatedTokensAvoided: 100
      })
    ])
  );

  assert.equal(summary.estimatedContextReductionPercent.quality, "DERIVED");
  assert.equal(summary.estimatedTokensAvoided.quality, "ESTIMATED");
  assert.equal(summary.averageOptimizerLatencyMs.quality, "AUTHORITATIVE");
});

function analyticsService(storagePath: string) {
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  return createAnalyticsService(config, storagePath);
}

function runMetric(
  overrides: Partial<Parameters<typeof createRunMetric>[0]> = {}
) {
  return createRunMetric({
    workspaceRoot: "/workspace",
    taskType: "DEBUGGING",
    deterministicCandidate: false,
    llmRequired: true,
    executionPath: "STANDARD_MODEL",
    modelTier: "STANDARD",
    platformRecommendation: "GITHUB_COPILOT",
    contextBeforeEstimatedTokens: 100,
    contextAfterEstimatedTokens: 40,
    estimatedTokensAvoided: 60,
    candidateFiles: 3,
    filesInspected: 3,
    filesSelected: 2,
    filesSkipped: 1,
    optimizationApplied: true,
    optimizationStrategy: "CONTEXT_OPTIMIZATION",
    contextItemsBefore: 3,
    contextItemsAfter: 2,
    recommendedMcpCount: 1,
    selectedMcpCount: 1,
    totalOptimizationLatencyMs: 10,
    ...overrides
  });
}

async function tempFile(name: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-analytics-"));
  return path.join(dir, name);
}
