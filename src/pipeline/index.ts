import * as fs from "node:fs/promises";
import * as path from "node:path";

import type {
  AnalyticsService,
  AnalyticsRecordResult,
  BenchmarkExport,
  BenchmarkExportOptions,
  BenchmarkExperiment,
  BenchmarkExperimentCreateInput,
  BenchmarkImportResult,
  BenchmarkQualityImportResult,
  BenchmarkReportOptions,
  BenchmarkReport,
  ExecutionPath,
  MetricsExport,
  MetricsReport,
  MetricQuality,
  MetricValue,
  RunMetric
} from "../analytics";
import { createAnalyticsService, createRunMetric } from "../analytics";
import type { ClassifiedTask, TaskClassifier } from "../classifier";
import { DeterministicTaskClassifier } from "../classifier";
import type { TokenOptimizerConfig } from "../config";
import { createDefaultConfig } from "../config";
import {
  applyRepositoryPolicy,
  loadRepositoryPolicy,
  REPOSITORY_POLICY_PATH
} from "../config/policy";
import {
  createDeterministicContextOptimizer,
  DeterministicTokenEstimator,
  type ContextOptimizer,
  type ContextRequest
} from "../context";
import type {
  DecisionEngine,
  RequiredContext,
  TaskDecision
} from "../decision";
import { DeterministicFirstDecisionEngine } from "../decision";
import type { DashboardModel } from "../dashboard";
import type {
  ExternalToolStatus,
  PlatformRecommendation,
  PlatformRouter
} from "../integrations";
import {
  DeterministicPlatformRouter,
  HeadroomAdapter,
  ProviderAwareContextOptimizer,
  SnipAdapter
} from "../integrations";
import type {
  InstructionAnalyzer,
  InstructionReport,
  SkillAnalyzer
} from "../instructions";
import { createInstructionAnalyzer } from "../instructions";
import type {
  LessonRecommendation,
  LessonsLearnedEngine,
  LessonsLearnedReport
} from "../lessons";
import { createLessonsLearnedEngine } from "../lessons";
import type {
  MCPRegistry,
  McpSelector,
  MCPSelectionResult
} from "../mcp";
import {
  createDefaultMCPRegistry,
  DeterministicMCPRequirementDetector,
  DeterministicMCPSelector
} from "../mcp";
import type {
  ModelRouter,
  ModelRoutingDecision,
  ModelRoutingPolicy,
  ModelTier
} from "../models";
import {
  createDefaultModelRoutingPolicy,
  DeterministicModelRouter
} from "../models";
import {
  detectOfficeTask,
  getEffectiveOfficeRouting,
  shouldApplyOfficeRouting,
  type OfficeRoutingDecision
} from "../officeRouting";
import type {
  ScriptExecutor,
  ScriptInvocation,
  ScriptMatcher,
  ScriptRegistry,
  ScriptResult
} from "../scripts";
import {
  CapabilityScriptMatcher,
  createBuiltInScriptRegistry,
  ScriptExecutionError,
  SecureScriptExecutor,
  validateWorkspacePath
} from "../scripts";
import type {
  TaskBoundaryDecision,
  TaskBoundaryManager
} from "../sessions";
import {
  createTaskContext,
  MetadataTaskBoundaryManager
} from "../sessions";
import type {
  CommandOptimizationRequest,
  CommandOutputOptimizer,
  CommandOutputProvider,
  TerminalCommand
} from "../terminal";
import {
  CavemanAdapter,
  createCommandOutputOptimizer,
  RTKAdapter,
  TokenSaverAdapter
} from "../terminal";

export type SetupStatus =
  | "READY"
  | "OPTIONAL_MISSING"
  | "DISABLED"
  | "MISCONFIGURED"
  | "ERROR";

export interface SetupItem {
  readonly label: string;
  readonly status: SetupStatus;
  readonly detail?: string;
}

export interface SetupReport {
  readonly workspaceRoot: string;
  readonly items: readonly SetupItem[];
  readonly recommendations: readonly string[];
}

export interface ValidationReport {
  readonly workspaceRoot: string;
  readonly items: readonly SetupItem[];
  readonly healthy: boolean;
}

export interface ContextItemSummary {
  readonly type: string;
  readonly sourcePath: string;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly estimatedTokens: number;
  readonly reason: string;
}

export interface ContextOptimizationSummary {
  readonly items: readonly ContextItemSummary[];
  readonly excludedSources: readonly string[];
  readonly totalEstimatedTokens: number;
  readonly overBudget: boolean;
  readonly compressionRecommended: boolean;
}

export interface TerminalOptimizationSummary {
  readonly capability: string;
  readonly originalEstimatedSize: number;
  readonly reducedEstimatedSize: number;
  readonly fallbackUsed: boolean;
  readonly providerStatuses: readonly ExternalToolStatus[];
}

export interface OptimizationRequest {
  readonly taskText: string;
  readonly workspaceRoot: string;
  readonly activeFiles?: readonly string[];
  readonly contextPaths?: readonly string[];
  readonly workspaceArea?: string;
  readonly estimatedContextSize?: number;
  readonly userModelOverride?: ModelTier;
  readonly workspacePolicy?: ModelRoutingPolicy;
  readonly mcpOverrideIds?: readonly string[];
  readonly scriptInvocation?: ScriptInvocation;
  readonly terminalCommand?: TerminalCommand;
  readonly terminalStdout?: string;
  readonly terminalStderr?: string;
  readonly terminalExitCode?: number;
  readonly inlineInput?: string;
}

export interface OptimizationResult {
  readonly classification: ClassifiedTask;
  readonly taskBoundary: TaskBoundaryDecision;
  readonly decision: TaskDecision;
  readonly executionPath: ExecutionPath;
  readonly deterministicResult?: ScriptResult;
  readonly contextOptimization?: ContextOptimizationSummary;
  readonly terminalOptimization?: TerminalOptimizationSummary;
  readonly providerStatuses: readonly ExternalToolStatus[];
  readonly providersUsed: readonly string[];
  readonly mcpRecommendations: readonly string[];
  readonly modelRouting: ModelRoutingDecision;
  readonly platformRecommendation: PlatformRecommendation;
  readonly officeRouting?: OfficeRoutingDecision;
  readonly estimatedContextBefore: MetricValue;
  readonly estimatedContextAfter: MetricValue;
  readonly estimatedTokensAvoided: MetricValue;
  readonly metricQuality: {
    readonly before: MetricQuality;
    readonly after: MetricQuality;
    readonly avoided: MetricQuality;
  };
  readonly lessonsLearned: LessonsLearnedReport;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
  readonly runMetric?: RunMetric;
  readonly analyticsRecord?: AnalyticsRecordResult;
}

