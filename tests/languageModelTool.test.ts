import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import type { OptimizationPipeline, OptimizationResult } from "../src/pipeline";
import {
  aggregateBenchmarkRuns,
  aggregateRunMetrics,
  createAnalyticsService,
  createBenchmarkSummary,
  createLeadershipSummary,
  renderMetricsSummary
} from "../src/analytics";
import { createDefaultConfig } from "../src/config";
import {
  createDefaultOptimizationPipeline
} from "../src/pipeline";
import {
  createTokenOptimizerTool,
  registerTokenOptimizerTool,
  TOKEN_OPTIMIZER_TOOL_NAME
} from "../src/languageModelTool";
import { createOptimizationRuntimeState } from "../src/runtimeState";

test("tool registration is contributed and registered", async () => {
  const manifest = JSON.parse(
    await fs.readFile(path.join(process.cwd(), "package.json"), "utf8")
  ) as {
    activationEvents?: string[];
    contributes?: {
      languageModelTools?: Array<Record<string, unknown>>;
    };
  };

  assert.equal(
    manifest.activationEvents?.includes("onLanguageModelTool:token_optimizer"),
    true
  );

  const contribution = manifest.contributes?.languageModelTools?.find(
    (tool) => tool.name === TOKEN_OPTIMIZER_TOOL_NAME
  );

  assert.ok(contribution);
  assert.equal(contribution.toolReferenceName, "tokenOptimizer");
  assert.equal(contribution.canBeReferencedInPrompt, true);
  assert.equal(typeof contribution.userDescription, "string");
  assert.equal(typeof contribution.modelDescription, "string");

  let registeredName = "";
  let registeredTool: unknown;
  const context = {
    subscriptions: []
  } as unknown as { subscriptions: { dispose(): void }[] };

  registerTokenOptimizerTool(
    context as never,
    createPipelineStub(async () => createAiResult()),
    createRuntimeStub(undefined, {
      registerTool(name: string, tool: unknown) {
        registeredName = name;
        registeredTool = tool;
        return disposable();
      }
    }) as never
  );

  assert.equal(registeredName, TOKEN_OPTIMIZER_TOOL_NAME);
  assert.ok(registeredTool);
  assert.equal(context.subscriptions.length, 1);
});

test("deterministic task returns llmRequired false", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "customer.ts"), "const customer_id = 1;\n");
  const pipeline = createDefaultOptimizationPipeline({
    config: {
      ...createDefaultConfig(),
      analytics: { ...createDefaultConfig().analytics, enabled: true }
    },
    analyticsStoragePath: path.join(workspace, ".analytics.json"),
    workspaceRoot: workspace
  });
  const tool = createTokenOptimizerTool(pipeline, createRuntimeStub(workspace) as never);

  const raw = await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Find all references to customer_id",
      relevantPath: "customer.ts"
    }
  } as never, {} as never);

  const payload = parseToolResult(assertResult(raw));
  assert.equal(payload.llmRequired, false);
  assert.equal(payload.deterministicResult.scriptId, "repository_search");
  assert.equal(payload.optimizationMetadata.executionPath, "DETERMINISTIC");
});

test("ai-required task returns optimized context and model guidance", async () => {
  const workspace = await createWorkspace();
  const tool = createTokenOptimizerTool(
    createPipelineStub(async () => createAiResult()),
    createRuntimeStub(workspace) as never
  );

  const raw = await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Debug why processCustomer() is failing",
      relevantPath: "customer.ts",
      selection: { startLine: 1, endLine: 5 }
    }
  } as never, {} as never);

  const payload = parseToolResult(assertResult(raw));
  assert.equal(payload.llmRequired, true);
  assert.equal(Array.isArray(payload.optimizedContext.items), true);
  assert.equal(payload.optimizedContext.items.length > 0, true);
  assert.equal(payload.recommendedModelTier, "STANDARD");
  assert.deepEqual(payload.relevantSelection, { startLine: 1, endLine: 5 });
});

