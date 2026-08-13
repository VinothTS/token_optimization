import type { MetricQuality } from "../analytics";
import type { OptimizationResult, SetupReport, ValidationReport } from "../pipeline";

export interface DashboardMetric {
  readonly label: string;
  readonly value: string;
}

export interface DashboardSection {
  readonly title: string;
  readonly metrics: readonly DashboardMetric[];
}

export interface DashboardModel {
  readonly sections: readonly DashboardSection[];
}

export function createDashboardModel(input: {
  readonly result?: OptimizationResult;
  readonly setup?: SetupReport;
  readonly validation?: ValidationReport;
}): DashboardModel {
  const sections: DashboardSection[] = [];

  if (input.result) {
    sections.push({
      title: "Current Task",
      metrics: [
        metric("Task Type", input.result.classification.taskType),
        metric("Complexity", input.result.classification.complexity),
        metric(
          "Task Boundary",
          input.result.taskBoundary.boundaryDetected
            ? input.result.taskBoundary.recommendFreshSession
              ? "NEW TASK RECOMMENDED"
              : "BOUNDARY DETECTED"
            : "CONTINUE CURRENT TASK"
        )
      ]
    });

    sections.push({
      title: "Decision",
      metrics: [
        metric(
          "Deterministic Candidate",
          yesNo(input.result.decision.deterministicCandidate)
        ),
        metric("Execution Path", input.result.executionPath),
        metric("Model Tier", input.result.modelRouting.recommendedTier),
        metric(
          "Platform Recommendation",
          input.result.platformRecommendation.recommendedPlatform
        )
      ]
    });

    sections.push({
      title: "Optimization",
      metrics: [
        metric(
          "Context Before",
          formatMetric(
            input.result.estimatedContextBefore.value,
            input.result.metricQuality.before
          )
        ),
        metric(
          "Context After",
          formatMetric(
            input.result.estimatedContextAfter.value,
            input.result.metricQuality.after
          )
        ),
        metric(
          "Estimated Tokens Avoided",
          formatMetric(
            input.result.estimatedTokensAvoided.value,
            input.result.metricQuality.avoided
          )
        ),
        metric(
          "Reduction %",
          formatReduction(
            input.result.estimatedContextBefore.value,
            input.result.estimatedContextAfter.value,
            input.result.metricQuality.before,
            input.result.metricQuality.after
          )
        ),
        metric(
          "Provider Used",
          input.result.providersUsed[0] ?? "Built-in only"
        ),
        metric(
          "MCP Count Recommended",
          String(input.result.mcpRecommendations.length)
        )
      ]
    });

    sections.push({
      title: "Environment",
      metrics: [
        metric("Built-in Optimizer", "READY"),
        metric("Snip", providerState(input.result, "snip")),
        metric("Headroom", providerState(input.result, "headroom")),
        metric("RTK", providerState(input.result, "rtk")),
        metric("Caveman", providerState(input.result, "caveman")),
        metric("Token Saver", providerState(input.result, "token-saver"))
      ]
    });

    sections.push({
      title: "Lessons Learned",
      metrics:
        input.result.lessonsLearned.recommendations.length > 0
          ? input.result.lessonsLearned.recommendations
              .slice(0, 3)
              .map((recommendation, index) =>
                metric(
                  `Recommendation ${index + 1}`,
                  `${recommendation.type}: ${recommendation.suggestedAction}`
                )
              )
          : [metric("Recommendation 1", "No high-value recommendations yet.")]
    });
  }

  if (input.setup) {
    sections.push({
      title: "Setup",
      metrics: input.setup.items.map((item) =>
        metric(item.label, `${item.status}${item.detail ? ` - ${item.detail}` : ""}`)
      )
    });
  }

  if (input.validation) {
    sections.push({
      title: "Validation",
      metrics: input.validation.items.map((item) =>
        metric(item.label, `${item.status}${item.detail ? ` - ${item.detail}` : ""}`)
      )
    });
  }

  return { sections };
}

export function renderDashboardText(model: DashboardModel): string {
  return model.sections
    .map((section) => {
      const lines = [`${section.title}`];
      for (const item of section.metrics) {
        lines.push(`- ${item.label}: ${item.value}`);
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

function metric(label: string, value: string): DashboardMetric {
  return { label, value };
}

function yesNo(value: boolean): string {
  return value ? "YES" : "NO";
}

function formatMetric(value: number, quality: MetricQuality): string {
  return quality === "UNAVAILABLE" ? "Unavailable" : `${value} (${quality})`;
}

function formatReduction(
  before: number,
  after: number,
  beforeQuality: MetricQuality,
  afterQuality: MetricQuality
): string {
  if (beforeQuality === "UNAVAILABLE" || afterQuality === "UNAVAILABLE" || before <= 0) {
    return "Unavailable";
  }

  const reduction = Math.max(0, ((before - after) / before) * 100);
  return `${reduction.toFixed(1)}% (ESTIMATED)`;
}

function providerState(
  result: OptimizationResult,
  provider: string
): string {
  return result.providerStatuses.find((status) => status.provider === provider)?.state ??
    "DISABLED";
}