export interface OptimizationPipeline {
  analyze(request: OptimizationRequest): Promise<OptimizationResult>;
  inspectSetup(workspaceRoot: string): Promise<SetupReport>;
  validateSetup(
    workspaceRoot: string,
    analyticsStoragePath: string
  ): Promise<ValidationReport>;
  analyzeInstructions(workspaceRoot: string): Promise<InstructionReport>;
  getLessonsLearned(): Promise<LessonsLearnedReport>;
  getMetricsReport(): Promise<MetricsReport>;
  exportMetrics(options?: { readonly includeRuns?: boolean }): Promise<MetricsExport>;
  importBenchmarkRuns(payload: unknown): Promise<BenchmarkImportResult>;
  recordBenchmarkQuality(payload: unknown): Promise<BenchmarkQualityImportResult>;
  createBenchmarkExperiment(
    input: BenchmarkExperimentCreateInput
  ): Promise<BenchmarkExperiment>;
  listBenchmarkExperiments(): Promise<readonly BenchmarkExperiment[]>;
  getBenchmarkReport(options?: BenchmarkReportOptions): Promise<BenchmarkReport>;
  exportBenchmark(options?: BenchmarkExportOptions): Promise<BenchmarkExport>;
  listScriptRegistry(): readonly string[];
  resetTaskContext(): void;
  getConfig(): TokenOptimizerConfig;
}

export interface OptimizationPipelineDependencies {
  readonly config: TokenOptimizerConfig;
  readonly classifier: TaskClassifier;
  readonly boundaryManager: TaskBoundaryManager;
  readonly decisionEngine: DecisionEngine;
  readonly scriptRegistry: ScriptRegistry;
  readonly scriptMatcher: ScriptMatcher;
  readonly scriptExecutor: ScriptExecutor;
  readonly contextOptimizer: ContextOptimizer;
  readonly terminalOptimizer: CommandOutputOptimizer;
  readonly mcpSelector: McpSelector;
  readonly modelRouter: ModelRouter;
  readonly platformRouter: PlatformRouter;
  readonly analyticsService: AnalyticsService;
  readonly mcpRegistry?: MCPRegistry;
  readonly lessonsEngine: LessonsLearnedEngine;
  readonly instructionAnalyzer: InstructionAnalyzer & SkillAnalyzer;
  readonly snipAdapter?: SnipAdapter;
  readonly headroomAdapter?: HeadroomAdapter;
  readonly terminalProviders?: readonly CommandOutputProvider[];
}

