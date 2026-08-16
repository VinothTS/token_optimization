import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import {
  createAnalyticsService,
  createRunMetric,
  type OptimizationEvent,
  type TeamScaleProjectionInput
} from "../src/analytics";
import { BENCHMARK_TEST_CASES } from "../src/benchmark";

const baseConfig = createDefaultConfig();

test("effective optimizer users monthly task volume annual task volume and scenario comparisons are projected", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4, [
    { modelTier: "NONE", executionPath: "DETERMINISTIC", llmRequired: false },
    { modelTier: "LIGHTWEIGHT", executionPath: "LIGHTWEIGHT_MODEL", llmRequired: true },
    { modelTier: "STANDARD", executionPath: "STANDARD_MODEL", llmRequired: true },
    { modelTier: "ADVANCED", executionPath: "ADVANCED_MODEL", llmRequired: true }
  ]);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.scenario.effectiveOptimizerUsers.value, 42);
  assert.equal(projection.scenario.monthlyDeveloperTasks.value, 20000);
  assert.equal(projection.scenario.effectiveOptimizerTasksPerMonth.value, 8400);
  assert.equal(projection.scenario.effectiveOptimizerTasksPerYear.value, 100800);
  assert.equal(projection.scenarioComparisons.length, 4);
  assert.equal(projection.scenarioComparisons[2]?.scenarioId, "LARGE_TEAM");
});

test("zero developers zero tasks and zero adoption produce zero projections", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 0,
      tasksPerDeveloperPerDay: 0,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 0,
      optimizerUsageRatePercent: 100
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.scenario.effectiveOptimizerUsers.value, 0);
  assert.equal(projection.scenario.effectiveOptimizerTasksPerMonth.value, 0);
  assert.equal(projection.context.monthlyEstimatedContextTokensAvoided.value, 0);
  assert.equal(projection.llmAvoidance.monthlyLlmInvocationsAvoided.value, 0);
});

test("100 percent adoption and usage projects all task volume through optimizer", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 50,
      tasksPerDeveloperPerDay: 8,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 100,
      optimizerUsageRatePercent: 100
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.scenario.effectiveOptimizerUsers.value, 50);
  assert.equal(projection.scenario.effectiveOptimizerTasksPerMonth.value, 8000);
});

test("context scale projection uses measured per-task benchmark estimates", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.context.monthlyEstimatedContextBefore.value, 1008000);
  assert.equal(projection.context.monthlyEstimatedContextAfter.value, 336000);
  assert.equal(projection.context.monthlyEstimatedContextTokensAvoided.value, 672000);
  assert.equal(projection.context.annualEstimatedContextTokensAvoided.value, 8064000);
});

test("llm avoidance and model routing projections scale observed optimizer decisions", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4, [
    { modelTier: "NONE", executionPath: "DETERMINISTIC", llmRequired: false },
    { modelTier: "LIGHTWEIGHT", executionPath: "LIGHTWEIGHT_MODEL", llmRequired: true },
    { modelTier: "STANDARD", executionPath: "STANDARD_MODEL", llmRequired: true },
    { modelTier: "ADVANCED", executionPath: "ADVANCED_MODEL", llmRequired: true }
  ]);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 10,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 10,
      adoptionRatePercent: 100,
      optimizerUsageRatePercent: 100
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.llmAvoidance.monthlyLlmInvocationsAvoided.value, 250);
  assert.equal(projection.modelRouting.NONE.value, 250);
  assert.equal(projection.modelRouting.LIGHTWEIGHT.value, 250);
  assert.equal(projection.modelRouting.STANDARD.value, 250);
  assert.equal(projection.modelRouting.ADVANCED.value, 250);
});

test("retry interaction and time delta projections are derived from benchmark productivity evidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 10,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 10,
      adoptionRatePercent: 100,
      optimizerUsageRatePercent: 100
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.productivity.monthlyRetriesAvoided.value, 1000);
  assert.equal(projection.productivity.monthlyExtraInteractionsAvoided.value, 3000);
  assert.equal(projection.productivity.monthlyTaskTimeDeltaMs.value, 60000000);
  assert.equal(projection.productivity.monthlyTaskTimeDeltaHours.value, 16.666666666666668);
});

test("optional developer effort estimate uses explicit assumptions only", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 10,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 10,
      adoptionRatePercent: 100,
      optimizerUsageRatePercent: 100,
      averageMinutesPerRetry: 2,
      averageMinutesPerExtraInteraction: 1
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.productivity.estimatedDeveloperMinutesAvoided.value, 5000);
  assert.equal(projection.productivity.estimatedDeveloperHoursAvoided.value, 83.33333333333333);
});