test("path security rejects workspace escape", async () => {
  const workspace = await createWorkspace();
  let analyzeCalls = 0;
  const tool = createTokenOptimizerTool(
    createPipelineStub(async () => {
      analyzeCalls += 1;
      return createAiResult();
    }),
    createRuntimeStub(workspace) as never
  );

  const raw = await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Inspect secrets",
      relevantPath: "../secret.txt"
    }
  } as never, {} as never);

  const payload = parseToolResult(assertResult(raw));
  assert.equal(payload.llmRequired, false);
  assert.match(payload.error, /Path escapes the workspace root/);
  assert.equal(analyzeCalls, 0);
});

test("tool delegates to the provided pipeline without duplicating it", async () => {
  const workspace = await createWorkspace();
  let analyzeCalls = 0;
  const tool = createTokenOptimizerTool(
    createPipelineStub(async (request) => {
      analyzeCalls += 1;
      assert.equal(request.taskText, "Debug payment flow");
      assert.equal(request.contextPaths?.length, 1);
      assert.match(request.contextPaths?.[0] ?? "", /app\.ts$/);
      return createAiResult();
    }),
    createRuntimeStub(workspace) as never
  );

  const raw = await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Debug payment flow",
      relevantPath: "app.ts"
    }
  } as never, {} as never);

  const payload = parseToolResult(assertResult(raw));
  assert.equal(analyzeCalls, 1);
  assert.equal(payload.llmRequired, true);
});

test("lm tool uses the active workspace instead of the first workspace folder", async () => {
  const devWorkspace = await createWorkspace();
  const targetWorkspace = await createWorkspace();
  await fs.writeFile(
    path.join(targetWorkspace, "auth-service.ts"),
    "export function authenticateUser() { return true; }\n"
  );
  let capturedWorkspaceRoot = "";
  const tool = createTokenOptimizerTool(
    createPipelineStub(async (request) => {
      capturedWorkspaceRoot = request.workspaceRoot;
      return createAiResult();
    }),
    createRuntimeStub(devWorkspace, {
      workspaceFolders: [devWorkspace, targetWorkspace],
      activeEditorPath: path.join(targetWorkspace, "auth-service.ts")
    }) as never
  );

  const raw = await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Analyze the architecture of this repository."
    }
  } as never, {} as never);

  const payload = parseToolResult(assertResult(raw));
  assert.equal(payload.llmRequired, true);
  assert.equal(capturedWorkspaceRoot, targetWorkspace);
});

test("tool output stays bounded", async () => {
  const workspace = await createWorkspace();
  const tool = createTokenOptimizerTool(
    createPipelineStub(async () => createLargeAiResult(workspace)),
    createRuntimeStub(workspace) as never
  );

  const raw = await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Debug a large area",
      relevantPath: "src/app.ts"
    }
  } as never, {} as never);

  const resolved = assertResult(raw);
  const payload = parseToolResult(resolved);
  const rawText = getToolResultText(resolved);

  assert.equal(payload.optimizedContext.items.length <= 12, true);
  assert.equal(payload.optimizationMetadata.warnings.length <= 4, true);
  assert.equal(payload.optimizationMetadata.errors.length <= 4, true);
  assert.equal(rawText.length < 8_000, true);
});

test("tool supports portable workspace-root fixtures", async () => {
  const fixtures = [
    "/Users/testuser/project",
    "/home/testuser/project",
    "C:\\Users\\testuser\\project"
  ];

  for (const workspaceRoot of fixtures) {
    const tool = createTokenOptimizerTool(
      createPipelineStub(async () => createAiResult()),
      createRuntimeStub(workspaceRoot) as never
    );

    const raw = await tool.invoke({
      toolInvocationToken: undefined,
      input: {
        task: "Debug why processCustomer() is failing",
        relevantPath: "src/app.ts"
      }
    } as never, {} as never);

    const payload = parseToolResult(assertResult(raw));
    assert.equal(payload.llmRequired, true);
    assert.equal(payload.relevantFiles[0], "src/app.ts");
  }
});