export class DeterministicOptimizationPipeline
  implements OptimizationPipeline {
  constructor(private readonly dependencies: OptimizationPipelineDependencies) {}

  async analyze(request: OptimizationRequest): Promise<OptimizationResult> {
    const start = Date.now();
    const timings: {
      classificationLatencyMs?: number;
      repositoryDiscoveryLatencyMs?: number;
      contextOptimizationLatencyMs?: number;
      routingLatencyMs?: number;
    } = {};
    const warnings: string[] = [];
    const errors: string[] = [];
    const classificationStart = Date.now();
    const task = this.dependencies.classifier.classify(request.taskText);
    const taskContextInput = {
      task,
      keywords: extractKeywords(request.taskText, task)
    } as const;
    const taskContext = createTaskContext({
      ...taskContextInput,
      ...(request.activeFiles ? { activeFiles: request.activeFiles } : {}),
      ...(request.workspaceArea ? { workspaceArea: request.workspaceArea } : {}),
      ...(request.estimatedContextSize !== undefined
        ? { estimatedContextSize: request.estimatedContextSize }
        : {})
    });
    const taskBoundary = this.dependencies.boundaryManager.update(
      taskContext
    );
    const decision = this.dependencies.decisionEngine.decide(task);
    timings.classificationLatencyMs = Date.now() - classificationStart;
    const providerStatuses: ExternalToolStatus[] = [];
    const effectiveOfficeRouting = getEffectiveOfficeRouting(
      this.dependencies.config.officeRouting
    );
    const officeRouting = {
      detection: detectOfficeTask(request.taskText),
      effectiveConfig: effectiveOfficeRouting,
      applied: false
    } as OfficeRoutingDecision;

    if (
      shouldApplyOfficeRouting(
        officeRouting.detection,
        effectiveOfficeRouting
      )
    ) {
      const officeDecision: TaskDecision = {
        ...decision,
        deterministicCandidate: false,
        requiresLLM: false,
        recommendedModelTier: "NONE",
        requiredContext: "NONE",
        requiredMCPs: [],
        optimizationActions: ["AVOID_LLM"],
        explanation:
          "Office Routing redirected this Office-related task to an M365 Copilot recommendation."
      };
      const result = await this.finalizeResult({
        request,
        task: {
          ...task,
          taskType: "OFFICE_RELATED",
          technicalTask: false,
          requiresRepositoryContext: false
        },
        taskBoundary,
        decision: officeDecision,
        executionPath: "OFFICE_REDIRECT",
        providerStatuses,
        mcpRecommendations: [],
        modelRouting: {
          recommendedTier: "NONE",
          reason:
            "Office Routing redirected this task away from Token Optimizer's GitHub Copilot LLM path.",
          source: "task-analysis",
          confidence: 0.98
        },
        platformRecommendation: {
          recommendedPlatform: "M365_COPILOT",
          reason:
            "Office Routing recommends M365 Copilot for this Office artifact task.",
          confidence: 0.98
        },
        officeRouting: {
          ...officeRouting,
          applied: true
        },
        contextBefore: unavailableMetric(),
        contextAfter: unavailableMetric(),
        tokensAvoided: unavailableMetric(),
        contextSelectionStats: {
          candidateFiles: 0,
          filesInspected: 0
        },
        timings,
        warnings,
        errors,
        ...(this.dependencies.mcpRegistry
          ? {
              availableMcpCount: this.dependencies.mcpRegistry
                .list()
                .filter((mcp) => mcp.enabled).length
            }
          : {})
      }, start);

      return result;
    }

    const deterministicAttempt = await this.tryDeterministicExecution(
      request,
      task,
      decision
    );

    if (deterministicAttempt) {
      providerStatuses.push(...deterministicAttempt.providerStatuses);
      warnings.push(...deterministicAttempt.warnings);
      errors.push(...deterministicAttempt.errors);

      const result = await this.finalizeResult({
        request,
        task,
        taskBoundary,
        decision,
        executionPath: "DETERMINISTIC",
        deterministicResult: deterministicAttempt.result,
        providerStatuses,
        mcpRecommendations: [],
        modelRouting: {
          recommendedTier: "NONE",
          reason: "The task was completed by a deterministic script.",
          source: "deterministic-decision",
          confidence: 0.99
        },
        platformRecommendation: this.dependencies.platformRouter.recommend(
          task,
          decision
        ),
        officeRouting,
        contextBefore: unavailableMetric(),
        contextAfter: unavailableMetric(),
        tokensAvoided: unavailableMetric(),
        contextSelectionStats: {
          candidateFiles: 0,
          filesInspected: 0
        },
        timings,
        warnings,
        errors,
        ...(this.dependencies.mcpRegistry
          ? {
              availableMcpCount: this.dependencies.mcpRegistry
                .list()
                .filter((mcp) => mcp.enabled).length
            }
          : {})
      }, start);

      return result;
    }

    if (decision.deterministicCandidate && !decision.requiresLLM) {
      warnings.push(
        "A deterministic path was identified, but no safe executable recommendation could be completed."
      );
    }

    let contextSummary: ContextOptimizationSummary | undefined;
    let terminalSummary: TerminalOptimizationSummary | undefined;
    let contextSelectionStats = {
      candidateFiles: 0,
      filesInspected: 0
    };
    const repositoryDiscoveryStart = Date.now();
    const resolvedContextPaths = await resolveRelevantContextPaths(
      request,
      task,
      this.dependencies.config
    );
    timings.repositoryDiscoveryLatencyMs = Date.now() - repositoryDiscoveryStart;
    contextSelectionStats = summarizeResolvedContextPaths(resolvedContextPaths);
    const requestWithResolvedContext = createRequestWithResolvedContext(
      request,
      resolvedContextPaths
    );
    const taskInstructionTokens = estimateTextTokens(request.taskText);
    let repositoryBaselineTokens = 0;

    if (shouldOptimizeContext(decision.requiredContext, requestWithResolvedContext.contextPaths)) {
      try {
        repositoryBaselineTokens = await estimateRepositoryBaselineTokens(
          requestWithResolvedContext,
          task,
          this.dependencies.config
        );
        const contextOptimizationStart = Date.now();
        const contextResult = await this.dependencies.contextOptimizer.optimize(
          createContextRequest(requestWithResolvedContext, task)
        );
        contextSummary = summarizeContextResult(contextResult);
        timings.contextOptimizationLatencyMs =
          (timings.contextOptimizationLatencyMs ?? 0) +
          (Date.now() - contextOptimizationStart);
        providerStatuses.push(
          ...(hasProviderStatuses(contextResult) ? contextResult.providerStatuses : [])
        );
      } catch (error: unknown) {
        errors.push(getErrorMessage(error, "Context optimization failed."));
      }
    }

    if (hasTerminalRequest(request)) {
      try {
        const terminalOptimizationStart = Date.now();
        const terminalResult = await this.dependencies.terminalOptimizer.optimize(
          createTerminalRequest(request)
        );
        terminalSummary = {
          capability: terminalResult.capability,
          originalEstimatedSize: terminalResult.analytics.originalEstimatedSize,
          reducedEstimatedSize: terminalResult.analytics.reducedEstimatedSize,
          fallbackUsed: terminalResult.fallbackUsed,
          providerStatuses: terminalResult.providerStatuses
        };
        timings.contextOptimizationLatencyMs =
          (timings.contextOptimizationLatencyMs ?? 0) +
          (Date.now() - terminalOptimizationStart);
        providerStatuses.push(...terminalResult.providerStatuses);
      } catch (error: unknown) {
        warnings.push(getErrorMessage(error, "Terminal optimization fell back."));
      }
    }

    let mcpSelection: MCPSelectionResult | undefined;
    const routingStart = Date.now();
    try {
      mcpSelection = this.dependencies.mcpSelector.select(
        task,
        request.mcpOverrideIds
          ? { overrideIds: request.mcpOverrideIds }
          : undefined
      );
    } catch (error: unknown) {
      warnings.push(getErrorMessage(error, "MCP selection fell back to none."));
    }

    const modelRouting = this.dependencies.modelRouter.route({
      task,
      decision,
      ...(request.userModelOverride ? { userOverride: request.userModelOverride } : {}),
      ...(request.workspacePolicy ? { workspacePolicy: request.workspacePolicy } : {})
    });

    const platformRecommendation = this.dependencies.platformRouter.recommend(
      task,
      decision
    );
    timings.routingLatencyMs = Date.now() - routingStart;

    const finalizedInput = {
      request: requestWithResolvedContext,
      task,
      taskBoundary,
      decision,
      executionPath: mapModelTierToExecutionPath(modelRouting.recommendedTier),
      providerStatuses,
      mcpRecommendations:
        mcpSelection?.selectedMCPs.map((mcp) => mcp.id) ?? [],
      modelRouting,
      platformRecommendation,
      officeRouting,
      contextBefore: estimateContextBefore(
        taskInstructionTokens,
        repositoryBaselineTokens,
        terminalSummary
      ),
      contextAfter: estimateContextAfter(
        taskInstructionTokens,
        contextSummary,
        terminalSummary
      ),
      tokensAvoided: estimateTokensAvoided(
        taskInstructionTokens,
        repositoryBaselineTokens,
        contextSummary,
        terminalSummary
      ),
      contextSelectionStats,
      timings,
      warnings,
      errors,
      ...(mcpSelection ? { mcpSelection } : {}),
      ...(this.dependencies.mcpRegistry
        ? {
            availableMcpCount: this.dependencies.mcpRegistry
              .list()
              .filter((mcp) => mcp.enabled).length
          }
        : {}),
      ...(contextSummary ? { contextSummary } : {}),
      ...(terminalSummary ? { terminalSummary } : {})
    } as const;
    const result = await this.finalizeResult(finalizedInput, start);

    return result;
  }

  async inspectSetup(workspaceRoot: string): Promise<SetupReport> {
    const items: SetupItem[] = [
      { label: "Built-in Classifier", status: "READY" },
      { label: "Decision Engine", status: "READY" },
      {
        label: "Script Registry",
        status: this.dependencies.scriptRegistry.list().length > 0 ? "READY" : "ERROR",
        detail:
          this.dependencies.scriptRegistry.list().length > 0
            ? `${this.dependencies.scriptRegistry.list().length} scripts registered`
            : "No safe scripts are registered."
      },
      { label: "Context Optimizer", status: "READY" }
    ];

    items.push(await inspectPolicyFile(workspaceRoot, this.dependencies.config));
    items.push(...(await this.collectProviderSetupItems()));

    const recommendations: string[] = [];
    await appendInitializationRecommendations(workspaceRoot, recommendations);

    return {
      workspaceRoot: path.resolve(workspaceRoot),
      items,
      recommendations
    };
  }

  async validateSetup(
    workspaceRoot: string,
    analyticsStoragePath: string
  ): Promise<ValidationReport> {
    const items: SetupItem[] = [];
    const safeWorkspace = path.resolve(workspaceRoot);

    items.push(await validateWorkspaceAccess(safeWorkspace));
    items.push(await inspectPolicyFile(safeWorkspace, this.dependencies.config));

    try {
      this.dependencies.config.optimizer.mode;
      items.push({ label: "Extension Configuration", status: "READY" });
    } catch (error: unknown) {
      items.push({
        label: "Extension Configuration",
        status: "ERROR",
        detail: getErrorMessage(error, "Configuration could not be read.")
      });
    }

    items.push({
      label: "Script Registry",
      status: this.dependencies.scriptRegistry.list().length > 0 ? "READY" : "ERROR",
      detail:
        this.dependencies.scriptRegistry.list().length > 0
          ? `${this.dependencies.scriptRegistry.list().length} scripts registered`
          : "No scripts are registered."
    });

    items.push({ label: "Secure Executor", status: "READY" });

    const providerItems = await this.collectProviderSetupItems(true);
    items.push(...providerItems);
    items.push(createOfficeRoutingSetupItem(this.dependencies.config));

    try {
      const report = await this.dependencies.instructionAnalyzer.analyze(safeWorkspace);
      items.push({
        label: "Instruction Files",
        status: "READY",
        detail: `${report.filesAnalyzed.length} files analyzed`
      });
    } catch (error: unknown) {
      items.push({
        label: "Instruction Files",
        status: "ERROR",
        detail: getErrorMessage(error, "Instruction files could not be analyzed.")
      });
    }

    items.push(await validateAnalyticsStorage(analyticsStoragePath));
    items.push({ label: "Required Permissions", status: "READY" });

    return {
      workspaceRoot: safeWorkspace,
      healthy: items.every((item) =>
        item.status === "READY" ||
        item.status === "OPTIONAL_MISSING" ||
        item.status === "DISABLED"
      ),
      items
    };
  }

  analyzeInstructions(workspaceRoot: string): Promise<InstructionReport> {
    return this.dependencies.instructionAnalyzer.analyze(workspaceRoot);
  }

  getLessonsLearned(): Promise<LessonsLearnedReport> {
    return this.dependencies.lessonsEngine.analyze();
  }

  getMetricsReport(): Promise<MetricsReport> {
    return this.dependencies.analyticsService.getMetricsReport();
  }

  exportMetrics(
    options: { readonly includeRuns?: boolean } = {}
  ): Promise<MetricsExport> {
    return this.dependencies.analyticsService.exportMetrics(options);
  }

  importBenchmarkRuns(payload: unknown): Promise<BenchmarkImportResult> {
    return this.dependencies.analyticsService.importBenchmarkRuns(payload);
  }

  recordBenchmarkQuality(payload: unknown): Promise<BenchmarkQualityImportResult> {
    return this.dependencies.analyticsService.recordBenchmarkQuality(payload);
  }

  createBenchmarkExperiment(
    input: BenchmarkExperimentCreateInput
  ): Promise<BenchmarkExperiment> {
    return this.dependencies.analyticsService.createBenchmarkExperiment(input);
  }

  listBenchmarkExperiments(): Promise<readonly BenchmarkExperiment[]> {
    return this.dependencies.analyticsService.listBenchmarkExperiments();
  }

  getBenchmarkReport(options?: BenchmarkReportOptions): Promise<BenchmarkReport> {
    return this.dependencies.analyticsService.getBenchmarkReport(options);
  }

  exportBenchmark(options: BenchmarkExportOptions = {}): Promise<BenchmarkExport> {
    return this.dependencies.analyticsService.exportBenchmark(options);
  }

  listScriptRegistry(): readonly string[] {
    return this.dependencies.scriptRegistry.list().map((script) =>
      `${script.id} (${script.capability})${script.enabled ? "" : " [disabled]"}`
    );
  }

  resetTaskContext(): void {
    this.dependencies.boundaryManager.reset();
  }

  getConfig(): TokenOptimizerConfig {
    return this.dependencies.config;
  }

  private async tryDeterministicExecution(
    request: OptimizationRequest,
    task: ClassifiedTask,
    decision: TaskDecision
  ): Promise<{
    readonly result: ScriptResult;
    readonly providerStatuses: readonly ExternalToolStatus[];
    readonly warnings: readonly string[];
    readonly errors: readonly string[];
  } | undefined> {
    if (!decision.deterministicCandidate) {
      return undefined;
    }

    const match = this.dependencies.scriptMatcher.matchDecision(decision);
    if (!match?.available || !match.scriptId) {
      return undefined;
    }

    const invocation = buildInvocation(match.scriptId, request, task);
    if (!invocation) {
      return undefined;
    }

    try {
      const result = await this.dependencies.scriptExecutor.execute(
        match.scriptId,
        invocation,
        { workspaceRoot: request.workspaceRoot }
      );

      return {
        result,
        providerStatuses: [],
        warnings:
          result.success ? [] : [result.stderr || `${match.scriptId} returned a non-zero exit code.`],
        errors: result.success ? [] : [result.stderr || `${match.scriptId} failed.`]
      };
    } catch (error: unknown) {
      const message = getErrorMessage(error, "Deterministic execution failed.");
      if (error instanceof ScriptExecutionError) {
        return {
          result: {
            scriptId: match.scriptId,
            capability: match.capability,
            success: false,
            exitCode: 1,
            stdout: "",
            stderr: message,
            truncated: false,
            durationMs: 0
          },
          providerStatuses: [],
          warnings: [],
          errors: [message]
        };
      }

      throw error;
    }
  }

  private async collectProviderSetupItems(
    validation = false
  ): Promise<SetupItem[]> {
    const items: SetupItem[] = [];

    if (this.dependencies.snipAdapter) {
      items.push(
        convertExternalStatusToSetupItem(
          "Snip",
          await this.dependencies.snipAdapter.getStatus(),
          validation
        )
      );
    }

    if (this.dependencies.headroomAdapter) {
      items.push(
        convertExternalStatusToSetupItem(
          "Headroom",
          await this.dependencies.headroomAdapter.getStatus(),
          validation
        )
      );
    }

    for (const provider of this.dependencies.terminalProviders ?? []) {
      items.push(
        convertExternalStatusToSetupItem(
          formatTerminalProviderName(provider.name),
          await provider.getStatus("COMMAND_OUTPUT_REDUCTION"),
          validation
        )
      );
    }

    return items;
  }

  private async finalizeResult(
    input: {
      readonly request: OptimizationRequest;
      readonly task: ClassifiedTask;
      readonly taskBoundary: TaskBoundaryDecision;
      readonly decision: TaskDecision;
      readonly executionPath: ExecutionPath;
      readonly deterministicResult?: ScriptResult;
      readonly contextSummary?: ContextOptimizationSummary;
      readonly terminalSummary?: TerminalOptimizationSummary;
      readonly providerStatuses: readonly ExternalToolStatus[];
      readonly mcpRecommendations: readonly string[];
      readonly mcpSelection?: MCPSelectionResult;
      readonly availableMcpCount?: number;
      readonly contextSelectionStats: {
        readonly candidateFiles: number;
        readonly filesInspected: number;
      };
      readonly timings: {
        readonly classificationLatencyMs?: number;
        readonly repositoryDiscoveryLatencyMs?: number;
        readonly contextOptimizationLatencyMs?: number;
        readonly routingLatencyMs?: number;
      };
      readonly modelRouting: ModelRoutingDecision;
      readonly platformRecommendation: PlatformRecommendation;
      readonly officeRouting?: OfficeRoutingDecision;
      readonly contextBefore: MetricValue;
      readonly contextAfter: MetricValue;
      readonly tokensAvoided: MetricValue;
      readonly warnings: readonly string[];
      readonly errors: readonly string[];
    },
    startedAt: number
  ): Promise<OptimizationResult> {
    const providersUsed = input.providerStatuses
      .filter((status) => status.state === "USED")
      .map((status) => status.provider);
    const selectedFileCount = input.contextSummary
      ? countUniqueSelectedFiles(input.contextSummary)
      : 0;
    const skippedFileCount = Math.max(
      0,
      input.contextSelectionStats.filesInspected - selectedFileCount
    ) + (input.contextSummary?.excludedSources.length ?? 0);
    const providerUsed = providersUsed[0];

    const runMetric = createRunMetric({
      workspaceRoot: input.request.workspaceRoot,
      taskType: input.task.taskType,
      deterministicCandidate: input.decision.deterministicCandidate,
      llmRequired: input.decision.requiresLLM,
      executionPath: input.executionPath,
      modelTier: input.modelRouting.recommendedTier,
      platformRecommendation: input.platformRecommendation.recommendedPlatform,
      candidateFiles: input.contextSelectionStats.candidateFiles,
      filesInspected: input.contextSelectionStats.filesInspected,
      filesSelected: selectedFileCount,
      filesSkipped: skippedFileCount,
      optimizationApplied:
        input.executionPath === "DETERMINISTIC" ||
        input.executionPath === "OFFICE_REDIRECT" ||
        input.contextSummary !== undefined ||
        input.terminalSummary !== undefined,
      optimizationStrategy: determineOptimizationStrategy(
        input.executionPath,
        input.contextSummary,
        input.terminalSummary,
        providerUsed
      ),
      contextItemsBefore: input.contextSelectionStats.candidateFiles,
      recommendedMcpCount: input.mcpRecommendations.length,
      totalOptimizationLatencyMs: Date.now() - startedAt,
      ...(input.deterministicResult?.capability
        ? { capability: input.deterministicResult.capability }
        : input.decision.deterministicCapability
          ? { capability: input.decision.deterministicCapability }
          : {}),
      ...(input.contextBefore.quality === "UNAVAILABLE"
        ? {}
        : { contextBeforeEstimatedTokens: input.contextBefore.value }),
      ...(input.contextAfter.quality === "UNAVAILABLE"
        ? {}
        : { contextAfterEstimatedTokens: input.contextAfter.value }),
      ...(input.tokensAvoided.quality === "UNAVAILABLE"
        ? {}
        : { estimatedTokensAvoided: input.tokensAvoided.value }),
      ...(providerUsed ? { providerUsed } : {}),
      ...(input.contextSummary
        ? { contextItemsAfter: input.contextSummary.items.length }
        : {}),
      ...(input.availableMcpCount !== undefined
        ? { availableMcpCount: input.availableMcpCount }
        : {}),
      ...(input.mcpSelection
        ? { selectedMcpCount: input.mcpSelection.selectedMCPs.length }
        : {}),
      ...(input.timings.classificationLatencyMs !== undefined
        ? { classificationLatencyMs: input.timings.classificationLatencyMs }
        : {}),
      ...(input.timings.repositoryDiscoveryLatencyMs !== undefined
        ? { repositoryDiscoveryLatencyMs: input.timings.repositoryDiscoveryLatencyMs }
        : {}),
      ...(input.timings.contextOptimizationLatencyMs !== undefined
        ? { contextOptimizationLatencyMs: input.timings.contextOptimizationLatencyMs }
        : {}),
      ...(input.timings.routingLatencyMs !== undefined
        ? { routingLatencyMs: input.timings.routingLatencyMs }
        : {}),
      ...(input.officeRouting
        ? {
            officeTaskDetected: input.officeRouting.detection.officeTaskDetected,
            ...(input.officeRouting.detection.category
              ? { officeCategory: input.officeRouting.detection.category }
              : {}),
            officeRoutingEnabled: input.officeRouting.effectiveConfig.enabled,
            officeRoutingApplied: input.officeRouting.applied,
            officeRoutingSource: input.officeRouting.effectiveConfig.source,
            officeRoutingEnforced:
              input.officeRouting.effectiveConfig.enforcement === "LOCKED",
            officeRedirected: input.officeRouting.applied
          }
        : {})
    });

    let analyticsRecord: AnalyticsRecordResult | undefined;
    try {
      analyticsRecord = await this.dependencies.analyticsService.record({
        timestamp: Date.now(),
        taskType: input.task.taskType,
        complexity: input.task.complexity,
        deterministicCandidate: input.decision.deterministicCandidate,
        executionPath: input.executionPath,
        recommendedModelTier: input.modelRouting.recommendedTier,
        scriptsUsed: input.deterministicResult
          ? [input.deterministicResult.scriptId]
          : input.decision.recommendedScript
            ? [input.decision.recommendedScript]
            : [],
        providersUsed,
        MCPsRecommended: input.mcpRecommendations,
        contextBeforeEstimate: input.contextBefore,
        contextAfterEstimate: input.contextAfter,
        estimatedTokensAvoided: input.tokensAvoided,
        taskBoundaryDetected: input.taskBoundary.boundaryDetected,
        durationMs: Date.now() - startedAt,
        success: input.errors.length === 0,
        runMetric
      });
    } catch {
      // Analytics failures are explicitly non-fatal.
    }

    let lessonsLearned: LessonsLearnedReport = {
      patternsAnalyzed: [],
      recommendations: []
    };

    try {
      lessonsLearned = await this.dependencies.lessonsEngine.analyze();
    } catch {
      // Lessons are explicitly non-fatal.
    }

    const result: OptimizationResult = {
      classification: input.task,
      taskBoundary: input.taskBoundary,
      decision: input.decision,
      executionPath: input.executionPath,
      providerStatuses: input.providerStatuses,
      providersUsed,
      mcpRecommendations: input.mcpRecommendations,
      modelRouting: input.modelRouting,
      platformRecommendation: input.platformRecommendation,
      ...(input.officeRouting ? { officeRouting: input.officeRouting } : {}),
      estimatedContextBefore: input.contextBefore,
      estimatedContextAfter: input.contextAfter,
      estimatedTokensAvoided: input.tokensAvoided,
      metricQuality: {
        before: input.contextBefore.quality,
        after: input.contextAfter.quality,
        avoided: input.tokensAvoided.quality
      },
      lessonsLearned,
      warnings: input.warnings,
      errors: input.errors,
      runMetric,
      ...(analyticsRecord ? { analyticsRecord } : {})
    };

    if (input.deterministicResult) {
      Object.assign(result, { deterministicResult: input.deterministicResult });
    }
    if (input.contextSummary) {
      Object.assign(result, { contextOptimization: input.contextSummary });
    }
    if (input.terminalSummary) {
      Object.assign(result, { terminalOptimization: input.terminalSummary });
    }

    return result;
  }
}

