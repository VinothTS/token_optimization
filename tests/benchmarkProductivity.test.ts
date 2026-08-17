import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import {
  createAnalyticsService,
  createRunMetric,
  type OptimizationEvent
} from "../src/analytics";
import { BENCHMARK_TEST_CASES } from "../src/benchmark";

const baseConfig = createDefaultConfig();

test("productivity evidence derives first attempt success and extra interactions", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun, optimizerRun } = await seedBenchmarkPair(service, "TC10");

  await service.recordBenchmarkQuality([
    {
      runId: plainRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: 4.2,
      taskSuccess: "SUCCESS",
      retryCount: 1,
      interactionCount: 5,
      timeToSuccessfulResultMs: 120000
    },
    {
      runId: optimizerRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: 4.3,
      taskSuccess: "SUCCESS",
      retryCount: 0,
      interactionCount: 3,
      timeToSuccessfulResultMs: 70000
    }
  ]);

  const runs = await service.listBenchmarkRuns();
  const plain = runs.find((run) => run.runId === plainRun.runId);
  const optimizer = runs.find((run) => run.runId === optimizerRun.runId);

  assert.equal(plain?.metrics.firstAttemptSuccess.value, false);
  assert.equal(optimizer?.metrics.firstAttemptSuccess.value, true);
  assert.equal(plain?.metrics.extraInteractionCount.value, 2);
  assert.equal(optimizer?.metrics.extraInteractionCount.value, 0);
});

test("optimizer productivity metrics derive deterministic completion and repository efficiency", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { optimizerRun } = await seedBenchmarkPair(service, "TC09", {
    deterministicCandidate: true,
    llmRequired: false,
    executionPath: "DETERMINISTIC",
    modelTier: "NONE",
    candidateFiles: 6,
    filesInspected: 4,
    filesSelected: 2
  });

  await service.recordBenchmarkQuality({
    runId: optimizerRun.runId,
    source: "MANUAL",
    qualityMethodology: "shared-rubric",
    qualityScore: 4.8,
    taskSuccess: "SUCCESS",
    interactionCount: 1
  });

  const run = (await service.listBenchmarkRuns()).find(
    (candidate) => candidate.runId === optimizerRun.runId
  );

  assert.equal(run?.metrics.deterministicCompletion.value, true);
  assert.equal(run?.metrics.llmInvocationCount.value, 0);
  assert.equal(run?.metrics.repositoryExplorationCount.value, 4);
  assert.equal(run?.metrics.fileSelectionRate.value, 33.33333333333333);
  assert.equal(run?.metrics.inspectionEfficiency.value, 50);
  assert.equal(run?.metrics.filesAvoided.value, 2);
});

test("productivity summary reports improved interaction retry and time metrics", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun, optimizerRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality([
    {
      runId: plainRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: 4.4,
      taskSuccess: "SUCCESS",
      retryCount: 1,
      interactionCount: 4,
      timeToSuccessfulResultMs: 90000,
      selectedFiles: [
        "src/context/index.ts",
        "src/pipeline/index.ts",
        "src/integrations/index.ts"
      ],
      selectedSymbols: [
        "createDeterministicContextOptimizer",
        "ProviderAwareContextOptimizer"
      ]
    },
    {
      runId: optimizerRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: 4.5,
      taskSuccess: "SUCCESS",
      retryCount: 0,
      interactionCount: 1,
      timeToSuccessfulResultMs: 30000,
      selectedFiles: [
        "src/context/index.ts",
        "src/pipeline/index.ts",
        "src/integrations/index.ts"
      ],
      selectedSymbols: [
        "createDeterministicContextOptimizer",
        "ProviderAwareContextOptimizer"
      ]
    }
  ]);

  const report = await service.getBenchmarkReport();

  assert.equal(report.aggregation.plainFirstAttemptSuccessRate, 0);
  assert.equal(report.aggregation.optimizerFirstAttemptSuccessRate, 100);
  assert.equal(report.aggregation.firstAttemptSuccessDeltaPercentagePoints, 100);
  assert.equal(report.aggregation.averagePlainInteractions, 4);
  assert.equal(report.aggregation.averageOptimizerInteractions, 1);
  assert.equal(report.aggregation.interactionReductionPercent, 75);
  assert.equal(report.aggregation.totalRetriesAvoided, 1);
  assert.equal(report.aggregation.timeToSuccessDeltaMs, 60000);
  assert.equal(report.summary.productivityComparisonStatus.value, "PRODUCTIVITY_IMPROVED");
});

