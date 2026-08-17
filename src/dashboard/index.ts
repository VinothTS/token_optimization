import type {
  BenchmarkReport,
  QualifiedMetric,
  MetricQuality,
  BenchmarkHypothesisStatus,
  BenchmarkSummaryTableRow
} from "../analytics";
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

export interface SLTHeadlineKpi {
  readonly label: string;
  readonly value: string;
  readonly evidenceLabel: string;
}

export interface SLTSectionRow {
  readonly label: string;
  readonly plain?: string;
  readonly optimizer?: string;
  readonly delta?: string;
  readonly value?: string;
  readonly evidenceLabel?: string;
}

export interface SLTScaleScenarioView {
  readonly scenario: string;
  readonly effectiveTasksPerMonth: string;
  readonly estimatedContextAvoidedPerMonth: string;
  readonly llmAvoidancePerMonth: string;
  readonly retriesAvoidedPerMonth: string;
  readonly elapsedTimeDelta: string;
}

export interface SLTChartBar {
  readonly label: string;
  readonly value: number | null;
  readonly displayValue: string;
}

export interface SLTChart {
  readonly title: string;
  readonly bars: readonly SLTChartBar[];
}

export interface SLTDashboardModel {
  readonly title: string;
  readonly experimentLabel: string;
  readonly evidenceConfidence: string;
  readonly executiveStatus: {
    readonly status: BenchmarkHypothesisStatus;
    readonly explanation: string;
  };
  readonly executiveSummary: readonly string[];
  readonly headlineKpis: readonly SLTHeadlineKpi[];
  readonly secondaryKpis: readonly SLTHeadlineKpi[];
  readonly contextSection: {
    readonly rows: readonly SLTSectionRow[];
    readonly chart: SLTChart;
  };
  readonly aiModelSection: {
    readonly rows: readonly SLTSectionRow[];
    readonly chart: SLTChart;
  };
  readonly qualitySection: {
    readonly rows: readonly SLTSectionRow[];
    readonly summaryTable: readonly BenchmarkSummaryTableRow[];
  };
  readonly productivitySection: {
    readonly rows: readonly SLTSectionRow[];
  };
  readonly officeRoutingSection: {
    readonly rows: readonly SLTSectionRow[];
  };
  readonly scaleSection: {
    readonly assumptions: readonly SLTSectionRow[];
    readonly scenarios: readonly SLTScaleScenarioView[];
    readonly costRows: readonly SLTSectionRow[];
  };
  readonly evidenceSection: {
    readonly rows: readonly SLTSectionRow[];
  };
  readonly limitations: readonly string[];
  readonly rawReport: BenchmarkReport;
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