export function createDefaultOptimizationPipeline(options: {
  readonly config?: TokenOptimizerConfig;
  readonly analyticsStoragePath: string;
  readonly workspaceRoot?: string;
  readonly analyticsService?: AnalyticsService;
}): DeterministicOptimizationPipeline {
  const config = options.config ?? createDefaultConfig();
  const classifier = new DeterministicTaskClassifier({
    maxLikelyFiles: config.classification.maxLikelyFiles,
    maxLikelyTools: config.classification.maxLikelyTools,
    maxLikelyMCPs: config.classification.maxLikelyMCPs
  });
  const boundaryManager = new MetadataTaskBoundaryManager();
  const decisionEngine = new DeterministicFirstDecisionEngine();
  const scriptRegistry = createBuiltInScriptRegistry();
  const scriptMatcher = new CapabilityScriptMatcher(scriptRegistry);
  const scriptExecutor = new SecureScriptExecutor(scriptRegistry);
  const builtInContextOptimizer = createDeterministicContextOptimizer(config);
  const snipAdapter = new SnipAdapter(config.integrations.snip);
  const headroomAdapter = new HeadroomAdapter(config.integrations.headroom);
  const contextOptimizer = new ProviderAwareContextOptimizer(
    builtInContextOptimizer,
    snipAdapter,
    headroomAdapter
  );
  const terminalProviders = [
    new RTKAdapter(config.integrations.rtk),
    new CavemanAdapter(config.integrations.caveman),
    new TokenSaverAdapter(config.integrations.tokenSaver)
  ] as const;
  const terminalOptimizer = createCommandOutputOptimizer(config);
  const mcpRegistry = createDefaultMCPRegistry();
  const mcpSelector = new DeterministicMCPSelector(
    mcpRegistry,
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );
  const modelRouter = new DeterministicModelRouter();
  const platformRouter = new DeterministicPlatformRouter(config.m365Routing);
  const analyticsService =
    options.analyticsService ??
    createAnalyticsService(config, options.analyticsStoragePath);
  const lessonsEngine = createLessonsLearnedEngine(analyticsService, config);
  const instructionAnalyzer = createInstructionAnalyzer(config);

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
    mcpSelector,
    modelRouter,
    platformRouter,
    analyticsService,
    mcpRegistry,
    lessonsEngine,
    instructionAnalyzer,
    snipAdapter,
    headroomAdapter,
    terminalProviders
  });
}