test("lm tool updates shared state and analytics exactly once for ai-required runs", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "customer.ts"), "export function processCustomer() {}\n");
  const pipeline = createDefaultOptimizationPipeline({
    config: {
      ...createDefaultConfig(),
      analytics: { ...createDefaultConfig().analytics, enabled: true }
    },
    analyticsStoragePath: path.join(workspace, ".analytics.json"),
    workspaceRoot: workspace
  });
  const runtimeState = createOptimizationRuntimeState();
  let updateCalls = 0;
  const tool = createTokenOptimizerTool(
    pipeline,
    createRuntimeStub(workspace) as never,
    {
      onInvocationSucceeded(result) {
        updateCalls += 1;
        runtimeState.update(result);
      }
    }
  );

  const raw = await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Debug why processCustomer() is failing",
      relevantPath: "customer.ts"
    }
  } as never, {} as never);

  const payload = parseToolResult(assertResult(raw));
  const state = runtimeState.getLastRun();
  const metrics = await pipeline.exportMetrics({ includeRuns: true });

  assert.equal(payload.llmRequired, true);
  assert.equal(updateCalls, 1);
  assert.ok(state);
  assert.match(state.dashboardText, /STANDARD/);
  assert.match(state.decisionText, /Model tier: STANDARD/);
  assert.match(state.contextAnalysisText, /Files considered:/);
  assert.equal(metrics.aggregates.totalRuns, 1);
  assert.equal(metrics.runs?.length, 1);
});

test("lm tool persists analytics for metrics summary across repeated runs and restart", async () => {
  const workspace = await createWorkspace();
  const analyticsPath = path.join(workspace, ".analytics.json");
  await fs.writeFile(path.join(workspace, "customer.ts"), "export function processCustomer() {}\n");
  const config = {
    ...createDefaultConfig(),
    analytics: { ...createDefaultConfig().analytics, enabled: true }
  };
  const analyticsService = createAnalyticsService(config, analyticsPath);
  const pipeline = createDefaultOptimizationPipeline({
    config,
    analyticsStoragePath: analyticsPath,
    analyticsService,
    workspaceRoot: workspace
  });
  const runtimeState = createOptimizationRuntimeState();
  const tool = createTokenOptimizerTool(
    pipeline,
    createRuntimeStub(workspace) as never,
    {
      onInvocationSucceeded(result) {
        runtimeState.update(result);
      }
    }
  );

  for (let index = 0; index < 2; index += 1) {
    await tool.invoke({
      toolInvocationToken: undefined,
      input: {
        task: "Debug why processCustomer() is failing",
        relevantPath: "customer.ts"
      }
    } as never, {} as never);
  }

  const initialReport = await analyticsService.getMetricsReport();
  const initialExport = await pipeline.exportMetrics({ includeRuns: true });

  assert.equal(runtimeState.getLastRun()?.result.analyticsRecord?.persisted, true);
  assert.equal(initialReport.storedRunCount, 2);
  assert.equal(initialReport.aggregation.totalRuns, 2);
  assert.equal(initialReport.aggregation.aiRequiredRuns, 2);
  assert.equal(initialReport.aggregation.deterministicRuns, 0);
  assert.equal(initialExport.runs?.length, 2);
  assert.equal(new Set(initialExport.runs?.map((run) => run.runId)).size, 2);

  const persistedPayload = JSON.parse(await fs.readFile(analyticsPath, "utf8")) as {
    events: Array<Record<string, unknown>>;
  };
  persistedPayload.events.unshift({
    timestamp: Date.now(),
    taskType: "DEBUGGING",
    complexity: "MODERATE",
    deterministicCandidate: false,
    executionPath: "STANDARD_MODEL",
    recommendedModelTier: "STANDARD",
    scriptsUsed: [],
    providersUsed: [],
    MCPsRecommended: [],
    contextBeforeEstimate: { value: 100, quality: "ESTIMATED" },
    contextAfterEstimate: { value: 40, quality: "ESTIMATED" },
    estimatedTokensAvoided: { value: 60, quality: "ESTIMATED" },
    taskBoundaryDetected: false,
    durationMs: 10,
    success: true,
    runMetric: "broken-run-metric",
    prompt: "do not persist this prompt"
  });
  await fs.writeFile(analyticsPath, JSON.stringify(persistedPayload), "utf8");

  const restartedAnalyticsService = createAnalyticsService(config, analyticsPath);
  const restartedPipeline = createDefaultOptimizationPipeline({
    config,
    analyticsStoragePath: analyticsPath,
    analyticsService: restartedAnalyticsService,
    workspaceRoot: workspace
  });
  const restartedTool = createTokenOptimizerTool(
    restartedPipeline,
    createRuntimeStub(workspace) as never
  );

  await restartedTool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Debug why processCustomer() is failing",
      relevantPath: "customer.ts"
    }
  } as never, {} as never);

  const restartedReport = await restartedAnalyticsService.getMetricsReport();
  const restartedSummary = renderMetricsSummary(restartedReport);
  const raw = await fs.readFile(analyticsPath, "utf8");

  assert.equal(restartedReport.storedRunCount, 3);
  assert.equal(restartedReport.aggregation.totalRuns, 3);
  assert.equal(restartedReport.aggregation.aiRequiredRuns, 3);
  assert.equal(restartedReport.aggregation.runsWithContextMetrics > 0, true);
  assert.match(restartedSummary, /Total Tasks: 3/);
  assert.match(restartedSummary, /AI Required: 3/);
  assert.match(restartedSummary, /Avg Reduction:/);
  assert.match(restartedSummary, /Estimated Tokens Avoided:/);
  assert.match(restartedSummary, /Model Routing/);
  assert.equal(raw.includes("Debug why processCustomer() is failing"), false);
  assert.equal(raw.includes("do not persist this prompt"), false);
});