    if (input.result.officeRouting?.applied) {
      sections.push({
        title: "Office Routing",
        metrics: [
          metric("Task Type / Category", "OFFICE_RELATED"),
          metric(
            "Office Category",
            input.result.officeRouting.detection.category ?? "N/A"
          ),
          metric("Execution Path", input.result.executionPath),
          metric("LLM Required", "NO"),
          metric("Model Tier", input.result.modelRouting.recommendedTier),
          metric(
            "Platform Recommendation",
            input.result.platformRecommendation.recommendedPlatform
          ),
          metric(
            "Office Routing Source",
            input.result.officeRouting.effectiveConfig.source
          ),
          metric(
            "Enforcement",
            input.result.officeRouting.effectiveConfig.enforcement
          )
        ]
      });
    }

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

export function createSLTDashboardModel(report: BenchmarkReport): SLTDashboardModel {
  const experimentLabel = report.experiment
    ? `${report.experiment.experimentName} (${report.experiment.experimentId})`
    : "Ad hoc benchmark report";
  const evidenceConfidence = report.confidence?.classification ?? "INSUFFICIENT_DATA";
  const executiveStatus = {
    status: report.hypothesis?.status ?? "INSUFFICIENT_DATA",
    explanation: report.hypothesis?.source ?? "Insufficient benchmark evidence was available."
  } as const;

  const headlineKpis: SLTHeadlineKpi[] = [
    kpi(
      "Estimated Context Reduction",
      formatNullablePercent(report.summary.medianEstimatedReductionPercent),
      describeQualifiedMetric(report.summary.medianEstimatedReductionPercent)
    ),
    kpi(
      "Quality-Preserving Reduction",
      formatPercentValue(report.aggregation.qualityPreservingReductionPercent),
      "DERIVED FROM BENCHMARK PAIRS"
    ),
    kpi(
      "Successful LLM Avoidance",
      formatPercentValue(report.aggregation.successfulLlmAvoidanceRate),
      "DERIVED FROM SUCCESSFUL DETERMINISTIC RUNS"
    ),
    kpi(
      "Task Success Delta",
      formatSignedPercentPoints(report.aggregation.taskSuccessDeltaPercentagePoints),
      describeQualifiedMetric(report.summary.taskSuccessDeltaPercentagePoints)
    ),
    kpi(
      "Quality Delta",
      formatQualifiedDelta(report.summary.averageQualityDelta),
      describeQualifiedMetric(report.summary.averageQualityDelta)
    ),
    kpi(
      "First-Attempt Success Delta",
      formatSignedPercentPoints(report.aggregation.firstAttemptSuccessDeltaPercentagePoints),
      describeQualifiedMetric(report.summary.firstAttemptSuccessDelta)
    ),
    kpi(
      "P95 Optimizer Overhead",
      formatNullableMilliseconds(report.summary.p95OptimizerOverheadMs),
      describeQualifiedMetric(report.summary.p95OptimizerOverheadMs)
    ),
    kpi("Evidence Confidence", evidenceConfidence, "DERIVED FROM PHASE 6 BENCHMARK EVIDENCE")
  ];

  const secondaryKpis: SLTHeadlineKpi[] = [
    kpi(
      "Estimated Tokens Avoided",
      formatNumber(report.aggregation.totalEstimatedTokensAvoided),
      describeQualifiedMetric(report.summary.estimatedTokensAvoided)
    ),
    kpi(
      "Retry Rate Delta",
      formatSignedPercentPoints(report.aggregation.retryRateDelta),
      describeQualifiedMetric(report.summary.retryRateDelta)
    ),
    kpi(
      "Interaction Delta",
      formatNullablePercent(report.summary.interactionDelta),
      describeQualifiedMetric(report.summary.interactionDelta)
    ),
    kpi(
      "Retrieval Recall",
      formatPercentValue(report.aggregation.retrievalRecallAverage),
      describeQualifiedMetric(report.summary.retrievalRecall)
    )
  ];

  return {
    title: "Token Optimizer - Engineering Efficiency Evidence",
    experimentLabel,
    evidenceConfidence,
    executiveStatus,
    executiveSummary: createExecutiveSummary(report),
    headlineKpis,
    secondaryKpis,
    contextSection: {
      rows: [
        sectionValueRow(
          "Median Estimated Context Reduction",
          formatNullablePercent(report.summary.medianEstimatedReductionPercent),
          describeQualifiedMetric(report.summary.medianEstimatedReductionPercent)
        ),
        sectionValueRow(
          "P95 Estimated Context Reduction",
          formatPercentValue(report.aggregation.p95EstimatedReductionPercent),
          "DERIVED FROM BENCHMARK RUNS"
        ),
        sectionValueRow(
          "Estimated Tokens Avoided",
          formatNumber(report.aggregation.totalEstimatedTokensAvoided),
          describeQualifiedMetric(report.summary.estimatedTokensAvoided)
        ),
        sectionValueRow(
          "Quality-Preserving Reduction",
          formatPercentValue(report.aggregation.qualityPreservingReductionPercent),
          "DERIVED FROM QUALITY-PRESERVED PAIRS"
        ),
        sectionValueRow(
          "Average Reduction Among Quality-Preserved Pairs",
          formatPercentValue(report.aggregation.averageReductionAmongQualityPreservedPairs),
          "DERIVED FROM QUALITY-PRESERVED PAIRS"
        ),
        sectionValueRow(
          "Context Coverage",
          report.evidenceCoverage
            ? formatQualifiedPercentOrNa(report.evidenceCoverage.contextCoveragePercent)
            : "N/A",
          report.evidenceCoverage?.contextCoveragePercent !== undefined
            ? describeQualifiedMetric(report.evidenceCoverage.contextCoveragePercent)
            : "UNAVAILABLE"
        )
      ],
      chart: {
        title: "Estimated Context Before vs After",
        bars: [
          chartBar(
            "Before",
            report.scaleProjection?.context.monthlyEstimatedContextBefore.value ??
              report.aggregation.totalEstimatedContextBefore,
            report.scaleProjection
              ? formatQualifiedNumber(report.scaleProjection.context.monthlyEstimatedContextBefore)
              : formatNumber(report.aggregation.totalEstimatedContextBefore)
          ),
          chartBar(
            "After",
            report.scaleProjection?.context.monthlyEstimatedContextAfter.value ??
              report.aggregation.totalEstimatedContextAfter,
            report.scaleProjection
              ? formatQualifiedNumber(report.scaleProjection.context.monthlyEstimatedContextAfter)
              : formatNumber(report.aggregation.totalEstimatedContextAfter)
          )
        ]
      }
    },
    aiModelSection: {
      rows: [
        sectionValueRow(
          "LLM Avoidance Rate",
          formatPercentValue(report.aggregation.llmInvocationAvoidancePercent),
          describeQualifiedMetric(report.summary.llmInvocationAvoidancePercent)
        ),
        sectionValueRow(
          "Successful LLM Avoidance Rate",
          formatPercentValue(report.aggregation.successfulLlmAvoidanceRate),
          "DERIVED FROM SUCCESSFUL DETERMINISTIC RUNS"
        ),
        sectionValueRow(
          "Deterministic Eligible Tasks",
          formatNumber(report.aggregation.deterministicEligibleTasks),
          "AUTHORITATIVE"
        ),
        sectionValueRow(
          "Deterministic Completed Tasks",
          formatNumber(report.aggregation.deterministicCompletedTasks),
          "AUTHORITATIVE"
        )
      ],
      chart: {
        title: "Model Routing Distribution",
        bars: [
          chartBar("None", report.aggregation.modelRoutingPercents.NONE, formatPercentValue(report.aggregation.modelRoutingPercents.NONE)),
          chartBar("Lightweight", report.aggregation.modelRoutingPercents.LIGHTWEIGHT, formatPercentValue(report.aggregation.modelRoutingPercents.LIGHTWEIGHT)),
          chartBar("Standard", report.aggregation.modelRoutingPercents.STANDARD, formatPercentValue(report.aggregation.modelRoutingPercents.STANDARD)),
          chartBar("Advanced", report.aggregation.modelRoutingPercents.ADVANCED, formatPercentValue(report.aggregation.modelRoutingPercents.ADVANCED))
        ]
      }
    },
    qualitySection: {
      rows: [
        comparisonRow("Quality", formatDecimal(report.aggregation.averagePlainQuality), formatDecimal(report.aggregation.averageOptimizerQuality), formatNullableDelta(report.summary.averageQualityDelta), describeQualifiedMetric(report.summary.averageQualityDelta)),
        comparisonRow("Task Success", formatPercentValue(report.aggregation.plainTaskSuccessRate), formatPercentValue(report.aggregation.optimizerTaskSuccessRate), formatSignedPercentPoints(report.aggregation.taskSuccessDeltaPercentagePoints), describeQualifiedMetric(report.summary.taskSuccessDeltaPercentagePoints)),
        comparisonRow("Retrieval Precision", "N/A", formatPercentValue(report.aggregation.retrievalPrecisionAverage), undefined, describeQualifiedMetric(report.summary.retrievalPrecision)),
        comparisonRow("Retrieval Recall", "N/A", formatPercentValue(report.aggregation.retrievalRecallAverage), undefined, describeQualifiedMetric(report.summary.retrievalRecall)),
        comparisonRow("Context Efficiency", "N/A", formatPercentValue(report.aggregation.contextEfficiencyAverage), undefined, describeQualifiedMetric(report.summary.contextEfficiency)),
        sectionValueRow("Quality Guardrail Status", report.aggregation.qualityPreservationStatus, "AUTHORITATIVE"),
        sectionValueRow("Quality Coverage", formatPercentValue(report.aggregation.qualityCoveragePercent), describeQualifiedMetric(report.summary.qualityCoveragePercent))
      ],
      summaryTable: report.summaryTable ?? []
    },
    productivitySection: {
      rows: [
        comparisonRow("First-Attempt Success", formatPercentValue(report.aggregation.plainFirstAttemptSuccessRate), formatPercentValue(report.aggregation.optimizerFirstAttemptSuccessRate), formatSignedPercentPoints(report.aggregation.firstAttemptSuccessDeltaPercentagePoints), describeQualifiedMetric(report.summary.firstAttemptSuccessDelta)),
        comparisonRow("Retry Rate", formatPercentValue(report.aggregation.plainRetryRate), formatPercentValue(report.aggregation.optimizerRetryRate), formatSignedPercentPoints(report.aggregation.retryRateDelta), describeQualifiedMetric(report.summary.retryRateDelta)),
        comparisonRow("Interactions per Task", formatDecimal(report.aggregation.averagePlainInteractions), formatDecimal(report.aggregation.averageOptimizerInteractions), formatNullablePercent(report.summary.interactionDelta), describeQualifiedMetric(report.summary.interactionDelta)),
        comparisonRow("Time to Success", formatNullableMillisecondsValue(report.aggregation.averageTimeToSuccessPlainMs), formatNullableMillisecondsValue(report.aggregation.averageTimeToSuccessOptimizerMs), formatSignedMilliseconds(report.aggregation.timeToSuccessDeltaMs), describeQualifiedMetric(report.summary.measuredTimeDelta)),
        sectionValueRow("Optimizer P50 Overhead", formatNullableMillisecondsValue(report.statistics?.optimizerLatencyMs.allRuns.p50 ?? null), "DERIVED FROM BENCHMARK PAIRS"),
        sectionValueRow("Optimizer P95 Overhead", formatNullableMilliseconds(report.summary.p95OptimizerOverheadMs), describeQualifiedMetric(report.summary.p95OptimizerOverheadMs))
      ]
    },
    officeRoutingSection: {
      rows: [
        sectionValueRow("Effective Policy", "Derived from optimizer run metadata when benchmark-linked runs are available.", "AUTHORITATIVE"),
        sectionValueRow("Detected Tasks", formatNumber(report.aggregation.officeTasksDetected), "AUTHORITATIVE"),
        sectionValueRow("Redirected Tasks", formatNumber(report.aggregation.officeTasksRedirected), "AUTHORITATIVE"),
        sectionValueRow("Redirect Rate", formatPercentValue(report.aggregation.officeRedirectRate), "DERIVED"),
        sectionValueRow("Team-Enforced Redirects", formatNumber(report.aggregation.officeTeamPolicyRedirects), "AUTHORITATIVE"),
        sectionValueRow("Developer-Enabled Redirects", formatNumber(report.aggregation.officeDeveloperSettingRedirects), "AUTHORITATIVE"),
        sectionValueRow("Recommended Destination", "M365 Copilot", "AUTHORITATIVE")
      ]
    },
    scaleSection: {
      assumptions: createScaleAssumptionRows(report),
      scenarios: createScaleScenarioViews(report),
      costRows: createCostRows(report)
    },
    evidenceSection: {
      rows: createEvidenceRows(report)
    },
    limitations: createLimitations(report),
    rawReport: report
  };
}

export function renderSLTDashboardText(model: SLTDashboardModel): string {
  const lines = [
    model.title,
    "",
    `Benchmark: ${model.experimentLabel}`,
    `Evidence Confidence: ${model.evidenceConfidence}`,
    "",
    "Executive Status",
    `- Status: ${model.executiveStatus.status}`,
    `- Explanation: ${model.executiveStatus.explanation}`,
    "",
    "Headline KPIs",
    ...model.headlineKpis.map((item) => `- ${item.label}: ${item.value} [${item.evidenceLabel}]`),
    "",
    "Executive Summary",
    ...model.executiveSummary.map((item) => `- ${item}`),
    "",
    "Office Routing",
    ...model.officeRoutingSection.rows.map((row) => `- ${row.label}: ${row.value ?? "N/A"}${row.evidenceLabel ? ` [${row.evidenceLabel}]` : ""}`)
  ];

  return lines.join("\n");
}

export function renderSLTReportMarkdown(model: SLTDashboardModel): string {
  const lines = [
    "# Token Optimizer - Executive Evidence Report",
    "",
    "## Executive Summary",
    ...model.executiveSummary.map((item) => `- ${item}`),
    "",
    "## Headline Metrics",
    ...model.headlineKpis.map((item) => `- ${item.label}: ${item.value} (${item.evidenceLabel})`),
    "",
    "## Context Efficiency",
    ...model.contextSection.rows.map((row) => `- ${row.label}: ${row.value ?? [row.plain, row.optimizer, row.delta].filter(Boolean).join(" | ")}${row.evidenceLabel ? ` (${row.evidenceLabel})` : ""}`),
    "",
    "## AI and Model Efficiency",
    ...model.aiModelSection.rows.map((row) => `- ${row.label}: ${row.value ?? ""}${row.evidenceLabel ? ` (${row.evidenceLabel})` : ""}`),
    "",
    "## Quality Preservation",
    ...model.qualitySection.rows.map((row) => `- ${row.label}: ${row.value ?? [row.plain, row.optimizer, row.delta].filter(Boolean).join(" | ")}${row.evidenceLabel ? ` (${row.evidenceLabel})` : ""}`),
    "",
    "## Developer Efficiency",
    ...model.productivitySection.rows.map((row) => `- ${row.label}: ${row.value ?? [row.plain, row.optimizer, row.delta].filter(Boolean).join(" | ")}${row.evidenceLabel ? ` (${row.evidenceLabel})` : ""}`),
    "",
    "## Office Routing",
    ...model.officeRoutingSection.rows.map((row) => `- ${row.label}: ${row.value ?? "N/A"}${row.evidenceLabel ? ` (${row.evidenceLabel})` : ""}`),
    "- Office redirect metrics are not Copilot billing savings.",
    "",
    "## Team-Scale Projection",
    ...model.scaleSection.assumptions.map((row) => `- ${row.label}: ${row.value ?? "N/A"}`),
    ...model.scaleSection.scenarios.map((scenario) => `- ${scenario.scenario}: ${scenario.effectiveTasksPerMonth}; ${scenario.estimatedContextAvoidedPerMonth}; ${scenario.llmAvoidancePerMonth}; ${scenario.retriesAvoidedPerMonth}; ${scenario.elapsedTimeDelta}`),
    ...model.scaleSection.costRows.map((row) => `- ${row.label}: ${row.value ?? "N/A"}${row.evidenceLabel ? ` (${row.evidenceLabel})` : ""}`),
    "",
    "## Benchmark Methodology",
    `- ${model.rawReport.experiment?.status ?? "AD_HOC"} benchmark evidence.`,
    `- Evidence confidence: ${model.evidenceConfidence}.`,
    "",
    "## Evidence Coverage",
    ...model.evidenceSection.rows.map((row) => `- ${row.label}: ${row.value ?? "N/A"}${row.evidenceLabel ? ` (${row.evidenceLabel})` : ""}`),
    "",
    "## Assumptions",
    ...model.scaleSection.assumptions.map((row) => `- ${row.label}: ${row.value ?? "N/A"}`),
    "",
    "## Limitations",
    ...model.limitations.map((item) => `- ${item}`),
    "",
    "## Conclusion",
    `- ${model.executiveStatus.status}: ${model.executiveStatus.explanation}`
  ];

  return lines.join("\n");
}

export function renderSLTDashboardHtml(model: SLTDashboardModel): string {
  return [
    "<!DOCTYPE html>",
    "<html lang=\"en\">",
    "<head>",
    "<meta charset=\"utf-8\" />",
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />",
    `<title>${escapeHtml(model.title)}</title>`,
    "<style>",
    "body{font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f4f1ea;color:#1f1d1a;margin:0;padding:24px;}",
    ".shell{max-width:1200px;margin:0 auto;display:grid;gap:20px;}",
    ".hero{background:linear-gradient(135deg,#173f35,#d7e8c8);color:#fff;padding:24px;border-radius:20px;}",
    ".status{display:inline-block;padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.16);font-size:12px;letter-spacing:.04em;text-transform:uppercase;}",
    ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;}",
    ".card{background:#fff;border-radius:18px;padding:18px;box-shadow:0 10px 30px rgba(23,63,53,.08);}",
    ".card h3,.card h2{margin:0 0 10px 0;font-size:16px;color:#173f35;}",
    ".kpi-value{font-size:28px;font-weight:700;margin:8px 0 4px;}",
    ".meta{font-size:12px;color:#645f58;}",
    ".section{background:#fff;border-radius:20px;padding:20px;box-shadow:0 10px 30px rgba(23,63,53,.08);}",
    ".rows{display:grid;gap:10px;}",
    ".row{display:grid;grid-template-columns:1.4fr 1fr 1fr 1fr 1fr;gap:12px;padding:10px 0;border-bottom:1px solid #ece7df;}",
    ".row:last-child{border-bottom:0;}",
    ".bar{display:grid;gap:8px;margin:12px 0;}",
    ".track{background:#ece7df;border-radius:999px;overflow:hidden;height:12px;}",
    ".fill{background:linear-gradient(90deg,#173f35,#6fa36c);height:100%;}",
    ".summary li,.limits li{margin:8px 0;}",
    "table{width:100%;border-collapse:collapse;font-size:14px;}",
    "th,td{text-align:left;padding:10px;border-bottom:1px solid #ece7df;}",
    "@media (max-width:800px){.row{grid-template-columns:1fr;}}",
    "</style>",
    "</head>",
    "<body>",
    "<div class=\"shell\">",
    `<section class="hero"><div class="status">${escapeHtml(model.evidenceConfidence)}</div><h1>${escapeHtml(model.title)}</h1><p>Benchmark: ${escapeHtml(model.experimentLabel)}</p><p>${escapeHtml(model.executiveStatus.status)} - ${escapeHtml(model.executiveStatus.explanation)}</p></section>`,
    `<section class="section"><h2>Executive Summary</h2><ul class="summary">${model.executiveSummary.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></section>`,
    `<section class="grid">${model.headlineKpis.map((item) => `<article class="card"><h3>${escapeHtml(item.label)}</h3><div class="kpi-value">${escapeHtml(item.value)}</div><div class="meta">${escapeHtml(item.evidenceLabel)}</div></article>`).join("")}</section>`,
    renderSectionHtml("Context Efficiency", model.contextSection.rows, model.contextSection.chart),
    renderSectionHtml("AI and Model Efficiency", model.aiModelSection.rows, model.aiModelSection.chart),
    renderQualitySectionHtml(model),
    renderSectionHtml("Developer Efficiency", model.productivitySection.rows),
    renderSectionHtml("Office Routing", model.officeRoutingSection.rows),
    renderScaleSectionHtml(model),
    renderSectionHtml("Benchmark Evidence", model.evidenceSection.rows),
    `<section class="section"><h2>Assumptions and Limitations</h2><div class="rows">${model.scaleSection.assumptions.map((row) => `<div class="row"><div>${escapeHtml(row.label)}</div><div>${escapeHtml(row.value ?? "N/A")}</div></div>`).join("")}</div><ul class="limits">${model.limitations.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></section>`,
    "</div>",
    "</body>",
    "</html>"
  ].join("");
}