function extractKeywords(input: string, task: ClassifiedTask): readonly string[] {
  const words = input
    .toLowerCase()
    .split(/[^a-z0-9_./-]+/i)
    .filter((word) => word.length >= 3);
  return [...new Set([...words, ...task.signals.map((signal) => signal.value.toLowerCase())])];
}

function shouldOptimizeContext(
  requiredContext: RequiredContext,
  contextPaths: readonly string[] | undefined
): boolean {
  return requiredContext !== "NONE" &&
    requiredContext !== "TASK_ONLY" &&
    (contextPaths?.length ?? 0) > 0;
}

function createContextRequest(
  request: OptimizationRequest,
  task: ClassifiedTask
): ContextRequest {
  const contextRequest: ContextRequest = {
    workspaceRoot: request.workspaceRoot,
    taskType: task.taskType,
    complexity: task.complexity,
    paths: request.contextPaths ?? request.activeFiles ?? []
  };

  const sourceType =
    task.taskType === "DEBUGGING" && request.terminalStdout
      ? "LOG"
      : undefined;
  const symbolName = extractSymbolName(request.taskText);
  const query = extractQuery(request.taskText);
  const errorText =
    task.taskType === "DEBUGGING"
      ? extractErrorText(request.taskText, request.terminalStdout)
      : undefined;

  if (sourceType) {
    Object.assign(contextRequest, { sourceType });
  }
  if (symbolName) {
    Object.assign(contextRequest, { symbolName });
  }
  if (query) {
    Object.assign(contextRequest, { query });
  }
  if (errorText) {
    Object.assign(contextRequest, { errorText });
  }

  return contextRequest;
}