test("missing effort assumptions keep developer effort estimate unavailable", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 10,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 10,
      adoptionRatePercent: 100,
      optimizerUsageRatePercent: 100,
      averageMinutesPerRetry: 2
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.productivity.estimatedDeveloperMinutesAvoided.value, null);
  assert.equal(projection.productivity.estimatedDeveloperHoursAvoided.value, null);
});

test("cost scenario uses explicit assumptions and remains hypothetical", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60,
      averageInputPricePerMillionTokens: 2.5,
      averageOutputPricePerMillionTokens: 10
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.costScenario.status, "ESTIMATED_SCENARIO");
  assert.equal(projection.costScenario.baselineEstimatedCost.value, 2.52);
  assert.ok(
    Math.abs((projection.costScenario.optimizerEstimatedCost.value ?? 0) - 0.84) < 1e-9
  );
  assert.ok(
    Math.abs((projection.costScenario.estimatedCostDifference.value ?? 0) - 1.68) < 1e-9
  );
  assert.equal(projection.costScenario.actualCopilotBillingSavingsStatus, "UNAVAILABLE");
});

test("cost scenario is unavailable without explicit pricing assumptions", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.costScenario.status, "UNAVAILABLE");
  assert.equal(projection.costScenario.baselineEstimatedCost.value, null);
});

test("monthly and annual llm avoidance projection are both available", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4, [
    { modelTier: "NONE", executionPath: "DETERMINISTIC", llmRequired: false },
    { modelTier: "STANDARD", executionPath: "STANDARD_MODEL", llmRequired: true },
    { modelTier: "STANDARD", executionPath: "STANDARD_MODEL", llmRequired: true },
    { modelTier: "STANDARD", executionPath: "STANDARD_MODEL", llmRequired: true }
  ]);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 10,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 10,
      adoptionRatePercent: 100,
      optimizerUsageRatePercent: 100
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.llmAvoidance.monthlyLlmInvocationsAvoided.value, 250);
  assert.equal(projection.llmAvoidance.annualLlmInvocationsAvoided.value, 3000);
});

test("sensitivity analysis covers adoption and usage scenarios", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });
  const projection = report.scaleProjection;

  assert.ok(projection);
  assert.equal(projection.sensitivityAnalysis.length, 16);
  assert.equal(
    projection.sensitivityAnalysis.some(
      (item) =>
        item.adoptionRatePercent === 25 && item.optimizerUsageRatePercent === 25
    ),
    true
  );
  assert.equal(
    projection.sensitivityAnalysis.some(
      (item) =>
        item.adoptionRatePercent === 100 && item.optimizerUsageRatePercent === 100
    ),
    true
  );
});

test("projection confidence is high with strong preserved evidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 20);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });

  assert.equal(report.scaleProjection?.confidence.classification, "HIGH");
});

test("projection confidence is medium with moderate preserved evidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 10);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });

  assert.equal(report.scaleProjection?.confidence.classification, "MEDIUM");
});

test("projection confidence is low with limited preserved evidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 5);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });

  assert.equal(report.scaleProjection?.confidence.classification, "LOW");
});

test("projection confidence is insufficient data when evidence is too small", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 2);

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });

  assert.equal(report.scaleProjection?.confidence.classification, "INSUFFICIENT_DATA");
});

test("quality degradation lowers projection confidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 10, undefined, {
    plainQualityScore: 4.8,
    optimizerQualityScore: 2.5,
    optimizerTaskSuccess: "FAILURE"
  });

  const report = await service.getBenchmarkReport({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });

  assert.equal(report.scaleProjection?.confidence.classification, "LOW");
});

test("privacy safe export includes projection without identifiers or paths", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  const payload = await service.exportBenchmark({
    projection: scenario({
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60
    })
  });
  const raw = JSON.stringify(payload);

  assert.ok(payload.scaleProjection);
  assert.equal(raw.includes("/workspace"), false);
  assert.equal(raw.includes("/Users"), false);
});

test("invalid projection assumptions are rejected", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  await seedProjectionDataset(service, 4);

  await assert.rejects(
    () =>
      service.getBenchmarkReport({
        projection: scenario({
          developerCount: -1,
          tasksPerDeveloperPerDay: 10,
          workingDaysPerMonth: 20,
          adoptionRatePercent: 70,
          optimizerUsageRatePercent: 60
        })
      }),
    /developerCount must be a non-negative number/
  );

  await assert.rejects(
    () =>
      service.getBenchmarkReport({
        projection: scenario({
          developerCount: 100,
          tasksPerDeveloperPerDay: 10,
          workingDaysPerMonth: 20,
          adoptionRatePercent: 101,
          optimizerUsageRatePercent: 60
        })
      }),
    /adoptionRatePercent must be between 0 and 100/
  );
});

