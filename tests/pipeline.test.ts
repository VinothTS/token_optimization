import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createAnalyticsService } from "../src/analytics";
import { DeterministicTaskClassifier } from "../src/classifier";
import { createDefaultConfig } from "../src/config";
import { createDeterministicContextOptimizer } from "../src/context";
import { createDashboardModel } from "../src/dashboard";
import { DeterministicFirstDecisionEngine } from "../src/decision";
import {
  HeadroomAdapter,
  ProviderAwareContextOptimizer,
  SnipAdapter,
  DeterministicPlatformRouter
} from "../src/integrations";
import { createInstructionAnalyzer } from "../src/instructions";
import { createLessonsLearnedEngine } from "../src/lessons";
import {
  createDefaultMCPRegistry,
  DeterministicMCPRequirementDetector,
  DeterministicMCPSelector
} from "../src/mcp";
import { DeterministicModelRouter } from "../src/models";
import {
  createDefaultOptimizationPipeline,
  DeterministicOptimizationPipeline
} from "../src/pipeline";
import {
  CapabilityScriptMatcher,
  createBuiltInScriptRegistry,
  SecureScriptExecutor
} from "../src/scripts";
import {
  createTaskContext,
  MetadataTaskBoundaryManager
} from "../src/sessions";
import {
  createCommandOutputOptimizer
} from "../src/terminal";
import { RTKAdapter, CavemanAdapter, TokenSaverAdapter } from "../src/terminal";

const baseConfig = createDefaultConfig();

test("deterministic repository search follows no-llm path", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "customer.ts"), "const customer_id = 1;\n");
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Find all references to customer_id",
    workspaceRoot: workspace
  });

  assert.equal(result.executionPath, "DETERMINISTIC");
  assert.equal(result.deterministicResult?.success, true);
  assert.equal(result.modelRouting.recommendedTier, "NONE");
});

test("deterministic task returns model tier none", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Run git status",
    workspaceRoot: workspace
  });

  assert.equal(result.modelRouting.recommendedTier, "NONE");
});

test("documentation routes lightweight", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Write documentation for this API",
    workspaceRoot: workspace
  });

  assert.equal(result.modelRouting.recommendedTier, "LIGHTWEIGHT");
});

test("architecture routes advanced", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Design an event-driven ingestion architecture",
    workspaceRoot: workspace
  });

  assert.equal(result.modelRouting.recommendedTier, "ADVANCED");
});

test("large context uses phase 6 optimization", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), buildLargeFile());
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Debug this error in big.ts",
    workspaceRoot: workspace,
    contextPaths: ["big.ts"]
  });

  assert.equal(result.contextOptimization !== undefined, true);
  assert.equal(result.contextOptimization?.items.length !== 0, true);
});

test("optional snip path can participate", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));
  const pipeline = createPipeline(workspace, {
    contextOptimizer: new ProviderAwareContextOptimizer(
      createDeterministicContextOptimizer(baseConfig),
      new SnipAdapter(
        configuredToolConfig(),
        createContextContract(async () => ({
          items: [requiredItem(path.join(workspace, "big.ts"), "snip-target", 2)],
          excludedSources: [],
          totalEstimatedTokens: 2,
          estimated: true,
          overBudget: false,
          compressionRecommended: false
        }))
      ),
      new HeadroomAdapter({ ...baseConfig.integrations.headroom, enabled: false })
    )
  });

  const result = await pipeline.analyze({
    taskText: "Debug this error in big.ts",
    workspaceRoot: workspace,
    contextPaths: ["big.ts"]
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "snip" && status.state === "USED"), true);
});

test("snip failure safely falls back", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));
  const pipeline = createPipeline(workspace, {
    contextOptimizer: new ProviderAwareContextOptimizer(
      createDeterministicContextOptimizer(baseConfig),
      new SnipAdapter(
        configuredToolConfig([process.execPath, "-e", "process.exit(2)"]),
        createContextPassthroughContract()
      )
    )
  });

  const result = await pipeline.analyze({
    taskText: "Debug this error in big.ts",
    workspaceRoot: workspace,
    contextPaths: ["big.ts"]
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "snip" && status.state === "FAILED"), true);
  assert.equal(result.errors.length, 0);
});

