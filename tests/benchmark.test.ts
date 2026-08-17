import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import {
  aggregateBenchmarkRuns,
  createAnalyticsService,
  createRunMetric,
  pairBenchmarkRuns,
  type OptimizationEvent
} from "../src/analytics";
import { BENCHMARK_TEST_CASES } from "../src/benchmark";

const baseConfig = createDefaultConfig();

test("benchmark manifest contains 10 stable test cases", () => {
  assert.equal(BENCHMARK_TEST_CASES.length, 10);
  assert.equal(new Set(BENCHMARK_TEST_CASES.map((item) => item.testCaseId)).size, 10);
  assert.equal(new Set(BENCHMARK_TEST_CASES.map((item) => item.promptHash)).size, 10);
});

test("plain baseline import preserves unavailable actual token data", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  const result = await service.importBenchmarkRuns({
    testCaseId: "TC01",
    configuration: "PLAIN_COPILOT",
    promptHash: BENCHMARK_TEST_CASES[0]?.promptHash,
    repetitionNumber: 1,
    metrics: {
      totalLatencyMs: 8200,
      taskSuccess: true,
      qualityScore: 4.5
    }
  });

  assert.equal(result.importedRuns, 1);
  assert.equal(result.rejectedRuns, 0);

  const [run] = await service.listBenchmarkRuns();
  assert.equal(run?.metrics.actualInputTokens.value, null);
  assert.equal(run?.metrics.actualInputTokens.quality, "UNAVAILABLE");
  assert.equal(run?.metrics.actualOutputTokens.value, null);
  assert.equal(run?.metrics.estimatedTokensAvoided.value, null);
});

test("optimizer benchmark import references phase 1 run metrics", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.record(
    event({
      runMetric: runMetric({
        taskType: "CODE_SEARCH",
        llmRequired: false,
        executionPath: "DETERMINISTIC",
        modelTier: "NONE"
      })
    })
  );

  const [sourceRun] = await service.getRunMetrics();
  assert.ok(sourceRun);

  const result = await service.importBenchmarkRuns({
    testCaseId: "TC09",
    configuration: "TOKEN_OPTIMIZER",
    promptHash: BENCHMARK_TEST_CASES[8]?.promptHash,
    sourceRunId: sourceRun.runId,
    repetitionNumber: 1,
    repositoryCommitHash: "abc123",
    modelName: "gpt-5-mini"
  });

  assert.equal(result.importedRuns, 1);
  const [benchmarkRun] = await service.listBenchmarkRuns();
  assert.equal(benchmarkRun?.sourceRunId, sourceRun.runId);
  assert.equal(benchmarkRun?.metrics.optimizerLlmInvocationAvoided.value, true);
  assert.equal(
    benchmarkRun?.metrics.estimatedContextBefore.value,
    sourceRun.contextBeforeEstimatedTokens.value
  );
});

test("valid pairing is classified correctly", () => {
  const promptHash = BENCHMARK_TEST_CASES[0]?.promptHash ?? "prompt";
  const pairs = pairBenchmarkRuns([
    plainRun({ promptHash, repositoryCommitHash: "abc", modelName: "gpt-5" }),
    optimizerRun({ testCaseId: "TC01", promptHash, repositoryCommitHash: "abc", modelName: "gpt-5" })
  ]);

  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]?.status, "VALID");
});

test("missing model produces partial pairing", () => {
  const promptHash = BENCHMARK_TEST_CASES[0]?.promptHash ?? "prompt";
  const [pair] = pairBenchmarkRuns([
    plainRun({ promptHash, repositoryCommitHash: "abc", modelName: null }),
    optimizerRun({ testCaseId: "TC01", promptHash, repositoryCommitHash: "abc", modelName: "gpt-5" })
  ]);

  assert.equal(pair?.status, "PARTIAL");
});

test("prompt mismatch is invalid", () => {
  const [pair] = pairBenchmarkRuns([
    plainRun({ promptHash: "plain-prompt", repositoryCommitHash: "abc", modelName: "gpt-5" }),
    optimizerRun({ testCaseId: "TC01", promptHash: "optimizer-prompt", repositoryCommitHash: "abc", modelName: "gpt-5" })
  ]);

  assert.equal(pair?.status, "INVALID");
});

test("commit mismatch is invalid", () => {
  const promptHash = BENCHMARK_TEST_CASES[0]?.promptHash ?? "prompt";
  const [pair] = pairBenchmarkRuns([
    plainRun({ promptHash, repositoryCommitHash: "abc", modelName: "gpt-5" }),
    optimizerRun({ testCaseId: "TC01", promptHash, repositoryCommitHash: "def", modelName: "gpt-5" })
  ]);

  assert.equal(pair?.status, "INVALID");
});