test("lm tool architecture run records repository context and deterministic follow-up increments metrics", async () => {
  const workspace = await createWorkspace();
  const analyticsPath = path.join(workspace, ".analytics.json");
  await fs.writeFile(
    path.join(workspace, "architecture-major-components.ts"),
    buildRepeatedLines(
      "export const architectureMajorComponents = { components: ['auth', 'login'], interact: 'repository', architecture: 'major components' };",
      40
    ),
    "utf8"
  );
  await fs.writeFile(
    path.join(workspace, "repository-components-interact.ts"),
    [
      "import { architectureMajorComponents } from './architecture-major-components';",
      "export function explainHowComponentsInteract() {",
      "  return `${architectureMajorComponents.components.join('-')}-${architectureMajorComponents.interact}`;",
      "}"
    ].join("\n"),
    "utf8"
  );
  const config = createDefaultConfig();
  const analyticsService = createAnalyticsService(config, analyticsPath);
  const pipeline = createDefaultOptimizationPipeline({
    config,
    analyticsStoragePath: analyticsPath,
    analyticsService,
    workspaceRoot: workspace
  });
  const runtimeState = createOptimizationRuntimeState();
  const tool = createTokenOptimizerTool(
    pipeline,
    createRuntimeStub(workspace, {
      activeEditorPath: path.join(workspace, "repository-components-interact.ts")
    }) as never,
    {
      onInvocationSucceeded(result) {
        runtimeState.update(result);
      }
    }
  );

  const architectureRaw = await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Analyze the architecture of this repository. Identify the major components and explain how they interact. Inspect only the files necessary to answer the question."
    }
  } as never, {} as never);

  const architecturePayload = parseToolResult(assertResult(architectureRaw));
  const firstRun = runtimeState.getLastRun()?.result;
  const promptOnlyEstimate = Math.max(
    1,
    Math.ceil(
      "Analyze the architecture of this repository. Identify the major components and explain how they interact. Inspect only the files necessary to answer the question.".length / 4
    )
  );
  assert.ok(firstRun);
  assert.equal(firstRun.classification.taskType, "ARCHITECTURE");
  assert.equal(
    architecturePayload.optimizationMetadata.estimatedContextBefore.value > promptOnlyEstimate,
    true
  );
  assert.equal(
    architecturePayload.optimizationMetadata.estimatedContextAfter.value <=
      architecturePayload.optimizationMetadata.estimatedContextBefore.value,
    true
  );

  await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Find all files related to authentication or login functionality in this repository."
    }
  } as never, {} as never);

  const report = await analyticsService.getMetricsReport();
  assert.equal(report.analyticsStatus.reason, "READY");
  assert.equal(report.storedRunCount, 2);
  assert.equal(report.aggregation.totalRuns, 2);
  assert.equal(report.aggregation.aiRequiredRuns, 1);
  assert.equal(report.aggregation.deterministicRuns, 1);
  assert.equal(report.aggregation.avoidedLlmInvocationCount, 1);
});