export function createSLTSummaryPayload(model: SLTDashboardModel) {
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    experimentId: model.rawReport.experiment?.experimentId ?? null,
    executiveStatus: model.executiveStatus.status,
    evidenceConfidence: model.evidenceConfidence,
    headlineKpis: model.headlineKpis,
    contextSummary: model.contextSection.rows,
    aiSummary: model.aiModelSection.rows,
    modelRoutingSummary: model.aiModelSection.chart.bars,
    qualitySummary: model.qualitySection.rows,
    productivitySummary: model.productivitySection.rows,
    officeRoutingSummary: model.officeRoutingSection.rows,
    scaleSummary: {
      assumptions: model.scaleSection.assumptions,
      scenarios: model.scaleSection.scenarios,
      cost: model.scaleSection.costRows
    },
    evidenceCoverage: model.evidenceSection.rows,
    assumptions: model.scaleSection.assumptions,
    limitations: model.limitations
  };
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

function kpi(label: string, value: string, evidenceLabel: string): SLTHeadlineKpi {
  return { label, value, evidenceLabel };
}

function sectionValueRow(
  label: string,
  value: string,
  evidenceLabel?: string
): SLTSectionRow {
  return { label, value, ...(evidenceLabel ? { evidenceLabel } : {}) };
}

function comparisonRow(
  label: string,
  plain: string,
  optimizer: string,
  delta?: string,
  evidenceLabel?: string
): SLTSectionRow {
  return { label, plain, optimizer, ...(delta ? { delta } : {}), ...(evidenceLabel ? { evidenceLabel } : {}) };
}