function hasTerminalRequest(request: OptimizationRequest): boolean {
  return request.terminalCommand !== undefined &&
    (request.terminalStdout !== undefined || request.terminalStderr !== undefined);
}

function createTerminalRequest(
  request: OptimizationRequest
): CommandOptimizationRequest {
  return {
    command: request.terminalCommand!,
    stdout: request.terminalStdout ?? "",
    stderr: request.terminalStderr ?? "",
    exitCode: request.terminalExitCode ?? 0,
    workspaceRoot: request.workspaceRoot
  };
}

function summarizeContextResult(result: {
  readonly items: readonly {
    readonly type: string;
    readonly sourcePath: string;
    readonly startLine?: number;
    readonly endLine?: number;
    readonly estimatedTokens: number;
    readonly reason: string;
  }[];
  readonly excludedSources: readonly string[];
  readonly totalEstimatedTokens: number;
  readonly overBudget: boolean;
  readonly compressionRecommended: boolean;
}): ContextOptimizationSummary {
  return {
    items: result.items.map((item) => {
      const summary: ContextItemSummary = {
        type: item.type,
        sourcePath: item.sourcePath,
        estimatedTokens: item.estimatedTokens,
        reason: item.reason
      };

      if (item.startLine !== undefined) {
        Object.assign(summary, { startLine: item.startLine });
      }
      if (item.endLine !== undefined) {
        Object.assign(summary, { endLine: item.endLine });
      }

      return summary;
    }),
    excludedSources: result.excludedSources,
    totalEstimatedTokens: result.totalEstimatedTokens,
    overBudget: result.overBudget,
    compressionRecommended: result.compressionRecommended
  };
}

function summarizeResolvedContextPaths(
  resolvedContextPaths: readonly string[]
): { readonly candidateFiles: number; readonly filesInspected: number } {
  return {
    candidateFiles: resolvedContextPaths.length,
    filesInspected: resolvedContextPaths.length
  };
}

function countUniqueSelectedFiles(
  contextSummary: ContextOptimizationSummary
): number {
  return new Set(contextSummary.items.map((item) => item.sourcePath)).size;
}

function determineOptimizationStrategy(
  executionPath: ExecutionPath,
  contextSummary: ContextOptimizationSummary | undefined,
  terminalSummary: TerminalOptimizationSummary | undefined,
  providerUsed: string | undefined
): string {
  if (executionPath === "DETERMINISTIC") {
    return "DETERMINISTIC_EXECUTION";
  }
  if (executionPath === "OFFICE_REDIRECT") {
    return "OFFICE_ROUTING_REDIRECT";
  }
  if (contextSummary && terminalSummary) {
    return providerUsed
      ? "PROVIDER_AUGMENTED_CONTEXT_AND_TERMINAL_OPTIMIZATION"
      : "CONTEXT_AND_TERMINAL_OPTIMIZATION";
  }
  if (contextSummary) {
    return providerUsed
      ? "PROVIDER_AUGMENTED_CONTEXT_OPTIMIZATION"
      : "CONTEXT_OPTIMIZATION";
  }
  if (terminalSummary) {
    return providerUsed
      ? "PROVIDER_AUGMENTED_TERMINAL_OPTIMIZATION"
      : "TERMINAL_OUTPUT_REDUCTION";
  }
  return "NO_ADDITIONAL_OPTIMIZATION";
}

function hasProviderStatuses(
  value: object
): value is { readonly providerStatuses: readonly ExternalToolStatus[] } {
  return "providerStatuses" in value;
}

function estimateContextBefore(
  taskInstructionTokens: number,
  repositoryBaselineTokens: number,
  terminalSummary?: TerminalOptimizationSummary
): MetricValue {
  const value = taskInstructionTokens +
    repositoryBaselineTokens +
    (terminalSummary?.originalEstimatedSize ?? 0);
  return estimatedMetric(value);
}

function estimateContextAfter(
  taskInstructionTokens: number,
  contextSummary?: ContextOptimizationSummary,
  terminalSummary?: TerminalOptimizationSummary
): MetricValue {
  const value = taskInstructionTokens +
    (contextSummary?.totalEstimatedTokens ?? 0) +
    (terminalSummary?.reducedEstimatedSize ?? 0);
  return estimatedMetric(value);
}

function estimateTokensAvoided(
  taskInstructionTokens: number,
  repositoryBaselineTokens: number,
  contextSummary?: ContextOptimizationSummary,
  terminalSummary?: TerminalOptimizationSummary
): MetricValue {
  const before = estimateContextBefore(
    taskInstructionTokens,
    repositoryBaselineTokens,
    terminalSummary
  );
  const after = estimateContextAfter(
    taskInstructionTokens,
    contextSummary,
    terminalSummary
  );

  if (before.quality === "UNAVAILABLE" || after.quality === "UNAVAILABLE") {
    return unavailableMetric();
  }

  return estimatedMetric(Math.max(0, before.value - after.value));
}

function estimatedMetric(value: number): MetricValue {
  return {
    value,
    quality: "ESTIMATED"
  };
}

function unavailableMetric(): MetricValue {
  return {
    value: 0,
    quality: "UNAVAILABLE"
  };
}

function estimateTextTokens(text: string): number {
  return new DeterministicTokenEstimator().estimate(text).estimatedTokens;
}