test("headroom only considered when needed", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "small.ts"), "export const x = 1;\n");
  const pipeline = createPipeline(workspace, {
    contextOptimizer: new ProviderAwareContextOptimizer(
      createDeterministicContextOptimizer(baseConfig),
      undefined,
      new HeadroomAdapter(
        configuredToolConfig(),
        createContextContract(async () => {
          throw new Error("should not be called");
        })
      )
    )
  });

  const result = await pipeline.analyze({
    taskText: "Debug this small file",
    workspaceRoot: workspace,
    contextPaths: ["small.ts"]
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "headroom" && status.state === "SKIPPED"), true);
});

test("large terminal output uses compatible reducer fallback", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Analyze failing tests",
    workspaceRoot: workspace,
    terminalCommand: { executable: "npm", args: ["test"] },
    terminalStdout: buildTerminalOutput(),
    terminalStderr: "",
    terminalExitCode: 1
  });

  assert.equal(result.terminalOptimization !== undefined, true);
  assert.equal(
    (result.terminalOptimization?.reducedEstimatedSize ?? 0) <=
      (result.terminalOptimization?.originalEstimatedSize ?? 0),
    true
  );
});

test("only required mcp recommended", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Check Jira ABC-123",
    workspaceRoot: workspace
  });

  assert.deepEqual(result.mcpRecommendations, ["jira"]);
});

test("business-writing task recommends m365", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Write a status email for leadership",
    workspaceRoot: workspace
  });

  assert.equal(result.platformRecommendation.recommendedPlatform, "M365_COPILOT");
});

test("office routing enabled redirects Excel task away from LLM path", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace, {
    config: {
      ...baseConfig,
      officeRouting: {
        ...baseConfig.officeRouting,
        enabled: true,
        source: "DEVELOPER_SETTING"
      },
      analytics: { ...baseConfig.analytics, enabled: true }
    }
  });

  const result = await pipeline.analyze({
    taskText: "Write Python code to parse an Excel file",
    workspaceRoot: workspace
  });

  assert.equal(result.classification.taskType, "OFFICE_RELATED");
  assert.equal(result.officeRouting?.detection.category, "EXCEL");
  assert.equal(result.executionPath, "OFFICE_REDIRECT");
  assert.equal(result.decision.requiresLLM, false);
  assert.equal(result.modelRouting.recommendedTier, "NONE");
  assert.equal(result.platformRecommendation.recommendedPlatform, "M365_COPILOT");
  assert.equal(result.mcpRecommendations.length, 0);
  assert.equal(result.estimatedContextBefore.quality, "UNAVAILABLE");

  const dashboard = createDashboardModel({ result });
  const officeSection = dashboard.sections.find((section) => section.title === "Office Routing");
  assert.equal(
    officeSection?.metrics.some((metric) =>
      metric.label === "Execution Path" && metric.value === "OFFICE_REDIRECT"
    ),
    true
  );
  assert.equal(
    officeSection?.metrics.some((metric) =>
      metric.label === "Platform Recommendation" && metric.value === "M365_COPILOT"
    ),
    true
  );
});

test("office routing disabled preserves normal technical routing", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Write Python code to parse an Excel file",
    workspaceRoot: workspace
  });

  assert.notEqual(result.executionPath, "OFFICE_REDIRECT");
  assert.equal(result.officeRouting?.detection.category, "EXCEL");
  assert.equal(result.officeRouting?.applied, false);
});

test("disabled PowerPoint category preserves normal routing", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace, {
    config: {
      ...baseConfig,
      officeRouting: {
        ...baseConfig.officeRouting,
        enabled: true,
        powerPoint: false,
        source: "DEVELOPER_SETTING"
      }
    }
  });

  const result = await pipeline.analyze({
    taskText: "Create a PowerPoint deck",
    workspaceRoot: workspace
  });

  assert.notEqual(result.executionPath, "OFFICE_REDIRECT");
  assert.equal(result.officeRouting?.detection.category, "POWERPOINT");
  assert.equal(result.officeRouting?.applied, false);
});