function chartBar(label: string, value: number | null, displayValue: string): SLTChartBar {
  return { label, value, displayValue };
}

function createExecutiveSummary(report: BenchmarkReport): readonly string[] {
  const statements: string[] = [];
  statements.push(
    `Token Optimizer reduced median estimated context by ${formatNullablePercent(report.summary.medianEstimatedReductionPercent)}.`
  );
  statements.push(
    `${formatPercentValue(report.aggregation.qualityPreservingReductionPercent)} of paired runs achieved context reduction while preserving quality and task success.`
  );
  statements.push(
    `${formatPercentValue(report.aggregation.successfulLlmAvoidanceRate)} of eligible deterministic tasks completed successfully without requiring an LLM invocation.`
  );
  statements.push(
    `Task success changed from ${formatPercentValue(report.aggregation.plainTaskSuccessRate)} to ${formatPercentValue(report.aggregation.optimizerTaskSuccessRate)}.`
  );
  statements.push(
    `First-attempt success changed from ${formatPercentValue(report.aggregation.plainFirstAttemptSuccessRate)} to ${formatPercentValue(report.aggregation.optimizerFirstAttemptSuccessRate)}.`
  );
  statements.push(
    `P95 optimizer overhead was ${formatNullableMilliseconds(report.summary.p95OptimizerOverheadMs)}.`
  );
  if (report.scaleProjection) {
    statements.push(
      `At the selected scenario, observed benchmark behavior projects to ${formatQualifiedNumber(report.scaleProjection.context.monthlyEstimatedContextTokensAvoided)} estimated context tokens avoided per month.`
    );
  }
  statements.push(`Evidence confidence is ${report.confidence?.classification ?? "INSUFFICIENT_DATA"}.`);
  return statements.slice(0, 8);
}