function createRequestWithResolvedContext(
  request: OptimizationRequest,
  resolvedContextPaths: readonly string[]
): OptimizationRequest {
  if (resolvedContextPaths.length === 0 || (request.contextPaths?.length ?? 0) > 0) {
    return request;
  }

  return {
    ...request,
    contextPaths: resolvedContextPaths,
    activeFiles:
      request.activeFiles && request.activeFiles.length > 0
        ? request.activeFiles
        : resolvedContextPaths
  };
}

async function estimateRepositoryBaselineTokens(
  request: OptimizationRequest,
  task: ClassifiedTask,
  config: TokenOptimizerConfig
): Promise<number> {
  const contextPaths = request.contextPaths ?? [];
  if (contextPaths.length === 0 || !task.requiresRepositoryContext) {
    return 0;
  }

  const limit = Math.min(
    Math.max(1, config.classification.maxLikelyFiles),
    Math.max(1, config.contextOptimization.maxFileSlices)
  );
  const estimator = new DeterministicTokenEstimator();
  let total = 0;

  for (const rawPath of contextPaths.slice(0, limit)) {
    try {
      const absolutePath = validateWorkspacePath(rawPath, request.workspaceRoot);
      if (isSensitiveRepositoryPath(absolutePath)) {
        continue;
      }
      const content = await fs.readFile(absolutePath, "utf8");
      total += estimator.estimate(content).estimatedTokens;
    } catch {
      // Ignore unreadable or invalid files for baseline estimation.
    }
  }

  return total;
}

async function resolveRelevantContextPaths(
  request: OptimizationRequest,
  task: ClassifiedTask,
  config: TokenOptimizerConfig
): Promise<readonly string[]> {
  const explicit = dedupePaths([
    ...(request.contextPaths ?? []),
    ...(request.activeFiles ?? [])
  ]);
  if (explicit.length > 0) {
    return explicit;
  }

  const likelyFiles = dedupePaths(task.likelyFiles);
  if (likelyFiles.length > 0) {
    return likelyFiles.slice(
      0,
      Math.min(
        Math.max(1, config.classification.maxLikelyFiles),
        Math.max(1, config.contextOptimization.maxFileSlices)
      )
    );
  }

  if (!task.requiresRepositoryContext) {
    return [];
  }

  return discoverRepositoryContextPaths(request.workspaceRoot, request.taskText, task, config);
}

async function discoverRepositoryContextPaths(
  workspaceRoot: string,
  taskText: string,
  task: ClassifiedTask,
  config: TokenOptimizerConfig
): Promise<readonly string[]> {
  const maxResults = Math.min(
    Math.max(1, config.classification.maxLikelyFiles),
    Math.max(1, config.contextOptimization.maxFileSlices)
  );
  const maxFilesToScan = Math.max(maxResults * 12, 24);
  const terms = deriveRepositoryDiscoveryTerms(taskText, task);
  if (terms.length === 0) {
    return [];
  }

  const files = await collectRepositoryCandidates(
    workspaceRoot,
    workspaceRoot,
    maxFilesToScan
  );
  const scored = await scoreRepositoryCandidates(workspaceRoot, files, terms);

  return scored
    .slice(0, maxResults)
    .map((candidate) => candidate.relativePath);
}

async function collectRepositoryCandidates(
  rootPath: string,
  currentPath: string,
  remainingBudget: number
): Promise<readonly string[]> {
  if (remainingBudget <= 0) {
    return [];
  }

  const entries = await fs.readdir(currentPath, { withFileTypes: true });
  const files: string[] = [];
  let budget = remainingBudget;

  for (const entry of entries) {
    if (budget <= 0) {
      break;
    }

    const nextPath = path.join(currentPath, entry.name);
    if (entry.isSymbolicLink() || isIgnoredRepositoryEntry(entry.name) || isSensitiveRepositoryPath(nextPath)) {
      continue;
    }

    if (entry.isDirectory()) {
      const nested = await collectRepositoryCandidates(rootPath, nextPath, budget);
      files.push(...nested);
      budget -= nested.length;
      continue;
    }

    files.push(nextPath);
    budget -= 1;
  }

  return files;
}

async function scoreRepositoryCandidates(
  workspaceRoot: string,
  files: readonly string[],
  terms: readonly string[]
): Promise<readonly { readonly relativePath: string; readonly score: number }[]> {
  const scored: { relativePath: string; score: number }[] = [];

  for (const filePath of files) {
    const relativePath = path.relative(workspaceRoot, filePath);
    let score = scoreText(relativePath.toLowerCase(), terms, 6);

    if (score === 0) {
      try {
        const content = await fs.readFile(filePath, "utf8");
        score = scoreText(content.toLowerCase(), terms, 2);
      } catch {
        score = 0;
      }
    }

    if (score > 0) {
      scored.push({ relativePath, score });
    }
  }

  return scored.sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }
    return left.relativePath.localeCompare(right.relativePath);
  });
}

function deriveRepositoryDiscoveryTerms(
  taskText: string,
  task: ClassifiedTask
): readonly string[] {
  const query = extractQuery(taskText);
  const symbol = extractSymbolName(taskText);
  const words = taskText
    .toLowerCase()
    .split(/[^a-z0-9_./-]+/i)
    .filter((word) =>
      word.length >= 4 &&
      !DISCOVERY_STOP_WORDS.has(word)
    );

  return [...new Set([
    ...(query ? query.toLowerCase().split(/[^a-z0-9_./-]+/i) : []),
    ...(symbol ? [symbol.toLowerCase()] : []),
    ...task.signals.map((signal) => signal.value.toLowerCase()),
    ...words
  ])].slice(0, 8);
}

function scoreText(
  haystack: string,
  terms: readonly string[],
  weight: number
): number {
  return terms.reduce((score, term) =>
    haystack.includes(term) ? score + weight : score
  , 0);
}

function dedupePaths(paths: readonly string[]): readonly string[] {
  return [...new Set(paths.filter((value) => value.length > 0))];
}

function isIgnoredRepositoryEntry(name: string): boolean {
  return name === ".git" || name === "node_modules" || name === "dist";
}

function isSensitiveRepositoryPath(targetPath: string): boolean {
  const normalized = targetPath.replace(/\\/g, "/").toLowerCase();
  return normalized.includes("/.env") ||
    normalized.endsWith(".env") ||
    normalized.includes("secret") ||
    normalized.includes("credential") ||
    normalized.endsWith(".pem") ||
    normalized.endsWith(".key") ||
    normalized.endsWith(".npmrc");
}

const DISCOVERY_STOP_WORDS = new Set([
  "about",
  "code",
  "explain",
  "file",
  "files",
  "how",
  "implementation",
  "inspect",
  "only",
  "project",
  "relevant",
  "this",
  "with"
]);

function mapModelTierToExecutionPath(tier: ModelTier): ExecutionPath {
  switch (tier) {
    case "NONE":
      return "DETERMINISTIC";
    case "LIGHTWEIGHT":
      return "LIGHTWEIGHT_MODEL";
    case "ADVANCED":
      return "ADVANCED_MODEL";
    case "STANDARD":
      return "STANDARD_MODEL";
    case "AUTO":
      return "AUTO_MODEL";
  }
}