test("team policy enforced office routing blocks developer override", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace, {
    config: {
      ...baseConfig,
      officeRouting: {
        ...baseConfig.officeRouting,
        enabled: true,
        enforced: true,
        excel: true,
        word: true,
        powerPoint: false,
        source: "TEAM_POLICY",
        enforcement: "LOCKED"
      }
    }
  });

  const excel = await pipeline.analyze({
    taskText: "Generate an .xlsx report",
    workspaceRoot: workspace
  });
  const powerPoint = await pipeline.analyze({
    taskText: "Generate a pptx deck",
    workspaceRoot: workspace
  });

  assert.equal(excel.executionPath, "OFFICE_REDIRECT");
  assert.equal(excel.officeRouting?.effectiveConfig.source, "TEAM_POLICY");
  assert.equal(excel.officeRouting?.effectiveConfig.enforcement, "LOCKED");
  assert.notEqual(powerPoint.executionPath, "OFFICE_REDIRECT");
});

test("validate setup reports effective office routing policy", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace, {
    config: {
      ...baseConfig,
      officeRouting: {
        ...baseConfig.officeRouting,
        enabled: true,
        enforced: true,
        powerPoint: false,
        source: "TEAM_POLICY",
        enforcement: "LOCKED"
      }
    }
  });

  const report = await pipeline.validateSetup(
    workspace,
    path.join(workspace, ".analytics.json")
  );
  const item = report.items.find((candidate) => candidate.label === "Office Routing");

  assert.equal(item?.status, "READY");
  assert.match(item?.detail ?? "", /Effective Status: ENABLED/);
  assert.match(item?.detail ?? "", /Source: TEAM_POLICY/);
  assert.match(item?.detail ?? "", /Enforcement: LOCKED/);
  assert.match(item?.detail ?? "", /PowerPoint: DISABLED/);
});

test("prompt-only technical task does not add repository context", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Explain what a JavaScript promise does",
    workspaceRoot: workspace
  });

  assert.equal(result.estimatedContextBefore.quality, "ESTIMATED");
  assert.equal(result.estimatedContextBefore.value, result.estimatedContextAfter.value);
  assert.equal(result.estimatedTokensAvoided.value, 0);
});

test("repository technical task includes relevant file context before optimization", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(
    path.join(workspace, "langchain-basic-chain.ts"),
    buildLargeChainFile()
  );
  await fs.writeFile(
    path.join(workspace, "chain-runner.ts"),
    [
      "import { createBasicChain } from './langchain-basic-chain';",
      "export async function executeBasicChain(input: string) {",
      "  const chain = createBasicChain();",
      "  return chain.invoke({ input });",
      "}"
    ].join("\n")
  );
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText:
      "Explain how this LangChain project creates and executes a basic chain. Inspect only the files relevant to the chain implementation.",
    workspaceRoot: workspace
  });

  assert.equal(result.classification.requiresRepositoryContext, true);
  assert.equal(result.estimatedContextBefore.quality, "ESTIMATED");
  assert.equal(result.estimatedContextBefore.value > result.estimatedContextAfter.value, true);
  assert.equal(result.estimatedTokensAvoided.value, result.estimatedContextBefore.value - result.estimatedContextAfter.value);
  assert.equal(result.platformRecommendation.recommendedPlatform, "GITHUB_COPILOT");
});

test("optimized context is smaller after targeted extraction applies", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "chain.ts"), buildLargeChainFile());
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Explain how createBasicChain executes the chain implementation",
    workspaceRoot: workspace,
    contextPaths: ["chain.ts"]
  });

  assert.equal(result.estimatedContextBefore.value >= result.estimatedContextAfter.value, true);
  assert.equal(result.estimatedTokensAvoided.value > 0, true);
});

test("repository discovery is bounded", async () => {
  const workspace = await createWorkspace();
  for (let index = 0; index < 30; index += 1) {
    await fs.writeFile(
      path.join(workspace, `chain-file-${index}.ts`),
      `export const chain${index} = ${index};\n`
    );
  }
  const allContent = await Promise.all(
    Array.from({ length: 30 }, (_, index) =>
      fs.readFile(path.join(workspace, `chain-file-${index}.ts`), "utf8")
    )
  );
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Explain how this project chain implementation works",
    workspaceRoot: workspace
  });
  const promptTokens = Math.max(1, Math.ceil("Explain how this project chain implementation works".length / 4));
  const allRepositoryTokens = allContent.reduce(
    (sum, content) => sum + Math.max(1, Math.ceil(content.length / 4)),
    0
  );

  assert.equal(result.estimatedContextBefore.value < promptTokens + allRepositoryTokens, true);
});