test("lm tool reports when analytics persistence is disabled", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "customer.ts"), "export function processCustomer() {}\n");
  const pipeline = createDefaultOptimizationPipeline({
    config: {
      ...createDefaultConfig(),
      analytics: {
        ...createDefaultConfig().analytics,
        enabled: false
      }
    },
    analyticsStoragePath: path.join(workspace, ".analytics.json"),
    workspaceRoot: workspace
  });
  const runtimeState = createOptimizationRuntimeState();
  const tool = createTokenOptimizerTool(
    pipeline,
    createRuntimeStub(workspace) as never,
    {
      onInvocationSucceeded(result) {
        runtimeState.update(result);
      }
    }
  );

  await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Debug why processCustomer() is failing",
      relevantPath: "customer.ts"
    }
  } as never, {} as never);

  const report = await pipeline.getMetricsReport();

  assert.equal(runtimeState.getLastRun()?.result.analyticsRecord?.persisted, false);
  assert.equal(runtimeState.getLastRun()?.result.analyticsRecord?.status.reason, "ANALYTICS_DISABLED");
  assert.equal(report.analyticsStatus.reason, "ANALYTICS_DISABLED");
  assert.equal(report.aggregation.totalRuns, 0);
});

test("lm tool updates shared state for deterministic runs without persisting raw outputs", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "customer.ts"), "const customer_id = 1;\n");
  const pipeline = createDefaultOptimizationPipeline({
    analyticsStoragePath: path.join(workspace, ".analytics.json"),
    workspaceRoot: workspace
  });
  const runtimeState = createOptimizationRuntimeState();
  const tool = createTokenOptimizerTool(
    pipeline,
    createRuntimeStub(workspace) as never,
    {
      onInvocationSucceeded(result) {
        runtimeState.update(result);
      }
    }
  );

  await tool.invoke({
    toolInvocationToken: undefined,
    input: {
      task: "Find all references to customer_id",
      relevantPath: "customer.ts"
    }
  } as never, {} as never);

  const state = runtimeState.getLastRun();
  assert.ok(state);
  assert.match(state.decisionText, /Execution path: DETERMINISTIC/);
  assert.equal("stdout" in (state.result.deterministicResult ?? {}), false);
  assert.equal("stderr" in (state.result.deterministicResult ?? {}), false);
});

test("failed lm tool invocation preserves the last successful shared state", async () => {
  const workspace = await createWorkspace();
  const runtimeState = createOptimizationRuntimeState();
  let succeed = true;
  const tool = createTokenOptimizerTool(
    createPipelineStub(async () => {
      if (!succeed) {
        throw new Error("boom");
      }
      return createAiResult();
    }),
    createRuntimeStub(workspace) as never,
    {
      onInvocationSucceeded(result) {
        runtimeState.update(result);
      }
    }
  );

  await tool.invoke({
    toolInvocationToken: undefined,
    input: { task: "Debug payment flow", relevantPath: "app.ts" }
  } as never, {} as never);
  const firstState = runtimeState.getLastRun();

  succeed = false;
  await assert.rejects(async () =>
    tool.invoke({
      toolInvocationToken: undefined,
      input: { task: "Debug payment flow", relevantPath: "app.ts" }
    } as never, {} as never)
  );

  const secondState = runtimeState.getLastRun();
  assert.ok(firstState);
  assert.equal(secondState?.result.runMetric?.runId, firstState.result.runMetric?.runId);
  assert.equal(secondState?.decisionText, firstState.decisionText);
});