test("quality degradation prevents productivity from being reported as improved", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun, optimizerRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality([
    {
      runId: plainRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: 4.8,
      taskSuccess: "SUCCESS",
      retryCount: 1,
      interactionCount: 4,
      timeToSuccessfulResultMs: 80000
    },
    {
      runId: optimizerRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: 3.0,
      taskSuccess: "FAILURE",
      retryCount: 0,
      interactionCount: 1,
      timeToSuccessfulResultMs: 20000
    }
  ]);

  const report = await service.getBenchmarkReport();
  assert.equal(report.pairs[0]?.metrics.qualityGuardrailStatus.value, "QUALITY_DEGRADED");
  assert.equal(report.pairs[0]?.metrics.productivityComparisonStatus.value, "PRODUCTIVITY_DEGRADED");
  assert.equal(report.summary.productivityComparisonStatus.value, "PRODUCTIVITY_DEGRADED");
});

test("productivity export remains privacy safe", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun } = await seedBenchmarkPair(service, "TC10");

  await service.recordBenchmarkQuality({
    runId: plainRun.runId,
    source: "MANUAL",
    qualityScore: 4.5,
    taskSuccess: "SUCCESS",
    retryCount: 0,
    interactionCount: 3,
    timeToSuccessfulResultMs: 45000
  });

  const payload = await service.exportBenchmark({ includeRuns: true, includePairs: true });
  const raw = JSON.stringify(payload);

  assert.equal(raw.includes("/Users/testuser/private-project"), false);
  assert.equal(raw.includes("Desktop"), false);
});

function analyticsService(storagePath: string) {
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  return createAnalyticsService(config, storagePath);
}

async function seedBenchmarkPair(
  service: ReturnType<typeof analyticsService>,
  testCaseId: string,
  runMetricOverrides: Partial<Parameters<typeof createRunMetric>[0]> = {}
): Promise<{ plainRun: { runId: string }; optimizerRun: { runId: string } }> {
  const testCase = BENCHMARK_TEST_CASES.find((candidate) => candidate.testCaseId === testCaseId);
  assert.ok(testCase);

  await service.record(
    event({
      taskType: testCase.expectedTaskType,
      runMetric: createRunMetric({
        workspaceRoot: "/workspace",
        taskType: testCase.expectedTaskType,
        deterministicCandidate: testCase.supportsDeterministicPath,
        llmRequired: !testCase.supportsDeterministicPath,
        executionPath: testCase.supportsDeterministicPath ? "DETERMINISTIC" : "STANDARD_MODEL",
        modelTier: testCase.supportsDeterministicPath ? "NONE" : "STANDARD",
        platformRecommendation: "GITHUB_COPILOT",
        contextBeforeEstimatedTokens: 120,
        contextAfterEstimatedTokens: 40,
        estimatedTokensAvoided: 80,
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
        totalOptimizationLatencyMs: 25,
        ...runMetricOverrides
      })
    })
  );

  const [sourceRun] = await service.getRunMetrics();
  assert.ok(sourceRun);

  await service.importBenchmarkRuns([
    {
      testCaseId,
      configuration: "PLAIN_COPILOT",
      promptHash: testCase.promptHash,
      repetitionNumber: 1,
      repositoryCommitHash: "abc123",
      modelName: "gpt-5-mini"
    },
    {
      testCaseId,
      configuration: "TOKEN_OPTIMIZER",
      promptHash: testCase.promptHash,
      sourceRunId: sourceRun.runId,
      repetitionNumber: 1,
      repositoryCommitHash: "abc123",
      modelName: "gpt-5-mini"
    }
  ]);

  const runs = await service.listBenchmarkRuns();
  const plainRun = runs.find((run) => run.configuration === "PLAIN_COPILOT");
  const optimizerRun = runs.find((run) => run.configuration === "TOKEN_OPTIMIZER");
  assert.ok(plainRun);
  assert.ok(optimizerRun);

  return { plainRun, optimizerRun };
}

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

async function tempFile(name: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-benchmark-productivity-"));
  return path.join(dir, name);
}
