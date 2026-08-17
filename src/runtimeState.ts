import {
  createDashboardModel,
  renderDashboardText
} from "./dashboard";
import type { RunMetric } from "./analytics";
import type { OptimizationResult } from "./pipeline";

export interface OptimizationRunViewState {
  readonly result: SharedOptimizationResult;
  readonly dashboardText: string;
  readonly decisionText: string;
  readonly contextAnalysisText: string;
}

export interface OptimizationRuntimeState {
  getLastRun(): OptimizationRunViewState | undefined;
  update(result: OptimizationResult): OptimizationRunViewState;
  reset(): void;
}

export type SharedOptimizationResult = Omit<OptimizationResult, "deterministicResult"> & {
  readonly deterministicResult?: Omit<
    NonNullable<OptimizationResult["deterministicResult"]>,
    "stdout" | "stderr"
  >;
};

export function createOptimizationRuntimeState(): OptimizationRuntimeState {
  let lastRun: OptimizationRunViewState | undefined;

  return {
    getLastRun(): OptimizationRunViewState | undefined {
      return lastRun;
    },
    update(result: OptimizationResult): OptimizationRunViewState {
      const sanitizedResult = sanitizeResult(result);
      lastRun = {
        result: sanitizedResult,
        dashboardText: renderDashboardText(
          createDashboardModel({ result })
        ),
        decisionText: renderDecisionText(sanitizedResult),
        contextAnalysisText: renderContextAnalysisText(sanitizedResult)
      };
      return lastRun;
    },
    reset(): void {
      lastRun = undefined;
    }
  };
}

function sanitizeResult(result: OptimizationResult): SharedOptimizationResult {
  if (!result.deterministicResult) {
    return result;
  }

  return {
    ...result,
    deterministicResult: {
      scriptId: result.deterministicResult.scriptId,
      capability: result.deterministicResult.capability,
      success: result.deterministicResult.success,
      exitCode: result.deterministicResult.exitCode,
      truncated: result.deterministicResult.truncated,
      durationMs: result.deterministicResult.durationMs
    }
  };
}

function renderDecisionText(result: SharedOptimizationResult): string {
  const runMetric = result.runMetric;
  const lines = [
    "Decision",
    `- Task type: ${result.classification.taskType}`,
    `- Complexity: ${result.classification.complexity}`,
    `- Deterministic candidate: ${result.decision.deterministicCandidate ? "YES" : "NO"}`,
    `- LLM required: ${result.decision.requiresLLM ? "YES" : "NO"}`,
    `- Execution path: ${result.executionPath}`,
    `- Model tier: ${result.modelRouting.recommendedTier}`,
    `- Platform recommendation: ${result.platformRecommendation.recommendedPlatform}`,
    `- Provider used: ${result.providersUsed[0] ?? "Built-in only"}`,
    `- MCP recommendations: ${result.mcpRecommendations.length}`
  ];

  if (result.officeRouting?.applied) {
    lines.push(`- Office category: ${result.officeRouting.detection.category ?? "N/A"}`);
    lines.push(`- Office routing source: ${result.officeRouting.effectiveConfig.source}`);
    lines.push(`- Enforcement: ${result.officeRouting.effectiveConfig.enforcement}`);
  }

  if (runMetric?.capability.value) {
    lines.push(`- Capability: ${runMetric.capability.value}`);
  }
  if (result.deterministicResult?.scriptId) {
    lines.push(`- Script: ${result.deterministicResult.scriptId}`);
  }
  appendMessages(lines, "Warning", result.warnings);
  appendMessages(lines, "Error", result.errors);
  return lines.join("\n");
}

function renderContextAnalysisText(result: SharedOptimizationResult): string {
  const runMetric = result.runMetric;
  const lines = [
    "Context Analysis",
    `- Context before: ${formatMetricValue(result.estimatedContextBefore)}`,
    `- Context after: ${formatMetricValue(result.estimatedContextAfter)}`,
    `- Tokens avoided: ${formatMetricValue(result.estimatedTokensAvoided)}`,
    `- Reduction: ${formatReduction(result)}`,
    `- Files considered: ${formatQualifiedNumber(runMetric?.candidateFiles)}`,
    `- Files inspected: ${formatQualifiedNumber(runMetric?.filesInspected)}`,
    `- Files selected: ${formatQualifiedNumber(runMetric?.filesSelected)}`,
    `- Files skipped: ${formatQualifiedNumber(runMetric?.filesSkipped)}`,
    `- Provider used: ${formatQualifiedString(runMetric?.providerUsed)}`,
    `- MCP recommended: ${formatQualifiedNumber(runMetric?.recommendedMcpCount)}`,
    `- Latency ms: ${formatQualifiedNumber(runMetric?.totalOptimizationLatencyMs)}`
  ];

  if (result.officeRouting?.applied) {
    lines.push("- Context generation: SKIPPED");
    lines.push("- Office redirect: YES");
  }

  if (result.contextOptimization) {
    lines.push(`- Context items selected: ${result.contextOptimization.items.length}`);
    lines.push(
      `- Excluded sources: ${result.contextOptimization.excludedSources.length}`
    );
  }

  return lines.join("\n");
}

function appendMessages(
  lines: string[],
  label: string,
  messages: readonly string[]
): void {
  for (const message of messages) {
    lines.push(`- ${label}: ${message}`);
  }
}

function formatMetricValue(metric: {
  readonly value: number;
  readonly quality: string;
}): string {
  return `${metric.value} (${metric.quality})`;
}

function formatReduction(result: SharedOptimizationResult): string {
  const derived = result.runMetric?.estimatedReductionPercent.value;
  if (typeof derived === "number") {
    return `${derived.toFixed(1)}%`;
  }

  const before = result.estimatedContextBefore.value;
  const after = result.estimatedContextAfter.value;
  if (before <= 0) {
    return "N/A";
  }

  return `${Math.max(0, ((before - after) / before) * 100).toFixed(1)}%`;
}

function formatQualifiedNumber(
  metric: RunMetric[keyof Pick<
    RunMetric,
    | "candidateFiles"
    | "filesInspected"
    | "filesSelected"
    | "filesSkipped"
    | "recommendedMcpCount"
    | "totalOptimizationLatencyMs"
  >] | undefined
): string {
  return metric?.value === null || metric?.value === undefined
    ? "N/A"
    : String(metric.value);
}

function formatQualifiedString(metric: RunMetric["providerUsed"] | undefined): string {
  return metric?.value ?? "Built-in only";
}