function createScaleAssumptionRows(report: BenchmarkReport): readonly SLTSectionRow[] {
  const projection = report.scaleProjection;
  if (!projection) {
    return [sectionValueRow("Scale Assumptions", "INSUFFICIENT DATA")];
  }
  return [
    sectionValueRow("Developer Count", formatNumber(projection.scenario.developerCount)),
    sectionValueRow("Tasks per Developer per Day", formatNumber(projection.scenario.tasksPerDeveloperPerDay)),
    sectionValueRow("Working Days per Month", formatNumber(projection.scenario.workingDaysPerMonth)),
    sectionValueRow("Adoption", `${projection.scenario.adoptionRatePercent.toFixed(1)}%`),
    sectionValueRow("Optimizer Usage", `${projection.scenario.optimizerUsageRatePercent.toFixed(1)}%`)
  ];
}

function createScaleScenarioViews(report: BenchmarkReport): readonly SLTScaleScenarioView[] {
  const projection = report.scaleProjection;
  if (!projection) {
    return [];
  }
  return projection.scenarioComparisons.map((scenario) => ({
    scenario: scenario.scenarioId,
    effectiveTasksPerMonth: `Effective Tasks: ${formatQualifiedNumber(scenario.effectiveOptimizerTasksPerMonth)}`,
    estimatedContextAvoidedPerMonth: `Estimated Context Avoided: ${formatQualifiedNumber(scenario.monthlyEstimatedContextTokensAvoided)}`,
    llmAvoidancePerMonth: `LLM Avoidance: ${formatQualifiedNumber(scenario.monthlyLlmInvocationsAvoided)}`,
    retriesAvoidedPerMonth: `Retries Avoided: ${formatQualifiedNumber(scenario.monthlyRetriesAvoided)}`,
    elapsedTimeDelta: `Elapsed-Time Delta: ${formatQualifiedNumber(scenario.monthlyTaskTimeDeltaMs)} ms`
  }));
}

