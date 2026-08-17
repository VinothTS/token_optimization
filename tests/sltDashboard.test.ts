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
import {
  createSLTDashboardModel,
  createSLTSummaryPayload,
  renderSLTDashboardHtml,
  renderSLTDashboardText,
  renderSLTReportMarkdown
} from "../src/dashboard";

const baseConfig = createDefaultConfig();

test("slt dashboard derives headline metrics and scale assumptions from benchmark evidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "phase-7-slt",
    testCaseIds: ["TC02"],
    targetRepetitions: 3,
    workspaceRoot: "/workspace"
  });

  for (let repetition = 1; repetition <= 3; repetition += 1) {
    await seedBenchmarkPair(service, experiment, repetition, {
      optimizerEstimatedReductionPercent: 10
    });
  }

  const report = await service.getBenchmarkReport({
    experimentId: experiment.experimentId,
    projection: {
      scenarioId: "MEDIUM_TEAM",
      developerCount: 100,
      tasksPerDeveloperPerDay: 10,
      workingDaysPerMonth: 20,
      adoptionRatePercent: 70,
      optimizerUsageRatePercent: 60,
      averageInputPricePerMillionTokens: 12
    }
  });
  const model = createSLTDashboardModel(report);

  assert.equal(model.executiveStatus.status, "PARTIALLY_SUPPORTED");
  assert.equal(model.headlineKpis.length, 8);
  assert.equal(model.headlineKpis[0]?.label, "Estimated Context Reduction");
  assert.match(model.headlineKpis[0]?.value ?? "", /10\.0%/);
  assert.equal(
    model.headlineKpis.some((item) => item.label === "Evidence Confidence"),
    true
  );
  assert.equal(model.scaleSection.assumptions[0]?.value, "100");
  assert.equal(model.scaleSection.costRows[0]?.value, "UNAVAILABLE");
  assert.equal(
    model.scaleSection.costRows.some((row) => row.label === "Hypothetical Cost Scenario"),
    true
  );
});

test("slt dashboard preserves explicit zero values instead of converting them to N/A", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "zero-reduction",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });

  await seedBenchmarkPair(service, experiment, 1, {
    optimizerEstimatedReductionPercent: 0
  });

  const model = createSLTDashboardModel(
    await service.getBenchmarkReport({ experimentId: experiment.experimentId })
  );

  assert.equal(
    model.contextSection.rows.find((row) => row.label === "Median Estimated Context Reduction")
      ?.value,
    "0.0%"
  );
});

test("slt dashboard retains hypothesis statuses from benchmark evidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));

  const supported = await service.createBenchmarkExperiment({
    experimentName: "supported",
    testCaseIds: ["TC02"],
    targetRepetitions: 10
  });
  for (let repetition = 1; repetition <= 10; repetition += 1) {
    await seedBenchmarkPair(service, supported, repetition);
  }

  const partial = await service.createBenchmarkExperiment({
    experimentName: "partial",
    testCaseIds: ["TC02"],
    targetRepetitions: 3
  });
  for (let repetition = 1; repetition <= 3; repetition += 1) {
    await seedBenchmarkPair(service, partial, repetition, {
      optimizerEstimatedReductionPercent: 10
    });
  }

  const notSupported = await service.createBenchmarkExperiment({
    experimentName: "not-supported",
    testCaseIds: ["TC02"],
    targetRepetitions: 3
  });
  for (let repetition = 1; repetition <= 3; repetition += 1) {
    await seedBenchmarkPair(service, notSupported, repetition, {
      optimizerEstimatedReductionPercent: 0,
      optimizerQualityScore: 3.2,
      optimizerTaskSuccess: "FAILURE"
    });
  }

  const insufficient = await service.createBenchmarkExperiment({
    experimentName: "insufficient",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });

  assert.equal(
    createSLTDashboardModel(
      await service.getBenchmarkReport({ experimentId: supported.experimentId })
    ).executiveStatus.status,
    "SUPPORTED"
  );
  assert.equal(
    createSLTDashboardModel(
      await service.getBenchmarkReport({ experimentId: partial.experimentId })
    ).executiveStatus.status,
    "PARTIALLY_SUPPORTED"
  );
  assert.equal(
    createSLTDashboardModel(
      await service.getBenchmarkReport({ experimentId: notSupported.experimentId })
    ).executiveStatus.status,
    "NOT_SUPPORTED"
  );
  assert.equal(
    createSLTDashboardModel(
      await service.getBenchmarkReport({ experimentId: insufficient.experimentId })
    ).executiveStatus.status,
    "INSUFFICIENT_DATA"
  );
});

test("slt report and summary export stay privacy-safe and omit local paths", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "privacy",
    testCaseIds: ["TC02"],
    targetRepetitions: 1,
    workspaceRoot: "/Users/testuser/private-project"
  });
  await seedBenchmarkPair(service, experiment, 1);

  const model = createSLTDashboardModel(
    await service.getBenchmarkReport({
      experimentId: experiment.experimentId,
      projection: {
        scenarioId: "MEDIUM_TEAM",
        developerCount: 100,
        tasksPerDeveloperPerDay: 10,
        workingDaysPerMonth: 20,
        adoptionRatePercent: 70,
        optimizerUsageRatePercent: 60
      }
    })
  );

  const markdown = renderSLTReportMarkdown(model);
  const html = renderSLTDashboardHtml(model);
  const summary = JSON.stringify(createSLTSummaryPayload(model));

  assert.equal(markdown.includes("/Users/testuser/private-project"), false);
  assert.equal(html.includes("/Users/testuser/private-project"), false);
  assert.equal(summary.includes("/Users/testuser/private-project"), false);
  assert.equal(markdown.includes("/workspace"), false);
  assert.equal(html.includes("/workspace"), false);
  assert.equal(summary.includes("/workspace"), false);
});