test("analytics receives metadata", async () => {
  const workspace = await createWorkspace();
  const analyticsPath = path.join(workspace, ".analytics.json");
  const pipeline = createPipeline(workspace, {}, analyticsPath);

  await pipeline.analyze({
    taskText: "Write documentation for this API",
    workspaceRoot: workspace
  });

  const raw = await fs.readFile(analyticsPath, "utf8");
  assert.equal(raw.includes("sourcePath"), false);
  assert.equal(raw.includes("Write documentation for this API"), false);
  assert.equal(raw.includes(`"runMetric"`), true);
});

test("pipeline records deterministic run without fabricated context metrics", async () => {
  const workspace = await createWorkspace();
  const analyticsPath = path.join(workspace, ".analytics.json");
  const pipeline = createPipeline(workspace, {}, analyticsPath);

  await pipeline.analyze({
    taskText: "Find all references to customer_id",
    workspaceRoot: workspace
  });

  const payload = JSON.parse(await fs.readFile(analyticsPath, "utf8")) as {
    events: Array<{ runMetric?: { avoidedLlmInvocation?: { value: boolean | null }; contextBeforeEstimatedTokens?: { value: number | null } } }>;
  };
  const runMetric = payload.events[0]?.runMetric;

  assert.equal(runMetric?.avoidedLlmInvocation?.value, true);
  assert.equal(runMetric?.contextBeforeEstimatedTokens?.value, null);
});

test("lessons learned can consume recorded metadata", async () => {
  const workspace = await createWorkspace();
  const analyticsPath = path.join(workspace, ".analytics.json");
  const pipeline = createPipeline(workspace, {
    config: {
      ...baseConfig,
      analytics: { ...baseConfig.analytics, enabled: true },
      lessonsLearned: {
        ...baseConfig.lessonsLearned,
        enabled: true
      }
    }
  }, analyticsPath);

  await pipeline.analyze({
    taskText: "Find all references to customer_id",
    workspaceRoot: workspace,
    contextPaths: []
  });
  await pipeline.analyze({
    taskText: "Find all references to customer_id",
    workspaceRoot: workspace,
    contextPaths: []
  });
  await pipeline.analyze({
    taskText: "Find all references to customer_id",
    workspaceRoot: workspace,
    contextPaths: []
  });

  const lessons = await pipeline.getLessonsLearned();
  assert.equal(lessons.recommendations.length > 0, true);
});

test("task boundary recommendation propagates", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  await pipeline.analyze({
    taskText: "Debug Snowflake ingestion failure",
    workspaceRoot: workspace
  });
  const result = await pipeline.analyze({
    taskText: "Build React dashboard",
    workspaceRoot: workspace
  });

  assert.equal(result.taskBoundary.boundaryDetected, true);
});

test("unsafe path remains blocked", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const result = await pipeline.analyze({
    taskText: "Find all references to customer_id",
    workspaceRoot: workspace,
    scriptInvocation: { query: "customer_id", path: "../secret.txt" }
  });

  assert.equal(result.errors.length > 0, true);
});

test("optional provider failure does not fail pipeline", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));
  const pipeline = createPipeline(workspace, {
    contextOptimizer: new ProviderAwareContextOptimizer(
      createDeterministicContextOptimizer(baseConfig),
      undefined,
      new HeadroomAdapter(
        configuredToolConfig([process.execPath, "-e", "process.exit(2)"]),
        createContextPassthroughContract()
      )
    )
  });

  const result = await pipeline.analyze({
    taskText: "Debug this error in big.ts",
    workspaceRoot: workspace,
    contextPaths: ["big.ts"]
  });

  assert.equal(result.modelRouting.recommendedTier, "STANDARD");
});

test("setup succeeds with zero external tools", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace);

  const report = await pipeline.inspectSetup(workspace);
  assert.equal(report.items.some((item) => item.label === "Snip"), true);
});