function createCostRows(report: BenchmarkReport): readonly SLTSectionRow[] {
  const projection = report.scaleProjection;
  if (!projection) {
    return [sectionValueRow("Actual Copilot Billing Savings", "UNAVAILABLE", "UNAVAILABLE")];
  }

  const rows: SLTSectionRow[] = [
    sectionValueRow(
      "Actual Copilot Billing Savings",
      projection.costScenario.actualCopilotBillingSavingsStatus,
      "UNAVAILABLE"
    )
  ];
  if (projection.costScenario.status === "ESTIMATED_SCENARIO") {
    rows.push(
      sectionValueRow("Hypothetical Cost Scenario", projection.costScenario.disclaimer, "ESTIMATED"),
      sectionValueRow("Estimated Baseline Cost", formatQualifiedNumber(projection.costScenario.baselineEstimatedCost), "ESTIMATED"),
      sectionValueRow("Estimated Optimizer Cost", formatQualifiedNumber(projection.costScenario.optimizerEstimatedCost), "ESTIMATED"),
      sectionValueRow("Estimated Difference", formatQualifiedNumber(projection.costScenario.estimatedCostDifference), "ESTIMATED")
    );
  }
  return rows;
}

function createEvidenceRows(report: BenchmarkReport): readonly SLTSectionRow[] {
  const completion = report.completion;
  const coverage = report.evidenceCoverage;
  const stats = report.statistics;
  return [
    sectionValueRow("Expected Runs", completion ? formatNumber(completion.expectedRuns) : "N/A"),
    sectionValueRow("Recorded Runs", completion ? formatNumber(completion.recordedRuns) : "N/A"),
    sectionValueRow("Valid Pairs", completion ? formatNumber(completion.validPairCount) : formatNumber(report.aggregation.validPairs)),
    sectionValueRow("Partial Pairs", completion ? formatNumber(completion.partialPairCount) : formatNumber(report.aggregation.partialPairs)),
    sectionValueRow("Invalid Pairs", completion ? formatNumber(completion.invalidPairCount) : formatNumber(report.aggregation.invalidPairs)),
    sectionValueRow("Benchmark Completion", completion ? formatPercentValue(completion.benchmarkCompletionPercent) : "N/A"),
    sectionValueRow("Pair Coverage", completion ? formatPercentValue(completion.pairCoveragePercent) : formatPercentValue(report.aggregation.comparisonCoveragePercent)),
    sectionValueRow("Quality Coverage", coverage ? formatQualifiedPercentOrNa(coverage.qualityCoveragePercent) : "N/A", coverage ? describeQualifiedMetric(coverage.qualityCoveragePercent) : "UNAVAILABLE"),
    sectionValueRow("Productivity Coverage", coverage ? formatQualifiedPercentOrNa(coverage.productivityCoveragePercent) : "N/A", coverage ? describeQualifiedMetric(coverage.productivityCoveragePercent) : "UNAVAILABLE"),
    sectionValueRow("Latency Coverage", coverage ? formatQualifiedPercentOrNa(coverage.latencyCoveragePercent) : "N/A", coverage ? describeQualifiedMetric(coverage.latencyCoveragePercent) : "UNAVAILABLE"),
    sectionValueRow("Retrieval Coverage", coverage ? formatQualifiedPercentOrNa(coverage.retrievalCoveragePercent) : "N/A", coverage ? describeQualifiedMetric(coverage.retrievalCoveragePercent) : "UNAVAILABLE"),
    sectionValueRow("Actual Copilot Token Coverage", coverage ? formatQualifiedPercentOrNa(coverage.actualCopilotTokenCoveragePercent) : "N/A", coverage ? describeQualifiedMetric(coverage.actualCopilotTokenCoveragePercent) : "UNAVAILABLE"),
    sectionValueRow("Evidence Confidence", report.confidence?.classification ?? "INSUFFICIENT DATA", "DERIVED"),
    sectionValueRow("Variance Status", stats?.estimatedReductionPercent.allRuns.varianceClassification ?? "INSUFFICIENT_DATA", "DERIVED"),
    sectionValueRow("Outlier Count", formatNumber(stats?.estimatedReductionPercent.allRuns.outlierValues.length ?? 0), "DERIVED")
  ];
}