function createRuntimeStub(
  workspaceRoot = "/workspace",
  overrides: Partial<{
    registerTool: (
      name: string,
      tool: unknown
    ) => { dispose(): void };
    workspaceFolders: readonly string[];
    activeEditorPath: string;
  }> = {}
) {
  class TextPart {
    constructor(public readonly value: string) {}
  }

  class ToolResult {
    constructor(public readonly content: readonly unknown[]) {}
  }

  return {
    workspace: {
      workspaceFolders: (overrides.workspaceFolders ?? [workspaceRoot]).map((root, index) => ({
        name: `workspace-${index}`,
        index,
        uri: {
          fsPath: root
        }
      })),
      asRelativePath(targetPath: string) {
        return path.relative(workspaceRoot, targetPath);
      }
    },
    window: overrides.activeEditorPath
      ? {
          activeTextEditor: {
            document: {
              uri: {
                fsPath: overrides.activeEditorPath
              }
            }
          }
        }
      : undefined,
    lm: {
      registerTool:
        overrides.registerTool ??
        (() => disposable())
    },
    LanguageModelTextPart: TextPart,
    LanguageModelToolResult: ToolResult
  } as const;
}

function createPipelineStub(
  analyze: NonNullable<OptimizationPipeline["analyze"]>
): OptimizationPipeline {
  const emptyBenchmarkAggregation = aggregateBenchmarkRuns([]);
  const emptyBenchmarkSummary = createBenchmarkSummary(emptyBenchmarkAggregation);

  return {
    analyze,
    inspectSetup: async () => {
      throw new Error("not used");
    },
    validateSetup: async () => {
      throw new Error("not used");
    },
    analyzeInstructions: async () => {
      throw new Error("not used");
    },
    getLessonsLearned: async () => ({
      patternsAnalyzed: [],
      recommendations: []
    }),
    getMetricsReport: async () => {
      const aggregation = aggregateRunMetrics([]);
      return {
        aggregation,
        summary: createLeadershipSummary(aggregation),
        analyticsStatus: {
          enabled: true,
          collectLocalMetrics: true,
          localStorageEnabled: true,
          reason: "READY"
        },
        storedRunCount: 0
      };
    },
    exportMetrics: async () => ({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      summary: createLeadershipSummary(aggregateRunMetrics([])),
      aggregates: aggregateRunMetrics([])
    }),
    importBenchmarkRuns: async () => ({
      importedRuns: 0,
      rejectedRuns: 0,
      errors: []
    }),
    createBenchmarkExperiment: async () => ({
      schemaVersion: 1,
      experimentId: "exp-1",
      experimentName: "test",
      createdAt: new Date(0).toISOString(),
      repositoryCommitHash: null,
      workspaceIdHash: null,
      testCaseIds: [],
      targetRepetitions: 5,
      plainCopilotTargetRuns: 0,
      optimizerTargetRuns: 0,
      modelName: null,
      vscodeVersion: null,
      copilotVersion: null,
      mcpConfigurationHash: null,
      benchmarkConfigurationHash: "hash",
      status: "CREATED"
    }),
    listBenchmarkExperiments: async () => [],
    recordBenchmarkQuality: async () => ({
      updatedRuns: 0,
      rejectedRuns: 0,
      errors: []
    }),
    getBenchmarkReport: async () => ({
      manifest: [],
      runs: [],
      pairs: [],
      aggregation: emptyBenchmarkAggregation,
      summary: emptyBenchmarkSummary
    }),
    exportBenchmark: async () => ({
      schemaVersion: 1,
      generatedAt: new Date(0).toISOString(),
      summary: emptyBenchmarkSummary,
      aggregates: emptyBenchmarkAggregation,
      experiment: {
        configurations: ["PLAIN_COPILOT", "TOKEN_OPTIMIZER"],
        testCaseCount: 10
      }
    }),
    listScriptRegistry: () => [],
    resetTaskContext: () => undefined,
    getConfig: () => {
      throw new Error("not used");
    }
  };
}