function buildInvocation(
  scriptId: string,
  request: OptimizationRequest,
  task: ClassifiedTask
): ScriptInvocation | undefined {
  if (request.scriptInvocation) {
    return request.scriptInvocation;
  }

  switch (scriptId) {
    case "repository_search":
      return {
        query: extractQuery(request.taskText) ?? extractLikelySearchTerm(task),
        path: request.contextPaths?.[0] ?? request.activeFiles?.[0]
      };
    case "file_search":
      return {
        pattern: extractPathToken(request.taskText),
        path: request.contextPaths?.[0]
      };
    case "file_listing":
      return {
        path: request.contextPaths?.[0] ?? "."
      };
    case "line_count":
    case "file_statistics":
      return request.contextPaths?.[0] ? { path: request.contextPaths[0] } : undefined;
    case "json_validate":
      return request.inlineInput ? { input: request.inlineInput } : undefined;
    case "json_extract":
      return request.inlineInput
        ? {
            input: request.inlineInput,
            query: extractQuery(request.taskText) ?? "$"
          }
        : undefined;
    case "log_filter":
      return {
        query: extractErrorText(request.taskText, request.terminalStdout) ??
          extractQuery(request.taskText),
        path: request.contextPaths?.[0],
        input: request.contextPaths?.length ? undefined : request.terminalStdout
      };
    case "git_status":
    case "git_diff":
      return {};
    case "known_test_execution":
      return { runner: "node_test" };
    default:
      return undefined;
  }
}

function extractLikelySearchTerm(task: ClassifiedTask): string | undefined {
  return task.signals.find((signal) =>
    signal.value !== "find" &&
    signal.value !== "references" &&
    signal.source !== "verb"
  )?.value;
}

function extractQuery(input: string): string | undefined {
  const quoted = input.match(/["'`](.+?)["'`]/);
  if (quoted?.[1]) {
    return quoted[1];
  }

  const referenceMatch = input.match(/\b(?:references?|find|search|grep|where is|validate|extract)\b[\s:]+(.+)/i);
  if (referenceMatch?.[1]) {
    return referenceMatch[1].trim().replace(/\?$/, "");
  }

  return undefined;
}

function extractSymbolName(input: string): string | undefined {
  return input.match(/\bfunction\s+([A-Za-z_][\w]*)/i)?.[1] ??
    input.match(/\bmethod\s+([A-Za-z_][\w]*)/i)?.[1] ??
    input.match(/\brefactor\s+(?:this\s+)?([A-Za-z_][\w]*)/i)?.[1];
}

function extractErrorText(
  input: string,
  terminalStdout?: string
): string | undefined {
  const match = input.match(/\b(?:error|failure|exception|timeout)\b.*$/i);
  if (match?.[0]) {
    return match[0].trim();
  }

  if (terminalStdout) {
    return terminalStdout.split(/\r?\n/).find((line) => /error|exception|failed|timeout/i.test(line));
  }

  return undefined;
}

function extractPathToken(input: string): string | undefined {
  return input.match(/([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)\b/)?.[1];
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function appendInitializationRecommendations(
  workspaceRoot: string,
  recommendations: string[]
): Promise<void> {
  const checks = [
    {
      relativePath: "AGENTS.md",
      message: "AGENTS.md is missing. Setup can only recommend creating it manually."
    },
    {
      relativePath: path.join(".github", "copilot-instructions.md"),
      message:
        ".github/copilot-instructions.md is missing. Setup can only recommend creating it manually."
    }
  ];

  for (const check of checks) {
    try {
      await fs.access(path.join(workspaceRoot, check.relativePath));
    } catch {
      recommendations.push(check.message);
    }
  }

  recommendations.push(
    `Optional repository policy can be shared at ${REPOSITORY_POLICY_PATH}.`
  );
}

async function validateWorkspaceAccess(workspaceRoot: string): Promise<SetupItem> {
  try {
    await fs.access(workspaceRoot);
    return { label: "Workspace Access", status: "READY" };
  } catch (error: unknown) {
    return {
      label: "Workspace Access",
      status: "ERROR",
      detail: getErrorMessage(error, "Workspace is not accessible.")
    };
  }
}

async function validateAnalyticsStorage(
  analyticsStoragePath: string
): Promise<SetupItem> {
  try {
    const directory = path.dirname(analyticsStoragePath);
    await fs.mkdir(directory, { recursive: true });
    const marker = path.join(directory, ".token-optimizer-health");
    await fs.writeFile(marker, "ok", "utf8");
    await fs.rm(marker, { force: true });
    return { label: "Analytics Storage", status: "READY" };
  } catch (error: unknown) {
    return {
      label: "Analytics Storage",
      status: "ERROR",
      detail: getErrorMessage(error, "Analytics storage is not writable.")
    };
  }
}

function createOfficeRoutingSetupItem(config: TokenOptimizerConfig): SetupItem {
  const officeRouting = getEffectiveOfficeRouting(config.officeRouting);
  return {
    label: "Office Routing",
    status: officeRouting.enabled ? "READY" : "DISABLED",
    detail: [
      `Effective Status: ${officeRouting.enabled ? "ENABLED" : "DISABLED"}`,
      `Source: ${officeRouting.source}`,
      `Enforcement: ${officeRouting.enforcement}`,
      `Excel: ${officeRouting.excelEnabled ? "ENABLED" : "DISABLED"}`,
      `Word: ${officeRouting.wordEnabled ? "ENABLED" : "DISABLED"}`,
      `PowerPoint: ${officeRouting.powerPointEnabled ? "ENABLED" : "DISABLED"}`
    ].join("; ")
  };
}

async function inspectPolicyFile(
  workspaceRoot: string,
  config: TokenOptimizerConfig
): Promise<SetupItem> {
  try {
    const loaded = await loadRepositoryPolicy(workspaceRoot);
    if (!loaded.found) {
      return {
        label: "Repository Policy",
        status: "OPTIONAL_MISSING",
        detail: `Optional policy not found at ${REPOSITORY_POLICY_PATH}`
      };
    }

    applyRepositoryPolicy(config, loaded.policy);
    return {
      label: "Repository Policy",
      status: "READY",
      detail: path.relative(workspaceRoot, loaded.path)
    };
  } catch (error: unknown) {
    return {
      label: "Repository Policy",
      status: "MISCONFIGURED",
      detail: getErrorMessage(error, "Repository policy could not be validated.")
    };
  }
}

function convertExternalStatusToSetupItem(
  label: string,
  status: ExternalToolStatus,
  validation: boolean
): SetupItem {
  const item: SetupItem = {
    label,
    status: mapExternalStatus(status, validation)
  };

  if (status.reason) {
    Object.assign(item, { detail: status.reason });
  }

  return item;
}

function mapExternalStatus(
  status: ExternalToolStatus,
  validation: boolean
): SetupStatus {
  switch (status.state) {
    case "USED":
    case "SKIPPED":
      return "READY";
    case "DISABLED":
      return "DISABLED";
    case "NOT_CONFIGURED":
      return "OPTIONAL_MISSING";
    case "UNAVAILABLE":
      return isMisconfiguredReason(status.reason)
        ? "MISCONFIGURED"
        : validation
          ? "OPTIONAL_MISSING"
          : "OPTIONAL_MISSING";
    case "FAILED":
      return "ERROR";
  }
}

function isMisconfiguredReason(reason?: string): boolean {
  return reason?.includes("does not exist") === true ||
    reason?.includes("single path token") === true;
}

function formatTerminalProviderName(name: string): string {
  switch (name) {
    case "rtk":
      return "RTK";
    case "token-saver":
      return "Token Saver";
    default:
      return name.charAt(0).toUpperCase() + name.slice(1);
  }
}