test("model mismatch is invalid", () => {
  const promptHash = BENCHMARK_TEST_CASES[0]?.promptHash ?? "prompt";
  const [pair] = pairBenchmarkRuns([
    plainRun({ promptHash, repositoryCommitHash: "abc", modelName: "gpt-5" }),
    optimizerRun({ testCaseId: "TC01", promptHash, repositoryCommitHash: "abc", modelName: "claude" })
  ]);

  assert.equal(pair?.status, "INVALID");
});

test("null latency keeps optimizer overhead unavailable", () => {
  const promptHash = BENCHMARK_TEST_CASES[0]?.promptHash ?? "prompt";
  const [pair] = pairBenchmarkRuns([
    plainRun({ promptHash, repositoryCommitHash: "abc", modelName: "gpt-5", totalLatencyMs: null }),
    optimizerRun({ testCaseId: "TC01", promptHash, repositoryCommitHash: "abc", modelName: "gpt-5", totalLatencyMs: 200 })
  ]);
  const aggregation = aggregateBenchmarkRuns([
    plainRun({ promptHash, repositoryCommitHash: "abc", modelName: "gpt-5", totalLatencyMs: null }),
    optimizerRun({ testCaseId: "TC01", promptHash, repositoryCommitHash: "abc", modelName: "gpt-5", totalLatencyMs: 200 })
  ], pair ? [pair] : []);

  assert.equal(pair?.metrics.optimizerOverheadMs.value, null);
  assert.equal(aggregation.averageOptimizerOverheadMs, null);
});

test("repeated runs pair by repetition number", () => {
  const promptHash = BENCHMARK_TEST_CASES[1]?.promptHash ?? "prompt";
  const pairs = pairBenchmarkRuns([
    plainRun({ testCaseId: "TC02", repetitionNumber: 1, promptHash }),
    optimizerRun({ testCaseId: "TC02", repetitionNumber: 1, promptHash }),
    plainRun({ testCaseId: "TC02", repetitionNumber: 2, promptHash }),
    optimizerRun({ testCaseId: "TC02", repetitionNumber: 2, promptHash })
  ]);

  assert.equal(pairs.length, 2);
  assert.deepEqual(pairs.map((pair) => pair.repetitionNumber), [1, 2]);
});

test("median p95 reduction llm avoidance model routing and coverage aggregate correctly", () => {
  const promptHash = BENCHMARK_TEST_CASES[0]?.promptHash ?? "prompt";
  const runs = [
    plainRun({
      testCaseId: "TC01",
      repetitionNumber: 1,
      promptHash,
      modelName: "gpt-5",
      repositoryCommitHash: "abc",
      actualInputTokens: null,
      actualOutputTokens: null,
      totalLatencyMs: 100
    }),
    optimizerRun({
      testCaseId: "TC01",
      repetitionNumber: 1,
      promptHash,
      modelName: "gpt-5",
      repositoryCommitHash: "abc",
      modelTier: "LIGHTWEIGHT",
      totalLatencyMs: 140,
      estimatedReductionPercent: 40,
      estimatedTokensAvoided: 60,
      optimizerLlmInvocationAvoided: true
    }),
    plainRun({
      testCaseId: "TC02",
      repetitionNumber: 1,
      promptHash: BENCHMARK_TEST_CASES[1]?.promptHash ?? "prompt-2",
      modelName: "gpt-5",
      repositoryCommitHash: "abc",
      actualInputTokens: 200,
      actualOutputTokens: 50,
      totalLatencyMs: 150
    }),
    optimizerRun({
      testCaseId: "TC02",
      repetitionNumber: 1,
      promptHash: BENCHMARK_TEST_CASES[1]?.promptHash ?? "prompt-2",
      modelName: "gpt-5",
      repositoryCommitHash: "abc",
      modelTier: "ADVANCED",
      totalLatencyMs: 190,
      estimatedReductionPercent: 60,
      estimatedTokensAvoided: 120,
      optimizerLlmInvocationAvoided: false
    }),
    plainRun({
      testCaseId: "TC03",
      repetitionNumber: 1,
      promptHash: BENCHMARK_TEST_CASES[2]?.promptHash ?? "prompt-3",
      modelName: "gpt-5",
      repositoryCommitHash: "abc",
      totalLatencyMs: 130
    }),
    optimizerRun({
      testCaseId: "TC03",
      repetitionNumber: 1,
      promptHash: BENCHMARK_TEST_CASES[2]?.promptHash ?? "prompt-3",
      modelName: "gpt-5",
      repositoryCommitHash: "abc",
      modelTier: "NONE",
      totalLatencyMs: 220,
      estimatedReductionPercent: 80,
      estimatedTokensAvoided: 200,
      optimizerLlmInvocationAvoided: true
    })
  ];

  const pairs = pairBenchmarkRuns(runs);
  const aggregation = aggregateBenchmarkRuns(runs, pairs);

  assert.equal(aggregation.pairedRuns, 3);
  assert.equal(aggregation.validPairs, 3);
  assert.equal(aggregation.medianEstimatedReductionPercent, 60);
  assert.equal(aggregation.p95EstimatedReductionPercent, 80);
  assert.equal(aggregation.totalEstimatedTokensAvoided, 380);
  assert.equal(aggregation.llmInvocationsAvoided, 2);
  assert.equal(aggregation.llmInvocationAvoidancePercent, (2 / 3) * 100);
  assert.equal(aggregation.modelRoutingPercents.NONE, (1 / 3) * 100);
  assert.equal(aggregation.modelRoutingPercents.LIGHTWEIGHT, (1 / 3) * 100);
  assert.equal(aggregation.modelRoutingPercents.ADVANCED, (1 / 3) * 100);
  assert.equal(aggregation.comparisonCoveragePercent, 100);
  assert.equal(aggregation.actualCopilotTokenCoveragePercent, (1 / 3) * 100);
  assert.equal(aggregation.averageOptimizerOverheadMs, 170 / 3);
});