function createAiResult(): OptimizationResult {
  return {
    classification: {
      taskType: "DEBUGGING",
      complexity: "MODERATE",
      confidence: 0.9,
      intent: "debug",
      likelyFiles: ["app.ts"],
      likelyTools: [],
      likelyMCPs: [],
      technicalTask: true,
      requiresRepositoryContext: true,
      signals: []
    },
    taskBoundary: {
      boundaryDetected: false,
      recommendFreshSession: false,
      confidence: 0.9,
      reason: "same task"
    },
    decision: {
      taskType: "DEBUGGING",
      complexity: "MODERATE",
      deterministicCandidate: false,
      requiresLLM: true,
      recommendedModelTier: "STANDARD",
      requiredContext: "TARGETED_FILES",
      requiredMCPs: [],
      optimizationActions: [],
      confidence: 0.8,
      explanation: "Need reasoning"
    },
    executionPath: "STANDARD_MODEL",
    contextOptimization: {
      items: [
        {
          type: "FILE_RANGE",
          sourcePath: "/workspace/app.ts",
          startLine: 10,
          endLine: 18,
          estimatedTokens: 40,
          reason: "Relevant function"
        }
      ],
      excludedSources: [],
      totalEstimatedTokens: 40,
      overBudget: false,
      compressionRecommended: false
    },
    providerStatuses: [],
    providersUsed: [],
    mcpRecommendations: ["github"],
    modelRouting: {
      recommendedTier: "STANDARD",
      reason: "Reasoning required",
      source: "task-analysis",
      confidence: 0.8
    },
    platformRecommendation: {
      recommendedPlatform: "GITHUB_COPILOT",
      reason: "Code task",
      confidence: 0.9
    },
    estimatedContextBefore: {
      quality: "ESTIMATED",
      value: 100
    },
    estimatedContextAfter: {
      quality: "ESTIMATED",
      value: 40
    },
    estimatedTokensAvoided: {
      quality: "ESTIMATED",
      value: 60
    },
    metricQuality: {
      before: "ESTIMATED",
      after: "ESTIMATED",
      avoided: "ESTIMATED"
    },
    lessonsLearned: {
      patternsAnalyzed: [],
      recommendations: []
    },
    warnings: [],
    errors: [],
    runMetric: {
      schemaVersion: 1,
      runId: "run-1",
      timestamp: 0,
      sessionIdHash: null,
      workspaceIdHash: null,
      taskType: "DEBUGGING",
      deterministicCandidate: { value: false, quality: "AUTHORITATIVE", source: "test" },
      llmRequired: { value: true, quality: "AUTHORITATIVE", source: "test" },
      executionPath: { value: "STANDARD_MODEL", quality: "AUTHORITATIVE", source: "test" },
      modelTier: { value: "STANDARD", quality: "AUTHORITATIVE", source: "test" },
      platformRecommendation: {
        value: "GITHUB_COPILOT",
        quality: "AUTHORITATIVE",
        source: "test"
      },
      capability: { value: null, quality: "UNAVAILABLE", source: "test" },
      deterministicExecution: { value: false, quality: "AUTHORITATIVE", source: "test" },
      avoidedLlmInvocation: { value: false, quality: "AUTHORITATIVE", source: "test" },
      contextBeforeEstimatedTokens: { value: 100, quality: "ESTIMATED", source: "test" },
      contextAfterEstimatedTokens: { value: 40, quality: "ESTIMATED", source: "test" },
      estimatedTokensAvoided: { value: 60, quality: "ESTIMATED", source: "test" },
      estimatedReductionPercent: { value: 60, quality: "DERIVED", source: "test" },
      candidateFiles: { value: 3, quality: "AUTHORITATIVE", source: "test" },
      filesInspected: { value: 2, quality: "AUTHORITATIVE", source: "test" },
      filesSelected: { value: 1, quality: "AUTHORITATIVE", source: "test" },
      filesSkipped: { value: 1, quality: "AUTHORITATIVE", source: "test" },
      providerUsed: { value: null, quality: "UNAVAILABLE", source: "test" },
      optimizationApplied: { value: true, quality: "AUTHORITATIVE", source: "test" },
      optimizationStrategy: { value: "context-optimization", quality: "AUTHORITATIVE", source: "test" },
      contextItemsBefore: { value: 3, quality: "AUTHORITATIVE", source: "test" },
      contextItemsAfter: { value: 1, quality: "AUTHORITATIVE", source: "test" },
      duplicateItemsRemoved: { value: null, quality: "UNAVAILABLE", source: "test" },
      availableMcpCount: { value: null, quality: "UNAVAILABLE", source: "test" },
      recommendedMcpCount: { value: 1, quality: "AUTHORITATIVE", source: "test" },
      selectedMcpCount: { value: null, quality: "UNAVAILABLE", source: "test" },
      totalOptimizationLatencyMs: { value: 12, quality: "AUTHORITATIVE", source: "test" },
      classificationLatencyMs: { value: null, quality: "UNAVAILABLE", source: "test" },
      repositoryDiscoveryLatencyMs: { value: null, quality: "UNAVAILABLE", source: "test" },
      contextOptimizationLatencyMs: { value: null, quality: "UNAVAILABLE", source: "test" },
      routingLatencyMs: { value: null, quality: "UNAVAILABLE", source: "test" },
      officeTaskDetected: { value: null, quality: "UNAVAILABLE", source: "test" },
      officeCategory: { value: null, quality: "UNAVAILABLE", source: "test" },
      officeRoutingEnabled: { value: null, quality: "UNAVAILABLE", source: "test" },
      officeRoutingApplied: { value: null, quality: "UNAVAILABLE", source: "test" },
      officeRoutingSource: { value: null, quality: "UNAVAILABLE", source: "test" },
      officeRoutingEnforced: { value: null, quality: "UNAVAILABLE", source: "test" },
      officeRedirected: { value: null, quality: "UNAVAILABLE", source: "test" }
    }
  };
}