function createLimitations(report: BenchmarkReport): readonly string[] {
  const limitations: string[] = [];
  limitations.push("Estimated context tokens are not GitHub Copilot billing tokens.");
  if ((report.evidenceCoverage?.actualCopilotTokenCoveragePercent.value ?? 0) < 100) {
    limitations.push("Actual Copilot billing tokens are unavailable or only partially covered.");
  }
  if ((report.experiment?.status ?? "CREATED") !== "COMPLETE") {
    limitations.push("Benchmark completion is incomplete or still in progress.");
  }
  if ((report.confidence?.classification ?? "INSUFFICIENT_DATA") !== "HIGH") {
    limitations.push("Benchmark evidence confidence is below HIGH.");
  }
  if (report.scaleProjection) {
    limitations.push("Team-scale values are projections based on explicit organizational assumptions.");
    limitations.push("Elapsed-time delta is not equivalent to productive engineering hours saved.");
  }
  if (report.aggregation.plainRuns > 0 && report.aggregation.actualCopilotTokenCoveragePercent !== 100) {
    limitations.push("Plain Copilot evidence may be partially manual or imported.");
  }
  return [...new Set(limitations)];
}

function renderSectionHtml(
  title: string,
  rows: readonly SLTSectionRow[],
  chart?: SLTChart
): string {
  return `<section class="section"><h2>${escapeHtml(title)}</h2><div class="rows">${rows
    .map(
      (row) =>
        `<div class="row"><div>${escapeHtml(row.label)}</div><div>${escapeHtml(row.plain ?? row.value ?? "")}</div><div>${escapeHtml(row.optimizer ?? "")}</div><div>${escapeHtml(row.delta ?? "")}</div><div>${escapeHtml(row.evidenceLabel ?? "")}</div></div>`
    )
    .join("")}</div>${chart ? renderChartHtml(chart) : ""}</section>`;
}