function analyticsService(storagePath: string) {
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  return createAnalyticsService(config, storagePath);
}

function scenario(
  overrides: Omit<TeamScaleProjectionInput, "scenarioId"> &
    Partial<Pick<TeamScaleProjectionInput, "scenarioId">>
): TeamScaleProjectionInput {
  const developerCount = overrides.developerCount;
  return {
    scenarioId:
      overrides.scenarioId ??
      (developerCount === 50
        ? "SMALL_TEAM"
        : developerCount === 100
          ? "MEDIUM_TEAM"
          : developerCount === 500
            ? "LARGE_TEAM"
            : developerCount === 1000
              ? "ENTERPRISE"
              : "CUSTOM"),
    ...overrides
  };
}

async function seedProjectionDataset(
  service: ReturnType<typeof analyticsService>,
  pairCount: number,
  optimizerModes?: ReadonlyArray<{
    readonly modelTier: Parameters<typeof createRunMetric>[0]["modelTier"];
    readonly executionPath: Parameters<typeof createRunMetric>[0]["executionPath"];
    readonly llmRequired: boolean;
  }>,
  qualityOverrides?: {
    readonly plainQualityScore?: number;
    readonly optimizerQualityScore?: number;
    readonly plainTaskSuccess?: "SUCCESS" | "PARTIAL" | "FAILURE";
    readonly optimizerTaskSuccess?: "SUCCESS" | "PARTIAL" | "FAILURE";
  }
) {
  for (let index = 0; index < pairCount; index += 1) {
    const mode = optimizerModes?.[index % (optimizerModes.length || 1)];
    await seedBenchmarkPair(service, index + 1, mode, qualityOverrides);
  }
}

async function seedBenchmarkPair(
  service: ReturnType<typeof analyticsService>,
  repetitionNumber: number,
  optimizerMode?: {
    readonly modelTier: Parameters<typeof createRunMetric>[0]["modelTier"];
    readonly executionPath: Parameters<typeof createRunMetric>[0]["executionPath"];
    readonly llmRequired: boolean;
  },
  qualityOverrides?: {
    readonly plainQualityScore?: number;
    readonly optimizerQualityScore?: number;
    readonly plainTaskSuccess?: "SUCCESS" | "PARTIAL" | "FAILURE";
    readonly optimizerTaskSuccess?: "SUCCESS" | "PARTIAL" | "FAILURE";
  }
) {
  const testCase = BENCHMARK_TEST_CASES.find((candidate) => candidate.testCaseId === "TC02");
  assert.ok(testCase);

  await service.record(
    event({
      taskType: testCase.expectedTaskType,
      runMetric: createRunMetric({
        workspaceRoot: "/workspace",
        taskType: testCase.expectedTaskType,
        deterministicCandidate: optimizerMode?.llmRequired === false,
        llmRequired: optimizerMode?.llmRequired ?? true,
        executionPath: optimizerMode?.executionPath ?? "STANDARD_MODEL",
        modelTier: optimizerMode?.modelTier ?? "STANDARD",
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

  const runsBeforeImport = await service.getRunMetrics();
  const sourceRun = runsBeforeImport[runsBeforeImport.length - 1];
  assert.ok(sourceRun);

  await service.importBenchmarkRuns([
    {
      testCaseId: "TC02",
      configuration: "PLAIN_COPILOT",
      promptHash: testCase.promptHash,
      repetitionNumber,
      repositoryCommitHash: "abc123",
      modelName: "gpt-5-mini"
    },
    {
      testCaseId: "TC02",
      configuration: "TOKEN_OPTIMIZER",
      promptHash: testCase.promptHash,
      sourceRunId: sourceRun.runId,
      repetitionNumber,
      repositoryCommitHash: "abc123",
      modelName: "gpt-5-mini"
    }
  ]);

  const importedRuns = await service.listBenchmarkRuns();
  const plainRun = importedRuns.find(
    (run) =>
      run.configuration === "PLAIN_COPILOT" && run.repetitionNumber === repetitionNumber
  );
  const optimizerRun = importedRuns.find(
    (run) =>
      run.configuration === "TOKEN_OPTIMIZER" && run.repetitionNumber === repetitionNumber
  );
  assert.ok(plainRun);
  assert.ok(optimizerRun);

  await service.recordBenchmarkQuality([
    {
      runId: plainRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: qualityOverrides?.plainQualityScore ?? 4.4,
      taskSuccess: qualityOverrides?.plainTaskSuccess ?? "SUCCESS",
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
      qualityScore: qualityOverrides?.optimizerQualityScore ?? 4.5,
      taskSuccess: qualityOverrides?.optimizerTaskSuccess ?? "SUCCESS",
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
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-benchmark-scale-"));
  return path.join(dir, name);
}
