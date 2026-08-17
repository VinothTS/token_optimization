import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import {
  createAnalyticsService,
  createRunMetric,
  type BenchmarkExperiment,
  type OptimizationEvent
} from "../src/analytics";
import { BENCHMARK_TEST_CASES } from "../src/benchmark";

const baseConfig = createDefaultConfig();

test("experiment creation defaults to 100 target runs", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "phase-6-default",
    workspaceRoot: "/workspace"
  });

  assert.equal(experiment.targetRepetitions, 5);
  assert.equal(experiment.plainCopilotTargetRuns, 50);
  assert.equal(experiment.optimizerTargetRuns, 50);
  assert.equal(experiment.testCaseIds.length, 10);
});

test("custom repetition count and run-slot generation are supported", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "phase-6-custom",
    testCaseIds: ["TC01", "TC02"],
    targetRepetitions: 3
  });
  const report = await service.getBenchmarkReport({ experimentId: experiment.experimentId });

  assert.equal(experiment.plainCopilotTargetRuns, 6);
  assert.equal(experiment.optimizerTargetRuns, 6);
  assert.equal(report.slots?.length, 12);
});

test("benchmark completeness tracks missing and recorded runs", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "phase-6-completion",
    testCaseIds: ["TC02"],
    targetRepetitions: 2
  });

  await seedBenchmarkPair(service, experiment, 1);
  const report = await service.getBenchmarkReport({ experimentId: experiment.experimentId });

  assert.equal(report.completion?.expectedRuns, 4);
  assert.equal(report.completion?.recordedRuns, 2);
  assert.equal(report.completion?.missingRuns, 2);
  assert.equal(report.slots?.filter((slot) => slot.status === "VALID").length, 2);
  assert.equal(report.slots?.filter((slot) => slot.status === "PENDING").length, 2);
});

test("controlled partial and uncontrolled comparisons are classified", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const controlled = await service.createBenchmarkExperiment({
    experimentName: "controlled",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });
  await seedBenchmarkPair(service, controlled, 1);

  const partial = await service.createBenchmarkExperiment({
    experimentName: "partial",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });
  await seedBenchmarkPair(service, partial, 1, {
    plainModelName: null
  });

  const uncontrolled = await service.createBenchmarkExperiment({
    experimentName: "uncontrolled",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });
  await seedBenchmarkPair(service, uncontrolled, 1, {
    optimizerCacheState: "WARM"
  });

  assert.equal(
    (await service.getBenchmarkReport({ experimentId: controlled.experimentId })).pairs[0]
      ?.controlClassification,
    "CONTROLLED"
  );
  assert.equal(
    (await service.getBenchmarkReport({ experimentId: partial.experimentId })).pairs[0]
      ?.controlClassification,
    "PARTIALLY_CONTROLLED"
  );
  assert.equal(
    (await service.getBenchmarkReport({ experimentId: uncontrolled.experimentId })).pairs[0]
      ?.controlClassification,
    "UNCONTROLLED"
  );
});

test("cache-state mismatches are validated", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "cache-mismatch",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });
  await seedBenchmarkPair(service, experiment, 1, {
    plainCacheState: "COLD",
    optimizerCacheState: "WARM"
  });

  const report = await service.getBenchmarkReport({ experimentId: experiment.experimentId });
  assert.equal(report.validation?.errors.includes("Cache-state mismatch detected."), true);
});

test("statistics compute mean median standard deviation p50 and p95", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "stats",
    testCaseIds: ["TC02"],
    targetRepetitions: 3
  });
  await seedBenchmarkPair(service, experiment, 1, { optimizerEstimatedReductionPercent: 40 });
  await seedBenchmarkPair(service, experiment, 2, { optimizerEstimatedReductionPercent: 60 });
  await seedBenchmarkPair(service, experiment, 3, { optimizerEstimatedReductionPercent: 80 });

  const stats = (await service.getBenchmarkReport({ experimentId: experiment.experimentId }))
    .statistics?.estimatedReductionPercent.allRuns;
  assert.ok(stats);
  assert.equal(stats.count, 3);
  assert.equal(stats.mean, 60);
  assert.equal(stats.median, 60);
  assert.equal(stats.p50, 60);
  assert.equal(stats.p95, 80);
  assert.ok((stats.standardDeviation ?? 0) > 0);
});

