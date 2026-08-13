import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import type { OptimizationPipeline, OptimizationResult } from "../src/pipeline";
import {
  createDefaultOptimizationPipeline
} from "../src/pipeline";
import {
  createTokenOptimizerTool,
  registerTokenOptimizerTool,
  TOKEN_OPTIMIZER_TOOL_NAME
} from "../src/languageModelTool";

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

function createRuntimeStub(
  workspaceRoot = "/workspace",
  overrides: Partial<{
    registerTool: (
      name: string,
      tool: unknown
    ) => { dispose(): void };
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
      workspaceFolders: [
        {
          name: "workspace",
          index: 0,
          uri: {
            fsPath: workspaceRoot
          }
        }
      ],
      asRelativePath(targetPath: string) {
        return path.relative(workspaceRoot, targetPath);
      }
    },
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
    errors: []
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