test("slt dashboard html escapes untrusted experiment names", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "<script>alert('xss')</script>",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });
  await seedBenchmarkPair(service, experiment, 1);

  const html = renderSLTDashboardHtml(
    createSLTDashboardModel(
      await service.getBenchmarkReport({ experimentId: experiment.experimentId })
    )
  );

  assert.equal(html.includes("<script>alert('xss')</script>"), false);
  assert.equal(html.includes("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;"), true);
});

test("slt dashboard includes office routing section from optimizer evidence", async () => {
  const service = analyticsService(await tempFile("analytics.json"));
  const experiment = await service.createBenchmarkExperiment({
    experimentName: "office-routing",
    testCaseIds: ["TC02"],
    targetRepetitions: 1
  });

  await seedBenchmarkPair(service, experiment, 1, {
    officeRouting: true
  });

  const model = createSLTDashboardModel(
    await service.getBenchmarkReport({ experimentId: experiment.experimentId })
  );
  const text = renderSLTDashboardText(model);
  const markdown = renderSLTReportMarkdown(model);
  const summary = createSLTSummaryPayload(model);

  assert.equal(
    model.officeRoutingSection.rows.find((row) => row.label === "Detected Tasks")?.value,
    "1"
  );
  assert.equal(
    model.officeRoutingSection.rows.find((row) => row.label === "Redirected Tasks")?.value,
    "1"
  );
  assert.match(text, /Office Routing/);
  assert.match(markdown, /Recommended Destination: M365 Copilot/);
  assert.equal(
    summary.officeRoutingSummary.some((row) => row.label === "Team-Enforced Redirects"),
    true
  );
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
    readonly optimizerEstimatedReductionPercent?: number;
    readonly optimizerTaskSuccess?: "SUCCESS" | "PARTIAL" | "FAILURE";
    readonly optimizerQualityScore?: number;
    readonly plainQualityScore?: number;
    readonly officeRouting?: boolean;
  } = {}
) {
  const testCaseId = overrides.testCaseId ?? "TC02";
  const testCase = BENCHMARK_TEST_CASES.find((candidate) => candidate.testCaseId === testCaseId);
  assert.ok(testCase);

  const reductionPercent = overrides.optimizerEstimatedReductionPercent ?? 80;
  const plainQualityScore = overrides.plainQualityScore ?? 4.4;
  const optimizerQualityScore = overrides.optimizerQualityScore ?? 4.5;

  await service.record(
    event({
      taskType: testCase.expectedTaskType,
      runMetric: createRunMetric({
        workspaceRoot: "/workspace",
        taskType: overrides.officeRouting ? "OFFICE_RELATED" : testCase.expectedTaskType,
        deterministicCandidate: false,
        llmRequired: overrides.officeRouting ? false : true,
        executionPath: overrides.officeRouting ? "OFFICE_REDIRECT" : "STANDARD_MODEL",
        modelTier: overrides.officeRouting ? "NONE" : "STANDARD",
        platformRecommendation: overrides.officeRouting ? "M365_COPILOT" : "GITHUB_COPILOT",
        contextBeforeEstimatedTokens: 120,
        contextAfterEstimatedTokens: 120 - (120 * reductionPercent) / 100,
        estimatedTokensAvoided: (120 * reductionPercent) / 100,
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
        ...(overrides.officeRouting
          ? {
              officeTaskDetected: true,
              officeCategory: "EXCEL" as const,
              officeRoutingEnabled: true,
              officeRoutingApplied: true,
              officeRoutingSource: "TEAM_POLICY" as const,
              officeRoutingEnforced: true,
              officeRedirected: true
            }
          : {})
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
      modelName: "gpt-5-mini",
      cacheState: "COLD",
      mcpConfigurationId: experiment.mcpConfigurationHash,
      metrics: {
        totalLatencyMs: 90000,
        taskSuccess: "SUCCESS",
        qualityScore: plainQualityScore,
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
      cacheState: "COLD",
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
      qualityScore: plainQualityScore,
      taskSuccess: "SUCCESS",
      retryCount: 1,
      interactionCount: 4,
      timeToSuccessfulResultMs: 90000,
      selectedFiles: [...(testCase.groundTruth?.requiredFiles ?? ["src/pipeline/index.ts"])],
      selectedSymbols: [...(testCase.groundTruth?.requiredSymbols ?? ["createDefaultOptimizationPipeline"])]
    },
    {
      runId: optimizerRun.runId,
      source: "MANUAL",
      qualityMethodology: "shared-rubric",
      qualityScore: optimizerQualityScore,
      taskSuccess: overrides.optimizerTaskSuccess ?? "SUCCESS",
      retryCount: 0,
      interactionCount: 1,
      timeToSuccessfulResultMs: 30000,
      selectedFiles: [...(testCase.groundTruth?.requiredFiles ?? ["src/pipeline/index.ts"])],
      selectedSymbols: [...(testCase.groundTruth?.requiredSymbols ?? ["createDefaultOptimizationPipeline"])]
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
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-slt-dashboard-"));
  return path.join(dir, name);
}