test("outliers are detected and retained in all-runs analysis", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "outliers",
    testCaseIds: ["TC02"],
    targetRepetitions: 7
  });
  const reductions = [10, 11, 12, 13, 14, 15, 100];
  for (const [index, reduction] of reductions.entries()) {
    await seedBenchmarkPair(service, experiment, index + 1, {
      optimizerEstimatedReductionPercent: reduction
    });
  }

  const stats = (await service.getBenchmarkReport({ experimentId: experiment.experimentId }))
    .statistics?.estimatedReductionPercent;
  assert.deepEqual(stats?.allRuns.outlierValues, [100]);
  assert.equal(stats?.filteredAnalysis.maximum, 15);
});

test("quality-preserving reduction and successful llm avoidance are reported", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "quality-preserving",
    testCaseIds: ["TC09"],
    targetRepetitions: 2
  });
  await seedBenchmarkPair(service, experiment, 1, {
    testCaseId: "TC09",
    deterministic: true
  });
  await seedBenchmarkPair(service, experiment, 2, {
    testCaseId: "TC09",
    deterministic: true,
    optimizerTaskSuccess: "FAILURE"
  });

  const aggregation = (await service.getBenchmarkReport({ experimentId: experiment.experimentId }))
    .aggregation;
  assert.equal(aggregation.qualityPreservingReductionPairCount, 1);
  assert.equal(aggregation.successfulLlmAvoidanceCount, 1);
});

test("evidence coverage confidence and hypothesis are derived from experiment evidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "confidence",
    testCaseIds: ["TC02"],
    targetRepetitions: 10
  });
  for (let repetition = 1; repetition <= 10; repetition += 1) {
    await seedBenchmarkPair(service, experiment, repetition);
  }

  const report = await service.getBenchmarkReport({ experimentId: experiment.experimentId });
  assert.ok((report.evidenceCoverage?.overallEvidenceCoverage.value ?? 0) > 60);
  assert.equal(report.confidence?.classification, "MEDIUM");
  assert.equal(report.hypothesis?.status, "SUPPORTED");
});

test("benchmark markdown and runbook are generated without local paths", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "reporting",
    testCaseIds: ["TC02"],
    targetRepetitions: 1,
    workspaceRoot: "/Users/testuser/private-project"
  });
  await seedBenchmarkPair(service, experiment, 1);

  const report = await service.getBenchmarkReport({ experimentId: experiment.experimentId });
  assert.ok(report.markdownReport?.includes("# BENCHMARK"));
  assert.ok(report.runbook?.includes("Runbook"));
  assert.equal(report.markdownReport?.includes("/Users/testuser/private-project"), false);
  assert.equal(report.runbook?.includes("/Users/testuser/private-project"), false);
});