test("privacy safe serialization hashes imported workspace identity", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  await service.importBenchmarkRuns({
    testCaseId: "TC01",
    configuration: "PLAIN_COPILOT",
    promptHash: BENCHMARK_TEST_CASES[0]?.promptHash,
    workspaceRoot: "/Users/testuser/private-project",
    repetitionNumber: 1,
    metrics: {
      totalLatencyMs: 10
    }
  });

  const raw = await fs.readFile(storagePath, "utf8");
  assert.equal(raw.includes("/Users/testuser/private-project"), false);
});

test("malformed baseline input is rejected", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = analyticsService(storagePath);

  const result = await service.importBenchmarkRuns({
    configuration: "PLAIN_COPILOT",
    repetitionNumber: 1
  });

  assert.equal(result.importedRuns, 0);
  assert.equal(result.rejectedRuns, 1);
  assert.equal(result.errors.length, 1);
});

function analyticsService(storagePath: string) {
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  return createAnalyticsService(config, storagePath);
}

function event(overrides: Partial<OptimizationEvent> = {}): OptimizationEvent {
  return {
    timestamp: Date.now(),
    taskType: "CODE_SEARCH" as const,
    complexity: "SIMPLE" as const,
    deterministicCandidate: true,
    executionPath: "DETERMINISTIC" as const,
    recommendedModelTier: "NONE" as const,
    scriptsUsed: ["repository_search"],
    providersUsed: [],
    MCPsRecommended: [],
    contextBeforeEstimate: { value: 100, quality: "ESTIMATED" as const },
    contextAfterEstimate: { value: 20, quality: "ESTIMATED" as const },
    estimatedTokensAvoided: { value: 80, quality: "ESTIMATED" as const },
    taskBoundaryDetected: false,
    durationMs: 10,
    success: true,
    ...overrides
  };
}