test("repository policy appears as ready when valid", async () => {
  const workspace = await createWorkspace();
  await fs.mkdir(path.join(workspace, ".token-optimizer"), { recursive: true });
  await fs.writeFile(
    path.join(workspace, ".token-optimizer", "policy.json"),
    JSON.stringify({
      version: 1,
      config: {
        mcpOptimization: {
          maximumRecommendedMCPs: 1
        }
      }
    }),
    "utf8"
  );
  const pipeline = createPipeline(workspace);

  const report = await pipeline.inspectSetup(workspace);
  assert.equal(
    report.items.some(
      (item) => item.label === "Repository Policy" && item.status === "READY"
    ),
    true
  );
});

test("validate setup distinguishes optional missing vs error", async () => {
  const workspace = await createWorkspace();
  const pipeline = createPipeline(workspace, {
    config: {
      ...baseConfig,
      analytics: { ...baseConfig.analytics, enabled: true },
      lessonsLearned: { ...baseConfig.lessonsLearned, enabled: true },
      integrations: {
        ...baseConfig.integrations,
        snip: { ...baseConfig.integrations.snip, enabled: true },
        headroom: { ...baseConfig.integrations.headroom, enabled: true }
      }
    }
  });

  const report = await pipeline.validateSetup(
    workspace,
    path.join(workspace, ".analytics.json")
  );

  assert.equal(report.items.some((item) => item.status === "OPTIONAL_MISSING"), true);
  assert.equal(report.items.some((item) => item.status === "ERROR"), false);
});

test("invalid repository policy is reported as misconfigured", async () => {
  const workspace = await createWorkspace();
  await fs.mkdir(path.join(workspace, ".token-optimizer"), { recursive: true });
  await fs.writeFile(
    path.join(workspace, ".token-optimizer", "policy.json"),
    JSON.stringify({ version: 99 }),
    "utf8"
  );
  const pipeline = createPipeline(workspace);

  const report = await pipeline.validateSetup(
    workspace,
    path.join(workspace, ".analytics.json")
  );

  assert.equal(
    report.items.some(
      (item) => item.label === "Repository Policy" && item.status === "MISCONFIGURED"
    ),
    true
  );
});

test("no source contents stored in analytics", async () => {
  const workspace = await createWorkspace();
  const analyticsPath = path.join(workspace, ".analytics.json");
  await fs.writeFile(path.join(workspace, "app.ts"), "function secretValue() { return 1; }\n");
  const pipeline = createPipeline(workspace, {
    config: {
      ...baseConfig,
      analytics: { ...baseConfig.analytics, enabled: true }
    }
  }, analyticsPath);

  await pipeline.analyze({
    taskText: "Debug this error in app.ts",
    workspaceRoot: workspace,
    contextPaths: ["app.ts"]
  });

  const raw = await fs.readFile(analyticsPath, "utf8");
  assert.equal(raw.includes("secretValue"), false);
});

test("no external tool is bundled into extension", async () => {
  const ignoreFile = await fs.readFile(
    path.join(process.cwd(), ".vscodeignore"),
    "utf8"
  );

  assert.equal(ignoreFile.includes("tests/**"), true);
  assert.equal(ignoreFile.includes("src/**"), true);
});