function renderQualitySectionHtml(model: SLTDashboardModel): string {
  return `<section class="section"><h2>Quality Preservation</h2><div class="rows">${model.qualitySection.rows
    .map(
      (row) =>
        `<div class="row"><div>${escapeHtml(row.label)}</div><div>${escapeHtml(row.plain ?? row.value ?? "")}</div><div>${escapeHtml(row.optimizer ?? "")}</div><div>${escapeHtml(row.delta ?? "")}</div><div>${escapeHtml(row.evidenceLabel ?? "")}</div></div>`
    )
    .join("")}</div><table><thead><tr><th>Test</th><th>Plain Runs</th><th>Optimizer Runs</th><th>Valid Pairs</th><th>Reduction</th><th>Quality Delta</th><th>Success Delta</th></tr></thead><tbody>${model.qualitySection.summaryTable
    .map(
      (row) =>
        `<tr><td>${escapeHtml(row.testCaseId)}</td><td>${escapeHtml(formatNumber(row.plainRuns))}</td><td>${escapeHtml(formatNumber(row.optimizerRuns))}</td><td>${escapeHtml(formatNumber(row.validPairs))}</td><td>${escapeHtml(formatPercentValue(row.estimatedContextReductionPercent))}</td><td>${escapeHtml(formatNumberOrNa(row.qualityDelta, 2))}</td><td>${escapeHtml(formatNumberOrNa(row.successDelta, 2))}</td></tr>`
    )
    .join("")}</tbody></table></section>`;
}

function renderScaleSectionHtml(model: SLTDashboardModel): string {
  return `<section class="section"><h2>Team-Scale Projection</h2><div class="rows">${model.scaleSection.assumptions
    .map((row) => `<div class="row"><div>${escapeHtml(row.label)}</div><div>${escapeHtml(row.value ?? "N/A")}</div><div></div><div></div><div></div></div>`)
    .join("")}</div><table><thead><tr><th>Scenario</th><th>Effective Tasks</th><th>Context Avoided</th><th>LLM Avoidance</th><th>Retries Avoided</th><th>Elapsed-Time Delta</th></tr></thead><tbody>${model.scaleSection.scenarios
    .map(
      (scenario) =>
        `<tr><td>${escapeHtml(scenario.scenario)}</td><td>${escapeHtml(scenario.effectiveTasksPerMonth)}</td><td>${escapeHtml(scenario.estimatedContextAvoidedPerMonth)}</td><td>${escapeHtml(scenario.llmAvoidancePerMonth)}</td><td>${escapeHtml(scenario.retriesAvoidedPerMonth)}</td><td>${escapeHtml(scenario.elapsedTimeDelta)}</td></tr>`
    )
    .join("")}</tbody></table><div class="rows">${model.scaleSection.costRows
    .map((row) => `<div class="row"><div>${escapeHtml(row.label)}</div><div>${escapeHtml(row.value ?? "N/A")}</div><div></div><div></div><div>${escapeHtml(row.evidenceLabel ?? "")}</div></div>`)
    .join("")}</div></section>`;
}

function renderChartHtml(chart: SLTChart): string {
  const max = Math.max(...chart.bars.map((bar) => bar.value ?? 0), 0);
  return `<div class="bar"><h3>${escapeHtml(chart.title)}</h3>${chart.bars
    .map((bar) => {
      const width = max <= 0 || bar.value === null ? 0 : (bar.value / max) * 100;
      return `<div><div class="meta">${escapeHtml(bar.label)} - ${escapeHtml(bar.displayValue)}</div><div class="track"><div class="fill" style="width:${width.toFixed(1)}%"></div></div></div>`;
    })
    .join("")}</div>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function describeQualifiedMetric(metric: QualifiedMetric<number>): string {
  return metric.value === null ? "UNAVAILABLE" : `${metric.quality} / ${metric.source.toUpperCase().replaceAll("-", " ")}`;
}

function formatNullablePercent(metric: QualifiedMetric<number>): string {
  return metric.value === null ? "N/A" : `${metric.value.toFixed(1)}%`;
}

function formatNullableMilliseconds(metric: QualifiedMetric<number>): string {
  return metric.value === null ? "N/A" : `${Math.round(metric.value)} ms`;
}

function formatNullableMillisecondsValue(value: number | null): string {
  return value === null ? "N/A" : `${Math.round(value)} ms`;
}

function formatNullableDelta(metric: QualifiedMetric<number>): string {
  return metric.value === null ? "N/A" : `${metric.value >= 0 ? "+" : ""}${metric.value.toFixed(2)}`;
}

function formatQualifiedNumber(metric: QualifiedMetric<number>): string {
  return metric.value === null ? "N/A" : `${formatNumber(metric.value)} (${metric.quality})`;
}

function formatQualifiedPercentOrNa(metric: QualifiedMetric<number>): string {
  return metric.value === null ? "N/A" : `${metric.value.toFixed(1)}%`;
}

function formatPercentValue(value: number | null): string {
  return value === null ? "N/A" : `${value.toFixed(1)}%`;
}

function formatQualifiedDelta(metric: QualifiedMetric<number>): string {
  return metric.value === null
    ? "N/A"
    : `${metric.value >= 0 ? "+" : ""}${metric.value.toFixed(2)} (${metric.quality})`;
}

function formatSignedMilliseconds(value: number | null): string {
  return value === null ? "N/A" : `${value >= 0 ? "+" : ""}${Math.round(value)} ms`;
}

function formatDecimal(value: number | null): string {
  return value === null ? "N/A" : value.toFixed(2);
}

function formatSignedPercentPoints(value: number | null): string {
  return value === null ? "N/A" : `${value >= 0 ? "+" : ""}${value.toFixed(1)} pp`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
}

function formatNumberOrNa(value: number | null, digits = 1): string {
  return value === null ? "N/A" : value.toFixed(digits);
}