function runMetric(overrides: Partial<Parameters<typeof createRunMetric>[0]> = {}) {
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

function plainRun(overrides: {
  readonly testCaseId?: string;
  readonly repetitionNumber?: number;
  readonly promptHash?: string;
  readonly repositoryCommitHash?: string | null;
  readonly modelName?: string | null;
  readonly actualInputTokens?: number | null;
  readonly actualOutputTokens?: number | null;
  readonly totalLatencyMs?: number | null;
}) {
  return {
    schemaVersion: 1 as const,
    runId: `plain-${Math.random()}`,
    sourceRunId: null,
    testCaseId: overrides.testCaseId ?? "TC01",
    configuration: "PLAIN_COPILOT" as const,
    timestamp: 1,
    repositoryCommitHash: overrides.repositoryCommitHash ?? null,
    workspaceIdHash: null,
    taskType: "ARCHITECTURE" as const,
    modelName: overrides.modelName ?? null,
    modelTier: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
    promptHash: overrides.promptHash ?? "prompt",
    runSequence: 1,
    repetitionNumber: overrides.repetitionNumber ?? 1,
    startingStateId: null,
    mcpConfigurationId: null,
    qualityMethodology: null,
    qualityDimensions: [],
    selectedFiles: [],
    selectedSymbols: [],
    expectedInteractionCount: 1,
    metrics: {
      actualInputTokens: metric(overrides.actualInputTokens ?? null),
      actualOutputTokens: metric(overrides.actualOutputTokens ?? null),
      totalLatencyMs: metric(overrides.totalLatencyMs === undefined ? 100 : overrides.totalLatencyMs),
      taskSuccess: { value: "SUCCESS" as const, quality: "IMPORTED" as const, source: "test" },
      qualityScore: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      retryCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      interactionCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      extraInteractionCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      timeToFirstResultMs: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      timeToSuccessfulResultMs: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      taskDurationMs: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      firstAttemptSuccess: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      developerInterventionCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      deterministicCompletion: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      repositoryExplorationCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      llmInvocationCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      contextReductionPercent: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      fileSelectionRate: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      inspectionEfficiency: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      filesAvoided: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      fileRetrievalPrecision: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      fileRetrievalRecall: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      symbolRetrievalPrecision: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      symbolRetrievalRecall: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      retrievalPrecision: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      retrievalRecall: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      contextEfficiency: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      estimatedContextBefore: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      estimatedContextAfter: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      estimatedTokensAvoided: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      estimatedReductionPercent: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      optimizerLlmInvocationAvoided: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      deterministicExecution: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      llmRequired: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      executionPath: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      filesConsidered: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      filesInspected: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      filesSelected: { value: null, quality: "UNAVAILABLE" as const, source: "test" }
    }
  };
}

function optimizerRun(overrides: {
  readonly testCaseId?: string;
  readonly repetitionNumber?: number;
  readonly promptHash?: string;
  readonly repositoryCommitHash?: string | null;
  readonly modelName?: string | null;
  readonly modelTier?: "NONE" | "LIGHTWEIGHT" | "AUTO" | "STANDARD" | "ADVANCED";
  readonly totalLatencyMs?: number | null;
  readonly estimatedReductionPercent?: number | null;
  readonly estimatedTokensAvoided?: number | null;
  readonly optimizerLlmInvocationAvoided?: boolean | null;
}) {
  return {
    schemaVersion: 1 as const,
    runId: `optimizer-${Math.random()}`,
    sourceRunId: "phase1-run",
    testCaseId: overrides.testCaseId ?? "TC01",
    configuration: "TOKEN_OPTIMIZER" as const,
    timestamp: 1,
    repositoryCommitHash: overrides.repositoryCommitHash ?? null,
    workspaceIdHash: null,
    taskType: "ARCHITECTURE" as const,
    modelName: overrides.modelName ?? null,
    modelTier: {
      value: overrides.modelTier ?? "STANDARD",
      quality: "AUTHORITATIVE" as const,
      source: "test"
    },
    promptHash: overrides.promptHash ?? "prompt",
    runSequence: 1,
    repetitionNumber: overrides.repetitionNumber ?? 1,
    startingStateId: null,
    mcpConfigurationId: null,
    qualityMethodology: null,
    qualityDimensions: [],
    selectedFiles: [],
    selectedSymbols: [],
    expectedInteractionCount: 1,
    metrics: {
      actualInputTokens: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      actualOutputTokens: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      totalLatencyMs: metric(overrides.totalLatencyMs === undefined ? 150 : overrides.totalLatencyMs),
      taskSuccess: { value: "SUCCESS" as const, quality: "AUTHORITATIVE" as const, source: "test" },
      qualityScore: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      retryCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      interactionCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      extraInteractionCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      timeToFirstResultMs: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      timeToSuccessfulResultMs: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      taskDurationMs: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      firstAttemptSuccess: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      developerInterventionCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      deterministicCompletion: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      repositoryExplorationCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      llmInvocationCount: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      contextReductionPercent: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      fileSelectionRate: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      inspectionEfficiency: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      filesAvoided: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      fileRetrievalPrecision: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      fileRetrievalRecall: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      symbolRetrievalPrecision: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      symbolRetrievalRecall: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      retrievalPrecision: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      retrievalRecall: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      contextEfficiency: { value: null, quality: "UNAVAILABLE" as const, source: "test" },
      estimatedContextBefore: metric(200),
      estimatedContextAfter: metric(80),
      estimatedTokensAvoided: metric(
        overrides.estimatedTokensAvoided === undefined ? 120 : overrides.estimatedTokensAvoided
      ),
      estimatedReductionPercent: metric(
        overrides.estimatedReductionPercent === undefined ? 60 : overrides.estimatedReductionPercent
      ),
      optimizerLlmInvocationAvoided: booleanMetric(
        overrides.optimizerLlmInvocationAvoided ?? false
      ),
      deterministicExecution: booleanMetric(false),
      llmRequired: booleanMetric(true),
      executionPath: {
        value: "STANDARD_MODEL" as const,
        quality: "AUTHORITATIVE" as const,
        source: "test"
      },
      filesConsidered: metric(4),
      filesInspected: metric(4),
      filesSelected: metric(2)
    }
  };
}

function metric(value: number | null) {
  return value === null
    ? { value: null, quality: "UNAVAILABLE" as const, source: "test" }
    : { value, quality: "IMPORTED" as const, source: "test" };
}

function booleanMetric(value: boolean | null) {
  return value === null
    ? { value: null, quality: "UNAVAILABLE" as const, source: "test" }
    : { value, quality: "AUTHORITATIVE" as const, source: "test" };
}

async function tempFile(name: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-benchmark-"));
  return path.join(dir, name);
}
