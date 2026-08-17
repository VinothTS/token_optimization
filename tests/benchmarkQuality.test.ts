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
import { BENCHMARK_TEST_CASES, validateGroundTruth } from "../src/benchmark";

const baseConfig = createDefaultConfig();

test("manual quality import records score task success and retries", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun } = await seedBenchmarkPair(service, "TC02");

  const result = await service.recordBenchmarkQuality({
    runId: plainRun.runId,
    source: "MANUAL",
    qualityScore: 4.7,
    taskSuccess: "SUCCESS",
    retryCount: 0,
    dimensions: {
      expectedReferencesFound: "PASS",
      relevance: "PASS"
    }
  });

  assert.equal(result.updatedRuns, 1);
  const [updated] = await service.listBenchmarkRuns();
  assert.equal(updated?.metrics.qualityScore.value, 4.7);
  assert.equal(updated?.metrics.qualityScore.quality, "MANUAL");
  assert.equal(updated?.metrics.taskSuccess.value, "SUCCESS");
  assert.equal(updated?.metrics.retryCount.value, 0);
});

test("invalid quality score is rejected", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun } = await seedBenchmarkPair(service, "TC02");

  const result = await service.recordBenchmarkQuality({
    runId: plainRun.runId,
    source: "MANUAL",
    qualityScore: 5.1
  });

  assert.equal(result.updatedRuns, 0);
  assert.equal(result.rejectedRuns, 1);
  assert.match(result.errors[0] ?? "", /qualityScore/);
});

test("invalid task success is rejected", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun } = await seedBenchmarkPair(service, "TC02");

  const result = await service.recordBenchmarkQuality({
    runId: plainRun.runId,
    taskSuccess: "DONE"
  });

  assert.equal(result.updatedRuns, 0);
  assert.equal(result.rejectedRuns, 1);
  assert.match(result.errors[0] ?? "", /taskSuccess/);
});

test("invalid quality dimension is rejected", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun } = await seedBenchmarkPair(service, "TC02");

  const result = await service.recordBenchmarkQuality({
    runId: plainRun.runId,
    dimensions: {
      unsupportedDimension: "PASS"
    }
  });

  assert.equal(result.updatedRuns, 0);
  assert.equal(result.rejectedRuns, 1);
  assert.match(result.errors[0] ?? "", /unsupported quality dimension/);
});

test("ground truth validation rejects absolute paths", () => {
  const result = validateGroundTruth({
    requiredFiles: ["/Users/testuser/private-project/src/analytics/index.ts"]
  });

  assert.equal(result.ok, false);
});

test("retrieval precision and recall are computed from ground truth", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { optimizerRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality({
    runId: optimizerRun.runId,
    source: "MANUAL",
    dimensions: {
      expectedReferencesFound: "PASS",
      relevance: "PASS"
    },
    selectedFiles: [
      "src/context/index.ts",
      "src/pipeline/index.ts",
      "docs/extra.md"
    ]
  });

  const runs = await service.listBenchmarkRuns();
  const run = runs.find((candidate) => candidate.runId === optimizerRun.runId);
  assert.equal(run?.metrics.fileRetrievalPrecision.value, (2 / 3) * 100);
  assert.equal(run?.metrics.fileRetrievalRecall.value, (2 / 3) * 100);
  assert.equal(run?.metrics.retrievalPrecision.value, (2 / 3) * 100);
  assert.equal(run?.metrics.contextEfficiency.value, (2 / 3) * 100);
  assert.equal(run?.metrics.contextEfficiency.quality, "ESTIMATED");
});

test("zero selected files does not divide by zero", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { optimizerRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality({
    runId: optimizerRun.runId,
    source: "MANUAL",
    selectedFiles: []
  });

  const run = (await service.listBenchmarkRuns()).find(
    (candidate) => candidate.runId === optimizerRun.runId
  );
  assert.equal(run?.metrics.fileRetrievalPrecision.value, null);
  assert.equal(run?.metrics.fileRetrievalRecall.value, 0);
});

test("missing ground truth keeps retrieval metrics unavailable", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun } = await seedBenchmarkPair(service, "TC06");

  await service.recordBenchmarkQuality({
    runId: plainRun.runId,
    source: "MANUAL",
    selectedFiles: ["logs/app.log"]
  });

  const run = (await service.listBenchmarkRuns()).find(
    (candidate) => candidate.runId === plainRun.runId
  );
  assert.equal(run?.metrics.fileRetrievalPrecision.value, null);
  assert.equal(run?.metrics.retrievalRecall.value, null);
});