test("privacy-safe export includes experiment metadata and report artifacts", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "export",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });
  await seedBenchmarkPair(service, experiment, 1);

  const payload = await service.exportBenchmark({
    experimentId: experiment.experimentId,
    includeRuns: true,
    includePairs: true
  });
  const raw = JSON.stringify(payload);

  assert.equal(payload.benchmarkExperiment?.experimentId, experiment.experimentId);
  assert.ok(payload.slots);
  assert.ok(payload.markdownReport);
  assert.equal(raw.includes("/workspace"), false);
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
  experiment: BenchmarkExperiment,
  repetitionNumber: number,
  overrides: {
    readonly testCaseId?: string;
    readonly plainModelName?: string | null;
    readonly plainCacheState?: "COLD" | "WARM" | "UNKNOWN";
    readonly optimizerCacheState?: "COLD" | "WARM" | "UNKNOWN";
    readonly optimizerEstimatedReductionPercent?: number;
    readonly deterministic?: boolean;
    readonly optimizerTaskSuccess?: "SUCCESS" | "PARTIAL" | "FAILURE";
  } = {}
) {
  const testCaseId = overrides.testCaseId ?? "TC02";
  const testCase = BENCHMARK_TEST_CASES.find((candidate) => candidate.testCaseId === testCaseId);
  assert.ok(testCase);

  await service.record(
    event({
      taskType: testCase.expectedTaskType,
      runMetric: createRunMetric({
        workspaceRoot: "/workspace",
        taskType: testCase.expectedTaskType,
        deterministicCandidate: overrides.deterministic ?? false,
        llmRequired: overrides.deterministic ? false : true,
        executionPath: overrides.deterministic ? "DETERMINISTIC" : "STANDARD_MODEL",
        modelTier: overrides.deterministic ? "NONE" : "STANDARD",
        platformRecommendation: "GITHUB_COPILOT",
        contextBeforeEstimatedTokens: 120,
        contextAfterEstimatedTokens:
          overrides.optimizerEstimatedReductionPercent === undefined
            ? 40
            : 120 - (120 * overrides.optimizerEstimatedReductionPercent) / 100,
        estimatedTokensAvoided:
          overrides.optimizerEstimatedReductionPercent === undefined
            ? 80
            : (120 * overrides.optimizerEstimatedReductionPercent) / 100,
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

  const sourceRuns = await service.getRunMetrics();
  const sourceRun = sourceRuns[sourceRuns.length - 1];
  assert.ok(sourceRun);

  await service.importBenchmarkRuns([
    {
      experimentId: experiment.experimentId,
      benchmarkConfigurationHash: experiment.benchmarkConfigurationHash,
      testCaseId,
      configuration: "PLAIN_COPILOT",
      promptHash: testCase.promptHash,
      workspaceRoot: "/workspace",
      repetitionNumber,
      repositoryCommitHash: "abc123",
      modelName: overrides.plainModelName === undefined ? "gpt-5-mini" : overrides.plainModelName,
      cacheState: overrides.plainCacheState ?? "COLD",
      mcpConfigurationId: experiment.mcpConfigurationHash,
      metrics: {
        totalLatencyMs: 90000,
        taskSuccess: "SUCCESS",
        qualityScore: 4.4,
        retryCount: 1,
        interactionCount: 4,
        timeToSuccessfulResultMs: 90000
      }
    },
    {
      experimentId: experiment.experimentId,
      benchmarkConfigurationHash: experiment.benchmarkConfigurationHash,
      testCaseId,
      configuration: "TOKEN_OPTIMIZER",
      promptHash: testCase.promptHash,
      sourceRunId: sourceRun.runId,
      repetitionNumber,
      repositoryCommitHash: "abc123",
      modelName: "gpt-5-mini",
      cacheState: overrides.optimizerCacheState ?? "COLD",
      mcpConfigurationId: experiment.mcpConfigurationHash
    }
  ]);

  const runs = await service.listBenchmarkRuns();
  const plainRun = runs.find(
    (run) =>
      run.experimentId === experiment.experimentId &&
      run.configuration === "PLAIN_COPILOT" &&
      run.repetitionNumber === repetitionNumber &&
      run.testCaseId === testCaseId
  );
  const optimizerRun = runs.find(
    (run) =>
      run.experimentId === experiment.experimentId &&
      run.configuration === "TOKEN_OPTIMIZER" &&
      run.repetitionNumber === repetitionNumber &&
      run.testCaseId === testCaseId
  );
  assert.ok(plainRun);
  assert.ok(optimizerRun);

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
        ...(testCase.groundTruth?.requiredFiles ?? [
          "src/context/index.ts",
          "src/pipeline/index.ts",
          "src/integrations/index.ts"
        ])
      ],
      selectedSymbols: [
        ...(testCase.groundTruth?.requiredSymbols ?? [
          "createDeterministicContextOptimizer",
          "ProviderAwareContextOptimizer"
        ])
      ]
    },
    {
      runId: optimizerRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: 4.5,
      taskSuccess: overrides.optimizerTaskSuccess ?? "SUCCESS",
      retryCount: 0,
      interactionCount: 1,
      timeToSuccessfulResultMs: 30000,
      selectedFiles: [
        ...(testCase.groundTruth?.requiredFiles ?? [
          "src/context/index.ts",
          "src/pipeline/index.ts",
          "src/integrations/index.ts"
        ])
      ],
      selectedSymbols: [
        ...(testCase.groundTruth?.requiredSymbols ?? [
          "createDeterministicContextOptimizer",
          "ProviderAwareContextOptimizer"
        ])
      ]
    }
  ]);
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
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-benchmark-experiment-"));
  return path.join(dir, name);
}