function createLargeAiResult(workspaceRoot: string): OptimizationResult {
  const base = createAiResult();
  return {
    ...base,
    contextOptimization: {
      items: Array.from({ length: 30 }, (_, index) => ({
        type: "FILE_RANGE" as const,
        sourcePath: path.join(workspaceRoot, "src", `file${index}.ts`),
        startLine: index + 1,
        endLine: index + 4,
        estimatedTokens: 25,
        reason: `reason ${index}`
      })),
      excludedSources: Array.from({ length: 20 }, (_, index) =>
        path.join(workspaceRoot, "secret", `excluded${index}.ts`)
      ),
      totalEstimatedTokens: 750,
      overBudget: true,
      compressionRecommended: true
    },
    warnings: Array.from({ length: 10 }, (_, index) => `warning ${index}`),
    errors: Array.from({ length: 10 }, (_, index) => `error ${index}`)
  };
}

function buildRepeatedLines(line: string, count: number): string {
  return Array.from({ length: count }, () => line).join("\n");
}

function parseToolResult(result: {
  readonly content: readonly { readonly value: string }[];
}) {
  return JSON.parse(getToolResultText(result)) as Record<string, any>;
}

function assertResult(
  result: unknown
): {
  readonly content: readonly { readonly value: string }[];
} {
  assert.ok(result);
  return result as {
    readonly content: readonly { readonly value: string }[];
  };
}

function getToolResultText(result: {
  readonly content: readonly { readonly value: string }[];
}) {
  return result.content[0]?.value ?? "";
}

async function createWorkspace(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-tool-"));
}

function disposable() {
  return {
    dispose() {
      // no-op
    }
  };
}