test("quality delta and task success delta aggregate correctly", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun, optimizerRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality([
    {
      runId: plainRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: 4.5,
      taskSuccess: "SUCCESS",
      dimensions: {
        expectedReferencesFound: "PASS",
        relevance: "PASS"
      },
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
      qualityScore: 4.3,
      taskSuccess: "PARTIAL",
      dimensions: {
        expectedReferencesFound: "PASS",
        relevance: "PARTIAL"
      },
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
  assert.ok(Math.abs((report.aggregation.averageQualityDelta ?? 0) - (-0.2)) < 1e-9);
  assert.equal(report.aggregation.plainTaskSuccessRate, 100);
  assert.equal(report.aggregation.optimizerTaskSuccessRate, 0);
  assert.equal(report.aggregation.taskSuccessDeltaPercentagePoints, -100);
});

test("retry-rate delta aggregates correctly", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun, optimizerRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality([
    {
      runId: plainRun.runId,
      source: "MANUAL",
      retryCount: 0
    },
    {
      runId: optimizerRun.runId,
      source: "MANUAL",
      retryCount: 1
    }
  ]);

  const report = await service.getBenchmarkReport();
  assert.equal(report.aggregation.plainRetryRate, 0);
  assert.equal(report.aggregation.optimizerRetryRate, 100);
  assert.equal(report.aggregation.retryRateDelta, 100);
});

test("quality guardrails report preserved degraded and insufficient data", async () => {
  const preserved = analyticsService(await tempFile("preserved.json"));
  const degraded = analyticsService(await tempFile("degraded.json"));
  const insufficient = analyticsService(await tempFile("insufficient.json"));

  await seedAndScoreComparablePair(preserved, {
    testCaseId: "TC02",
    plainScore: 4.5,
    optimizerScore: 4.4,
    plainSuccess: "SUCCESS",
    optimizerSuccess: "SUCCESS",
    selectedFiles: [
      "src/context/index.ts",
      "src/pipeline/index.ts",
      "src/integrations/index.ts"
    ]
  });

  await seedAndScoreComparablePair(degraded, {
    testCaseId: "TC02",
    plainScore: 4.8,
    optimizerScore: 3.9,
    plainSuccess: "SUCCESS",
    optimizerSuccess: "FAILURE",
    selectedFiles: ["src/context/index.ts"]
  });

  await seedBenchmarkPair(insufficient, "TC02");

  assert.equal((await preserved.getBenchmarkReport()).aggregation.qualityPreservationStatus, "QUALITY_PRESERVED");
  assert.equal((await degraded.getBenchmarkReport()).aggregation.qualityPreservationStatus, "QUALITY_DEGRADED");
  assert.equal((await insufficient.getBenchmarkReport()).aggregation.qualityPreservationStatus, "INSUFFICIENT_DATA");
});

test("quality coverage and missing quality values remain visible", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun, optimizerRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality({
    runId: plainRun.runId,
    source: "MANUAL",
    qualityScore: 4.2
  });

  const report = await service.getBenchmarkReport();
  assert.equal(report.aggregation.qualityCoveragePercent, 50);
  assert.equal(report.aggregation.averageQualityDelta, null);
  assert.equal(report.summary.averageQualityDelta.value, null);
  assert.ok(optimizerRun.runId.length > 0);
});

test("mixed quality methodologies are flagged as not comparable", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun, optimizerRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality([
    {
      runId: plainRun.runId,
      source: "MANUAL",
      qualityMethodology: "manual-rubric-a",
      qualityScore: 4.5
    },
    {
      runId: optimizerRun.runId,
      source: "IMPORTED",
      qualityMethodology: "manual-rubric-b",
      qualityScore: 4.4
    }
  ]);

  const report = await service.getBenchmarkReport();
  assert.equal(report.pairs[0]?.metrics.qualityComparable.value, false);
  assert.equal(report.aggregation.averageQualityDelta, null);
});

test("privacy safe quality export contains no prompt text or absolute paths", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const { plainRun } = await seedBenchmarkPair(service, "TC02");

  await service.recordBenchmarkQuality({
    runId: plainRun.runId,
    source: "MANUAL",
    qualityScore: 4.5,
    selectedFiles: ["src/context/index.ts"]
  });

  const payload = await service.exportBenchmark({ includeRuns: true, includePairs: true });
  const raw = JSON.stringify(payload);

  assert.equal(raw.includes("/Users/testuser/private-project"), false);
  assert.equal(raw.includes("Find all files related to context optimization"), false);
});

function analyticsService(storagePath: string) {
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  return createAnalyticsService(config, storagePath);
}

async function seedAndScoreComparablePair(
  service: ReturnType<typeof analyticsService>,
  input: {
    readonly testCaseId: string;
    readonly plainScore: number;
    readonly optimizerScore: number;
    readonly plainSuccess: "SUCCESS" | "PARTIAL" | "FAILURE";
    readonly optimizerSuccess: "SUCCESS" | "PARTIAL" | "FAILURE";
    readonly selectedFiles: readonly string[];
  }
): Promise<void> {
  const { plainRun, optimizerRun } = await seedBenchmarkPair(service, input.testCaseId);
  await service.recordBenchmarkQuality([
    {
      runId: plainRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: input.plainScore,
      taskSuccess: input.plainSuccess,
      selectedFiles: input.selectedFiles,
      selectedSymbols: [
        "createDeterministicContextOptimizer",
        "ProviderAwareContextOptimizer"
      ],
      dimensions: {
        expectedReferencesFound: "PASS",
        relevance: "PASS"
      }
    },
    {
      runId: optimizerRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: input.optimizerScore,
      taskSuccess: input.optimizerSuccess,
      selectedFiles: input.selectedFiles,
      selectedSymbols: [
        "createDeterministicContextOptimizer",
        "ProviderAwareContextOptimizer"
      ],
      dimensions: {
        expectedReferencesFound: "PASS",
        relevance: "PASS"
      }
    }
  ]);
}

async function seedBenchmarkPair(
  service: ReturnType<typeof analyticsService>,
  testCaseId: string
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
        totalOptimizationLatencyMs: 25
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
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-benchmark-quality-"));
  return path.join(dir, name);
}