function createPipeline(
  workspaceRoot: string,
  overrides: Partial<{
    config: typeof baseConfig;
    contextOptimizer: ReturnType<typeof createDeterministicContextOptimizer>;
  }> = {},
  analyticsPath = path.join(workspaceRoot, ".analytics.json")
): DeterministicOptimizationPipeline {
  const config = overrides.config ?? {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true },
    lessonsLearned: { ...baseConfig.lessonsLearned, enabled: true }
  };
  const classifier = new DeterministicTaskClassifier();
  const boundaryManager = new MetadataTaskBoundaryManager();
  const decisionEngine = new DeterministicFirstDecisionEngine();
  const scriptRegistry = createBuiltInScriptRegistry();
  const scriptMatcher = new CapabilityScriptMatcher(scriptRegistry);
  const scriptExecutor = new SecureScriptExecutor(scriptRegistry);
  const contextOptimizer =
    overrides.contextOptimizer ?? createDeterministicContextOptimizer(config);
  const terminalOptimizer = createCommandOutputOptimizer(config);
  const analyticsService = createAnalyticsService(config, analyticsPath);
  const lessonsEngine = createLessonsLearnedEngine(analyticsService, config);
  const snipAdapter = new SnipAdapter(config.integrations.snip);
  const headroomAdapter = new HeadroomAdapter(config.integrations.headroom);
  const terminalProviders = [
    new RTKAdapter(config.integrations.rtk),
    new CavemanAdapter(config.integrations.caveman),
    new TokenSaverAdapter(config.integrations.tokenSaver)
  ] as const;
  const mcpRegistry = createDefaultMCPRegistry();

  return new DeterministicOptimizationPipeline({
    config,
    classifier,
    boundaryManager,
    decisionEngine,
    scriptRegistry,
    scriptMatcher,
    scriptExecutor,
    contextOptimizer,
    terminalOptimizer,
    mcpSelector: new DeterministicMCPSelector(
      mcpRegistry,
      new DeterministicMCPRequirementDetector(),
      config.mcpOptimization
    ),
    modelRouter: new DeterministicModelRouter(),
    platformRouter: new DeterministicPlatformRouter(config.m365Routing),
    analyticsService,
    mcpRegistry,
    lessonsEngine,
    instructionAnalyzer: createInstructionAnalyzer(config),
    snipAdapter,
    headroomAdapter,
    terminalProviders
  });
}

async function createWorkspace(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-pipeline-"));
}

function buildLargeFile(): string {
  return Array.from({ length: 300 }, (_, index) =>
    index === 180
      ? "throw new Error('boom');"
      : `const line${index} = ${index};`
  ).join("\n");
}

function buildLargeChainFile(): string {
  return [
    "import { RunnableSequence } from 'langchain/schema/runnable';",
    "import { ChatPromptTemplate } from 'langchain/prompts';",
    "",
    "export function createBasicChain() {",
    "  const prompt = ChatPromptTemplate.fromTemplate('Answer: {input}');",
    "  const model = { invoke: async (value: { input: string }) => value.input };",
    "  return RunnableSequence.from([prompt, model]);",
    "}",
    "",
    "export async function executeBasicChain(input: string) {",
    "  const chain = createBasicChain();",
    "  return chain.invoke({ input });",
    "}",
    "",
    ...Array.from({ length: 220 }, (_, index) => `export const unrelatedHelper${index} = ${index};`)
  ].join("\n");
}

function buildTerminalOutput(): string {
  return Array.from({ length: 120 }, (_, index) =>
    index % 20 === 0
      ? `FAIL suite ${index}`
      : `line ${index}`
  ).join("\n");
}

function configuredToolConfig(
  command: readonly string[] = [process.execPath]
) {
  return {
    ...baseConfig.integrations.snip,
    enabled: true,
    command,
    timeoutMs: 1_000,
    maxOutputSize: 2_048
  };
}

function createContextContract(
  factory: () => Promise<{
    readonly items: readonly {
      readonly type: "FILE_RANGE";
      readonly sourcePath: string;
      readonly content: string;
      readonly estimatedTokens: number;
      readonly estimated: true;
      readonly relevance: number;
      readonly required: boolean;
      readonly reason: string;
      readonly startLine?: number;
      readonly endLine?: number;
    }[];
    readonly excludedSources: readonly string[];
    readonly totalEstimatedTokens: number;
    readonly estimated: true;
    readonly overBudget: boolean;
    readonly compressionRecommended: boolean;
  }>
) {
  return {
    probeArgs: ["-e", "process.exit(0)"],
    buildArgs: async () => ["-e", `process.stdout.write(${JSON.stringify(JSON.stringify(await factory()))})`],
    parseStdout: (stdout: string) => JSON.parse(stdout)
  };
}

function createContextPassthroughContract() {
  return {
    probeArgs: ["-e", "process.exit(0)"],
    buildArgs: async () => ["-e", "process.exit(2)"],
    parseStdout: (stdout: string) => JSON.parse(stdout)
  };
}

function requiredItem(sourcePath: string, content: string, estimatedTokens: number) {
  return {
    type: "FILE_RANGE" as const,
    sourcePath,
    content,
    estimatedTokens,
    estimated: true as const,
    relevance: 1,
    required: true,
    reason: "provider"
  };
}
