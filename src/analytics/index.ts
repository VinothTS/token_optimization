import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";

import type { AnalyticsConfig, TokenOptimizerConfig } from "../config";
import type { TaskComplexity, TaskType } from "../classifier";
import type { ModelTier } from "../models";
import type { RecommendedPlatform } from "../integrations";
import {
  BENCHMARK_TEST_CASES,
  getBenchmarkTestCaseDefinition,
  type QualityDimensionName,
  type QualityDimensionOutcome,
  type BenchmarkGroundTruth
} from "../benchmark";
import {
  DEFAULT_BENCHMARK_QUALITY_GUARDRAILS,
  deriveQualityScoreFromOutcomes,
  isQualityDimensionName,
  isQualityDimensionOutcome,
  isTaskSuccessState,
  taskSuccessRate,
  type BenchmarkQualityGuardrails,
  type QualityPreservationStatus,
  type TaskSuccessState
} from "../benchmark/quality";

export type MetricQuality = "MEASURED" | "ESTIMATED" | "DERIVED" | "UNAVAILABLE";
export type RunMetricQuality =
  | "AUTHORITATIVE"
  | "ESTIMATED"
  | "DERIVED"
  | "PROJECTED"
  | "UNAVAILABLE"
  | "MANUAL"
  | "IMPORTED";

export type BenchmarkConfiguration = "PLAIN_COPILOT" | "TOKEN_OPTIMIZER";
export type BenchmarkComparisonStatus = "VALID" | "PARTIAL" | "INVALID";
export type BenchmarkExperimentStatus =
  | "CREATED"
  | "IN_PROGRESS"
  | "COMPLETE"
  | "INCOMPLETE"
  | "INVALID";
export type BenchmarkControlClassification =
  | "CONTROLLED"
  | "PARTIALLY_CONTROLLED"
  | "UNCONTROLLED";
export type BenchmarkRunSlotStatus =
  | "PENDING"
  | "RECORDED"
  | "VALID"
  | "PARTIAL"
  | "INVALID";
export type BenchmarkCacheState = "COLD" | "WARM" | "UNKNOWN";
export type BenchmarkHypothesisStatus =
  | "SUPPORTED"
  | "PARTIALLY_SUPPORTED"
  | "NOT_SUPPORTED"
  | "INSUFFICIENT_DATA";
export type VarianceClassification =
  | "STABLE"
  | "MODERATE_VARIANCE"
  | "HIGH_VARIANCE"
  | "INSUFFICIENT_DATA";
export type ProductivityComparisonStatus =
  | "PRODUCTIVITY_IMPROVED"
  | "PRODUCTIVITY_NEUTRAL"
  | "PRODUCTIVITY_DEGRADED"
  | "INSUFFICIENT_DATA";
export type ProjectionConfidence = "HIGH" | "MEDIUM" | "LOW" | "INSUFFICIENT_DATA";
export type TeamScaleScenarioId =
  | "SMALL_TEAM"
  | "MEDIUM_TEAM"
  | "LARGE_TEAM"
  | "ENTERPRISE"
  | "CUSTOM";
export type OfficeCategory = "EXCEL" | "WORD" | "POWERPOINT";
export type OfficeRoutingSource =
  | "TEAM_POLICY"
  | "REPOSITORY_POLICY"
  | "DEVELOPER_SETTING"
  | "DEFAULT";

export interface QualityDimensionMetric {
  readonly name: QualityDimensionName;
  readonly result: QualityDimensionOutcome;
  readonly quality: RunMetricQuality;
  readonly source: string;
}

export type ExecutionPath =
  | "DETERMINISTIC"
  | "OFFICE_REDIRECT"
  | "LIGHTWEIGHT_MODEL"
  | "AUTO_MODEL"
  | "STANDARD_MODEL"
  | "ADVANCED_MODEL";

export interface MetricValue {
  readonly value: number;
  readonly quality: MetricQuality;
}

export interface QualifiedMetric<T> {
  readonly value: T | null;
  readonly quality: RunMetricQuality;
  readonly source: string;
}

export interface RunMetric {
  readonly schemaVersion: 1;
  readonly runId: string;
  readonly timestamp: number;
  readonly sessionIdHash: string | null;
  readonly workspaceIdHash: string | null;
  readonly taskType: TaskType;
  readonly deterministicCandidate: QualifiedMetric<boolean>;
  readonly llmRequired: QualifiedMetric<boolean>;
  readonly executionPath: QualifiedMetric<ExecutionPath>;
  readonly modelTier: QualifiedMetric<ModelTier>;
  readonly platformRecommendation: QualifiedMetric<RecommendedPlatform | "NONE">;
  readonly capability: QualifiedMetric<string>;
  readonly deterministicExecution: QualifiedMetric<boolean>;
  readonly avoidedLlmInvocation: QualifiedMetric<boolean>;
  readonly contextBeforeEstimatedTokens: QualifiedMetric<number>;
  readonly contextAfterEstimatedTokens: QualifiedMetric<number>;
  readonly estimatedTokensAvoided: QualifiedMetric<number>;
  readonly estimatedReductionPercent: QualifiedMetric<number>;
  readonly candidateFiles: QualifiedMetric<number>;
  readonly filesInspected: QualifiedMetric<number>;
  readonly filesSelected: QualifiedMetric<number>;
  readonly filesSkipped: QualifiedMetric<number>;
  readonly providerUsed: QualifiedMetric<string>;
  readonly optimizationApplied: QualifiedMetric<boolean>;
  readonly optimizationStrategy: QualifiedMetric<string>;
  readonly contextItemsBefore: QualifiedMetric<number>;
  readonly contextItemsAfter: QualifiedMetric<number>;
  readonly duplicateItemsRemoved: QualifiedMetric<number>;
  readonly availableMcpCount: QualifiedMetric<number>;
  readonly recommendedMcpCount: QualifiedMetric<number>;
  readonly selectedMcpCount: QualifiedMetric<number>;
  readonly totalOptimizationLatencyMs: QualifiedMetric<number>;
  readonly classificationLatencyMs: QualifiedMetric<number>;
  readonly repositoryDiscoveryLatencyMs: QualifiedMetric<number>;
  readonly contextOptimizationLatencyMs: QualifiedMetric<number>;
  readonly routingLatencyMs: QualifiedMetric<number>;
  readonly officeTaskDetected: QualifiedMetric<boolean>;
  readonly officeCategory: QualifiedMetric<OfficeCategory>;
  readonly officeRoutingEnabled: QualifiedMetric<boolean>;
  readonly officeRoutingApplied: QualifiedMetric<boolean>;
  readonly officeRoutingSource: QualifiedMetric<OfficeRoutingSource>;
  readonly officeRoutingEnforced: QualifiedMetric<boolean>;
  readonly officeRedirected: QualifiedMetric<boolean>;
}

export interface BenchmarkRun {
  readonly schemaVersion: 1;
  readonly runId: string;
  readonly sourceRunId: string | null;
  readonly experimentId?: string | null;
  readonly testCaseId: string;
  readonly configuration: BenchmarkConfiguration;
  readonly timestamp: number;
  readonly repositoryCommitHash: string | null;
  readonly workspaceIdHash: string | null;
  readonly taskType: TaskType;
  readonly modelName: string | null;
  readonly modelTier: QualifiedMetric<ModelTier>;
  readonly promptHash: string;
  readonly runSequence: number | null;
  readonly repetitionNumber: number;
  readonly startingStateId: string | null;
  readonly mcpConfigurationId: string | null;
  readonly benchmarkConfigurationHash?: string | null;
  readonly cacheState?: BenchmarkCacheState;
  readonly metricSource?: "AUTHORITATIVE" | "MANUAL" | "IMPORTED";
  readonly qualityMethodology: string | null;
  readonly qualityDimensions: readonly QualityDimensionMetric[];
  readonly selectedFiles: readonly string[];
  readonly selectedSymbols: readonly string[];
  readonly expectedInteractionCount: number | null;
  readonly metrics: {
    readonly actualInputTokens: QualifiedMetric<number>;
    readonly actualOutputTokens: QualifiedMetric<number>;
    readonly totalLatencyMs: QualifiedMetric<number>;
    readonly taskSuccess: QualifiedMetric<TaskSuccessState>;
    readonly qualityScore: QualifiedMetric<number>;
    readonly retryCount: QualifiedMetric<number>;
    readonly interactionCount: QualifiedMetric<number>;
    readonly extraInteractionCount: QualifiedMetric<number>;
    readonly timeToFirstResultMs: QualifiedMetric<number>;
    readonly timeToSuccessfulResultMs: QualifiedMetric<number>;
    readonly taskDurationMs: QualifiedMetric<number>;
    readonly firstAttemptSuccess: QualifiedMetric<boolean>;
    readonly developerInterventionCount: QualifiedMetric<number>;
    readonly deterministicCompletion: QualifiedMetric<boolean>;
    readonly repositoryExplorationCount: QualifiedMetric<number>;
    readonly llmInvocationCount: QualifiedMetric<number>;
    readonly contextReductionPercent: QualifiedMetric<number>;
    readonly fileSelectionRate: QualifiedMetric<number>;
    readonly inspectionEfficiency: QualifiedMetric<number>;
    readonly filesAvoided: QualifiedMetric<number>;
    readonly fileRetrievalPrecision: QualifiedMetric<number>;
    readonly fileRetrievalRecall: QualifiedMetric<number>;
    readonly symbolRetrievalPrecision: QualifiedMetric<number>;
    readonly symbolRetrievalRecall: QualifiedMetric<number>;
    readonly retrievalPrecision: QualifiedMetric<number>;
    readonly retrievalRecall: QualifiedMetric<number>;
    readonly contextEfficiency: QualifiedMetric<number>;
    readonly estimatedContextBefore: QualifiedMetric<number>;
    readonly estimatedContextAfter: QualifiedMetric<number>;
    readonly estimatedTokensAvoided: QualifiedMetric<number>;
    readonly estimatedReductionPercent: QualifiedMetric<number>;
    readonly optimizerLlmInvocationAvoided: QualifiedMetric<boolean>;
    readonly deterministicExecution: QualifiedMetric<boolean>;
    readonly llmRequired: QualifiedMetric<boolean>;
    readonly executionPath: QualifiedMetric<ExecutionPath>;
    readonly filesConsidered: QualifiedMetric<number>;
    readonly filesInspected: QualifiedMetric<number>;
    readonly filesSelected: QualifiedMetric<number>;
    readonly officeTaskDetected?: QualifiedMetric<boolean>;
    readonly officeCategory?: QualifiedMetric<OfficeCategory>;
    readonly officeRoutingEnabled?: QualifiedMetric<boolean>;
    readonly officeRoutingApplied?: QualifiedMetric<boolean>;
    readonly officeRoutingSource?: QualifiedMetric<OfficeRoutingSource>;
    readonly officeRoutingEnforced?: QualifiedMetric<boolean>;
    readonly officeRedirected?: QualifiedMetric<boolean>;
  };
}

export interface BenchmarkPair {
  readonly plainRunId: string;
  readonly optimizerRunId: string;
  readonly testCaseId: string;
  readonly repetitionNumber: number;
  readonly status: BenchmarkComparisonStatus;
  readonly controlClassification?: BenchmarkControlClassification;
  readonly validationNotes: readonly string[];
  readonly metrics: {
    readonly plainTotalLatencyMs: QualifiedMetric<number>;
    readonly optimizerTotalLatencyMs: QualifiedMetric<number>;
    readonly optimizerOverheadMs: QualifiedMetric<number>;
    readonly plainQualityScore: QualifiedMetric<number>;
    readonly optimizerQualityScore: QualifiedMetric<number>;
    readonly qualityDelta: QualifiedMetric<number>;
    readonly plainTaskSuccess: QualifiedMetric<TaskSuccessState>;
    readonly optimizerTaskSuccess: QualifiedMetric<TaskSuccessState>;
    readonly qualityComparable: QualifiedMetric<boolean>;
    readonly plainInteractions: QualifiedMetric<number>;
    readonly optimizerInteractions: QualifiedMetric<number>;
    readonly interactionDelta: QualifiedMetric<number>;
    readonly plainExtraInteractions: QualifiedMetric<number>;
    readonly optimizerExtraInteractions: QualifiedMetric<number>;
    readonly plainRetries: QualifiedMetric<number>;
    readonly optimizerRetries: QualifiedMetric<number>;
    readonly retryDelta: QualifiedMetric<number>;
    readonly plainTimeToSuccessMs: QualifiedMetric<number>;
    readonly optimizerTimeToSuccessMs: QualifiedMetric<number>;
    readonly measuredTimeDeltaMs: QualifiedMetric<number>;
    readonly timeToSuccessReductionPercent: QualifiedMetric<number>;
    readonly plainFirstAttemptSuccess: QualifiedMetric<boolean>;
    readonly optimizerFirstAttemptSuccess: QualifiedMetric<boolean>;
    readonly optimizerDeterministicCompletion: QualifiedMetric<boolean>;
    readonly qualityGuardrailStatus: QualifiedMetric<QualityPreservationStatus>;
    readonly productivityComparisonStatus: QualifiedMetric<ProductivityComparisonStatus>;
    readonly optimizerEstimatedContextBefore: QualifiedMetric<number>;
    readonly optimizerEstimatedContextAfter: QualifiedMetric<number>;
    readonly optimizerEstimatedTokensAvoided: QualifiedMetric<number>;
    readonly optimizerEstimatedReductionPercent: QualifiedMetric<number>;
    readonly optimizerLlmInvocationAvoided: QualifiedMetric<boolean>;
  };
}

export interface BenchmarkAggregation {
  readonly plainRuns: number;
  readonly optimizerRuns: number;
  readonly pairedRuns: number;
  readonly validPairs: number;
  readonly partialPairs: number;
  readonly invalidPairs: number;
  readonly optimizerRunsWithContextMetrics: number;
  readonly totalEstimatedContextBefore: number;
  readonly totalEstimatedContextAfter: number;
  readonly totalEstimatedTokensAvoided: number;
  readonly averageEstimatedReductionPercent: number | null;
  readonly medianEstimatedReductionPercent: number | null;
  readonly p95EstimatedReductionPercent: number | null;
  readonly llmInvocationsAvoided: number;
  readonly llmInvocationAvoidancePercent: number | null;
  readonly successfulLlmAvoidanceCount: number;
  readonly successfulLlmAvoidanceRate: number | null;
  readonly deterministicEligibleTasks: number;
  readonly deterministicCompletedTasks: number;
  readonly deterministicCompletionRate: number | null;
  readonly modelRoutingPercents: Readonly<Record<ModelTier, number | null>>;
  readonly averageOptimizerOverheadMs: number | null;
  readonly medianOptimizerOverheadMs: number | null;
  readonly p95OptimizerOverheadMs: number | null;
  readonly averagePlainQuality: number | null;
  readonly averageOptimizerQuality: number | null;
  readonly averageQualityDelta: number | null;
  readonly medianPlainQuality: number | null;
  readonly medianOptimizerQuality: number | null;
  readonly medianQualityDelta: number | null;
  readonly plainTaskSuccessRate: number | null;
  readonly optimizerTaskSuccessRate: number | null;
  readonly taskSuccessDeltaPercentagePoints: number | null;
  readonly fileRetrievalPrecisionAverage: number | null;
  readonly fileRetrievalRecallAverage: number | null;
  readonly symbolRetrievalPrecisionAverage: number | null;
  readonly symbolRetrievalRecallAverage: number | null;
  readonly retrievalPrecisionAverage: number | null;
  readonly retrievalRecallAverage: number | null;
  readonly contextEfficiencyAverage: number | null;
  readonly qualityCoveragePercent: number | null;
  readonly averageRetryCount: number | null;
  readonly plainAverageRetries: number | null;
  readonly optimizerAverageRetries: number | null;
  readonly plainRetryRate: number | null;
  readonly optimizerRetryRate: number | null;
  readonly retryRateDelta: number | null;
  readonly retryRateDeltaPercentagePoints: number | null;
  readonly totalRetriesAvoided: number | null;
  readonly plainFirstAttemptSuccessRate: number | null;
  readonly optimizerFirstAttemptSuccessRate: number | null;
  readonly firstAttemptSuccessDeltaPercentagePoints: number | null;
  readonly averagePlainInteractions: number | null;
  readonly averageOptimizerInteractions: number | null;
  readonly medianPlainInteractions: number | null;
  readonly medianOptimizerInteractions: number | null;
  readonly averageExtraInteractionsPlain: number | null;
  readonly averageExtraInteractionsOptimizer: number | null;
  readonly interactionReductionPercent: number | null;
  readonly averageTimeToSuccessPlainMs: number | null;
  readonly averageTimeToSuccessOptimizerMs: number | null;
  readonly medianTimeToSuccessPlainMs: number | null;
  readonly medianTimeToSuccessOptimizerMs: number | null;
  readonly p95TimeToSuccessPlainMs: number | null;
  readonly p95TimeToSuccessOptimizerMs: number | null;
  readonly averageMeasuredTimeDeltaMs: number | null;
  readonly timeToSuccessDeltaMs: number | null;
  readonly timeToSuccessReductionPercent: number | null;
  readonly averageFilesConsidered: number | null;
  readonly averageFilesInspected: number | null;
  readonly averageFilesSelected: number | null;
  readonly averageFileSelectionRate: number | null;
  readonly averageInspectionEfficiency: number | null;
  readonly averageFilesAvoided: number | null;
  readonly qualityPreservedPairCount: number;
  readonly qualityPreservingReductionPairCount: number;
  readonly qualityPreservingReductionPercent: number | null;
  readonly averageReductionAmongQualityPreservedPairs: number | null;
  readonly qualityDegradedPairCount: number;
  readonly productivityImprovedPairCount: number;
  readonly productivityNeutralPairCount: number;
  readonly productivityDegradedPairCount: number;
  readonly productivityMetricsCoveragePercent: number | null;
  readonly comparisonCoveragePercent: number | null;
  readonly actualCopilotTokenCoveragePercent: number | null;
  readonly qualityPreservationStatus: QualityPreservationStatus;
  readonly guardrails: BenchmarkQualityGuardrails;
  readonly officeTasksDetected: number;
  readonly officeTasksRedirected: number;
  readonly officeRedirectRate: number | null;
  readonly officeTeamPolicyRedirects: number;
  readonly officeDeveloperSettingRedirects: number;
}

export interface BenchmarkSummary {
  readonly plainRuns: QualifiedMetric<number>;
  readonly optimizerRuns: QualifiedMetric<number>;
  readonly validPairs: QualifiedMetric<number>;
  readonly partialPairs: QualifiedMetric<number>;
  readonly averageEstimatedReductionPercent: QualifiedMetric<number>;
  readonly medianEstimatedReductionPercent: QualifiedMetric<number>;
  readonly estimatedTokensAvoided: QualifiedMetric<number>;
  readonly llmInvocationsAvoided: QualifiedMetric<number>;
  readonly llmInvocationAvoidancePercent: QualifiedMetric<number>;
  readonly deterministicCompletionRate: QualifiedMetric<number>;
  readonly averageOptimizerOverheadMs: QualifiedMetric<number>;
  readonly p95OptimizerOverheadMs: QualifiedMetric<number>;
  readonly averageQualityDelta: QualifiedMetric<number>;
  readonly taskSuccessRate: QualifiedMetric<number>;
  readonly taskSuccessDeltaPercentagePoints: QualifiedMetric<number>;
  readonly qualityCoveragePercent: QualifiedMetric<number>;
  readonly retrievalPrecision: QualifiedMetric<number>;
  readonly retrievalRecall: QualifiedMetric<number>;
  readonly contextEfficiency: QualifiedMetric<number>;
  readonly averageRetryCount: QualifiedMetric<number>;
  readonly retryRateDelta: QualifiedMetric<number>;
  readonly firstAttemptSuccessRate: QualifiedMetric<number>;
  readonly firstAttemptSuccessDelta: QualifiedMetric<number>;
  readonly averageInteractionsPerTask: QualifiedMetric<number>;
  readonly interactionDelta: QualifiedMetric<number>;
  readonly averageTimeToSuccessfulResult: QualifiedMetric<number>;
  readonly measuredTimeDelta: QualifiedMetric<number>;
  readonly productivityMetricsCoveragePercent: QualifiedMetric<number>;
  readonly qualityPreservationStatus: QualifiedMetric<QualityPreservationStatus>;
  readonly productivityComparisonStatus: QualifiedMetric<ProductivityComparisonStatus>;
  readonly comparisonCoveragePercent: QualifiedMetric<number>;
  readonly actualCopilotTokenCoveragePercent: QualifiedMetric<number>;
}

export interface BenchmarkExperiment {
  readonly schemaVersion: 1;
  readonly experimentId: string;
  readonly experimentName: string;
  readonly createdAt: string;
  readonly repositoryCommitHash: string | null;
  readonly workspaceIdHash: string | null;
  readonly testCaseIds: readonly string[];
  readonly targetRepetitions: number;
  readonly plainCopilotTargetRuns: number;
  readonly optimizerTargetRuns: number;
  readonly modelName: string | null;
  readonly vscodeVersion: string | null;
  readonly copilotVersion: string | null;
  readonly mcpConfigurationHash: string | null;
  readonly benchmarkConfigurationHash: string;
  readonly status: BenchmarkExperimentStatus;
}

export interface BenchmarkRunSlot {
  readonly slotId: string;
  readonly experimentId: string;
  readonly testCaseId: string;
  readonly configuration: BenchmarkConfiguration;
  readonly repetitionNumber: number;
  readonly status: BenchmarkRunSlotStatus;
  readonly runId: string | null;
  readonly metricSource: RunMetricQuality | "UNAVAILABLE";
  readonly comparisonEligible: boolean;
  readonly cacheState: BenchmarkCacheState;
}

export interface NumericMetricStatistics {
  readonly count: number;
  readonly mean: number | null;
  readonly median: number | null;
  readonly minimum: number | null;
  readonly maximum: number | null;
  readonly standardDeviation: number | null;
  readonly p50: number | null;
  readonly p95: number | null;
  readonly coefficientOfVariation: number | null;
  readonly outlierValues: readonly number[];
  readonly varianceClassification: VarianceClassification;
}

export interface MetricStatisticsReport {
  readonly allRuns: NumericMetricStatistics;
  readonly filteredAnalysis: NumericMetricStatistics;
}

export interface EvidenceCoverage {
  readonly contextCoveragePercent: QualifiedMetric<number>;
  readonly qualityCoveragePercent: QualifiedMetric<number>;
  readonly successCoveragePercent: QualifiedMetric<number>;
  readonly productivityCoveragePercent: QualifiedMetric<number>;
  readonly latencyCoveragePercent: QualifiedMetric<number>;
  readonly retrievalCoveragePercent: QualifiedMetric<number>;
  readonly actualCopilotTokenCoveragePercent: QualifiedMetric<number>;
  readonly overallEvidenceCoverage: QualifiedMetric<number>;
}

export interface BenchmarkCompletionReport {
  readonly expectedRuns: number;
  readonly recordedRuns: number;
  readonly missingRuns: number;
  readonly plainRunsExpected: number;
  readonly plainRunsRecorded: number;
  readonly optimizerRunsExpected: number;
  readonly optimizerRunsRecorded: number;
  readonly benchmarkCompletionPercent: number | null;
  readonly validPairCount: number;
  readonly partialPairCount: number;
  readonly invalidPairCount: number;
  readonly pairCoveragePercent: number | null;
}

export interface BenchmarkValidationReport {
  readonly errors: readonly string[];
}

export interface BenchmarkConfidenceReport {
  readonly classification: ProjectionConfidence;
  readonly source: string;
}

export interface BenchmarkHypothesisReport {
  readonly status: BenchmarkHypothesisStatus;
  readonly source: string;
}

export interface BenchmarkSummaryTableRow {
  readonly testCaseId: string;
  readonly plainRuns: number;
  readonly optimizerRuns: number;
  readonly validPairs: number;
  readonly estimatedContextReductionPercent: number | null;
  readonly qualityDelta: number | null;
  readonly successDelta: number | null;
  readonly retryDelta: number | null;
  readonly timeDeltaMs: number | null;
  readonly optimizerOverheadMs: number | null;
  readonly evidence: BenchmarkControlClassification | "N/A";
}

export interface TeamScaleProjectionInput {
  readonly scenarioId: TeamScaleScenarioId;
  readonly developerCount: number;
  readonly tasksPerDeveloperPerDay: number;
  readonly workingDaysPerMonth: number;
  readonly adoptionRatePercent: number;
  readonly optimizerUsageRatePercent: number;
  readonly averageInputPricePerMillionTokens?: number | null;
  readonly averageOutputPricePerMillionTokens?: number | null;
  readonly averageMinutesPerRetry?: number | null;
  readonly averageMinutesPerExtraInteraction?: number | null;
}

export interface ScaleProjectionSourceMetrics {
  readonly benchmarkSampleSize: QualifiedMetric<number>;
  readonly qualityCoveragePercent: QualifiedMetric<number>;
  readonly productivityCoveragePercent: QualifiedMetric<number>;
  readonly comparisonCoveragePercent: QualifiedMetric<number>;
  readonly qualityPreservationStatus: QualifiedMetric<QualityPreservationStatus>;
  readonly averageEstimatedContextBeforePerTask: QualifiedMetric<number>;
  readonly averageEstimatedContextAfterPerTask: QualifiedMetric<number>;
  readonly averageEstimatedTokensAvoidedPerTask: QualifiedMetric<number>;
  readonly averageEstimatedReductionPercent: QualifiedMetric<number>;
  readonly llmInvocationAvoidancePercent: QualifiedMetric<number>;
  readonly plainRetryRate: QualifiedMetric<number>;
  readonly optimizerRetryRate: QualifiedMetric<number>;
  readonly averageInteractionsAvoidedPerTask: QualifiedMetric<number>;
  readonly averageTimeToSuccessDeltaMsPerTask: QualifiedMetric<number>;
  readonly modelRoutingPercents: Readonly<Record<ModelTier, QualifiedMetric<number>>>;
}

export interface TeamScaleSensitivityScenario {
  readonly label: string;
  readonly adoptionRatePercent: number;
  readonly optimizerUsageRatePercent: number;
  readonly effectiveOptimizerTasksPerMonth: QualifiedMetric<number>;
  readonly monthlyEstimatedContextTokensAvoided: QualifiedMetric<number>;
  readonly monthlyLlmInvocationsAvoided: QualifiedMetric<number>;
  readonly monthlyRetriesAvoided: QualifiedMetric<number>;
  readonly monthlyExtraInteractionsAvoided: QualifiedMetric<number>;
  readonly monthlyTaskTimeDeltaMs: QualifiedMetric<number>;
}

export interface TeamScaleScenarioComparison {
  readonly scenarioId: TeamScaleScenarioId;
  readonly developerCount: number;
  readonly effectiveOptimizerTasksPerMonth: QualifiedMetric<number>;
  readonly monthlyEstimatedContextTokensAvoided: QualifiedMetric<number>;
  readonly monthlyLlmInvocationsAvoided: QualifiedMetric<number>;
  readonly monthlyRetriesAvoided: QualifiedMetric<number>;
  readonly monthlyTaskTimeDeltaMs: QualifiedMetric<number>;
}

export interface TeamScaleProjectionReport {
  readonly scenario: {
    readonly scenarioId: TeamScaleScenarioId;
    readonly developerCount: number;
    readonly tasksPerDeveloperPerDay: number;
    readonly workingDaysPerMonth: number;
    readonly adoptionRatePercent: number;
    readonly optimizerUsageRatePercent: number;
    readonly effectiveOptimizerUsers: QualifiedMetric<number>;
    readonly monthlyDeveloperTasks: QualifiedMetric<number>;
    readonly effectiveOptimizerTasksPerMonth: QualifiedMetric<number>;
    readonly effectiveOptimizerTasksPerYear: QualifiedMetric<number>;
  };
  readonly assumptions: {
    readonly averageInputPricePerMillionTokens: QualifiedMetric<number>;
    readonly averageOutputPricePerMillionTokens: QualifiedMetric<number>;
    readonly averageMinutesPerRetry: QualifiedMetric<number>;
    readonly averageMinutesPerExtraInteraction: QualifiedMetric<number>;
  };
  readonly sourceMetrics: ScaleProjectionSourceMetrics;
  readonly context: {
    readonly monthlyEstimatedContextBefore: QualifiedMetric<number>;
    readonly monthlyEstimatedContextAfter: QualifiedMetric<number>;
    readonly monthlyEstimatedContextTokensAvoided: QualifiedMetric<number>;
    readonly annualEstimatedContextTokensAvoided: QualifiedMetric<number>;
  };
  readonly llmAvoidance: {
    readonly monthlyLlmInvocationsAvoided: QualifiedMetric<number>;
    readonly annualLlmInvocationsAvoided: QualifiedMetric<number>;
  };
  readonly modelRouting: Readonly<Record<ModelTier, QualifiedMetric<number>>>;
  readonly productivity: {
    readonly monthlyRetriesAvoided: QualifiedMetric<number>;
    readonly monthlyExtraInteractionsAvoided: QualifiedMetric<number>;
    readonly monthlyTaskTimeDeltaMs: QualifiedMetric<number>;
    readonly monthlyTaskTimeDeltaHours: QualifiedMetric<number>;
    readonly estimatedDeveloperMinutesAvoided: QualifiedMetric<number>;
    readonly estimatedDeveloperHoursAvoided: QualifiedMetric<number>;
  };
  readonly costScenario: {
    readonly baselineEstimatedCost: QualifiedMetric<number>;
    readonly optimizerEstimatedCost: QualifiedMetric<number>;
    readonly estimatedCostDifference: QualifiedMetric<number>;
    readonly estimatedCostReductionPercent: QualifiedMetric<number>;
    readonly status: "ESTIMATED_SCENARIO" | "UNAVAILABLE";
    readonly disclaimer: string;
    readonly actualCopilotBillingSavingsStatus: "UNAVAILABLE";
  };
  readonly confidence: {
    readonly classification: ProjectionConfidence;
    readonly source: string;
  };
  readonly sensitivityAnalysis: readonly TeamScaleSensitivityScenario[];
  readonly scenarioComparisons: readonly TeamScaleScenarioComparison[];
}

export interface BenchmarkReport {
  readonly manifest: typeof BENCHMARK_TEST_CASES;
  readonly runs: readonly BenchmarkRun[];
  readonly pairs: readonly BenchmarkPair[];
  readonly aggregation: BenchmarkAggregation;
  readonly summary: BenchmarkSummary;
  readonly experiment?: BenchmarkExperiment;
  readonly slots?: readonly BenchmarkRunSlot[];
  readonly completion?: BenchmarkCompletionReport;
  readonly evidenceCoverage?: EvidenceCoverage;
  readonly statistics?: {
    readonly estimatedReductionPercent: MetricStatisticsReport;
    readonly estimatedTokensAvoided: MetricStatisticsReport;
    readonly optimizerLatencyMs: MetricStatisticsReport;
    readonly timeToSuccessfulResultMs: MetricStatisticsReport;
    readonly qualityScore: MetricStatisticsReport;
    readonly retryCount: MetricStatisticsReport;
    readonly interactionCount: MetricStatisticsReport;
    readonly retrievalPrecision: MetricStatisticsReport;
    readonly retrievalRecall: MetricStatisticsReport;
  };
  readonly validation?: BenchmarkValidationReport;
  readonly confidence?: BenchmarkConfidenceReport;
  readonly hypothesis?: BenchmarkHypothesisReport;
  readonly summaryTable?: readonly BenchmarkSummaryTableRow[];
  readonly runbook?: string;
  readonly markdownReport?: string;
  readonly scaleProjection?: TeamScaleProjectionReport;
}

export interface BenchmarkExport {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly summary: BenchmarkSummary;
  readonly aggregates: BenchmarkAggregation;
  readonly experiment: {
    readonly configurations: readonly BenchmarkConfiguration[];
    readonly testCaseCount: number;
  };
  readonly benchmarkExperiment?: BenchmarkExperiment;
  readonly slots?: readonly BenchmarkRunSlot[];
  readonly completion?: BenchmarkCompletionReport;
  readonly evidenceCoverage?: EvidenceCoverage;
  readonly statistics?: BenchmarkReport["statistics"];
  readonly validation?: BenchmarkValidationReport;
  readonly confidence?: BenchmarkConfidenceReport;
  readonly hypothesis?: BenchmarkHypothesisReport;
  readonly summaryTable?: readonly BenchmarkSummaryTableRow[];
  readonly runbook?: string;
  readonly markdownReport?: string;
  readonly pairs?: readonly BenchmarkPair[];
  readonly runs?: readonly BenchmarkRun[];
  readonly scaleProjection?: TeamScaleProjectionReport;
}

export interface BenchmarkReportOptions {
  readonly guardrails?: Partial<BenchmarkQualityGuardrails>;
  readonly projection?: Partial<TeamScaleProjectionInput>;
  readonly experimentId?: string;
}

export interface BenchmarkExportOptions extends BenchmarkReportOptions {
  readonly includeRuns?: boolean;
  readonly includePairs?: boolean;
}

export interface BenchmarkImportResult {
  readonly importedRuns: number;
  readonly rejectedRuns: number;
  readonly errors: readonly string[];
}

export interface BenchmarkExperimentCreateInput {
  readonly experimentName: string;
  readonly repositoryCommitHash?: string | null;
  readonly workspaceRoot?: string;
  readonly testCaseIds?: readonly string[];
  readonly targetRepetitions?: number;
  readonly modelName?: string | null;
  readonly vscodeVersion?: string | null;
  readonly copilotVersion?: string | null;
  readonly mcpConfigurationHash?: string | null;
  readonly benchmarkConfigurationHash?: string | null;
}

export interface BenchmarkQualityImportResult {
  readonly updatedRuns: number;
  readonly rejectedRuns: number;
  readonly errors: readonly string[];
}

export interface OptimizationEvent {
  readonly timestamp: number;
  readonly taskType: TaskType;
  readonly complexity: TaskComplexity;
  readonly deterministicCandidate: boolean;
  readonly executionPath: ExecutionPath;
  readonly recommendedModelTier: ModelTier;
  readonly scriptsUsed: readonly string[];
  readonly providersUsed: readonly string[];
  readonly MCPsRecommended: readonly string[];
  readonly contextBeforeEstimate: MetricValue;
  readonly contextAfterEstimate: MetricValue;
  readonly estimatedTokensAvoided: MetricValue;
  readonly taskBoundaryDetected: boolean;
  readonly durationMs: number;
  readonly success: boolean;
  readonly runMetric?: RunMetric;
}

export interface OptimizationMetrics {
  readonly totalEvents: number;
  readonly successCount: number;
  readonly failureCount: number;
  readonly averageDurationMs: number;
  readonly estimatedTokensAvoided: MetricValue;
}

export interface RunMetricsAggregation {
  readonly totalRuns: number;
  readonly deterministicRuns: number;
  readonly aiRequiredRuns: number;
  readonly runsWithContextMetrics: number;
  readonly totalEstimatedContextBefore: number;
  readonly totalEstimatedContextAfter: number;
  readonly totalEstimatedTokensAvoided: number;
  readonly averageEstimatedReductionPercent: number | null;
  readonly medianEstimatedReductionPercent: number | null;
  readonly avoidedLlmInvocationCount: number;
  readonly avoidedLlmInvocationPercent: number | null;
  readonly modelRoutingCounts: Readonly<Record<ModelTier, number>>;
  readonly modelRoutingPercents: Readonly<Record<ModelTier, number | null>>;
  readonly executionPathCounts: Readonly<Record<ExecutionPath, number>>;
  readonly executionPathPercents: Readonly<Record<ExecutionPath, number | null>>;
  readonly averageAvailableMcpCount: number | null;
  readonly averageRecommendedMcpCount: number | null;
  readonly averageSelectedMcpCount: number | null;
  readonly estimatedMcpReductionPercent: number | null;
  readonly averageOptimizerLatencyMs: number | null;
  readonly medianOptimizerLatencyMs: number | null;
  readonly p95OptimizerLatencyMs: number | null;
  readonly metricsCoveragePercent: number | null;
  readonly officeTasksDetected: number;
  readonly officeTasksRedirected: number;
  readonly officeRoutingBypassed: number;
  readonly officeTeamPolicyRedirects: number;
  readonly officeDeveloperSettingRedirects: number;
  readonly officeRedirectRate: number | null;
}

export interface LeadershipMetricsSummary {
  readonly totalTasks: QualifiedMetric<number>;
  readonly estimatedContextReductionPercent: QualifiedMetric<number>;
  readonly estimatedTokensAvoided: QualifiedMetric<number>;
  readonly llmInvocationsAvoided: QualifiedMetric<number>;
  readonly llmInvocationAvoidancePercent: QualifiedMetric<number>;
  readonly lightweightModelRoutingPercent: QualifiedMetric<number>;
  readonly advancedModelRoutingPercent: QualifiedMetric<number>;
  readonly averageOptimizerLatencyMs: QualifiedMetric<number>;
  readonly p95OptimizerLatencyMs: QualifiedMetric<number>;
  readonly metricsCoveragePercent: QualifiedMetric<number>;
  readonly officeTasksDetected: QualifiedMetric<number>;
  readonly officeTasksRedirected: QualifiedMetric<number>;
  readonly officeRedirectRate: QualifiedMetric<number>;
  readonly officeTeamPolicyRedirects: QualifiedMetric<number>;
  readonly officeDeveloperSettingRedirects: QualifiedMetric<number>;
}

export interface MetricsReport {
  readonly aggregation: RunMetricsAggregation;
  readonly summary: LeadershipMetricsSummary;
  readonly analyticsStatus: AnalyticsStatus;
  readonly storedRunCount: number;
}

export interface MetricsExport {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly summary: LeadershipMetricsSummary;
  readonly aggregates: RunMetricsAggregation;
  readonly runs?: readonly RunMetric[];
}

export interface AnalyticsStore {
  list(): Promise<readonly OptimizationEvent[]>;
  append(event: OptimizationEvent): Promise<void>;
  listBenchmarkRuns(): Promise<readonly BenchmarkRun[]>;
  appendBenchmarkRuns(runs: readonly BenchmarkRun[]): Promise<void>;
  writeBenchmarkRuns(runs: readonly BenchmarkRun[]): Promise<void>;
  listBenchmarkExperiments(): Promise<readonly BenchmarkExperiment[]>;
  writeBenchmarkExperiments(experiments: readonly BenchmarkExperiment[]): Promise<void>;
  clear(): Promise<void>;
}

export type AnalyticsStatusReason =
  | "READY"
  | "ANALYTICS_DISABLED"
  | "LOCAL_METRICS_DISABLED"
  | "LOCAL_STORAGE_DISABLED";

export interface AnalyticsStatus {
  readonly enabled: boolean;
  readonly collectLocalMetrics: boolean;
  readonly localStorageEnabled: boolean;
  readonly reason: AnalyticsStatusReason;
}

export interface AnalyticsRecordResult {
  readonly persisted: boolean;
  readonly storedRunCount: number;
  readonly status: AnalyticsStatus;
}

export interface AnalyticsService {
  record(event: OptimizationEvent): Promise<AnalyticsRecordResult>;
  listEvents(): Promise<readonly OptimizationEvent[]>;
  getMetrics(): Promise<OptimizationMetrics>;
  getRunMetrics(): Promise<readonly RunMetric[]>;
  getMetricsReport(): Promise<MetricsReport>;
  exportMetrics(options?: { readonly includeRuns?: boolean }): Promise<MetricsExport>;
  importBenchmarkRuns(payload: unknown): Promise<BenchmarkImportResult>;
  recordBenchmarkQuality(payload: unknown): Promise<BenchmarkQualityImportResult>;
  listBenchmarkRuns(): Promise<readonly BenchmarkRun[]>;
  createBenchmarkExperiment(
    input: BenchmarkExperimentCreateInput
  ): Promise<BenchmarkExperiment>;
  listBenchmarkExperiments(): Promise<readonly BenchmarkExperiment[]>;
  getBenchmarkReport(options?: BenchmarkReportOptions): Promise<BenchmarkReport>;
  exportBenchmark(options?: BenchmarkExportOptions): Promise<BenchmarkExport>;
  clearHistory(): Promise<void>;
  getStatus(): AnalyticsStatus;
}

interface PersistedAnalyticsPayload {
  readonly events: readonly OptimizationEvent[];
  readonly benchmarkRuns?: readonly BenchmarkRun[];
  readonly benchmarkExperiments?: readonly BenchmarkExperiment[];
}

interface ParsedBenchmarkQualityEvidence {
  readonly qualityMethodology: string | null;
  readonly qualityDimensions: readonly QualityDimensionMetric[];
  readonly selectedFiles: readonly string[];
  readonly selectedSymbols: readonly string[];
  readonly qualityScore: QualifiedMetric<number>;
  readonly taskSuccess: QualifiedMetric<TaskSuccessState>;
  readonly retryCount: QualifiedMetric<number>;
  readonly interactionCount: QualifiedMetric<number>;
  readonly timeToFirstResultMs: QualifiedMetric<number>;
  readonly timeToSuccessfulResultMs: QualifiedMetric<number>;
  readonly taskDurationMs: QualifiedMetric<number>;
  readonly developerInterventionCount: QualifiedMetric<number>;
  readonly llmInvocationCount: QualifiedMetric<number>;
  readonly firstAttemptSuccess: QualifiedMetric<boolean>;
  readonly extraInteractionCount: QualifiedMetric<number>;
  readonly deterministicCompletion: QualifiedMetric<boolean>;
  readonly repositoryExplorationCount: QualifiedMetric<number>;
  readonly contextReductionPercent: QualifiedMetric<number>;
  readonly fileSelectionRate: QualifiedMetric<number>;
  readonly inspectionEfficiency: QualifiedMetric<number>;
  readonly filesAvoided: QualifiedMetric<number>;
  readonly fileRetrievalPrecision: QualifiedMetric<number>;
  readonly fileRetrievalRecall: QualifiedMetric<number>;
  readonly symbolRetrievalPrecision: QualifiedMetric<number>;
  readonly symbolRetrievalRecall: QualifiedMetric<number>;
  readonly retrievalPrecision: QualifiedMetric<number>;
  readonly retrievalRecall: QualifiedMetric<number>;
  readonly contextEfficiency: QualifiedMetric<number>;
}

export class FileAnalyticsStore implements AnalyticsStore {
  constructor(
    private readonly storagePath: string,
    private readonly config: AnalyticsConfig
  ) {}

  async list(): Promise<readonly OptimizationEvent[]> {
    if (!this.config.localStorageEnabled) {
      return [];
    }

    const payload = await this.readPayload();
    return Array.isArray(payload.events) ? sanitizeEvents(payload.events) : [];
  }

  async append(event: OptimizationEvent): Promise<void> {
    if (!this.config.localStorageEnabled) {
      return;
    }

    const payload = await this.readPayload();
    const events = [
      ...(Array.isArray(payload.events) ? sanitizeEvents(payload.events) : []),
      sanitizeEvent(event)
    ];
    const bounded = applyRetention(
      events.filter((item): item is OptimizationEvent => item !== undefined),
      this.config
    );
    await this.writePayload({
      events: bounded,
      benchmarkRuns: Array.isArray(payload.benchmarkRuns)
        ? payload.benchmarkRuns
            .filter(isBenchmarkRunRecord)
            .map((run) => sanitizeBenchmarkRun(run))
        : [],
      benchmarkExperiments: Array.isArray(payload.benchmarkExperiments)
        ? payload.benchmarkExperiments
            .filter(isBenchmarkExperimentRecord)
            .map((experiment) => sanitizeBenchmarkExperiment(experiment))
        : []
    });
  }

  async listBenchmarkRuns(): Promise<readonly BenchmarkRun[]> {
    if (!this.config.localStorageEnabled) {
      return [];
    }

    const payload = await this.readPayload();
    return Array.isArray(payload.benchmarkRuns)
      ? payload.benchmarkRuns
          .filter(isBenchmarkRunRecord)
          .map((run) => sanitizeBenchmarkRun(run))
      : [];
  }

  async appendBenchmarkRuns(runs: readonly BenchmarkRun[]): Promise<void> {
    if (!this.config.localStorageEnabled) {
      return;
    }

    const payload = await this.readPayload();
    const benchmarkRuns = [
      ...(Array.isArray(payload.benchmarkRuns)
        ? payload.benchmarkRuns
            .filter(isBenchmarkRunRecord)
            .map((run) => sanitizeBenchmarkRun(run))
        : []),
      ...runs.map((run) => sanitizeBenchmarkRun(run))
    ];
    await this.writePayload({
      events: Array.isArray(payload.events) ? sanitizeEvents(payload.events) : [],
      benchmarkRuns,
      benchmarkExperiments: Array.isArray(payload.benchmarkExperiments)
        ? payload.benchmarkExperiments
            .filter(isBenchmarkExperimentRecord)
            .map((experiment) => sanitizeBenchmarkExperiment(experiment))
        : []
    });
  }

  async writeBenchmarkRuns(runs: readonly BenchmarkRun[]): Promise<void> {
    if (!this.config.localStorageEnabled) {
      return;
    }

    const payload = await this.readPayload();
    await this.writePayload({
      events: Array.isArray(payload.events) ? sanitizeEvents(payload.events) : [],
      benchmarkRuns: runs.map((run) => sanitizeBenchmarkRun(run)),
      benchmarkExperiments: Array.isArray(payload.benchmarkExperiments)
        ? payload.benchmarkExperiments
            .filter(isBenchmarkExperimentRecord)
            .map((experiment) => sanitizeBenchmarkExperiment(experiment))
        : []
    });
  }

  async listBenchmarkExperiments(): Promise<readonly BenchmarkExperiment[]> {
    if (!this.config.localStorageEnabled) {
      return [];
    }

    const payload = await this.readPayload();
    return Array.isArray(payload.benchmarkExperiments)
      ? payload.benchmarkExperiments
          .filter(isBenchmarkExperimentRecord)
          .map((experiment) => sanitizeBenchmarkExperiment(experiment))
      : [];
  }

  async writeBenchmarkExperiments(
    experiments: readonly BenchmarkExperiment[]
  ): Promise<void> {
    if (!this.config.localStorageEnabled) {
      return;
    }

    const payload = await this.readPayload();
    await this.writePayload({
      events: Array.isArray(payload.events) ? sanitizeEvents(payload.events) : [],
      benchmarkRuns: Array.isArray(payload.benchmarkRuns)
        ? payload.benchmarkRuns
            .filter(isBenchmarkRunRecord)
            .map((run) => sanitizeBenchmarkRun(run))
        : [],
      benchmarkExperiments: experiments.map((experiment) =>
        sanitizeBenchmarkExperiment(experiment)
      )
    });
  }

  async clear(): Promise<void> {
    if (!this.config.localStorageEnabled) {
      return;
    }

    await fs.rm(this.storagePath, { force: true });
  }

  private async readPayload(): Promise<PersistedAnalyticsPayload> {
    try {
      const raw = await fs.readFile(this.storagePath, "utf8");
      return JSON.parse(raw) as PersistedAnalyticsPayload;
    } catch {
      return { events: [], benchmarkRuns: [], benchmarkExperiments: [] };
    }
  }

  private async writePayload(payload: PersistedAnalyticsPayload): Promise<void> {
    await fs.mkdir(path.dirname(this.storagePath), { recursive: true });
    await fs.writeFile(this.storagePath, JSON.stringify(payload), "utf8");
  }
}

export class DeterministicAnalyticsService implements AnalyticsService {
  constructor(
    private readonly config: AnalyticsConfig,
    private readonly store: AnalyticsStore
  ) {}

  async record(event: OptimizationEvent): Promise<AnalyticsRecordResult> {
    const status = this.getStatus();
    if (status.reason !== "READY") {
      return {
        persisted: false,
        storedRunCount: 0,
        status
      };
    }
    const sanitized = sanitizeEvent(event);
    if (!sanitized) {
      return {
        persisted: false,
        storedRunCount: (await this.getRunMetrics()).length,
        status
      };
    }
    await this.store.append(sanitized);
    return {
      persisted: true,
      storedRunCount: (await this.getRunMetrics()).length,
      status
    };
  }

  async listEvents(): Promise<readonly OptimizationEvent[]> {
    if (!this.config.enabled || !this.config.collectLocalMetrics) {
      return [];
    }
    return this.store.list();
  }

  async getMetrics(): Promise<OptimizationMetrics> {
    const events = await this.listEvents();
    const successCount = events.filter((event) => event.success).length;
    const failureCount = events.length - successCount;
    const averageDurationMs =
      events.length === 0
        ? 0
        : events.reduce((sum, event) => sum + safeNumber(event.durationMs), 0) / events.length;

    const avoidedValues = events
      .map((event) => sanitizeMetricValue(event.estimatedTokensAvoided))
      .filter((metric): metric is MetricValue => metric !== undefined)
      .filter((metric) => metric.quality !== "UNAVAILABLE");

    const totalAvoided = avoidedValues.reduce((sum, metric) => sum + metric.value, 0);
    const quality =
      avoidedValues.length === 0
        ? "UNAVAILABLE"
        : avoidedValues.every((metric) => metric.quality === "MEASURED")
          ? "MEASURED"
          : avoidedValues.every((metric) => metric.quality === "DERIVED")
            ? "DERIVED"
            : "ESTIMATED";

    return {
      totalEvents: events.length,
      successCount,
      failureCount,
      averageDurationMs,
      estimatedTokensAvoided: {
        value: totalAvoided,
        quality
      }
    };
  }

  async getRunMetrics(): Promise<readonly RunMetric[]> {
    const events = await this.listEvents();
    return events
      .map((event) => normalizeRunMetric(event))
      .filter((metric): metric is RunMetric => metric !== undefined);
  }

  async getMetricsReport(): Promise<MetricsReport> {
    const runs = await this.getRunMetrics();
    const aggregation = aggregateRunMetrics(runs);
    return {
      aggregation,
      summary: createLeadershipSummary(aggregation),
      analyticsStatus: this.getStatus(),
      storedRunCount: runs.length
    };
  }

  async exportMetrics(
    options: { readonly includeRuns?: boolean } = {}
  ): Promise<MetricsExport> {
    const report = await this.getMetricsReport();
    const payload: MetricsExport = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      summary: report.summary,
      aggregates: report.aggregation
    };

    if (options.includeRuns) {
      Object.assign(payload, { runs: await this.getRunMetrics() });
    }

    return payload;
  }

  async importBenchmarkRuns(payload: unknown): Promise<BenchmarkImportResult> {
    if (!this.config.enabled || !this.config.collectLocalMetrics) {
      return { importedRuns: 0, rejectedRuns: 0, errors: [] };
    }

    const records = Array.isArray(payload) ? payload : [payload];
    const imported: BenchmarkRun[] = [];
    const errors: string[] = [];
    const existingRuns = await this.listBenchmarkRuns();
    const existingRunMetrics = await this.getRunMetrics();
    const knownIds = new Set(existingRuns.map((run) => run.runId));

    for (const [index, record] of records.entries()) {
      const parsed = parseBenchmarkImportRecord(record, existingRunMetrics);
      if (!parsed.ok) {
        errors.push(`Record ${index + 1}: ${parsed.error}`);
        continue;
      }
      if (knownIds.has(parsed.run.runId)) {
        errors.push(`Record ${index + 1}: duplicate benchmark runId.`);
        continue;
      }
      knownIds.add(parsed.run.runId);
      imported.push(parsed.run);
    }

    if (imported.length > 0) {
      await this.store.appendBenchmarkRuns(imported);
    }

    return {
      importedRuns: imported.length,
      rejectedRuns: records.length - imported.length,
      errors
    };
  }

  async recordBenchmarkQuality(payload: unknown): Promise<BenchmarkQualityImportResult> {
    if (!this.config.enabled || !this.config.collectLocalMetrics) {
      return { updatedRuns: 0, rejectedRuns: 0, errors: [] };
    }

    const records = Array.isArray(payload) ? payload : [payload];
    const existingRuns = await this.listBenchmarkRuns();
    const testCases = new Map(
      BENCHMARK_TEST_CASES.map((definition) => [definition.testCaseId, definition])
    );
    const updatedRuns = [...existingRuns];
    const runIndex = new Map(updatedRuns.map((run, index) => [run.runId, index]));
    const errors: string[] = [];
    let updatedCount = 0;

    for (const [index, record] of records.entries()) {
      const parsed = parseBenchmarkQualityRecord(record, updatedRuns, testCases);
      if (!parsed.ok) {
        errors.push(`Record ${index + 1}: ${parsed.error}`);
        continue;
      }

      const targetIndex = runIndex.get(parsed.runId);
      if (targetIndex === undefined) {
        errors.push(`Record ${index + 1}: referenced benchmark run was not found.`);
        continue;
      }

      updatedRuns[targetIndex] = applyBenchmarkQualityEvidence(
        updatedRuns[targetIndex]!,
        parsed.evidence
      );
      updatedCount += 1;
    }

    if (updatedCount > 0) {
      await this.store.writeBenchmarkRuns(updatedRuns);
    }

    return {
      updatedRuns: updatedCount,
      rejectedRuns: records.length - updatedCount,
      errors
    };
  }

  async listBenchmarkRuns(): Promise<readonly BenchmarkRun[]> {
    if (!this.config.enabled || !this.config.collectLocalMetrics) {
      return [];
    }
    return this.store.listBenchmarkRuns();
  }

  async createBenchmarkExperiment(
    input: BenchmarkExperimentCreateInput
  ): Promise<BenchmarkExperiment> {
    if (!this.config.enabled || !this.config.collectLocalMetrics) {
      throw new Error("Analytics must be enabled to create benchmark experiments.");
    }

    const experiment = createBenchmarkExperimentRecord(input);
    const existing = await this.listBenchmarkExperiments();
    await this.store.writeBenchmarkExperiments([...existing, experiment]);
    return experiment;
  }

  async listBenchmarkExperiments(): Promise<readonly BenchmarkExperiment[]> {
    if (!this.config.enabled || !this.config.collectLocalMetrics) {
      return [];
    }
    return this.store.listBenchmarkExperiments();
  }

  async getBenchmarkReport(
    options: BenchmarkReportOptions = {}
  ): Promise<BenchmarkReport> {
    const experiments = await this.listBenchmarkExperiments();
    const experiment =
      options.experimentId === undefined
        ? undefined
        : experiments.find((candidate) => candidate.experimentId === options.experimentId);
    const allRuns = await this.listBenchmarkRuns();
    const runs =
      experiment === undefined
        ? allRuns
        : allRuns.filter((run) => run.experimentId === experiment.experimentId);
    const pairs = pairBenchmarkRuns(runs);
    const aggregation = aggregateBenchmarkRuns(runs, pairs, options.guardrails);
    const scaleProjection =
      options.projection === undefined
        ? undefined
        : createTeamScaleProjectionReport(aggregation, options.projection);
    const slots =
      experiment === undefined
        ? undefined
        : resolveBenchmarkRunSlots(experiment, runs, pairs);
    const completion =
      experiment === undefined
        ? undefined
        : createBenchmarkCompletionReport(experiment, slots ?? []);
    const evidenceCoverage = createEvidenceCoverageReport(runs, pairs, aggregation);
    const statistics = createBenchmarkStatisticsReport(runs, pairs);
    const validation = createBenchmarkValidationReport(experiment, runs, pairs, slots);
    const confidence = createBenchmarkEvidenceConfidenceReport({
      experiment,
      aggregation,
      completion,
      evidenceCoverage,
      pairs,
      validation
    });
    const hypothesis = createBenchmarkHypothesisReport({
      aggregation,
      evidenceCoverage,
      confidence
    });
    const summaryTable = createBenchmarkSummaryTable(runs, pairs);
    const resolvedExperiment =
      experiment === undefined
        ? undefined
        : {
            ...experiment,
            status: deriveExperimentStatus(experiment, completion, validation)
          };

    const report: BenchmarkReport = {
      manifest: BENCHMARK_TEST_CASES,
      runs,
      pairs,
      aggregation,
      summary: createBenchmarkSummary(aggregation),
      ...(resolvedExperiment ? { experiment: resolvedExperiment } : {}),
      ...(slots ? { slots } : {}),
      ...(completion ? { completion } : {}),
      evidenceCoverage,
      statistics,
      validation,
      confidence,
      hypothesis,
      summaryTable,
      ...(scaleProjection ? { scaleProjection } : {})
    };
    const runbook = experiment ? renderBenchmarkRunbook(report) : undefined;
    const markdownReport = experiment ? renderBenchmarkMarkdown(report) : undefined;

    return {
      ...report,
      ...(runbook ? { runbook } : {}),
      ...(markdownReport ? { markdownReport } : {})
    };
  }

  async exportBenchmark(
    options: BenchmarkExportOptions = {}
  ): Promise<BenchmarkExport> {
    const report = await this.getBenchmarkReport(options);
    const payload: BenchmarkExport = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      summary: report.summary,
      aggregates: report.aggregation,
      experiment: {
        configurations: ["PLAIN_COPILOT", "TOKEN_OPTIMIZER"],
        testCaseCount: BENCHMARK_TEST_CASES.length
      },
      ...(report.experiment ? { benchmarkExperiment: report.experiment } : {}),
      ...(report.slots ? { slots: report.slots } : {}),
      ...(report.completion ? { completion: report.completion } : {}),
      ...(report.evidenceCoverage ? { evidenceCoverage: report.evidenceCoverage } : {}),
      ...(report.statistics ? { statistics: report.statistics } : {}),
      ...(report.validation ? { validation: report.validation } : {}),
      ...(report.confidence ? { confidence: report.confidence } : {}),
      ...(report.hypothesis ? { hypothesis: report.hypothesis } : {}),
      ...(report.summaryTable ? { summaryTable: report.summaryTable } : {}),
      ...(report.runbook ? { runbook: report.runbook } : {}),
      ...(report.markdownReport ? { markdownReport: report.markdownReport } : {}),
      ...(report.scaleProjection ? { scaleProjection: report.scaleProjection } : {})
    };

    if (options.includePairs) {
      Object.assign(payload, { pairs: report.pairs });
    }
    if (options.includeRuns) {
      Object.assign(payload, { runs: report.runs });
    }

    return payload;
  }

  async clearHistory(): Promise<void> {
    await this.store.clear();
  }

  getStatus(): AnalyticsStatus {
    if (!this.config.enabled) {
      return {
        enabled: false,
        collectLocalMetrics: this.config.collectLocalMetrics,
        localStorageEnabled: this.config.localStorageEnabled,
        reason: "ANALYTICS_DISABLED"
      };
    }
    if (!this.config.collectLocalMetrics) {
      return {
        enabled: true,
        collectLocalMetrics: false,
        localStorageEnabled: this.config.localStorageEnabled,
        reason: "LOCAL_METRICS_DISABLED"
      };
    }
    if (!this.config.localStorageEnabled) {
      return {
        enabled: true,
        collectLocalMetrics: true,
        localStorageEnabled: false,
        reason: "LOCAL_STORAGE_DISABLED"
      };
    }
    return {
      enabled: true,
      collectLocalMetrics: true,
      localStorageEnabled: true,
      reason: "READY"
    };
  }
}

export function createFileAnalyticsStore(
  storagePath: string,
  config: AnalyticsConfig
): AnalyticsStore {
  return new FileAnalyticsStore(storagePath, config);
}

export function createAnalyticsService(
  config: TokenOptimizerConfig,
  storagePath: string
): AnalyticsService {
  return new DeterministicAnalyticsService(
    config.analytics,
    createFileAnalyticsStore(storagePath, config.analytics)
  );
}

export function createRunMetric(input: {
  readonly timestamp?: number;
  readonly workspaceRoot?: string;
  readonly taskType: TaskType;
  readonly deterministicCandidate: boolean;
  readonly llmRequired: boolean;
  readonly executionPath: ExecutionPath;
  readonly modelTier: ModelTier;
  readonly platformRecommendation: RecommendedPlatform | "NONE";
  readonly capability?: string;
  readonly contextBeforeEstimatedTokens?: number;
  readonly contextAfterEstimatedTokens?: number;
  readonly estimatedTokensAvoided?: number;
  readonly candidateFiles?: number;
  readonly filesInspected?: number;
  readonly filesSelected?: number;
  readonly filesSkipped?: number;
  readonly providerUsed?: string;
  readonly optimizationApplied?: boolean;
  readonly optimizationStrategy?: string;
  readonly contextItemsBefore?: number;
  readonly contextItemsAfter?: number;
  readonly duplicateItemsRemoved?: number;
  readonly availableMcpCount?: number;
  readonly recommendedMcpCount?: number;
  readonly selectedMcpCount?: number;
  readonly totalOptimizationLatencyMs: number;
  readonly classificationLatencyMs?: number;
  readonly repositoryDiscoveryLatencyMs?: number;
  readonly contextOptimizationLatencyMs?: number;
  readonly routingLatencyMs?: number;
  readonly officeTaskDetected?: boolean;
  readonly officeCategory?: OfficeCategory;
  readonly officeRoutingEnabled?: boolean;
  readonly officeRoutingApplied?: boolean;
  readonly officeRoutingSource?: OfficeRoutingSource;
  readonly officeRoutingEnforced?: boolean;
  readonly officeRedirected?: boolean;
}): RunMetric {
  const before = definedNumberMetric(
    input.contextBeforeEstimatedTokens,
    "ESTIMATED",
    "deterministic-token-estimator"
  );
  const after = definedNumberMetric(
    input.contextAfterEstimatedTokens,
    "ESTIMATED",
    "deterministic-token-estimator"
  );
  const avoided = definedNumberMetric(
    input.estimatedTokensAvoided,
    "ESTIMATED",
    "optimizer-estimate"
  );

  let reduction = unavailableMetric<number>("No context reduction metric was available.");
  if (
    before.value !== null &&
    after.value !== null &&
    before.value > 0
  ) {
    reduction = derivedMetric(
      Math.max(0, ((before.value - after.value) / before.value) * 100),
      "derived-from-context-estimates"
    );
  }

  return {
    schemaVersion: 1,
    runId: randomUUID(),
    timestamp: input.timestamp ?? Date.now(),
    sessionIdHash: null,
    workspaceIdHash: input.workspaceRoot ? hashIdentifier(input.workspaceRoot) : null,
    taskType: input.taskType,
    deterministicCandidate: authoritativeMetric(
      input.deterministicCandidate,
      "optimizer-decision"
    ),
    llmRequired: authoritativeMetric(input.llmRequired, "optimizer-decision"),
    executionPath: authoritativeMetric(input.executionPath, "pipeline-finalization"),
    modelTier: authoritativeMetric(input.modelTier, "model-router"),
    platformRecommendation: authoritativeMetric(
      input.platformRecommendation,
      "platform-router"
    ),
    capability: input.capability
      ? authoritativeMetric(input.capability, "deterministic-capability")
      : unavailableMetric("No deterministic capability was recorded."),
    deterministicExecution: authoritativeMetric(
      input.executionPath === "DETERMINISTIC",
      "pipeline-execution-path"
    ),
    avoidedLlmInvocation: authoritativeMetric(
      !input.llmRequired &&
        (input.executionPath === "DETERMINISTIC" ||
          input.executionPath === "OFFICE_REDIRECT"),
      "optimizer-decision"
    ),
    contextBeforeEstimatedTokens: before,
    contextAfterEstimatedTokens: after,
    estimatedTokensAvoided: avoided,
    estimatedReductionPercent: reduction,
    candidateFiles: definedNumberMetric(
      input.candidateFiles,
      "AUTHORITATIVE",
      "repository-context-resolution"
    ),
    filesInspected: definedNumberMetric(
      input.filesInspected,
      "AUTHORITATIVE",
      "repository-context-resolution"
    ),
    filesSelected: definedNumberMetric(
      input.filesSelected,
      "AUTHORITATIVE",
      "context-summary"
    ),
    filesSkipped: definedNumberMetric(
      input.filesSkipped,
      "DERIVED",
      "candidate-minus-selected"
    ),
    providerUsed: input.providerUsed
      ? authoritativeMetric(input.providerUsed, "provider-selection")
      : unavailableMetric("No external provider was used."),
    optimizationApplied: authoritativeMetric(
      input.optimizationApplied ?? false,
      "pipeline-finalization"
    ),
    optimizationStrategy: input.optimizationStrategy
      ? authoritativeMetric(input.optimizationStrategy, "pipeline-finalization")
      : unavailableMetric("No optimization strategy was recorded."),
    contextItemsBefore: definedNumberMetric(
      input.contextItemsBefore,
      "AUTHORITATIVE",
      "repository-context-resolution"
    ),
    contextItemsAfter: definedNumberMetric(
      input.contextItemsAfter,
      "AUTHORITATIVE",
      "context-summary"
    ),
    duplicateItemsRemoved: definedNumberMetric(
      input.duplicateItemsRemoved,
      "UNAVAILABLE",
      "Duplicate-removal count is not currently exposed."
    ),
    availableMcpCount: definedNumberMetric(
      input.availableMcpCount,
      "AUTHORITATIVE",
      "mcp-registry"
    ),
    recommendedMcpCount: definedNumberMetric(
      input.recommendedMcpCount,
      "AUTHORITATIVE",
      "mcp-selector"
    ),
    selectedMcpCount: definedNumberMetric(
      input.selectedMcpCount,
      "AUTHORITATIVE",
      "mcp-selector"
    ),
    totalOptimizationLatencyMs: authoritativeMetric(
      input.totalOptimizationLatencyMs,
      "pipeline-timing"
    ),
    classificationLatencyMs: definedNumberMetric(
      input.classificationLatencyMs,
      "AUTHORITATIVE",
      "pipeline-timing"
    ),
    repositoryDiscoveryLatencyMs: definedNumberMetric(
      input.repositoryDiscoveryLatencyMs,
      "AUTHORITATIVE",
      "pipeline-timing"
    ),
    contextOptimizationLatencyMs: definedNumberMetric(
      input.contextOptimizationLatencyMs,
      "AUTHORITATIVE",
      "pipeline-timing"
    ),
    routingLatencyMs: definedNumberMetric(
      input.routingLatencyMs,
      "AUTHORITATIVE",
      "pipeline-timing"
    ),
    officeTaskDetected:
      input.officeTaskDetected === undefined
        ? unavailableMetric("No Office task detection metric was recorded.")
        : authoritativeMetric(input.officeTaskDetected, "office-routing-detector"),
    officeCategory: input.officeCategory
      ? authoritativeMetric(input.officeCategory, "office-routing-detector")
      : unavailableMetric("No Office artifact category was detected."),
    officeRoutingEnabled:
      input.officeRoutingEnabled === undefined
        ? unavailableMetric("No Office Routing effective status was recorded.")
        : authoritativeMetric(input.officeRoutingEnabled, "office-routing-config"),
    officeRoutingApplied:
      input.officeRoutingApplied === undefined
        ? unavailableMetric("No Office Routing application metric was recorded.")
        : authoritativeMetric(input.officeRoutingApplied, "office-routing-decision"),
    officeRoutingSource: input.officeRoutingSource
      ? authoritativeMetric(input.officeRoutingSource, "office-routing-config")
      : unavailableMetric("No Office Routing source was recorded."),
    officeRoutingEnforced:
      input.officeRoutingEnforced === undefined
        ? unavailableMetric("No Office Routing enforcement metric was recorded.")
        : authoritativeMetric(input.officeRoutingEnforced, "office-routing-config"),
    officeRedirected:
      input.officeRedirected === undefined
        ? unavailableMetric("No Office redirect metric was recorded.")
        : authoritativeMetric(input.officeRedirected, "office-routing-decision")
  };
}

export function aggregateRunMetrics(
  runs: readonly RunMetric[]
): RunMetricsAggregation {
  const totalRuns = runs.length;
  const deterministicRuns = runs.filter((run) => run.deterministicExecution.value === true).length;
  const aiRequiredRuns = runs.filter((run) => run.llmRequired.value === true).length;
  const contextRuns = runs.filter(
    (run) => run.contextBeforeEstimatedTokens.value !== null && run.contextAfterEstimatedTokens.value !== null
  );
  const reductions = contextRuns
    .map((run) => run.estimatedReductionPercent.value)
    .filter((value): value is number => typeof value === "number");
  const latencies = runs
    .map((run) => run.totalOptimizationLatencyMs.value)
    .filter((value): value is number => typeof value === "number");
  const availableMcpValues = runs
    .map((run) => run.availableMcpCount.value)
    .filter((value): value is number => typeof value === "number");
  const recommendedMcpValues = runs
    .map((run) => run.recommendedMcpCount.value)
    .filter((value): value is number => typeof value === "number");
  const selectedMcpValues = runs
    .map((run) => run.selectedMcpCount.value)
    .filter((value): value is number => typeof value === "number");

  const modelRoutingCounts: Record<ModelTier, number> = {
    NONE: 0,
    LIGHTWEIGHT: 0,
    AUTO: 0,
    STANDARD: 0,
    ADVANCED: 0
  };
  for (const run of runs) {
    const tier = run.modelTier.value;
    if (tier) {
      modelRoutingCounts[tier] += 1;
    }
  }

  const executionPathCounts: Record<ExecutionPath, number> = {
    DETERMINISTIC: 0,
    OFFICE_REDIRECT: 0,
    LIGHTWEIGHT_MODEL: 0,
    AUTO_MODEL: 0,
    STANDARD_MODEL: 0,
    ADVANCED_MODEL: 0
  };
  for (const run of runs) {
    const executionPath = run.executionPath.value;
    if (executionPath) {
      executionPathCounts[executionPath] += 1;
    }
  }

  const totalEstimatedContextBefore = contextRuns.reduce(
    (sum, run) => sum + (run.contextBeforeEstimatedTokens.value ?? 0),
    0
  );
  const totalEstimatedContextAfter = contextRuns.reduce(
    (sum, run) => sum + (run.contextAfterEstimatedTokens.value ?? 0),
    0
  );
  const totalEstimatedTokensAvoided = contextRuns.reduce(
    (sum, run) => sum + (run.estimatedTokensAvoided.value ?? 0),
    0
  );
  const avoidedLlmInvocationCount = runs.filter(
    (run) => run.avoidedLlmInvocation.value === true
  ).length;
  const officeTasksDetected = runs.filter(
    (run) => run.officeTaskDetected.value === true
  ).length;
  const officeTasksRedirected = runs.filter(
    (run) => run.officeRedirected.value === true
  ).length;
  const officeRoutingBypassed = runs.filter(
    (run) =>
      run.officeTaskDetected.value === true &&
      run.officeRedirected.value !== true
  ).length;
  const officeTeamPolicyRedirects = runs.filter(
    (run) =>
      run.officeRedirected.value === true &&
      run.officeRoutingSource.value === "TEAM_POLICY"
  ).length;
  const officeDeveloperSettingRedirects = runs.filter(
    (run) =>
      run.officeRedirected.value === true &&
      run.officeRoutingSource.value === "DEVELOPER_SETTING"
  ).length;

  return {
    totalRuns,
    deterministicRuns,
    aiRequiredRuns,
    runsWithContextMetrics: contextRuns.length,
    totalEstimatedContextBefore,
    totalEstimatedContextAfter,
    totalEstimatedTokensAvoided,
    averageEstimatedReductionPercent: average(reductions),
    medianEstimatedReductionPercent: median(reductions),
    avoidedLlmInvocationCount,
    avoidedLlmInvocationPercent: percentage(avoidedLlmInvocationCount, totalRuns),
    modelRoutingCounts,
    modelRoutingPercents: {
      NONE: percentage(modelRoutingCounts.NONE, totalRuns),
      LIGHTWEIGHT: percentage(modelRoutingCounts.LIGHTWEIGHT, totalRuns),
      AUTO: percentage(modelRoutingCounts.AUTO, totalRuns),
      STANDARD: percentage(modelRoutingCounts.STANDARD, totalRuns),
      ADVANCED: percentage(modelRoutingCounts.ADVANCED, totalRuns)
    },
    executionPathCounts,
    executionPathPercents: {
      DETERMINISTIC: percentage(executionPathCounts.DETERMINISTIC, totalRuns),
      OFFICE_REDIRECT: percentage(executionPathCounts.OFFICE_REDIRECT, totalRuns),
      LIGHTWEIGHT_MODEL: percentage(executionPathCounts.LIGHTWEIGHT_MODEL, totalRuns),
      AUTO_MODEL: percentage(executionPathCounts.AUTO_MODEL, totalRuns),
      STANDARD_MODEL: percentage(executionPathCounts.STANDARD_MODEL, totalRuns),
      ADVANCED_MODEL: percentage(executionPathCounts.ADVANCED_MODEL, totalRuns)
    },
    averageAvailableMcpCount: average(availableMcpValues),
    averageRecommendedMcpCount: average(recommendedMcpValues),
    averageSelectedMcpCount: average(selectedMcpValues),
    estimatedMcpReductionPercent: averageMcpReductionPercent(runs),
    averageOptimizerLatencyMs: average(latencies),
    medianOptimizerLatencyMs: median(latencies),
    p95OptimizerLatencyMs: p95(latencies),
    metricsCoveragePercent: percentage(contextRuns.length, totalRuns),
    officeTasksDetected,
    officeTasksRedirected,
    officeRoutingBypassed,
    officeTeamPolicyRedirects,
    officeDeveloperSettingRedirects,
    officeRedirectRate: percentage(officeTasksRedirected, officeTasksDetected)
  };
}

export function createLeadershipSummary(
  aggregation: RunMetricsAggregation
): LeadershipMetricsSummary {
  return {
    totalTasks: authoritativeMetric(aggregation.totalRuns, "run-count"),
    estimatedContextReductionPercent:
      aggregation.averageEstimatedReductionPercent === null
        ? unavailableMetric("No context reduction metrics were available.")
        : derivedMetric(
            aggregation.averageEstimatedReductionPercent,
            "aggregate-average-estimated-reduction"
          ),
    estimatedTokensAvoided: estimatedMetric(
      aggregation.totalEstimatedTokensAvoided,
      "aggregate-estimated-tokens-avoided"
    ),
    llmInvocationsAvoided: authoritativeMetric(
      aggregation.avoidedLlmInvocationCount,
      "aggregate-run-count"
    ),
    llmInvocationAvoidancePercent:
      aggregation.avoidedLlmInvocationPercent === null
        ? unavailableMetric("No runs were available for avoidance-rate calculation.")
        : derivedMetric(
            aggregation.avoidedLlmInvocationPercent,
            "aggregate-avoidance-rate"
          ),
    lightweightModelRoutingPercent:
      aggregation.modelRoutingPercents.LIGHTWEIGHT === null
        ? unavailableMetric("No runs were available for model-routing percentages.")
        : derivedMetric(
            aggregation.modelRoutingPercents.LIGHTWEIGHT,
            "aggregate-model-routing"
          ),
    advancedModelRoutingPercent:
      aggregation.modelRoutingPercents.ADVANCED === null
        ? unavailableMetric("No runs were available for model-routing percentages.")
        : derivedMetric(
            aggregation.modelRoutingPercents.ADVANCED,
            "aggregate-model-routing"
          ),
    averageOptimizerLatencyMs:
      aggregation.averageOptimizerLatencyMs === null
        ? unavailableMetric("No latency samples were available.")
        : authoritativeMetric(
            aggregation.averageOptimizerLatencyMs,
            "aggregate-latency"
          ),
    p95OptimizerLatencyMs:
      aggregation.p95OptimizerLatencyMs === null
        ? unavailableMetric("No latency samples were available.")
        : authoritativeMetric(
            aggregation.p95OptimizerLatencyMs,
            "aggregate-latency"
          ),
    metricsCoveragePercent:
      aggregation.metricsCoveragePercent === null
        ? unavailableMetric("No runs were available for metrics coverage.")
        : derivedMetric(
            aggregation.metricsCoveragePercent,
            "aggregate-coverage"
          ),
    officeTasksDetected: authoritativeMetric(
      aggregation.officeTasksDetected,
      "office-routing-aggregate"
    ),
    officeTasksRedirected: authoritativeMetric(
      aggregation.officeTasksRedirected,
      "office-routing-aggregate"
    ),
    officeRedirectRate:
      aggregation.officeRedirectRate === null
        ? unavailableMetric("No Office-related tasks were available for redirect-rate calculation.")
        : derivedMetric(
            aggregation.officeRedirectRate,
            "office-routing-aggregate"
          ),
    officeTeamPolicyRedirects: authoritativeMetric(
      aggregation.officeTeamPolicyRedirects,
      "office-routing-aggregate"
    ),
    officeDeveloperSettingRedirects: authoritativeMetric(
      aggregation.officeDeveloperSettingRedirects,
      "office-routing-aggregate"
    )
  };
}

export function renderMetricsSummary(report: MetricsReport): string {
  const { aggregation, analyticsStatus, storedRunCount, summary } = report;
  const lines = [
    "TOKEN OPTIMIZER METRICS",
    "",
    `Analytics Status: ${formatAnalyticsStatus(analyticsStatus)}`,
    `Stored Run Count: ${storedRunCount}`,
    "",
    "Runs",
    `- Total Tasks: ${summary.totalTasks.value ?? 0}`,
    `- Deterministic: ${aggregation.deterministicRuns}`,
    `- AI Required: ${aggregation.aiRequiredRuns}`,
    "",
    "Context",
    `- Avg Reduction: ${formatQualifiedPercent(summary.estimatedContextReductionPercent)}`,
    `- Median Reduction: ${formatPercentValue(aggregation.medianEstimatedReductionPercent)}`,
    `- Estimated Tokens Avoided: ${formatInteger(aggregation.totalEstimatedTokensAvoided)}`,
    "",
    "AI Avoidance",
    `- LLM Invocations Avoided: ${aggregation.avoidedLlmInvocationCount}`,
    `- Avoidance Rate: ${formatPercentValue(aggregation.avoidedLlmInvocationPercent)}`,
    "",
    "Office Routing",
    `- Office-related Tasks Detected: ${aggregation.officeTasksDetected}`,
    `- Office Tasks Redirected: ${aggregation.officeTasksRedirected}`,
    `- Office Routing Bypassed: ${aggregation.officeRoutingBypassed}`,
    `- Team-policy Enforced Redirects: ${aggregation.officeTeamPolicyRedirects}`,
    `- Developer-enabled Redirects: ${aggregation.officeDeveloperSettingRedirects}`,
    `- Redirect Rate: ${formatPercentValue(aggregation.officeRedirectRate)}`,
    "- Recommended Destination: M365 Copilot",
    "",
    "Model Routing",
    `- None: ${formatPercentValue(aggregation.modelRoutingPercents.NONE)}`,
    `- Lightweight: ${formatPercentValue(aggregation.modelRoutingPercents.LIGHTWEIGHT)}`,
    `- Standard: ${formatPercentValue(aggregation.modelRoutingPercents.STANDARD)}`,
    `- Advanced: ${formatPercentValue(aggregation.modelRoutingPercents.ADVANCED)}`,
    "",
    "Performance",
    `- Average Optimizer Overhead: ${formatMilliseconds(aggregation.averageOptimizerLatencyMs)}`,
    `- P95: ${formatMilliseconds(aggregation.p95OptimizerLatencyMs)}`,
    "",
    "Coverage",
    `- Runs with Context Metrics: ${formatPercentValue(aggregation.metricsCoveragePercent)}`
  ];

  if (analyticsStatus.reason !== "READY") {
    lines.splice(
      4,
      0,
      `Persistence Note: ${formatAnalyticsReason(analyticsStatus.reason)}`,
      ""
    );
  }

  return lines.join("\n");
}

function formatAnalyticsReason(reason: AnalyticsStatus["reason"]): string {
  switch (reason) {
    case "ANALYTICS_DISABLED":
      return "analytics persistence is disabled by configuration.";
    case "LOCAL_METRICS_DISABLED":
      return "analytics collection is enabled, but local metrics persistence is disabled.";
    case "LOCAL_STORAGE_DISABLED":
      return "analytics collection is enabled, but local storage persistence is disabled.";
    case "READY":
      return "analytics persistence is ready.";
  }
}

export function aggregateBenchmarkRuns(
  runs: readonly BenchmarkRun[],
  pairs: readonly BenchmarkPair[] = pairBenchmarkRuns(runs),
  guardrails: Partial<BenchmarkQualityGuardrails> = {}
): BenchmarkAggregation {
  const resolvedGuardrails = resolveBenchmarkQualityGuardrails(guardrails);
  const plainRuns = runs.filter((run) => run.configuration === "PLAIN_COPILOT");
  const optimizerRuns = runs.filter((run) => run.configuration === "TOKEN_OPTIMIZER");
  const validPairs = pairs.filter((pair) => pair.status === "VALID").length;
  const partialPairs = pairs.filter((pair) => pair.status === "PARTIAL").length;
  const invalidPairs = pairs.filter((pair) => pair.status === "INVALID").length;
  const optimizerRunsWithContextMetrics = optimizerRuns.filter(
    (run) =>
      run.metrics.estimatedContextBefore.value !== null &&
      run.metrics.estimatedContextAfter.value !== null
  );
  const reductions = optimizerRunsWithContextMetrics
    .map((run) => run.metrics.estimatedReductionPercent.value)
    .filter((value): value is number => typeof value === "number");
  const overheads = pairs
    .filter((pair) => pair.status !== "INVALID")
    .map((pair) => pair.metrics.optimizerOverheadMs.value)
    .filter((value): value is number => typeof value === "number");
  const deterministicEligibleRuns = optimizerRuns.filter(
    (run) => run.metrics.deterministicExecution.value !== null
  );
  const deterministicCompletedRuns = deterministicEligibleRuns.filter(
    (run) => run.metrics.deterministicCompletion.value === true
  );
  const plainQuality = pairs
    .map((pair) => pair.metrics.plainQualityScore.value)
    .filter((value): value is number => typeof value === "number");
  const optimizerQuality = pairs
    .map((pair) => pair.metrics.optimizerQualityScore.value)
    .filter((value): value is number => typeof value === "number");
  const qualityDeltas = pairs
    .filter((pair) => pair.metrics.qualityComparable.value === true)
    .map((pair) => pair.metrics.qualityDelta.value)
    .filter((value): value is number => typeof value === "number");
  const filePrecisionValues = runs
    .map((run) => run.metrics.fileRetrievalPrecision.value)
    .filter((value): value is number => typeof value === "number");
  const fileRecallValues = runs
    .map((run) => run.metrics.fileRetrievalRecall.value)
    .filter((value): value is number => typeof value === "number");
  const symbolPrecisionValues = runs
    .map((run) => run.metrics.symbolRetrievalPrecision.value)
    .filter((value): value is number => typeof value === "number");
  const symbolRecallValues = runs
    .map((run) => run.metrics.symbolRetrievalRecall.value)
    .filter((value): value is number => typeof value === "number");
  const retrievalPrecisionValues = runs
    .map((run) => run.metrics.retrievalPrecision.value)
    .filter((value): value is number => typeof value === "number");
  const retrievalRecallValues = runs
    .map((run) => run.metrics.retrievalRecall.value)
    .filter((value): value is number => typeof value === "number");
  const contextEfficiencyValues = runs
    .map((run) => run.metrics.contextEfficiency.value)
    .filter((value): value is number => typeof value === "number");
  const retryValues = runs
    .map((run) => run.metrics.retryCount.value)
    .filter((value): value is number => typeof value === "number");
  const plainRetryValues = plainRuns
    .map((run) => run.metrics.retryCount.value)
    .filter((value): value is number => typeof value === "number");
  const optimizerRetryValues = optimizerRuns
    .map((run) => run.metrics.retryCount.value)
    .filter((value): value is number => typeof value === "number");
  const plainRetryRuns = plainRuns.filter((run) => (run.metrics.retryCount.value ?? 0) > 0);
  const optimizerRetryRuns = optimizerRuns.filter((run) => (run.metrics.retryCount.value ?? 0) > 0);
  const plainFirstAttemptValues = plainRuns
    .map((run) => run.metrics.firstAttemptSuccess.value)
    .filter((value): value is boolean => typeof value === "boolean");
  const optimizerFirstAttemptValues = optimizerRuns
    .map((run) => run.metrics.firstAttemptSuccess.value)
    .filter((value): value is boolean => typeof value === "boolean");
  const plainInteractionValues = plainRuns
    .map((run) => run.metrics.interactionCount.value)
    .filter((value): value is number => typeof value === "number");
  const optimizerInteractionValues = optimizerRuns
    .map((run) => run.metrics.interactionCount.value)
    .filter((value): value is number => typeof value === "number");
  const plainExtraInteractionValues = plainRuns
    .map((run) => run.metrics.extraInteractionCount.value)
    .filter((value): value is number => typeof value === "number");
  const optimizerExtraInteractionValues = optimizerRuns
    .map((run) => run.metrics.extraInteractionCount.value)
    .filter((value): value is number => typeof value === "number");
  const plainTimeToSuccessValues = plainRuns
    .map((run) => run.metrics.timeToSuccessfulResultMs.value)
    .filter((value): value is number => typeof value === "number");
  const optimizerTimeToSuccessValues = optimizerRuns
    .map((run) => run.metrics.timeToSuccessfulResultMs.value)
    .filter((value): value is number => typeof value === "number");
  const measuredTimeDeltaValues = pairs
    .map((pair) => pair.metrics.measuredTimeDeltaMs.value)
    .filter((value): value is number => typeof value === "number");
  const timeReductionValues = pairs
    .map((pair) => pair.metrics.timeToSuccessReductionPercent.value)
    .filter((value): value is number => typeof value === "number");
  const filesConsideredValues = optimizerRuns
    .map((run) => run.metrics.filesConsidered.value)
    .filter((value): value is number => typeof value === "number");
  const filesInspectedValues = optimizerRuns
    .map((run) => run.metrics.filesInspected.value)
    .filter((value): value is number => typeof value === "number");
  const filesSelectedValues = optimizerRuns
    .map((run) => run.metrics.filesSelected.value)
    .filter((value): value is number => typeof value === "number");
  const fileSelectionRateValues = optimizerRuns
    .map((run) => run.metrics.fileSelectionRate.value)
    .filter((value): value is number => typeof value === "number");
  const inspectionEfficiencyValues = optimizerRuns
    .map((run) => run.metrics.inspectionEfficiency.value)
    .filter((value): value is number => typeof value === "number");
  const filesAvoidedValues = optimizerRuns
    .map((run) => run.metrics.filesAvoided.value)
    .filter((value): value is number => typeof value === "number");
  const llmInvocationsAvoided = optimizerRuns.filter(
    (run) => run.metrics.optimizerLlmInvocationAvoided.value === true
  ).length;
  const successfulLlmAvoidanceCount = optimizerRuns.filter(
    (run) =>
      run.metrics.deterministicExecution.value === true &&
      run.metrics.optimizerLlmInvocationAvoided.value === true &&
      run.metrics.taskSuccess.value === "SUCCESS"
  ).length;
  const plainRunsWithActualTokens = plainRuns.filter(
    (run) =>
      run.metrics.actualInputTokens.value !== null &&
      run.metrics.actualOutputTokens.value !== null
  ).length;
  const totalEstimatedContextBefore = optimizerRunsWithContextMetrics.reduce(
    (sum, run) => sum + (run.metrics.estimatedContextBefore.value ?? 0),
    0
  );
  const qualityCoveredRuns = runs.filter(
    (run) =>
      run.metrics.qualityScore.value !== null ||
      run.metrics.taskSuccess.value !== null ||
      run.qualityDimensions.some((dimension) => dimension.result !== "UNAVAILABLE")
  ).length;
  const plainSuccessRate = taskSuccessRate(
    plainRuns
      .map((run) => run.metrics.taskSuccess.value)
      .filter((value): value is TaskSuccessState => value !== null)
  );
  const optimizerSuccessRate = taskSuccessRate(
    optimizerRuns
      .map((run) => run.metrics.taskSuccess.value)
      .filter((value): value is TaskSuccessState => value !== null)
  );
  const averageQualityDelta = average(qualityDeltas);
  const taskSuccessDelta =
    plainSuccessRate === null || optimizerSuccessRate === null
      ? null
      : optimizerSuccessRate - plainSuccessRate;
  const plainRetryRate = percentage(plainRetryRuns.length, plainRuns.length);
  const optimizerRetryRate = percentage(optimizerRetryRuns.length, optimizerRuns.length);
  const retryRateDelta =
    optimizerRetryRate === null || plainRetryRate === null
      ? null
      : optimizerRetryRate - plainRetryRate;
  const plainFirstAttemptSuccessRate = percentage(
    plainFirstAttemptValues.filter(Boolean).length,
    plainFirstAttemptValues.length
  );
  const optimizerFirstAttemptSuccessRate = percentage(
    optimizerFirstAttemptValues.filter(Boolean).length,
    optimizerFirstAttemptValues.length
  );
  const firstAttemptSuccessDeltaPercentagePoints =
    optimizerFirstAttemptSuccessRate === null || plainFirstAttemptSuccessRate === null
      ? null
      : optimizerFirstAttemptSuccessRate - plainFirstAttemptSuccessRate;
  const averagePlainInteractions = average(plainInteractionValues);
  const averageOptimizerInteractions = average(optimizerInteractionValues);
  const averageTimeToSuccessPlainMs = average(plainTimeToSuccessValues);
  const averageTimeToSuccessOptimizerMs = average(optimizerTimeToSuccessValues);
  const retrievalRecallAverage = average(retrievalRecallValues);
  const qualityCoveragePercent = percentage(qualityCoveredRuns, runs.length);
  const qualityPreservationStatus = evaluateQualityPreservationStatus({
    averageQualityDelta,
    taskSuccessDeltaPercentagePoints: taskSuccessDelta,
    retrievalRecallAverage,
    qualityCoveragePercent,
    guardrails: resolvedGuardrails
  });
  const totalEstimatedContextAfter = optimizerRunsWithContextMetrics.reduce(
    (sum, run) => sum + (run.metrics.estimatedContextAfter.value ?? 0),
    0
  );
  const totalEstimatedTokensAvoided = optimizerRunsWithContextMetrics.reduce(
    (sum, run) => sum + (run.metrics.estimatedTokensAvoided.value ?? 0),
    0
  );
  const totalRetriesAvoided = sumAvoidedFromOptimizerDelta(
    pairs.map((pair) => pair.metrics.retryDelta.value)
  );
  const qualityPreservedPairCount = pairs.filter(
    (pair) => pair.metrics.qualityGuardrailStatus.value === "QUALITY_PRESERVED"
  ).length;
  const qualityPreservingReductionPairs = pairs.filter(
    (pair) =>
      pair.metrics.optimizerEstimatedReductionPercent.value !== null &&
      pair.metrics.optimizerEstimatedReductionPercent.value > 0 &&
      pair.metrics.qualityGuardrailStatus.value === "QUALITY_PRESERVED" &&
      pair.metrics.plainTaskSuccess.value !== null &&
      pair.metrics.optimizerTaskSuccess.value !== null &&
      taskSuccessToScore(pair.metrics.optimizerTaskSuccess.value) >=
        taskSuccessToScore(pair.metrics.plainTaskSuccess.value)
  );
  const qualityDegradedPairCount = pairs.filter(
    (pair) => pair.metrics.qualityGuardrailStatus.value === "QUALITY_DEGRADED"
  ).length;
  const productivityImprovedPairCount = pairs.filter(
    (pair) => pair.metrics.productivityComparisonStatus.value === "PRODUCTIVITY_IMPROVED"
  ).length;
  const productivityNeutralPairCount = pairs.filter(
    (pair) => pair.metrics.productivityComparisonStatus.value === "PRODUCTIVITY_NEUTRAL"
  ).length;
  const productivityDegradedPairCount = pairs.filter(
    (pair) => pair.metrics.productivityComparisonStatus.value === "PRODUCTIVITY_DEGRADED"
  ).length;
  const productivityComparablePairs = pairs.filter(
    (pair) => pair.metrics.productivityComparisonStatus.value !== "INSUFFICIENT_DATA"
  ).length;
  const officeTasksDetected = optimizerRuns.filter(
    (run) => run.metrics.officeTaskDetected?.value === true
  ).length;
  const officeTasksRedirected = optimizerRuns.filter(
    (run) => run.metrics.officeRedirected?.value === true
  ).length;
  const officeTeamPolicyRedirects = optimizerRuns.filter(
    (run) =>
      run.metrics.officeRedirected?.value === true &&
      run.metrics.officeRoutingSource?.value === "TEAM_POLICY"
  ).length;
  const officeDeveloperSettingRedirects = optimizerRuns.filter(
    (run) =>
      run.metrics.officeRedirected?.value === true &&
      run.metrics.officeRoutingSource?.value === "DEVELOPER_SETTING"
  ).length;

  const modelCounts: Record<ModelTier, number> = {
    NONE: 0,
    LIGHTWEIGHT: 0,
    AUTO: 0,
    STANDARD: 0,
    ADVANCED: 0
  };
  for (const run of optimizerRuns) {
    const tier = run.modelTier.value;
    if (tier) {
      modelCounts[tier] += 1;
    }
  }

  return {
    plainRuns: plainRuns.length,
    optimizerRuns: optimizerRuns.length,
    pairedRuns: pairs.length,
    validPairs,
    partialPairs,
    invalidPairs,
    optimizerRunsWithContextMetrics: optimizerRunsWithContextMetrics.length,
    totalEstimatedContextBefore,
    totalEstimatedContextAfter,
    totalEstimatedTokensAvoided,
    averageEstimatedReductionPercent: average(reductions),
    medianEstimatedReductionPercent: median(reductions),
    p95EstimatedReductionPercent: p95(reductions),
    llmInvocationsAvoided,
    llmInvocationAvoidancePercent: percentage(llmInvocationsAvoided, optimizerRuns.length),
    successfulLlmAvoidanceCount,
    successfulLlmAvoidanceRate: percentage(
      successfulLlmAvoidanceCount,
      optimizerRuns.filter((run) => run.metrics.deterministicExecution.value === true).length
    ),
    deterministicEligibleTasks: deterministicEligibleRuns.length,
    deterministicCompletedTasks: deterministicCompletedRuns.length,
    deterministicCompletionRate: percentage(
      deterministicCompletedRuns.length,
      deterministicEligibleRuns.length
    ),
    modelRoutingPercents: {
      NONE: percentage(modelCounts.NONE, optimizerRuns.length),
      LIGHTWEIGHT: percentage(modelCounts.LIGHTWEIGHT, optimizerRuns.length),
      AUTO: percentage(modelCounts.AUTO, optimizerRuns.length),
      STANDARD: percentage(modelCounts.STANDARD, optimizerRuns.length),
      ADVANCED: percentage(modelCounts.ADVANCED, optimizerRuns.length)
    },
    averageOptimizerOverheadMs: average(overheads),
    medianOptimizerOverheadMs: median(overheads),
    p95OptimizerOverheadMs: p95(overheads),
    averagePlainQuality: average(plainQuality),
    averageOptimizerQuality: average(optimizerQuality),
    averageQualityDelta,
    medianPlainQuality: median(plainQuality),
    medianOptimizerQuality: median(optimizerQuality),
    medianQualityDelta: median(qualityDeltas),
    plainTaskSuccessRate: plainSuccessRate,
    optimizerTaskSuccessRate: optimizerSuccessRate,
    taskSuccessDeltaPercentagePoints: taskSuccessDelta,
    fileRetrievalPrecisionAverage: average(filePrecisionValues),
    fileRetrievalRecallAverage: average(fileRecallValues),
    symbolRetrievalPrecisionAverage: average(symbolPrecisionValues),
    symbolRetrievalRecallAverage: average(symbolRecallValues),
    retrievalPrecisionAverage: average(retrievalPrecisionValues),
    retrievalRecallAverage,
    contextEfficiencyAverage: average(contextEfficiencyValues),
    qualityCoveragePercent,
    averageRetryCount: average(retryValues),
    plainAverageRetries: average(plainRetryValues),
    optimizerAverageRetries: average(optimizerRetryValues),
    plainRetryRate,
    optimizerRetryRate,
    retryRateDelta,
    retryRateDeltaPercentagePoints: retryRateDelta,
    totalRetriesAvoided,
    plainFirstAttemptSuccessRate,
    optimizerFirstAttemptSuccessRate,
    firstAttemptSuccessDeltaPercentagePoints,
    averagePlainInteractions,
    averageOptimizerInteractions,
    medianPlainInteractions: median(plainInteractionValues),
    medianOptimizerInteractions: median(optimizerInteractionValues),
    averageExtraInteractionsPlain: average(plainExtraInteractionValues),
    averageExtraInteractionsOptimizer: average(optimizerExtraInteractionValues),
    interactionReductionPercent:
      averagePlainInteractions === null ||
      averageOptimizerInteractions === null ||
      averagePlainInteractions <= 0
        ? null
        : ((averagePlainInteractions - averageOptimizerInteractions) / averagePlainInteractions) * 100,
    averageTimeToSuccessPlainMs,
    averageTimeToSuccessOptimizerMs,
    medianTimeToSuccessPlainMs: median(plainTimeToSuccessValues),
    medianTimeToSuccessOptimizerMs: median(optimizerTimeToSuccessValues),
    p95TimeToSuccessPlainMs: p95(plainTimeToSuccessValues),
    p95TimeToSuccessOptimizerMs: p95(optimizerTimeToSuccessValues),
    averageMeasuredTimeDeltaMs: average(measuredTimeDeltaValues),
    timeToSuccessDeltaMs: average(measuredTimeDeltaValues),
    timeToSuccessReductionPercent: average(timeReductionValues),
    averageFilesConsidered: average(filesConsideredValues),
    averageFilesInspected: average(filesInspectedValues),
    averageFilesSelected: average(filesSelectedValues),
    averageFileSelectionRate: average(fileSelectionRateValues),
    averageInspectionEfficiency: average(inspectionEfficiencyValues),
    averageFilesAvoided: average(filesAvoidedValues),
    qualityPreservedPairCount,
    qualityPreservingReductionPairCount: qualityPreservingReductionPairs.length,
    qualityPreservingReductionPercent: percentage(
      qualityPreservingReductionPairs.length,
      pairs.length
    ),
    averageReductionAmongQualityPreservedPairs: average(
      qualityPreservingReductionPairs
        .map((pair) => pair.metrics.optimizerEstimatedReductionPercent.value)
        .filter((value): value is number => value !== null)
    ),
    qualityDegradedPairCount,
    productivityImprovedPairCount,
    productivityNeutralPairCount,
    productivityDegradedPairCount,
    productivityMetricsCoveragePercent: percentage(productivityComparablePairs, pairs.length),
    comparisonCoveragePercent: percentage(
      pairs.length,
      Math.max(plainRuns.length, optimizerRuns.length)
    ),
    actualCopilotTokenCoveragePercent: percentage(
      plainRunsWithActualTokens,
      plainRuns.length
    ),
    qualityPreservationStatus,
    guardrails: resolvedGuardrails,
    officeTasksDetected,
    officeTasksRedirected,
    officeRedirectRate: percentage(officeTasksRedirected, officeTasksDetected),
    officeTeamPolicyRedirects,
    officeDeveloperSettingRedirects
  };
}

export function createBenchmarkSummary(
  aggregation: BenchmarkAggregation
): BenchmarkSummary {
  return {
    plainRuns: authoritativeMetric(aggregation.plainRuns, "benchmark-run-count"),
    optimizerRuns: authoritativeMetric(aggregation.optimizerRuns, "benchmark-run-count"),
    validPairs: authoritativeMetric(aggregation.validPairs, "benchmark-pair-count"),
    partialPairs: authoritativeMetric(aggregation.partialPairs, "benchmark-pair-count"),
    averageEstimatedReductionPercent:
      aggregation.averageEstimatedReductionPercent === null
        ? unavailableMetric("No optimizer context reduction metrics were available.")
        : derivedMetric(
            aggregation.averageEstimatedReductionPercent,
            "benchmark-average-estimated-reduction"
          ),
    medianEstimatedReductionPercent:
      aggregation.medianEstimatedReductionPercent === null
        ? unavailableMetric("No optimizer context reduction metrics were available.")
        : derivedMetric(
            aggregation.medianEstimatedReductionPercent,
            "benchmark-median-estimated-reduction"
          ),
    estimatedTokensAvoided: estimatedMetric(
      aggregation.totalEstimatedTokensAvoided,
      "benchmark-estimated-tokens-avoided"
    ),
    llmInvocationsAvoided: authoritativeMetric(
      aggregation.llmInvocationsAvoided,
      "benchmark-optimizer-run-count"
    ),
    llmInvocationAvoidancePercent:
      aggregation.llmInvocationAvoidancePercent === null
        ? unavailableMetric("No optimizer runs were available for avoidance-rate calculation.")
        : derivedMetric(
            aggregation.llmInvocationAvoidancePercent,
            "benchmark-avoidance-rate"
          ),
    deterministicCompletionRate:
      aggregation.deterministicCompletionRate === null
        ? unavailableMetric("No deterministic benchmark evidence was available.")
        : derivedMetric(
            aggregation.deterministicCompletionRate,
            "benchmark-deterministic-completion-rate"
          ),
    averageOptimizerOverheadMs:
      aggregation.averageOptimizerOverheadMs === null
        ? unavailableMetric("No comparable latency pairs were available.")
        : derivedMetric(
            aggregation.averageOptimizerOverheadMs,
            "benchmark-latency-delta"
          ),
    p95OptimizerOverheadMs:
      aggregation.p95OptimizerOverheadMs === null
        ? unavailableMetric("No comparable latency pairs were available.")
        : derivedMetric(
            aggregation.p95OptimizerOverheadMs,
            "benchmark-latency-delta"
          ),
    averageQualityDelta:
      aggregation.averageQualityDelta === null
        ? unavailableMetric("No comparable quality evidence was available.")
        : derivedMetric(
            aggregation.averageQualityDelta,
            "benchmark-quality-delta"
          ),
    taskSuccessRate:
      aggregation.optimizerTaskSuccessRate === null
        ? unavailableMetric("No optimizer task-success evidence was available.")
        : derivedMetric(
            aggregation.optimizerTaskSuccessRate,
            "benchmark-task-success-rate"
          ),
    taskSuccessDeltaPercentagePoints:
      aggregation.taskSuccessDeltaPercentagePoints === null
        ? unavailableMetric("No comparable task-success evidence was available.")
        : derivedMetric(
            aggregation.taskSuccessDeltaPercentagePoints,
            "benchmark-task-success-delta"
          ),
    qualityCoveragePercent:
      aggregation.qualityCoveragePercent === null
        ? unavailableMetric("No benchmark runs were available for quality coverage.")
        : derivedMetric(
            aggregation.qualityCoveragePercent,
            "benchmark-quality-coverage"
          ),
    retrievalPrecision:
      aggregation.retrievalPrecisionAverage === null
        ? unavailableMetric("No retrieval precision evidence was available.")
        : derivedMetric(
            aggregation.retrievalPrecisionAverage,
            "benchmark-retrieval-precision"
          ),
    retrievalRecall:
      aggregation.retrievalRecallAverage === null
        ? unavailableMetric("No retrieval recall evidence was available.")
        : derivedMetric(
            aggregation.retrievalRecallAverage,
            "benchmark-retrieval-recall"
          ),
    contextEfficiency:
      aggregation.contextEfficiencyAverage === null
        ? unavailableMetric("No context-efficiency evidence was available.")
        : estimatedMetric(
            aggregation.contextEfficiencyAverage,
            "benchmark-context-efficiency"
          ),
    averageRetryCount:
      aggregation.averageRetryCount === null
        ? unavailableMetric("No retry evidence was available.")
        : derivedMetric(
            aggregation.averageRetryCount,
            "benchmark-retry-count"
          ),
    retryRateDelta:
      aggregation.retryRateDelta === null
        ? unavailableMetric("No comparable retry evidence was available.")
        : derivedMetric(
            aggregation.retryRateDelta,
            "benchmark-retry-rate-delta"
          ),
    firstAttemptSuccessRate:
      aggregation.optimizerFirstAttemptSuccessRate === null
        ? unavailableMetric("No optimizer first-attempt evidence was available.")
        : derivedMetric(
            aggregation.optimizerFirstAttemptSuccessRate,
            "benchmark-first-attempt-success-rate"
          ),
    firstAttemptSuccessDelta:
      aggregation.firstAttemptSuccessDeltaPercentagePoints === null
        ? unavailableMetric("No comparable first-attempt evidence was available.")
        : derivedMetric(
            aggregation.firstAttemptSuccessDeltaPercentagePoints,
            "benchmark-first-attempt-success-delta"
          ),
    averageInteractionsPerTask:
      aggregation.averageOptimizerInteractions === null
        ? unavailableMetric("No optimizer interaction evidence was available.")
        : derivedMetric(
            aggregation.averageOptimizerInteractions,
            "benchmark-average-interactions"
          ),
    interactionDelta:
      aggregation.interactionReductionPercent === null
        ? unavailableMetric("No comparable interaction evidence was available.")
        : derivedMetric(
            aggregation.interactionReductionPercent,
            "benchmark-interaction-reduction"
          ),
    averageTimeToSuccessfulResult:
      aggregation.averageTimeToSuccessOptimizerMs === null
        ? unavailableMetric("No optimizer time-to-success evidence was available.")
        : derivedMetric(
            aggregation.averageTimeToSuccessOptimizerMs,
            "benchmark-time-to-success"
          ),
    measuredTimeDelta:
      aggregation.timeToSuccessDeltaMs === null
        ? unavailableMetric("No comparable time-to-success evidence was available.")
        : derivedMetric(
            aggregation.timeToSuccessDeltaMs,
            "benchmark-time-to-success-delta"
          ),
    productivityMetricsCoveragePercent:
      aggregation.productivityMetricsCoveragePercent === null
        ? unavailableMetric("No productivity comparison evidence was available.")
        : derivedMetric(
            aggregation.productivityMetricsCoveragePercent,
            "benchmark-productivity-coverage"
          ),
    qualityPreservationStatus: authoritativeMetric(
      aggregation.qualityPreservationStatus,
      "benchmark-quality-guardrails"
    ),
    productivityComparisonStatus: authoritativeMetric(
      summarizeProductivityStatus(aggregation),
      "benchmark-productivity-summary"
    ),
    comparisonCoveragePercent:
      aggregation.comparisonCoveragePercent === null
        ? unavailableMetric("No benchmark runs were available for pair coverage.")
        : derivedMetric(
            aggregation.comparisonCoveragePercent,
            "benchmark-pair-coverage"
          ),
    actualCopilotTokenCoveragePercent:
      aggregation.actualCopilotTokenCoveragePercent === null
        ? unavailableMetric("No plain Copilot runs were available for token coverage.")
        : derivedMetric(
            aggregation.actualCopilotTokenCoveragePercent,
            "benchmark-plain-token-coverage"
          )
  };
}

export function renderBenchmarkSummary(report: BenchmarkReport): string {
  const { aggregation, summary } = report;
  const lines = [
    "BASELINE VS TOKEN OPTIMIZER",
    "",
    "Benchmark",
    `- Plain Runs: ${summary.plainRuns.value ?? 0}`,
    `- Optimizer Runs: ${summary.optimizerRuns.value ?? 0}`,
    `- Valid Pairs: ${summary.validPairs.value ?? 0}`,
    `- Partial Pairs: ${summary.partialPairs.value ?? 0}`,
    `- Invalid Pairs: ${aggregation.invalidPairs}`,
    "",
    "Context - Optimizer",
    `- Average Reduction: ${formatQualifiedPercent(summary.averageEstimatedReductionPercent)}`,
    `- Median Reduction: ${formatQualifiedPercent(summary.medianEstimatedReductionPercent)}`,
    `- P95 Reduction: ${formatPercentValue(aggregation.p95EstimatedReductionPercent)}`,
    `- Estimated Tokens Avoided: ${formatInteger(aggregation.totalEstimatedTokensAvoided)}`,
    "",
    "AI Avoidance",
    `- LLM Invocations Avoided: ${aggregation.llmInvocationsAvoided}`,
    `- Avoidance Rate: ${formatPercentValue(aggregation.llmInvocationAvoidancePercent)}`,
    "",
    "Performance",
    `- Average Optimizer Overhead: ${formatMilliseconds(aggregation.averageOptimizerOverheadMs)}`,
    `- P95: ${formatMilliseconds(aggregation.p95OptimizerOverheadMs)}`,
    "",
    "Quality",
    `- Average Quality Delta: ${formatQualifiedDelta(summary.averageQualityDelta)}`,
    `- Task Success: ${formatPercentValue(aggregation.plainTaskSuccessRate)} -> ${formatPercentValue(aggregation.optimizerTaskSuccessRate)}`,
    `- Task Success Delta: ${formatSignedPercentPoints(aggregation.taskSuccessDeltaPercentagePoints)}`,
    `- Retrieval Recall: ${formatPercentValue(aggregation.retrievalRecallAverage)}`,
    `- Context Efficiency: ${formatPercentValue(aggregation.contextEfficiencyAverage)}`,
    `- Retry Rate Delta: ${formatSignedPercentPoints(aggregation.retryRateDelta)}`,
    `- Quality Guardrail Status: ${aggregation.qualityPreservationStatus}`,
    "",
    "Productivity",
    `- Deterministic Completion Rate: ${formatQualifiedPercent(summary.deterministicCompletionRate)}`,
    `- First Attempt Success: ${formatPercentValue(aggregation.plainFirstAttemptSuccessRate)} -> ${formatPercentValue(aggregation.optimizerFirstAttemptSuccessRate)}`,
    `- First Attempt Delta: ${formatSignedPercentPoints(aggregation.firstAttemptSuccessDeltaPercentagePoints)}`,
    `- Interactions per Task: ${formatDecimal(aggregation.averagePlainInteractions)} -> ${formatDecimal(aggregation.averageOptimizerInteractions)}`,
    `- Interaction Reduction: ${formatPercentValue(aggregation.interactionReductionPercent)}`,
    `- Time to Success: ${formatMilliseconds(aggregation.averageTimeToSuccessPlainMs)} -> ${formatMilliseconds(aggregation.averageTimeToSuccessOptimizerMs)}`,
    `- Time Delta: ${formatSignedMilliseconds(aggregation.timeToSuccessDeltaMs)}`,
    `- Productivity Coverage: ${formatPercentValue(aggregation.productivityMetricsCoveragePercent)}`,
    `- Productivity Status: ${summary.productivityComparisonStatus.value ?? "INSUFFICIENT_DATA"}`,
    "",
    "Data Coverage",
    `- Quality Coverage: ${formatPercentValue(aggregation.qualityCoveragePercent)}`,
    `- Pair Coverage: ${formatPercentValue(aggregation.comparisonCoveragePercent)}`,
    `- Actual Copilot Token Coverage: ${formatPercentValue(aggregation.actualCopilotTokenCoveragePercent)}`
  ];

  if (report.scaleProjection) {
    lines.push("", renderTeamScaleProjection(report.scaleProjection));
  }

  return lines.join("\n");
}

export function renderTeamScaleProjection(
  projection: TeamScaleProjectionReport
): string {
  return [
    "TEAM SCALE PROJECTION",
    "",
    "Scenario",
    `- Scenario: ${projection.scenario.scenarioId}`,
    `- Developers: ${formatInteger(projection.scenario.developerCount)}`,
    `- Tasks per Developer per Day: ${formatDecimal(projection.scenario.tasksPerDeveloperPerDay)}`,
    `- Working Days per Month: ${formatDecimal(projection.scenario.workingDaysPerMonth)}`,
    `- Adoption: ${projection.scenario.adoptionRatePercent.toFixed(1)}%`,
    `- Optimizer Usage: ${projection.scenario.optimizerUsageRatePercent.toFixed(1)}%`,
    `- Effective Optimizer Users: ${formatQualifiedNumber(projection.scenario.effectiveOptimizerUsers)}`,
    `- Effective Optimizer Tasks: ${formatQualifiedNumber(projection.scenario.effectiveOptimizerTasksPerMonth)}/month`,
    "",
    "Context",
    `- Monthly Estimated Context Before: ${formatQualifiedNumber(projection.context.monthlyEstimatedContextBefore)}`,
    `- Monthly Estimated Context After: ${formatQualifiedNumber(projection.context.monthlyEstimatedContextAfter)}`,
    `- Monthly Estimated Context Tokens Avoided: ${formatQualifiedNumber(projection.context.monthlyEstimatedContextTokensAvoided)}`,
    `- Annual Estimated Context Tokens Avoided: ${formatQualifiedNumber(projection.context.annualEstimatedContextTokensAvoided)}`,
    "",
    "AI Avoidance",
    `- Monthly LLM Invocations Avoided: ${formatQualifiedNumber(projection.llmAvoidance.monthlyLlmInvocationsAvoided)}`,
    `- Annual LLM Invocations Avoided: ${formatQualifiedNumber(projection.llmAvoidance.annualLlmInvocationsAvoided)}`,
    "",
    "Model Routing",
    `- None: ${formatQualifiedNumber(projection.modelRouting.NONE)}`,
    `- Lightweight: ${formatQualifiedNumber(projection.modelRouting.LIGHTWEIGHT)}`,
    `- Standard: ${formatQualifiedNumber(projection.modelRouting.STANDARD)}`,
    `- Advanced: ${formatQualifiedNumber(projection.modelRouting.ADVANCED)}`,
    "",
    "Productivity",
    `- Monthly Retries Avoided: ${formatQualifiedNumber(projection.productivity.monthlyRetriesAvoided)}`,
    `- Monthly Extra Interactions Avoided: ${formatQualifiedNumber(projection.productivity.monthlyExtraInteractionsAvoided)}`,
    `- Monthly Task-Resolution Elapsed-Time Delta: ${formatQualifiedNumber(projection.productivity.monthlyTaskTimeDeltaHours)} hours`,
    `- Estimated Developer Hours Avoided: ${formatQualifiedNumber(projection.productivity.estimatedDeveloperHoursAvoided)}`,
    "",
    "Evidence",
    `- Benchmark Sample Size: ${formatQualifiedNumber(projection.sourceMetrics.benchmarkSampleSize)}`,
    `- Quality Coverage: ${formatQualifiedPercent(projection.sourceMetrics.qualityCoveragePercent)}`,
    `- Comparison Coverage: ${formatQualifiedPercent(projection.sourceMetrics.comparisonCoveragePercent)}`,
    `- Projection Confidence: ${projection.confidence.classification}`,
    "",
    "Cost",
    `- Status: ${projection.costScenario.status}`,
    `- Actual Copilot Billing Savings: ${projection.costScenario.actualCopilotBillingSavingsStatus}`
  ].join("\n");
}

export function createBenchmarkExperimentRecord(
  input: BenchmarkExperimentCreateInput
): BenchmarkExperiment {
  const experimentName = input.experimentName.trim();
  if (experimentName.length === 0) {
    throw new Error("experimentName is required.");
  }

  const testCaseIds =
    input.testCaseIds && input.testCaseIds.length > 0
      ? input.testCaseIds.map((testCaseId) => {
          if (!getBenchmarkTestCaseDefinition(testCaseId)) {
            throw new Error(`Unknown benchmark testCaseId: ${testCaseId}.`);
          }
          return testCaseId;
        })
      : BENCHMARK_TEST_CASES.map((testCase) => testCase.testCaseId);
  const uniqueTestCaseIds = [...new Set(testCaseIds)];
  const targetRepetitions = parsePositiveInteger(input.targetRepetitions) ?? 5;
  const benchmarkConfigurationHash =
    input.benchmarkConfigurationHash ??
    hashIdentifier(
      JSON.stringify({
        testCaseIds: uniqueTestCaseIds,
        targetRepetitions
      })
    );

  return {
    schemaVersion: 1,
    experimentId: randomUUID(),
    experimentName,
    createdAt: new Date().toISOString(),
    repositoryCommitHash: nullableString(input.repositoryCommitHash),
    workspaceIdHash: input.workspaceRoot ? hashIdentifier(input.workspaceRoot) : null,
    testCaseIds: uniqueTestCaseIds,
    targetRepetitions,
    plainCopilotTargetRuns: uniqueTestCaseIds.length * targetRepetitions,
    optimizerTargetRuns: uniqueTestCaseIds.length * targetRepetitions,
    modelName: nullableString(input.modelName),
    vscodeVersion: nullableString(input.vscodeVersion),
    copilotVersion: nullableString(input.copilotVersion),
    mcpConfigurationHash: nullableString(input.mcpConfigurationHash),
    benchmarkConfigurationHash,
    status: "CREATED"
  };
}

export function renderBenchmarkRunbook(report: BenchmarkReport): string {
  if (!report.experiment) {
    return "Benchmark runbook unavailable.";
  }

  const sections: string[] = [
    `# ${report.experiment.experimentName} Runbook`,
    "",
    `Experiment ID: ${report.experiment.experimentId}`,
    `Created At: ${report.experiment.createdAt}`,
    `Target Repetitions: ${report.experiment.targetRepetitions}`,
    "",
    "Methodology",
    "- Use a fresh Copilot chat/session for independent single-turn tests where practical.",
    "- Preserve the defined multi-turn conversation only for TC10.",
    "- Record cache state as COLD, WARM, or UNKNOWN.",
    "- Do not compare COLD baseline against WARM optimizer runs without flagging the mismatch.",
    ""
  ];

  for (const slot of report.slots ?? []) {
    const testCase = getBenchmarkTestCaseDefinition(slot.testCaseId);
    if (!testCase) {
      continue;
    }
    sections.push(
      `${slot.testCaseId}`,
      `${slot.configuration}`,
      `Repetition ${slot.repetitionNumber}`,
      "",
      testCase.prompt,
      "",
      "Record:",
      "- task success",
      "- quality score",
      "- interactions",
      "- retries",
      "- timing",
      "- model if known",
      "- cache state",
      ""
    );
  }

  return sections.join("\n");
}

export function renderBenchmarkMarkdown(report: BenchmarkReport): string {
  const lines = [
    "# BENCHMARK",
    "",
    "## 1. Experiment",
    report.experiment
      ? `- ${report.experiment.experimentName} (${report.experiment.experimentId})`
      : "- Ad hoc benchmark report",
    report.experiment?.repositoryCommitHash
      ? `- Repository Commit: ${report.experiment.repositoryCommitHash}`
      : "- Repository Commit: N/A",
    report.confidence
      ? `- Evidence Confidence: ${report.confidence.classification}`
      : "- Evidence Confidence: N/A",
    report.hypothesis
      ? `- Hypothesis Result: ${report.hypothesis.status}`
      : "- Hypothesis Result: N/A",
    "",
    "## 2. Methodology",
    "- Controlled benchmark comparison of Plain Copilot vs Copilot + Token Optimizer.",
    "- No real Copilot automation or unsupported API invocation is performed by this suite.",
    "- Estimated optimizer context tokens are not GitHub Copilot billing tokens.",
    "",
    "## 3. Test Cases",
    ...report.manifest.map((testCase) => `- ${testCase.testCaseId}: ${testCase.category}`),
    "",
    "## 4. Experimental Controls",
    `- Valid Pairs: ${report.aggregation.validPairs}`,
    `- Partial Pairs: ${report.aggregation.partialPairs}`,
    `- Invalid Pairs: ${report.aggregation.invalidPairs}`,
    "",
    "## 5. Completion",
    report.completion
      ? `- Completion: ${formatPercentValue(report.completion.benchmarkCompletionPercent)}`
      : "- Completion: N/A",
    report.completion
      ? `- Pair Coverage: ${formatPercentValue(report.completion.pairCoveragePercent)}`
      : "- Pair Coverage: N/A",
    "",
    "## 6. Context Results",
    `- Average Reduction: ${formatQualifiedPercent(report.summary.averageEstimatedReductionPercent)}`,
    `- Estimated Tokens Avoided: ${formatInteger(report.aggregation.totalEstimatedTokensAvoided)}`,
    "",
    "## 7. AI Avoidance",
    `- LLM Invocations Avoided: ${report.aggregation.llmInvocationsAvoided}`,
    `- Avoidance Rate: ${formatPercentValue(report.aggregation.llmInvocationAvoidancePercent)}`,
    "",
    "## 8. Quality",
    `- Average Quality Delta: ${formatQualifiedDelta(report.summary.averageQualityDelta)}`,
    `- Guardrail Status: ${report.aggregation.qualityPreservationStatus}`,
    "",
    "## 9. Task Success",
    `- Success Delta: ${formatSignedPercentPoints(report.aggregation.taskSuccessDeltaPercentagePoints)}`,
    "",
    "## 10. Productivity",
    `- Retry Rate Delta: ${formatSignedPercentPoints(report.aggregation.retryRateDelta)}`,
    `- Time Delta: ${formatSignedMilliseconds(report.aggregation.timeToSuccessDeltaMs)}`,
    "",
    "## 11. Latency",
    `- Average Optimizer Overhead: ${formatMilliseconds(report.aggregation.averageOptimizerOverheadMs)}`,
    `- P95 Optimizer Overhead: ${formatMilliseconds(report.aggregation.p95OptimizerOverheadMs)}`,
    "",
    "## 12. Retrieval Quality",
    `- Retrieval Precision: ${formatPercentValue(report.aggregation.retrievalPrecisionAverage)}`,
    `- Retrieval Recall: ${formatPercentValue(report.aggregation.retrievalRecallAverage)}`,
    "",
    "## 13. Variance",
    report.statistics
      ? `- Estimated Reduction Variance: ${report.statistics.estimatedReductionPercent.allRuns.varianceClassification}`
      : "- Estimated Reduction Variance: N/A",
    "",
    "## 14. Outliers",
    report.statistics
      ? `- Estimated Reduction Outliers: ${report.statistics.estimatedReductionPercent.allRuns.outlierValues.length}`
      : "- Estimated Reduction Outliers: N/A",
    "",
    "## 15. Evidence Coverage",
    report.evidenceCoverage
      ? `- Overall Evidence Coverage: ${formatQualifiedPercent(report.evidenceCoverage.overallEvidenceCoverage)}`
      : "- Overall Evidence Coverage: N/A",
    "",
    "## 16. Limitations",
    "- Manual and imported Plain Copilot evidence may omit unavailable token or timing fields.",
    "- Hypothetical cost scenarios are not realized financial savings.",
    "",
    "## 17. Hypothesis Result",
    report.hypothesis ? `- ${report.hypothesis.status}` : "- N/A"
  ];

  return lines.join("\n");
}

function resolveBenchmarkRunSlots(
  experiment: BenchmarkExperiment,
  runs: readonly BenchmarkRun[],
  pairs: readonly BenchmarkPair[]
): readonly BenchmarkRunSlot[] {
  const pairByRunId = new Map<string, BenchmarkPair>();
  for (const pair of pairs) {
    pairByRunId.set(pair.plainRunId, pair);
    pairByRunId.set(pair.optimizerRunId, pair);
  }

  const slots: BenchmarkRunSlot[] = [];
  for (const testCaseId of experiment.testCaseIds) {
    for (const configuration of ["PLAIN_COPILOT", "TOKEN_OPTIMIZER"] as const) {
      for (let repetitionNumber = 1; repetitionNumber <= experiment.targetRepetitions; repetitionNumber += 1) {
        const matchingRuns = runs.filter(
          (run) =>
            run.testCaseId === testCaseId &&
            run.configuration === configuration &&
            run.repetitionNumber === repetitionNumber
        );
        const run = matchingRuns[0] ?? null;
        const pair = run ? pairByRunId.get(run.runId) : undefined;
        const status =
          matchingRuns.length > 1
            ? "INVALID"
            : run === null
              ? "PENDING"
              : pair === undefined
                ? "RECORDED"
                : pair.status;

        slots.push({
          slotId: `${experiment.experimentId}:${testCaseId}:${configuration}:${repetitionNumber}`,
          experimentId: experiment.experimentId,
          testCaseId,
          configuration,
          repetitionNumber,
          status,
          runId: run?.runId ?? null,
          metricSource: run?.metrics.taskSuccess.quality ?? run?.metricSource ?? "UNAVAILABLE",
          comparisonEligible: pair?.status === "VALID" || pair?.status === "PARTIAL",
          cacheState: run?.cacheState ?? "UNKNOWN"
        });
      }
    }
  }
  return slots;
}

function createBenchmarkCompletionReport(
  experiment: BenchmarkExperiment,
  slots: readonly BenchmarkRunSlot[]
): BenchmarkCompletionReport {
  const expectedRuns = slots.length;
  const plainRuns = slots.filter((slot) => slot.configuration === "PLAIN_COPILOT");
  const optimizerRuns = slots.filter((slot) => slot.configuration === "TOKEN_OPTIMIZER");
  const recordedRuns = slots.filter((slot) => slot.runId !== null).length;
  const validPairCount = slots.filter((slot) => slot.status === "VALID").length / 2;
  const partialPairCount = slots.filter((slot) => slot.status === "PARTIAL").length / 2;
  const invalidPairCount = slots.filter((slot) => slot.status === "INVALID").length / 2;

  return {
    expectedRuns,
    recordedRuns,
    missingRuns: expectedRuns - recordedRuns,
    plainRunsExpected: experiment.plainCopilotTargetRuns,
    plainRunsRecorded: plainRuns.filter((slot) => slot.runId !== null).length,
    optimizerRunsExpected: experiment.optimizerTargetRuns,
    optimizerRunsRecorded: optimizerRuns.filter((slot) => slot.runId !== null).length,
    benchmarkCompletionPercent: percentage(recordedRuns, expectedRuns),
    validPairCount,
    partialPairCount,
    invalidPairCount,
    pairCoveragePercent: percentage(
      validPairCount + partialPairCount + invalidPairCount,
      experiment.testCaseIds.length * experiment.targetRepetitions
    )
  };
}

function createEvidenceCoverageReport(
  runs: readonly BenchmarkRun[],
  pairs: readonly BenchmarkPair[],
  aggregation: BenchmarkAggregation
): EvidenceCoverage {
  const contextCoveragePercent = derivedOrUnavailable(
    percentage(
      runs.filter((run) => run.metrics.estimatedContextBefore.value !== null).length,
      runs.length
    ),
    "benchmark-context-coverage"
  );
  const qualityCoveragePercent = derivedOrUnavailable(
    aggregation.qualityCoveragePercent,
    "benchmark-quality-coverage"
  );
  const successCoveragePercent = derivedOrUnavailable(
    percentage(
      runs.filter((run) => run.metrics.taskSuccess.value !== null).length,
      runs.length
    ),
    "benchmark-success-coverage"
  );
  const productivityCoveragePercent = derivedOrUnavailable(
    aggregation.productivityMetricsCoveragePercent,
    "benchmark-productivity-coverage"
  );
  const latencyCoveragePercent = derivedOrUnavailable(
    percentage(
      runs.filter((run) => run.metrics.totalLatencyMs.value !== null).length,
      runs.length
    ),
    "benchmark-latency-coverage"
  );
  const retrievalCoveragePercent = derivedOrUnavailable(
    percentage(
      runs.filter((run) => run.metrics.retrievalRecall.value !== null).length,
      runs.length
    ),
    "benchmark-retrieval-coverage"
  );
  const actualCopilotTokenCoveragePercent = derivedOrUnavailable(
    aggregation.actualCopilotTokenCoveragePercent,
    "benchmark-actual-copilot-token-coverage"
  );
  const overallEvidenceCoverageValue = average(
    [
      contextCoveragePercent.value,
      qualityCoveragePercent.value,
      successCoveragePercent.value,
      productivityCoveragePercent.value,
      latencyCoveragePercent.value,
      retrievalCoveragePercent.value,
      actualCopilotTokenCoveragePercent.value
    ].filter((value): value is number => value !== null)
  );

  return {
    contextCoveragePercent,
    qualityCoveragePercent,
    successCoveragePercent,
    productivityCoveragePercent,
    latencyCoveragePercent,
    retrievalCoveragePercent,
    actualCopilotTokenCoveragePercent,
    overallEvidenceCoverage:
      overallEvidenceCoverageValue === null
        ? unavailableMetric("Overall evidence coverage was unavailable.")
        : derivedMetric(overallEvidenceCoverageValue, "benchmark-overall-evidence-coverage")
  };
}

function createBenchmarkStatisticsReport(
  runs: readonly BenchmarkRun[],
  pairs: readonly BenchmarkPair[]
): NonNullable<BenchmarkReport["statistics"]> {
  return {
    estimatedReductionPercent: createMetricStatisticsReport(
      runs
        .map((run) => run.metrics.estimatedReductionPercent.value)
        .filter((value): value is number => value !== null)
    ),
    estimatedTokensAvoided: createMetricStatisticsReport(
      runs
        .map((run) => run.metrics.estimatedTokensAvoided.value)
        .filter((value): value is number => value !== null)
    ),
    optimizerLatencyMs: createMetricStatisticsReport(
      pairs
        .map((pair) => pair.metrics.optimizerOverheadMs.value)
        .filter((value): value is number => value !== null)
    ),
    timeToSuccessfulResultMs: createMetricStatisticsReport(
      runs
        .map((run) => run.metrics.timeToSuccessfulResultMs.value)
        .filter((value): value is number => value !== null)
    ),
    qualityScore: createMetricStatisticsReport(
      runs
        .map((run) => run.metrics.qualityScore.value)
        .filter((value): value is number => value !== null)
    ),
    retryCount: createMetricStatisticsReport(
      runs
        .map((run) => run.metrics.retryCount.value)
        .filter((value): value is number => value !== null)
    ),
    interactionCount: createMetricStatisticsReport(
      runs
        .map((run) => run.metrics.interactionCount.value)
        .filter((value): value is number => value !== null)
    ),
    retrievalPrecision: createMetricStatisticsReport(
      runs
        .map((run) => run.metrics.retrievalPrecision.value)
        .filter((value): value is number => value !== null)
    ),
    retrievalRecall: createMetricStatisticsReport(
      runs
        .map((run) => run.metrics.retrievalRecall.value)
        .filter((value): value is number => value !== null)
    )
  };
}

function createMetricStatisticsReport(values: readonly number[]): MetricStatisticsReport {
  const outlierValues = detectOutliers(values);
  const filteredValues =
    outlierValues.length === 0
      ? [...values]
      : values.filter((value) => !outlierValues.includes(value));

  return {
    allRuns: createNumericMetricStatistics(values, outlierValues),
    filteredAnalysis: createNumericMetricStatistics(filteredValues, [])
  };
}

function createNumericMetricStatistics(
  values: readonly number[],
  outlierValues: readonly number[]
): NumericMetricStatistics {
  const mean = average(values);
  const standardDeviation = calculateStandardDeviation(values);
  const coefficientOfVariation =
    mean === null || mean === 0 || standardDeviation === null
      ? null
      : standardDeviation / Math.abs(mean);

  return {
    count: values.length,
    mean,
    median: median(values),
    minimum: values.length === 0 ? null : Math.min(...values),
    maximum: values.length === 0 ? null : Math.max(...values),
    standardDeviation,
    p50: median(values),
    p95: p95(values),
    coefficientOfVariation,
    outlierValues,
    varianceClassification: classifyVariance(values.length, coefficientOfVariation)
  };
}

function createBenchmarkValidationReport(
  experiment: BenchmarkExperiment | undefined,
  runs: readonly BenchmarkRun[],
  pairs: readonly BenchmarkPair[],
  slots: readonly BenchmarkRunSlot[] | undefined
): BenchmarkValidationReport {
  const errors: string[] = [];
  if (slots) {
    const duplicateSlots = slots.filter((slot) => slot.status === "INVALID" && slot.runId !== null);
    if (duplicateSlots.length > 0) {
      errors.push("Duplicate slot assignments were detected.");
    }
    if (slots.some((slot) => slot.status === "PENDING")) {
      errors.push("Missing runs remain in the configured experiment.");
    }
  }
  if (pairs.some((pair) => pair.validationNotes.some((note) => note.includes("promptHash mismatch")))) {
    errors.push("Prompt mismatch detected.");
  }
  if (pairs.some((pair) => pair.validationNotes.some((note) => note.includes("repositoryCommitHash mismatch")))) {
    errors.push("Commit mismatch detected.");
  }
  if (pairs.some((pair) => pair.validationNotes.some((note) => note.includes("model mismatch")))) {
    errors.push("Model mismatch detected.");
  }
  if (pairs.some((pair) => pair.validationNotes.some((note) => note.includes("mcpConfigurationId mismatch")))) {
    errors.push("MCP mismatch detected.");
  }
  if (pairs.some((pair) => pair.validationNotes.some((note) => note.includes("cacheState mismatch")))) {
    errors.push("Cache-state mismatch detected.");
  }
  if (
    experiment &&
    runs.some((run) => run.experimentId !== experiment.experimentId)
  ) {
    errors.push("Unpaired runs were present outside the selected experiment.");
  }
  return { errors };
}

function createBenchmarkEvidenceConfidenceReport(input: {
  readonly experiment: BenchmarkExperiment | undefined;
  readonly aggregation: BenchmarkAggregation;
  readonly completion: BenchmarkCompletionReport | undefined;
  readonly evidenceCoverage: EvidenceCoverage;
  readonly pairs: readonly BenchmarkPair[];
  readonly validation: BenchmarkValidationReport;
}): BenchmarkConfidenceReport {
  const validPairs = input.aggregation.validPairs;
  const completion = input.completion?.benchmarkCompletionPercent ?? null;
  const overallCoverage = input.evidenceCoverage.overallEvidenceCoverage.value;
  const uncontrolledPairs = input.pairs.filter(
    (pair) => pair.controlClassification === "UNCONTROLLED"
  ).length;
  const highVariance =
    calculateSeriesHasHighVariance([
      input.aggregation.averageEstimatedReductionPercent,
      input.aggregation.averageOptimizerOverheadMs
    ]);
  const outlierRate =
    input.pairs.length === 0
      ? null
      : detectOutliers(
          input.pairs
            .map((pair) => pair.metrics.optimizerEstimatedReductionPercent.value)
            .filter((value): value is number => value !== null)
        ).length / input.pairs.length;

  if (
    validPairs < 2 ||
    overallCoverage === null ||
    overallCoverage < 20
  ) {
    return {
      classification: "INSUFFICIENT_DATA",
      source:
        "Evidence confidence is INSUFFICIENT_DATA when valid-pair count is below 2 or overall evidence coverage is below 20%."
    };
  }
  if (
    uncontrolledPairs > 0 ||
    input.validation.errors.length > 0
  ) {
    return {
      classification: "LOW",
      source:
        "Evidence confidence is LOW when uncontrolled comparisons or validation errors are present."
    };
  }
  if (
    validPairs >= 20 &&
    completion !== null &&
    completion >= 90 &&
    overallCoverage >= 80 &&
    !highVariance &&
    (outlierRate ?? 0) <= 0.2
  ) {
    return {
      classification: "HIGH",
      source:
        "Evidence confidence is HIGH when valid-pair count, completion, and coverage are high and variance/outlier rate remain acceptable."
    };
  }
  if (
    validPairs >= 10 &&
    completion !== null &&
    completion >= 60 &&
    overallCoverage >= 60
  ) {
    return {
      classification: "MEDIUM",
      source:
        "Evidence confidence is MEDIUM when valid-pair count, completion, and evidence coverage are moderate with no uncontrolled comparisons."
    };
  }
  return {
    classification: "LOW",
    source:
      "Evidence confidence is LOW when evidence exists but does not meet HIGH or MEDIUM thresholds."
  };
}

function createBenchmarkHypothesisReport(input: {
  readonly aggregation: BenchmarkAggregation;
  readonly evidenceCoverage: EvidenceCoverage;
  readonly confidence: BenchmarkConfidenceReport;
}): BenchmarkHypothesisReport {
  const reduction = input.aggregation.averageEstimatedReductionPercent;
  const qualityPreserved = input.aggregation.qualityPreservationStatus === "QUALITY_PRESERVED";
  const successDelta = input.aggregation.taskSuccessDeltaPercentagePoints;
  const overhead = input.aggregation.averageOptimizerOverheadMs;
  const evidence = input.evidenceCoverage.overallEvidenceCoverage.value;

  if (
    reduction === null ||
    successDelta === null ||
    overhead === null ||
    evidence === null ||
    input.confidence.classification === "INSUFFICIENT_DATA"
  ) {
    return {
      status: "INSUFFICIENT_DATA",
      source: "Hypothesis result requires reduction, success, overhead, evidence coverage, and non-insufficient confidence."
    };
  }
  if (reduction >= 20 && qualityPreserved && successDelta >= 0 && overhead <= 5000 && evidence >= 60) {
    return {
      status: "SUPPORTED",
      source: "Meaningful context reduction, preserved quality, non-degraded task success, acceptable overhead, and sufficient evidence support the hypothesis."
    };
  }
  if (reduction > 0 && qualityPreserved && successDelta > -5 && evidence >= 40) {
    return {
      status: "PARTIALLY_SUPPORTED",
      source: "Some evidence supports improved context efficiency, but evidence strength or overhead/success results remain mixed."
    };
  }
  return {
    status: "NOT_SUPPORTED",
    source: "The available evidence does not show context-efficiency gains while preserving quality and success."
  };
}

function createBenchmarkSummaryTable(
  runs: readonly BenchmarkRun[],
  pairs: readonly BenchmarkPair[]
): readonly BenchmarkSummaryTableRow[] {
  return BENCHMARK_TEST_CASES.map((testCase) => {
    const testRuns = runs.filter((run) => run.testCaseId === testCase.testCaseId);
    const testPairs = pairs.filter((pair) => pair.testCaseId === testCase.testCaseId);
    return {
      testCaseId: testCase.testCaseId,
      plainRuns: testRuns.filter((run) => run.configuration === "PLAIN_COPILOT").length,
      optimizerRuns: testRuns.filter((run) => run.configuration === "TOKEN_OPTIMIZER").length,
      validPairs: testPairs.filter((pair) => pair.status === "VALID").length,
      estimatedContextReductionPercent: average(
        testRuns
          .filter((run) => run.configuration === "TOKEN_OPTIMIZER")
          .map((run) => run.metrics.estimatedReductionPercent.value)
          .filter((value): value is number => value !== null)
      ),
      qualityDelta: average(
        testPairs
          .map((pair) => pair.metrics.qualityDelta.value)
          .filter((value): value is number => value !== null)
      ),
      successDelta: average(
        testPairs
          .map((pair) => {
            const plain = pair.metrics.plainTaskSuccess.value;
            const optimizer = pair.metrics.optimizerTaskSuccess.value;
            if (plain === null || optimizer === null) {
              return null;
            }
            return taskSuccessToScore(optimizer) - taskSuccessToScore(plain);
          })
          .filter((value): value is number => value !== null)
      ),
      retryDelta: average(
        testPairs
          .map((pair) => pair.metrics.retryDelta.value)
          .filter((value): value is number => value !== null)
      ),
      timeDeltaMs: average(
        testPairs
          .map((pair) => pair.metrics.measuredTimeDeltaMs.value)
          .filter((value): value is number => value !== null)
      ),
      optimizerOverheadMs: average(
        testPairs
          .map((pair) => pair.metrics.optimizerOverheadMs.value)
          .filter((value): value is number => value !== null)
      ),
      evidence:
      testPairs.length === 0
          ? "N/A"
          : summarizeControlClassification(testPairs)
    };
  });
}

function deriveExperimentStatus(
  experiment: BenchmarkExperiment,
  completion: BenchmarkCompletionReport | undefined,
  validation: BenchmarkValidationReport
): BenchmarkExperimentStatus {
  if (validation.errors.length > 0 && completion?.recordedRuns === 0) {
    return "INVALID";
  }
  if (completion === undefined || completion.recordedRuns === 0) {
    return "CREATED";
  }
  if (validation.errors.length > 0) {
    return "INVALID";
  }
  if (completion.missingRuns === 0) {
    return "COMPLETE";
  }
  if (completion.recordedRuns < experiment.plainCopilotTargetRuns + experiment.optimizerTargetRuns) {
    return "IN_PROGRESS";
  }
  return "INCOMPLETE";
}

function derivedOrUnavailable(
  value: number | null,
  source: string
): QualifiedMetric<number> {
  return value === null ? unavailableMetric(`No value was available for ${source}.`) : derivedMetric(value, source);
}

function calculateStandardDeviation(values: readonly number[]): number | null {
  const mean = average(values);
  if (mean === null || values.length < 2) {
    return null;
  }
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function classifyVariance(
  count: number,
  coefficientOfVariation: number | null
): VarianceClassification {
  if (count < 3 || coefficientOfVariation === null) {
    return "INSUFFICIENT_DATA";
  }
  if (coefficientOfVariation <= 0.1) {
    return "STABLE";
  }
  if (coefficientOfVariation <= 0.25) {
    return "MODERATE_VARIANCE";
  }
  return "HIGH_VARIANCE";
}

function detectOutliers(values: readonly number[]): readonly number[] {
  if (values.length < 4) {
    return [];
  }
  const sorted = [...values].sort((left, right) => left - right);
  const q1 = median(sorted.slice(0, Math.floor(sorted.length / 2)));
  const q3 = median(sorted.slice(Math.ceil(sorted.length / 2)));
  if (q1 === null || q3 === null) {
    return [];
  }
  const iqr = q3 - q1;
  const lower = q1 - iqr * 1.5;
  const upper = q3 + iqr * 1.5;
  return sorted.filter((value) => value < lower || value > upper);
}

function calculateSeriesHasHighVariance(values: readonly (number | null)[]): boolean {
  const defined = values.filter((value): value is number => value !== null);
  return createNumericMetricStatistics(defined, []).varianceClassification === "HIGH_VARIANCE";
}

function taskSuccessToScore(value: TaskSuccessState): number {
  if (value === "SUCCESS") {
    return 2;
  }
  if (value === "PARTIAL") {
    return 1;
  }
  return 0;
}

function summarizeControlClassification(
  pairs: readonly BenchmarkPair[]
): BenchmarkControlClassification {
  if (pairs.every((pair) => pair.controlClassification === "CONTROLLED")) {
    return "CONTROLLED";
  }
  if (pairs.some((pair) => pair.controlClassification === "UNCONTROLLED")) {
    return "UNCONTROLLED";
  }
  return "PARTIALLY_CONTROLLED";
}

export function createTeamScaleProjectionReport(
  aggregation: BenchmarkAggregation,
  input: Partial<TeamScaleProjectionInput>
): TeamScaleProjectionReport {
  const scenario = resolveTeamScaleProjectionInput(input);
  const effectiveOptimizerUsers = derivedMetric(
    scenario.developerCount *
      (scenario.adoptionRatePercent / 100) *
      (scenario.optimizerUsageRatePercent / 100),
    "projection-effective-users"
  );
  const monthlyDeveloperTasks = derivedMetric(
    scenario.developerCount *
      scenario.tasksPerDeveloperPerDay *
      scenario.workingDaysPerMonth,
    "projection-monthly-developer-tasks"
  );
  const effectiveOptimizerTasksPerMonth = derivedMetric(
    (monthlyDeveloperTasks.value ?? 0) *
      (scenario.adoptionRatePercent / 100) *
      (scenario.optimizerUsageRatePercent / 100),
    "projection-effective-optimizer-tasks-monthly"
  );
  const effectiveOptimizerTasksPerYear = derivedMetric(
    (effectiveOptimizerTasksPerMonth.value ?? 0) * 12,
    "projection-effective-optimizer-tasks-annual"
  );
  const sourceMetrics = createScaleProjectionSourceMetrics(aggregation);

  const monthlyEstimatedContextBefore = projectPerTaskMetric(
    sourceMetrics.averageEstimatedContextBeforePerTask,
    effectiveOptimizerTasksPerMonth,
    "projection-context-before-monthly"
  );
  const monthlyEstimatedContextAfter = projectPerTaskMetric(
    sourceMetrics.averageEstimatedContextAfterPerTask,
    effectiveOptimizerTasksPerMonth,
    "projection-context-after-monthly"
  );
  const monthlyEstimatedContextTokensAvoided = projectPerTaskMetric(
    sourceMetrics.averageEstimatedTokensAvoidedPerTask,
    effectiveOptimizerTasksPerMonth,
    "projection-context-avoided-monthly"
  );
  const annualEstimatedContextTokensAvoided = annualizeMetric(
    monthlyEstimatedContextTokensAvoided,
    "projection-context-avoided-annual"
  );
  const monthlyLlmInvocationsAvoided = projectPercentOfTasksMetric(
    sourceMetrics.llmInvocationAvoidancePercent,
    effectiveOptimizerTasksPerMonth,
    "projection-llm-avoidance-monthly"
  );
  const annualLlmInvocationsAvoided = annualizeMetric(
    monthlyLlmInvocationsAvoided,
    "projection-llm-avoidance-annual"
  );
  const monthlyRetriesAvoided = projectPerTaskMetric(
    createRetriesAvoidedPerTaskMetric(aggregation),
    effectiveOptimizerTasksPerMonth,
    "projection-retries-avoided-monthly"
  );
  const monthlyExtraInteractionsAvoided = projectPerTaskMetric(
    createExtraInteractionsAvoidedPerTaskMetric(aggregation),
    effectiveOptimizerTasksPerMonth,
    "projection-extra-interactions-avoided-monthly"
  );
  const monthlyTaskTimeDeltaMs = projectPerTaskMetric(
    sourceMetrics.averageTimeToSuccessDeltaMsPerTask,
    effectiveOptimizerTasksPerMonth,
    "projection-task-time-delta-monthly"
  );
  const monthlyTaskTimeDeltaHours = convertMillisecondsToHours(
    monthlyTaskTimeDeltaMs,
    "projection-task-time-delta-hours"
  );
  const estimatedDeveloperMinutesAvoided = createEstimatedDeveloperMinutesAvoided({
    assumptions: scenario,
    monthlyRetriesAvoided,
    monthlyExtraInteractionsAvoided
  });
  const estimatedDeveloperHoursAvoided = convertMinutesToHours(
    estimatedDeveloperMinutesAvoided,
    "projection-estimated-developer-hours"
  );
  const costScenario = createProjectionCostScenario({
    assumptions: scenario,
    monthlyEstimatedContextBefore,
    monthlyEstimatedContextAfter
  });

  return {
    scenario: {
      scenarioId: scenario.scenarioId,
      developerCount: scenario.developerCount,
      tasksPerDeveloperPerDay: scenario.tasksPerDeveloperPerDay,
      workingDaysPerMonth: scenario.workingDaysPerMonth,
      adoptionRatePercent: scenario.adoptionRatePercent,
      optimizerUsageRatePercent: scenario.optimizerUsageRatePercent,
      effectiveOptimizerUsers,
      monthlyDeveloperTasks,
      effectiveOptimizerTasksPerMonth,
      effectiveOptimizerTasksPerYear
    },
    assumptions: {
      averageInputPricePerMillionTokens:
        scenario.averageInputPricePerMillionTokens === null
          ? unavailableMetric("Input price assumption was not supplied.")
          : manualMetric(
              scenario.averageInputPricePerMillionTokens,
              "projection-assumption-input-price"
            ),
      averageOutputPricePerMillionTokens:
        scenario.averageOutputPricePerMillionTokens === null
          ? unavailableMetric("Output price assumption was not supplied.")
          : manualMetric(
              scenario.averageOutputPricePerMillionTokens,
              "projection-assumption-output-price"
            ),
      averageMinutesPerRetry:
        scenario.averageMinutesPerRetry === null
          ? unavailableMetric("Retry-effort assumption was not supplied.")
          : manualMetric(
              scenario.averageMinutesPerRetry,
              "projection-assumption-minutes-per-retry"
            ),
      averageMinutesPerExtraInteraction:
        scenario.averageMinutesPerExtraInteraction === null
          ? unavailableMetric("Extra-interaction effort assumption was not supplied.")
          : manualMetric(
              scenario.averageMinutesPerExtraInteraction,
              "projection-assumption-minutes-per-extra-interaction"
            )
    },
    sourceMetrics,
    context: {
      monthlyEstimatedContextBefore,
      monthlyEstimatedContextAfter,
      monthlyEstimatedContextTokensAvoided,
      annualEstimatedContextTokensAvoided
    },
    llmAvoidance: {
      monthlyLlmInvocationsAvoided,
      annualLlmInvocationsAvoided
    },
    modelRouting: {
      NONE: projectPercentOfTasksMetric(
        sourceMetrics.modelRoutingPercents.NONE,
        effectiveOptimizerTasksPerMonth,
        "projection-model-routing-none"
      ),
      LIGHTWEIGHT: projectPercentOfTasksMetric(
        sourceMetrics.modelRoutingPercents.LIGHTWEIGHT,
        effectiveOptimizerTasksPerMonth,
        "projection-model-routing-lightweight"
      ),
      AUTO: projectPercentOfTasksMetric(
        sourceMetrics.modelRoutingPercents.AUTO,
        effectiveOptimizerTasksPerMonth,
        "projection-model-routing-auto"
      ),
      STANDARD: projectPercentOfTasksMetric(
        sourceMetrics.modelRoutingPercents.STANDARD,
        effectiveOptimizerTasksPerMonth,
        "projection-model-routing-standard"
      ),
      ADVANCED: projectPercentOfTasksMetric(
        sourceMetrics.modelRoutingPercents.ADVANCED,
        effectiveOptimizerTasksPerMonth,
        "projection-model-routing-advanced"
      )
    },
    productivity: {
      monthlyRetriesAvoided,
      monthlyExtraInteractionsAvoided,
      monthlyTaskTimeDeltaMs,
      monthlyTaskTimeDeltaHours,
      estimatedDeveloperMinutesAvoided,
      estimatedDeveloperHoursAvoided
    },
    costScenario,
    confidence: classifyProjectionConfidence(aggregation),
    sensitivityAnalysis: createSensitivityAnalysis(aggregation, scenario),
    scenarioComparisons: createScenarioComparisons(aggregation, scenario)
  };
}

function createScaleProjectionSourceMetrics(
  aggregation: BenchmarkAggregation
): ScaleProjectionSourceMetrics {
  const contextSampleCount = aggregation.optimizerRunsWithContextMetrics;
  const averageEstimatedContextBeforePerTask =
    contextSampleCount <= 0
      ? unavailableMetric<number>("No optimizer context-before benchmark evidence was available.")
      : estimatedMetric(
          aggregation.totalEstimatedContextBefore / contextSampleCount,
          "benchmark-context-before-per-task"
        );
  const averageEstimatedContextAfterPerTask =
    contextSampleCount <= 0
      ? unavailableMetric<number>("No optimizer context-after benchmark evidence was available.")
      : estimatedMetric(
          aggregation.totalEstimatedContextAfter / contextSampleCount,
          "benchmark-context-after-per-task"
        );
  const averageEstimatedTokensAvoidedPerTask =
    contextSampleCount <= 0
      ? unavailableMetric<number>("No optimizer token-avoidance benchmark evidence was available.")
      : estimatedMetric(
          aggregation.totalEstimatedTokensAvoided / contextSampleCount,
          "benchmark-context-avoided-per-task"
        );
  const averageInteractionsAvoidedPerTask =
    aggregation.averagePlainInteractions === null ||
    aggregation.averageOptimizerInteractions === null
      ? unavailableMetric<number>("No benchmark interaction delta evidence was available.")
      : derivedMetric(
          Math.max(
            0,
            aggregation.averagePlainInteractions - aggregation.averageOptimizerInteractions
          ),
          "benchmark-interactions-avoided-per-task"
        );

  return {
    benchmarkSampleSize: authoritativeMetric(
      aggregation.optimizerRuns,
      "benchmark-optimizer-run-count"
    ),
    qualityCoveragePercent:
      aggregation.qualityCoveragePercent === null
        ? unavailableMetric("No quality coverage benchmark evidence was available.")
        : derivedMetric(
            aggregation.qualityCoveragePercent,
            "benchmark-quality-coverage"
          ),
    productivityCoveragePercent:
      aggregation.productivityMetricsCoveragePercent === null
        ? unavailableMetric<number>("No productivity coverage benchmark evidence was available.")
        : derivedMetric(
            aggregation.productivityMetricsCoveragePercent,
            "benchmark-productivity-coverage"
          ),
    comparisonCoveragePercent:
      aggregation.comparisonCoveragePercent === null
        ? unavailableMetric<number>("No pair coverage benchmark evidence was available.")
        : derivedMetric(
            aggregation.comparisonCoveragePercent,
            "benchmark-comparison-coverage"
          ),
    qualityPreservationStatus: authoritativeMetric(
      aggregation.qualityPreservationStatus,
      "benchmark-quality-guardrail-status"
    ),
    averageEstimatedContextBeforePerTask,
    averageEstimatedContextAfterPerTask,
    averageEstimatedTokensAvoidedPerTask,
    averageEstimatedReductionPercent:
      aggregation.averageEstimatedReductionPercent === null
        ? unavailableMetric<number>("No context reduction benchmark evidence was available.")
        : derivedMetric(
            aggregation.averageEstimatedReductionPercent,
            "benchmark-context-reduction-percent"
          ),
    llmInvocationAvoidancePercent:
      aggregation.llmInvocationAvoidancePercent === null
        ? unavailableMetric<number>("No LLM avoidance benchmark evidence was available.")
        : derivedMetric(
            aggregation.llmInvocationAvoidancePercent,
            "benchmark-llm-avoidance-percent"
          ),
    plainRetryRate:
      aggregation.plainRetryRate === null
        ? unavailableMetric<number>("No plain retry-rate benchmark evidence was available.")
        : derivedMetric(aggregation.plainRetryRate, "benchmark-plain-retry-rate"),
    optimizerRetryRate:
      aggregation.optimizerRetryRate === null
        ? unavailableMetric<number>("No optimizer retry-rate benchmark evidence was available.")
        : derivedMetric(aggregation.optimizerRetryRate, "benchmark-optimizer-retry-rate"),
    averageInteractionsAvoidedPerTask,
    averageTimeToSuccessDeltaMsPerTask:
      aggregation.timeToSuccessDeltaMs === null
        ? unavailableMetric<number>("No time-to-success benchmark evidence was available.")
        : derivedMetric(
            aggregation.timeToSuccessDeltaMs,
            "benchmark-time-to-success-delta-ms"
          ),
    modelRoutingPercents: {
      NONE:
        aggregation.modelRoutingPercents.NONE === null
          ? unavailableMetric<number>("No NONE model-routing benchmark evidence was available.")
          : derivedMetric(
              aggregation.modelRoutingPercents.NONE,
              "benchmark-model-routing-none"
            ),
      LIGHTWEIGHT:
        aggregation.modelRoutingPercents.LIGHTWEIGHT === null
          ? unavailableMetric<number>("No LIGHTWEIGHT model-routing benchmark evidence was available.")
          : derivedMetric(
              aggregation.modelRoutingPercents.LIGHTWEIGHT,
              "benchmark-model-routing-lightweight"
            ),
      AUTO:
        aggregation.modelRoutingPercents.AUTO === null
          ? unavailableMetric<number>("No AUTO model-routing benchmark evidence was available.")
          : derivedMetric(
              aggregation.modelRoutingPercents.AUTO,
              "benchmark-model-routing-auto"
            ),
      STANDARD:
        aggregation.modelRoutingPercents.STANDARD === null
          ? unavailableMetric<number>("No STANDARD model-routing benchmark evidence was available.")
          : derivedMetric(
              aggregation.modelRoutingPercents.STANDARD,
              "benchmark-model-routing-standard"
            ),
      ADVANCED:
        aggregation.modelRoutingPercents.ADVANCED === null
          ? unavailableMetric<number>("No ADVANCED model-routing benchmark evidence was available.")
          : derivedMetric(
              aggregation.modelRoutingPercents.ADVANCED,
              "benchmark-model-routing-advanced"
            )
    }
  };
}

function resolveTeamScaleProjectionInput(
  input: Partial<TeamScaleProjectionInput>
): TeamScaleProjectionInput & {
  readonly averageInputPricePerMillionTokens: number | null;
  readonly averageOutputPricePerMillionTokens: number | null;
  readonly averageMinutesPerRetry: number | null;
  readonly averageMinutesPerExtraInteraction: number | null;
} {
  const developerCount = requireNonNegativeNumber(input.developerCount, "developerCount");
  const tasksPerDeveloperPerDay = requireNonNegativeNumber(
    input.tasksPerDeveloperPerDay,
    "tasksPerDeveloperPerDay"
  );
  const workingDaysPerMonth = requireNonNegativeNumber(
    input.workingDaysPerMonth,
    "workingDaysPerMonth"
  );
  const adoptionRatePercent = requirePercentage(input.adoptionRatePercent, "adoptionRatePercent");
  const optimizerUsageRatePercent = requirePercentage(
    input.optimizerUsageRatePercent,
    "optimizerUsageRatePercent"
  );
  const scenarioId =
    input.scenarioId ??
    inferScenarioId(developerCount);

  return {
    scenarioId,
    developerCount,
    tasksPerDeveloperPerDay,
    workingDaysPerMonth,
    adoptionRatePercent,
    optimizerUsageRatePercent,
    averageInputPricePerMillionTokens: optionalNonNegativeNumber(
      input.averageInputPricePerMillionTokens,
      "averageInputPricePerMillionTokens"
    ),
    averageOutputPricePerMillionTokens: optionalNonNegativeNumber(
      input.averageOutputPricePerMillionTokens,
      "averageOutputPricePerMillionTokens"
    ),
    averageMinutesPerRetry: optionalNonNegativeNumber(
      input.averageMinutesPerRetry,
      "averageMinutesPerRetry"
    ),
    averageMinutesPerExtraInteraction: optionalNonNegativeNumber(
      input.averageMinutesPerExtraInteraction,
      "averageMinutesPerExtraInteraction"
    )
  };
}

function inferScenarioId(developerCount: number): TeamScaleScenarioId {
  if (developerCount === 50) return "SMALL_TEAM";
  if (developerCount === 100) return "MEDIUM_TEAM";
  if (developerCount === 500) return "LARGE_TEAM";
  if (developerCount === 1000) return "ENTERPRISE";
  return "CUSTOM";
}

function createRetriesAvoidedPerTaskMetric(
  aggregation: BenchmarkAggregation
): QualifiedMetric<number> {
  if (
    aggregation.plainAverageRetries === null ||
    aggregation.optimizerAverageRetries === null
  ) {
    return unavailableMetric("No per-task retry benchmark evidence was available.");
  }
  return derivedMetric(
    Math.max(0, aggregation.plainAverageRetries - aggregation.optimizerAverageRetries),
    "benchmark-retries-avoided-per-task"
  );
}

function createExtraInteractionsAvoidedPerTaskMetric(
  aggregation: BenchmarkAggregation
): QualifiedMetric<number> {
  if (
    aggregation.averageExtraInteractionsPlain === null ||
    aggregation.averageExtraInteractionsOptimizer === null
  ) {
    return unavailableMetric("No per-task extra-interaction benchmark evidence was available.");
  }
  return derivedMetric(
    Math.max(
      0,
      aggregation.averageExtraInteractionsPlain - aggregation.averageExtraInteractionsOptimizer
    ),
    "benchmark-extra-interactions-avoided-per-task"
  );
}

function projectPerTaskMetric(
  perTask: QualifiedMetric<number>,
  taskCount: QualifiedMetric<number>,
  source: string
): QualifiedMetric<number> {
  if (perTask.value === null || taskCount.value === null) {
    return unavailableMetric(`Projection was unavailable for ${source}.`);
  }
  return projectedMetric(perTask.value * taskCount.value, source);
}

function projectPercentOfTasksMetric(
  percent: QualifiedMetric<number>,
  taskCount: QualifiedMetric<number>,
  source: string
): QualifiedMetric<number> {
  if (percent.value === null || taskCount.value === null) {
    return unavailableMetric(`Projection was unavailable for ${source}.`);
  }
  return projectedMetric((percent.value / 100) * taskCount.value, source);
}

function annualizeMetric(
  monthly: QualifiedMetric<number>,
  source: string
): QualifiedMetric<number> {
  if (monthly.value === null) {
    return unavailableMetric(`Annual projection was unavailable for ${source}.`);
  }
  return projectedMetric(monthly.value * 12, source);
}

function convertMillisecondsToHours(
  metric: QualifiedMetric<number>,
  source: string
): QualifiedMetric<number> {
  if (metric.value === null) {
    return unavailableMetric(`Hour conversion was unavailable for ${source}.`);
  }
  return projectedMetric(metric.value / (1000 * 60 * 60), source);
}

function convertMinutesToHours(
  metric: QualifiedMetric<number>,
  source: string
): QualifiedMetric<number> {
  if (metric.value === null) {
    return unavailableMetric(`Hour conversion was unavailable for ${source}.`);
  }
  return estimatedMetric(metric.value / 60, source);
}

function createEstimatedDeveloperMinutesAvoided(input: {
  readonly assumptions: {
    readonly averageMinutesPerRetry: number | null;
    readonly averageMinutesPerExtraInteraction: number | null;
  };
  readonly monthlyRetriesAvoided: QualifiedMetric<number>;
  readonly monthlyExtraInteractionsAvoided: QualifiedMetric<number>;
}): QualifiedMetric<number> {
  if (
    input.assumptions.averageMinutesPerRetry === null &&
    input.assumptions.averageMinutesPerExtraInteraction === null
  ) {
    return unavailableMetric("Effort assumptions were not supplied.");
  }
  if (
    input.assumptions.averageMinutesPerRetry === null ||
    input.assumptions.averageMinutesPerExtraInteraction === null
  ) {
    return unavailableMetric("Both effort assumptions are required for developer-minute estimates.");
  }
  if (
    input.monthlyRetriesAvoided.value === null ||
    input.monthlyExtraInteractionsAvoided.value === null
  ) {
    return unavailableMetric("Benchmark productivity evidence was insufficient for developer-minute estimates.");
  }

  return estimatedMetric(
    input.monthlyRetriesAvoided.value * input.assumptions.averageMinutesPerRetry +
      input.monthlyExtraInteractionsAvoided.value *
        input.assumptions.averageMinutesPerExtraInteraction,
    "projection-estimated-developer-minutes"
  );
}

function createProjectionCostScenario(input: {
  readonly assumptions: {
    readonly averageInputPricePerMillionTokens: number | null;
    readonly averageOutputPricePerMillionTokens: number | null;
  };
  readonly monthlyEstimatedContextBefore: QualifiedMetric<number>;
  readonly monthlyEstimatedContextAfter: QualifiedMetric<number>;
}): TeamScaleProjectionReport["costScenario"] {
  const base = {
    status: "UNAVAILABLE" as const,
    disclaimer:
      "This is not GitHub Copilot billing. Actual Copilot cost savings are unavailable.",
    actualCopilotBillingSavingsStatus: "UNAVAILABLE" as const
  };

  if (input.assumptions.averageInputPricePerMillionTokens === null) {
    return {
      baselineEstimatedCost: unavailableMetric("Input price assumption was not supplied."),
      optimizerEstimatedCost: unavailableMetric("Input price assumption was not supplied."),
      estimatedCostDifference: unavailableMetric("Input price assumption was not supplied."),
      estimatedCostReductionPercent: unavailableMetric("Input price assumption was not supplied."),
      ...base
    };
  }
  if (
    input.monthlyEstimatedContextBefore.value === null ||
    input.monthlyEstimatedContextAfter.value === null
  ) {
    return {
      baselineEstimatedCost: unavailableMetric("Estimated input-token evidence was unavailable."),
      optimizerEstimatedCost: unavailableMetric("Estimated input-token evidence was unavailable."),
      estimatedCostDifference: unavailableMetric("Estimated input-token evidence was unavailable."),
      estimatedCostReductionPercent: unavailableMetric("Estimated input-token evidence was unavailable."),
      ...base
    };
  }

  const baselineEstimatedCost =
    (input.monthlyEstimatedContextBefore.value / 1_000_000) *
    input.assumptions.averageInputPricePerMillionTokens;
  const optimizerEstimatedCost =
    (input.monthlyEstimatedContextAfter.value / 1_000_000) *
    input.assumptions.averageInputPricePerMillionTokens;
  const estimatedCostDifference = baselineEstimatedCost - optimizerEstimatedCost;

  return {
    baselineEstimatedCost: estimatedMetric(
      baselineEstimatedCost,
      "projection-hypothetical-baseline-cost"
    ),
    optimizerEstimatedCost: estimatedMetric(
      optimizerEstimatedCost,
      "projection-hypothetical-optimizer-cost"
    ),
    estimatedCostDifference: estimatedMetric(
      estimatedCostDifference,
      "projection-hypothetical-cost-difference"
    ),
    estimatedCostReductionPercent:
      baselineEstimatedCost <= 0
        ? unavailableMetric("Baseline hypothetical cost was zero.")
        : estimatedMetric(
            (estimatedCostDifference / baselineEstimatedCost) * 100,
            "projection-hypothetical-cost-reduction"
          ),
    status: "ESTIMATED_SCENARIO",
    disclaimer:
      "HYPOTHETICAL COST SCENARIO. This is not GitHub Copilot billing. Output-token pricing is visible as an assumption but not applied without compatible output-token evidence.",
    actualCopilotBillingSavingsStatus: "UNAVAILABLE"
  };
}

function classifyProjectionConfidence(
  aggregation: BenchmarkAggregation
): TeamScaleProjectionReport["confidence"] {
  const sampleSize = aggregation.optimizerRuns;
  const qualityCoverage = aggregation.qualityCoveragePercent;
  const comparisonCoverage = aggregation.comparisonCoveragePercent;
  const productivityCoverage = aggregation.productivityMetricsCoveragePercent;

  if (
    sampleSize < 3 ||
    qualityCoverage === null ||
    comparisonCoverage === null ||
    qualityCoverage <= 0 ||
    comparisonCoverage <= 0
  ) {
    return {
      classification: "INSUFFICIENT_DATA",
      source:
        "Evidence confidence is INSUFFICIENT_DATA when benchmark sample size is below 3 or core quality/comparison coverage is missing."
    };
  }
  if (aggregation.qualityPreservationStatus === "QUALITY_DEGRADED") {
    return {
      classification: "LOW",
      source:
        "Evidence confidence is LOW when benchmark quality guardrails are degraded even if projection inputs are complete."
    };
  }
  if (
    sampleSize >= 20 &&
    qualityCoverage >= 80 &&
    comparisonCoverage >= 80 &&
    productivityCoverage !== null &&
    productivityCoverage >= 50
  ) {
    return {
      classification: "HIGH",
      source:
        "Evidence confidence is HIGH when optimizer sample size >= 20, quality coverage >= 80%, comparison coverage >= 80%, productivity coverage >= 50%, and quality is preserved."
    };
  }
  if (
    sampleSize >= 10 &&
    qualityCoverage >= 60 &&
    comparisonCoverage >= 60
  ) {
    return {
      classification: "MEDIUM",
      source:
        "Evidence confidence is MEDIUM when optimizer sample size >= 10 and both quality and comparison coverage are at least 60% with preserved quality."
    };
  }
  return {
    classification: "LOW",
    source:
      "Evidence confidence is LOW when benchmark evidence is present but sample size or coverage remains below the HIGH or MEDIUM thresholds."
  };
}

function createSensitivityAnalysis(
  aggregation: BenchmarkAggregation,
  scenario: TeamScaleProjectionInput
): readonly TeamScaleSensitivityScenario[] {
  const levels = [25, 50, 75, 100];
  const sourceMetrics = createScaleProjectionSourceMetrics(aggregation);
  const retriesAvoidedPerTask = createRetriesAvoidedPerTaskMetric(aggregation);
  const extraInteractionsAvoidedPerTask =
    createExtraInteractionsAvoidedPerTaskMetric(aggregation);
  return levels.flatMap((adoptionRatePercent) =>
    levels.map((optimizerUsageRatePercent) => {
      const scenarioMetrics = createScenarioProjectionMetrics(
        sourceMetrics,
        retriesAvoidedPerTask,
        extraInteractionsAvoidedPerTask,
        {
        ...scenario,
        adoptionRatePercent,
        optimizerUsageRatePercent
        }
      );
      return {
        label: `ADOPTION_${adoptionRatePercent}_USAGE_${optimizerUsageRatePercent}`,
        adoptionRatePercent,
        optimizerUsageRatePercent,
        effectiveOptimizerTasksPerMonth: scenarioMetrics.effectiveOptimizerTasksPerMonth,
        monthlyEstimatedContextTokensAvoided: scenarioMetrics.monthlyEstimatedContextTokensAvoided,
        monthlyLlmInvocationsAvoided: scenarioMetrics.monthlyLlmInvocationsAvoided,
        monthlyRetriesAvoided: scenarioMetrics.monthlyRetriesAvoided,
        monthlyExtraInteractionsAvoided: scenarioMetrics.monthlyExtraInteractionsAvoided,
        monthlyTaskTimeDeltaMs: scenarioMetrics.monthlyTaskTimeDeltaMs
      };
    })
  );
}

function createScenarioComparisons(
  aggregation: BenchmarkAggregation,
  scenario: TeamScaleProjectionInput
): readonly TeamScaleScenarioComparison[] {
  const sourceMetrics = createScaleProjectionSourceMetrics(aggregation);
  const retriesAvoidedPerTask = createRetriesAvoidedPerTaskMetric(aggregation);
  const extraInteractionsAvoidedPerTask =
    createExtraInteractionsAvoidedPerTaskMetric(aggregation);
  const developerCounts: ReadonlyArray<[TeamScaleScenarioId, number]> = [
    ["SMALL_TEAM", 50],
    ["MEDIUM_TEAM", 100],
    ["LARGE_TEAM", 500],
    ["ENTERPRISE", 1000]
  ];

  return developerCounts.map(([scenarioId, developerCount]) => {
    const scenarioMetrics = createScenarioProjectionMetrics(
      sourceMetrics,
      retriesAvoidedPerTask,
      extraInteractionsAvoidedPerTask,
      {
      ...scenario,
      developerCount
      }
    );
    return {
      scenarioId,
      developerCount,
      effectiveOptimizerTasksPerMonth: scenarioMetrics.effectiveOptimizerTasksPerMonth,
      monthlyEstimatedContextTokensAvoided: scenarioMetrics.monthlyEstimatedContextTokensAvoided,
      monthlyLlmInvocationsAvoided: scenarioMetrics.monthlyLlmInvocationsAvoided,
      monthlyRetriesAvoided: scenarioMetrics.monthlyRetriesAvoided,
      monthlyTaskTimeDeltaMs: scenarioMetrics.monthlyTaskTimeDeltaMs
    };
  });
}

function projectedMetric(value: number, source: string): QualifiedMetric<number> {
  return {
    value,
    quality: "PROJECTED",
    source
  };
}

function requireNonNegativeNumber(value: unknown, label: string): number {
  if (!isNonNegativeNumber(value)) {
    throw new Error(`${label} must be a non-negative number.`);
  }
  return value;
}

function requirePercentage(value: unknown, label: string): number {
  if (!isPercentage(value)) {
    throw new Error(`${label} must be between 0 and 100.`);
  }
  return value;
}

function optionalNonNegativeNumber(value: unknown, label: string): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!isNonNegativeNumber(value)) {
    throw new Error(`${label} must be a non-negative number.`);
  }
  return value;
}

function createScenarioProjectionMetrics(
  sourceMetrics: ScaleProjectionSourceMetrics,
  retriesAvoidedPerTask: QualifiedMetric<number>,
  extraInteractionsAvoidedPerTask: QualifiedMetric<number>,
  scenario: Pick<
    TeamScaleProjectionInput,
    | "developerCount"
    | "tasksPerDeveloperPerDay"
    | "workingDaysPerMonth"
    | "adoptionRatePercent"
    | "optimizerUsageRatePercent"
  >
) {
  const monthlyDeveloperTasks = derivedMetric(
    scenario.developerCount *
      scenario.tasksPerDeveloperPerDay *
      scenario.workingDaysPerMonth,
    "projection-monthly-developer-tasks"
  );
  const effectiveOptimizerTasksPerMonth = derivedMetric(
    (monthlyDeveloperTasks.value ?? 0) *
      (scenario.adoptionRatePercent / 100) *
      (scenario.optimizerUsageRatePercent / 100),
    "projection-effective-optimizer-tasks-monthly"
  );

  return {
    monthlyDeveloperTasks,
    effectiveOptimizerTasksPerMonth,
    monthlyEstimatedContextTokensAvoided: projectPerTaskMetric(
      sourceMetrics.averageEstimatedTokensAvoidedPerTask,
      effectiveOptimizerTasksPerMonth,
      "projection-context-avoided-monthly"
    ),
    monthlyLlmInvocationsAvoided: projectPercentOfTasksMetric(
      sourceMetrics.llmInvocationAvoidancePercent,
      effectiveOptimizerTasksPerMonth,
      "projection-llm-avoidance-monthly"
    ),
    monthlyRetriesAvoided: projectPerTaskMetric(
      retriesAvoidedPerTask,
      effectiveOptimizerTasksPerMonth,
      "projection-retries-avoided-monthly"
    ),
    monthlyExtraInteractionsAvoided: projectPerTaskMetric(
      extraInteractionsAvoidedPerTask,
      effectiveOptimizerTasksPerMonth,
      "projection-extra-interactions-avoided-monthly"
    ),
    monthlyTaskTimeDeltaMs: projectPerTaskMetric(
      sourceMetrics.averageTimeToSuccessDeltaMsPerTask,
      effectiveOptimizerTasksPerMonth,
      "projection-task-time-delta-monthly"
    )
  };
}

export function pairBenchmarkRuns(runs: readonly BenchmarkRun[]): readonly BenchmarkPair[] {
  const groups = new Map<string, { plain: BenchmarkRun[]; optimizer: BenchmarkRun[] }>();

  for (const run of runs) {
    const key = `${run.testCaseId}::${run.repetitionNumber}`;
    const group = groups.get(key) ?? { plain: [], optimizer: [] };
    if (run.configuration === "PLAIN_COPILOT") {
      group.plain.push(run);
    } else {
      group.optimizer.push(run);
    }
    groups.set(key, group);
  }

  const pairs: BenchmarkPair[] = [];
  for (const group of groups.values()) {
    const plain = [...group.plain].sort(sortBenchmarkRuns);
    const optimizer = [...group.optimizer].sort(sortBenchmarkRuns);
    const pairCount = Math.min(plain.length, optimizer.length);

    for (let index = 0; index < pairCount; index += 1) {
      const left = plain[index];
      const right = optimizer[index];
      if (!left || !right) {
        continue;
      }
      pairs.push(createBenchmarkPair(left, right));
    }
  }

  return pairs.sort((left, right) =>
    left.testCaseId.localeCompare(right.testCaseId) ||
    left.repetitionNumber - right.repetitionNumber ||
    left.plainRunId.localeCompare(right.plainRunId)
  );
}

function sanitizeEvent(event: OptimizationEvent): OptimizationEvent | undefined {
  const sanitized: OptimizationEvent = {
    timestamp: event.timestamp,
    taskType: event.taskType,
    complexity: event.complexity,
    deterministicCandidate: event.deterministicCandidate,
    executionPath: event.executionPath,
    recommendedModelTier: event.recommendedModelTier,
    contextBeforeEstimate: sanitizeMetricValue(event.contextBeforeEstimate) ?? {
      value: 0,
      quality: "UNAVAILABLE"
    },
    contextAfterEstimate: sanitizeMetricValue(event.contextAfterEstimate) ?? {
      value: 0,
      quality: "UNAVAILABLE"
    },
    estimatedTokensAvoided: sanitizeMetricValue(event.estimatedTokensAvoided) ?? {
      value: 0,
      quality: "UNAVAILABLE"
    },
    taskBoundaryDetected: event.taskBoundaryDetected,
    durationMs: event.durationMs,
    success: event.success,
    scriptsUsed: [...event.scriptsUsed],
    providersUsed: [...event.providersUsed],
    MCPsRecommended: [...event.MCPsRecommended]
  };

  if (event.runMetric) {
    try {
      Object.assign(sanitized, { runMetric: sanitizeRunMetric(event.runMetric) });
    } catch {
      return undefined;
    }
  }

  return sanitized;
}

function sanitizeEvents(events: readonly unknown[]): OptimizationEvent[] {
  return events
    .filter(isEventRecord)
    .map((event) => sanitizeEvent(event))
    .filter((event): event is OptimizationEvent => event !== undefined);
}

function sanitizeBenchmarkRun(run: BenchmarkRun): BenchmarkRun {
  const runtimeRun = run as unknown as Record<string, any>;
  const runtimeMetrics = isRecord(runtimeRun.metrics) ? runtimeRun.metrics : {};
  return {
    ...run,
    experimentId:
      typeof runtimeRun.experimentId === "string" ? runtimeRun.experimentId : null,
    benchmarkConfigurationHash:
      typeof runtimeRun.benchmarkConfigurationHash === "string"
        ? runtimeRun.benchmarkConfigurationHash
        : null,
    cacheState: parseCacheState(runtimeRun.cacheState) ?? "UNKNOWN",
    metricSource: parseBenchmarkMetricSource(runtimeRun.metricSource) ?? "IMPORTED",
    modelTier: sanitizeQualifiedMetric(run.modelTier),
    qualityMethodology:
      typeof runtimeRun.qualityMethodology === "string" ? runtimeRun.qualityMethodology : null,
    qualityDimensions: Array.isArray(runtimeRun.qualityDimensions)
      ? runtimeRun.qualityDimensions
          .filter(isQualityDimensionMetricRecord)
          .map((dimension) => ({ ...dimension }))
      : [],
    selectedFiles: Array.isArray(runtimeRun.selectedFiles)
      ? runtimeRun.selectedFiles.filter((value): value is string => typeof value === "string")
      : [],
    selectedSymbols: Array.isArray(runtimeRun.selectedSymbols)
      ? runtimeRun.selectedSymbols.filter((value): value is string => typeof value === "string")
      : [],
    expectedInteractionCount:
      typeof runtimeRun.expectedInteractionCount === "number" &&
      Number.isFinite(runtimeRun.expectedInteractionCount)
        ? runtimeRun.expectedInteractionCount
        : null,
    metrics: {
      actualInputTokens: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.actualInputTokens,
        unavailableMetric("Actual input tokens were unavailable.")
      ),
      actualOutputTokens: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.actualOutputTokens,
        unavailableMetric("Actual output tokens were unavailable.")
      ),
      totalLatencyMs: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.totalLatencyMs,
        unavailableMetric("Total latency was unavailable.")
      ),
      taskSuccess: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.taskSuccess,
        unavailableMetric("Task success evidence was unavailable.")
      ),
      qualityScore: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.qualityScore,
        unavailableMetric("Quality evidence was unavailable.")
      ),
      retryCount: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.retryCount,
        unavailableMetric("Retry evidence was unavailable.")
      ),
      interactionCount: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.interactionCount,
        unavailableMetric("Interaction-count evidence was unavailable.")
      ),
      extraInteractionCount: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.extraInteractionCount,
        unavailableMetric("Extra-interaction evidence was unavailable.")
      ),
      timeToFirstResultMs: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.timeToFirstResultMs,
        unavailableMetric("Time-to-first-result evidence was unavailable.")
      ),
      timeToSuccessfulResultMs: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.timeToSuccessfulResultMs,
        unavailableMetric("Time-to-success evidence was unavailable.")
      ),
      taskDurationMs: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.taskDurationMs,
        unavailableMetric("Task-duration evidence was unavailable.")
      ),
      firstAttemptSuccess: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.firstAttemptSuccess,
        unavailableMetric("First-attempt success evidence was unavailable.")
      ),
      developerInterventionCount: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.developerInterventionCount,
        unavailableMetric("Developer-intervention evidence was unavailable.")
      ),
      deterministicCompletion: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.deterministicCompletion,
        unavailableMetric("Deterministic-completion evidence was unavailable.")
      ),
      repositoryExplorationCount: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.repositoryExplorationCount,
        unavailableMetric("Repository-exploration evidence was unavailable.")
      ),
      llmInvocationCount: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.llmInvocationCount,
        unavailableMetric("LLM-invocation count was unavailable.")
      ),
      contextReductionPercent: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.contextReductionPercent,
        unavailableMetric("Context-reduction percent was unavailable.")
      ),
      fileSelectionRate: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.fileSelectionRate,
        unavailableMetric("File-selection rate was unavailable.")
      ),
      inspectionEfficiency: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.inspectionEfficiency,
        unavailableMetric("Inspection-efficiency evidence was unavailable.")
      ),
      filesAvoided: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.filesAvoided,
        unavailableMetric("Files-avoided evidence was unavailable.")
      ),
      fileRetrievalPrecision: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.fileRetrievalPrecision,
        unavailableMetric("File retrieval precision was unavailable.")
      ),
      fileRetrievalRecall: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.fileRetrievalRecall,
        unavailableMetric("File retrieval recall was unavailable.")
      ),
      symbolRetrievalPrecision: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.symbolRetrievalPrecision,
        unavailableMetric("Symbol retrieval precision was unavailable.")
      ),
      symbolRetrievalRecall: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.symbolRetrievalRecall,
        unavailableMetric("Symbol retrieval recall was unavailable.")
      ),
      retrievalPrecision: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.retrievalPrecision,
        unavailableMetric("Retrieval precision was unavailable.")
      ),
      retrievalRecall: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.retrievalRecall,
        unavailableMetric("Retrieval recall was unavailable.")
      ),
      contextEfficiency: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.contextEfficiency,
        unavailableMetric("Context efficiency was unavailable.")
      ),
      estimatedContextBefore: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.estimatedContextBefore,
        unavailableMetric("Context-before estimate was unavailable.")
      ),
      estimatedContextAfter: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.estimatedContextAfter,
        unavailableMetric("Context-after estimate was unavailable.")
      ),
      estimatedTokensAvoided: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.estimatedTokensAvoided,
        unavailableMetric("Estimated tokens avoided was unavailable.")
      ),
      estimatedReductionPercent: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.estimatedReductionPercent,
        unavailableMetric("Estimated reduction percent was unavailable.")
      ),
      optimizerLlmInvocationAvoided: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.optimizerLlmInvocationAvoided,
        unavailableMetric("Optimizer LLM avoidance was unavailable.")
      ),
      deterministicExecution: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.deterministicExecution,
        unavailableMetric("Deterministic execution evidence was unavailable.")
      ),
      llmRequired: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.llmRequired,
        unavailableMetric("llmRequired evidence was unavailable.")
      ),
      executionPath: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.executionPath,
        unavailableMetric("Execution path evidence was unavailable.")
      ),
      filesConsidered: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.filesConsidered,
        unavailableMetric("Files-considered evidence was unavailable.")
      ),
      filesInspected: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.filesInspected,
        unavailableMetric("Files-inspected evidence was unavailable.")
      ),
      filesSelected: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.filesSelected,
        unavailableMetric("Files-selected evidence was unavailable.")
      ),
      officeTaskDetected: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.officeTaskDetected,
        unavailableMetric("Office task detection evidence was unavailable.")
      ),
      officeCategory: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.officeCategory,
        unavailableMetric("Office category evidence was unavailable.")
      ),
      officeRoutingEnabled: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.officeRoutingEnabled,
        unavailableMetric("Office Routing enabled evidence was unavailable.")
      ),
      officeRoutingApplied: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.officeRoutingApplied,
        unavailableMetric("Office Routing applied evidence was unavailable.")
      ),
      officeRoutingSource: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.officeRoutingSource,
        unavailableMetric("Office Routing source evidence was unavailable.")
      ),
      officeRoutingEnforced: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.officeRoutingEnforced,
        unavailableMetric("Office Routing enforcement evidence was unavailable.")
      ),
      officeRedirected: sanitizeUnknownQualifiedMetric(
        runtimeMetrics.officeRedirected,
        unavailableMetric("Office redirect evidence was unavailable.")
      )
    }
  };
}

function sanitizeBenchmarkExperiment(
  experiment: BenchmarkExperiment
): BenchmarkExperiment {
  return {
    ...experiment,
    testCaseIds: [...experiment.testCaseIds]
  };
}

function sanitizeRunMetric(run: RunMetric): RunMetric {
  return sanitizePersistedRunMetric(run);
}

function applyRetention(
  events: readonly OptimizationEvent[],
  config: AnalyticsConfig
): readonly OptimizationEvent[] {
  const cutoff = Date.now() - config.retainDays * 24 * 60 * 60 * 1000;

  return [...events]
    .filter((event) => safeNumber(event.timestamp) >= cutoff)
    .slice(-config.maximumEvents);
}

function normalizeRunMetric(event: OptimizationEvent): RunMetric | undefined {
  if (event.runMetric) {
    return sanitizePersistedRunMetric(event.runMetric);
  }

  const contextBefore = sanitizeMetricValue(event.contextBeforeEstimate);
  const contextAfter = sanitizeMetricValue(event.contextAfterEstimate);
  const tokensAvoided = sanitizeMetricValue(event.estimatedTokensAvoided);
  const beforeValue = contextBefore?.quality !== "UNAVAILABLE" ? contextBefore?.value : undefined;
  const afterValue = contextAfter?.quality !== "UNAVAILABLE" ? contextAfter?.value : undefined;
  const avoidedValue = tokensAvoided?.quality !== "UNAVAILABLE" ? tokensAvoided?.value : undefined;

  return createRunMetric({
    timestamp: safeNumber(event.timestamp),
    taskType: event.taskType,
    deterministicCandidate: event.deterministicCandidate,
    llmRequired: event.recommendedModelTier !== "NONE",
    executionPath: event.executionPath,
    modelTier: event.recommendedModelTier,
    platformRecommendation: "NONE",
    ...(event.scriptsUsed[0] ? { capability: event.scriptsUsed[0] } : {}),
    ...(beforeValue !== undefined
      ? { contextBeforeEstimatedTokens: beforeValue }
      : {}),
    ...(afterValue !== undefined
      ? { contextAfterEstimatedTokens: afterValue }
      : {}),
    ...(avoidedValue !== undefined
      ? { estimatedTokensAvoided: avoidedValue }
      : {}),
    ...(event.providersUsed[0] ? { providerUsed: event.providersUsed[0] } : {}),
    optimizationApplied:
      event.executionPath === "DETERMINISTIC" ||
      (contextBefore?.quality !== "UNAVAILABLE" &&
        contextAfter?.quality !== "UNAVAILABLE"),
    optimizationStrategy:
      event.executionPath === "DETERMINISTIC"
        ? "DETERMINISTIC_EXECUTION"
        : "BUILT_IN_CONTEXT_OPTIMIZATION",
    recommendedMcpCount: event.MCPsRecommended.length,
    selectedMcpCount: event.MCPsRecommended.length,
    totalOptimizationLatencyMs: safeNumber(event.durationMs)
  });
}

function sanitizePersistedRunMetric(value: unknown): RunMetric {
  if (!isRecord(value)) {
    throw new Error("Invalid persisted run metric.");
  }

  return {
    schemaVersion: 1,
    runId: typeof value.runId === "string" && value.runId.trim().length > 0
      ? value.runId
      : randomUUID(),
    timestamp: parseTimestamp(value.timestamp) ?? Date.now(),
    sessionIdHash: nullableString(value.sessionIdHash),
    workspaceIdHash: resolveWorkspaceIdHash(value),
    taskType: parseTaskType(value.taskType) ?? "UNKNOWN",
    deterministicCandidate: sanitizeUnknownQualifiedMetric(
      value.deterministicCandidate,
      unavailableMetric("Deterministic-candidate evidence was unavailable.")
    ),
    llmRequired: sanitizeUnknownQualifiedMetric(
      value.llmRequired,
      unavailableMetric("llmRequired evidence was unavailable.")
    ),
    executionPath: sanitizeUnknownQualifiedMetric(
      value.executionPath,
      unavailableMetric("Execution path evidence was unavailable.")
    ),
    modelTier: sanitizeUnknownQualifiedMetric(
      value.modelTier,
      unavailableMetric("Model-tier evidence was unavailable.")
    ),
    platformRecommendation: sanitizeUnknownQualifiedMetric(
      value.platformRecommendation,
      unavailableMetric("Platform recommendation was unavailable.")
    ),
    capability: sanitizeUnknownQualifiedMetric(
      value.capability,
      unavailableMetric("No deterministic capability was recorded.")
    ),
    deterministicExecution: sanitizeUnknownQualifiedMetric(
      value.deterministicExecution,
      unavailableMetric("Deterministic execution evidence was unavailable.")
    ),
    avoidedLlmInvocation: sanitizeUnknownQualifiedMetric(
      value.avoidedLlmInvocation,
      unavailableMetric("LLM avoidance evidence was unavailable.")
    ),
    contextBeforeEstimatedTokens: sanitizeUnknownQualifiedMetric(
      value.contextBeforeEstimatedTokens,
      unavailableMetric("Context-before estimate was unavailable.")
    ),
    contextAfterEstimatedTokens: sanitizeUnknownQualifiedMetric(
      value.contextAfterEstimatedTokens,
      unavailableMetric("Context-after estimate was unavailable.")
    ),
    estimatedTokensAvoided: sanitizeUnknownQualifiedMetric(
      value.estimatedTokensAvoided,
      unavailableMetric("Estimated tokens avoided was unavailable.")
    ),
    estimatedReductionPercent: sanitizeUnknownQualifiedMetric(
      value.estimatedReductionPercent,
      unavailableMetric("Estimated reduction percent was unavailable.")
    ),
    candidateFiles: sanitizeUnknownQualifiedMetric(
      value.candidateFiles,
      unavailableMetric("Candidate-file count was unavailable.")
    ),
    filesInspected: sanitizeUnknownQualifiedMetric(
      value.filesInspected,
      unavailableMetric("Files-inspected count was unavailable.")
    ),
    filesSelected: sanitizeUnknownQualifiedMetric(
      value.filesSelected,
      unavailableMetric("Files-selected count was unavailable.")
    ),
    filesSkipped: sanitizeUnknownQualifiedMetric(
      value.filesSkipped,
      unavailableMetric("Files-skipped count was unavailable.")
    ),
    providerUsed: sanitizeUnknownQualifiedMetric(
      value.providerUsed,
      unavailableMetric("No external provider was used.")
    ),
    optimizationApplied: sanitizeUnknownQualifiedMetric(
      value.optimizationApplied,
      unavailableMetric("Optimization-applied evidence was unavailable.")
    ),
    optimizationStrategy: sanitizeUnknownQualifiedMetric(
      value.optimizationStrategy,
      unavailableMetric("No optimization strategy was recorded.")
    ),
    contextItemsBefore: sanitizeUnknownQualifiedMetric(
      value.contextItemsBefore,
      unavailableMetric("Context-items-before count was unavailable.")
    ),
    contextItemsAfter: sanitizeUnknownQualifiedMetric(
      value.contextItemsAfter,
      unavailableMetric("Context-items-after count was unavailable.")
    ),
    duplicateItemsRemoved: sanitizeUnknownQualifiedMetric(
      value.duplicateItemsRemoved,
      unavailableMetric("Duplicate-removal count was unavailable.")
    ),
    availableMcpCount: sanitizeUnknownQualifiedMetric(
      value.availableMcpCount,
      unavailableMetric("Available MCP count was unavailable.")
    ),
    recommendedMcpCount: sanitizeUnknownQualifiedMetric(
      value.recommendedMcpCount,
      unavailableMetric("Recommended MCP count was unavailable.")
    ),
    selectedMcpCount: sanitizeUnknownQualifiedMetric(
      value.selectedMcpCount,
      unavailableMetric("Selected MCP count was unavailable.")
    ),
    totalOptimizationLatencyMs: sanitizeUnknownQualifiedMetric(
      value.totalOptimizationLatencyMs,
      unavailableMetric("Total optimization latency was unavailable.")
    ),
    classificationLatencyMs: sanitizeUnknownQualifiedMetric(
      value.classificationLatencyMs,
      unavailableMetric("Classification latency was unavailable.")
    ),
    repositoryDiscoveryLatencyMs: sanitizeUnknownQualifiedMetric(
      value.repositoryDiscoveryLatencyMs,
      unavailableMetric("Repository-discovery latency was unavailable.")
    ),
    contextOptimizationLatencyMs: sanitizeUnknownQualifiedMetric(
      value.contextOptimizationLatencyMs,
      unavailableMetric("Context-optimization latency was unavailable.")
    ),
    routingLatencyMs: sanitizeUnknownQualifiedMetric(
      value.routingLatencyMs,
      unavailableMetric("Routing latency was unavailable.")
    ),
    officeTaskDetected: sanitizeUnknownQualifiedMetric(
      value.officeTaskDetected,
      unavailableMetric("Office task detection evidence was unavailable.")
    ),
    officeCategory: sanitizeUnknownQualifiedMetric(
      value.officeCategory,
      unavailableMetric("Office category evidence was unavailable.")
    ),
    officeRoutingEnabled: sanitizeUnknownQualifiedMetric(
      value.officeRoutingEnabled,
      unavailableMetric("Office Routing enabled evidence was unavailable.")
    ),
    officeRoutingApplied: sanitizeUnknownQualifiedMetric(
      value.officeRoutingApplied,
      unavailableMetric("Office Routing applied evidence was unavailable.")
    ),
    officeRoutingSource: sanitizeUnknownQualifiedMetric(
      value.officeRoutingSource,
      unavailableMetric("Office Routing source evidence was unavailable.")
    ),
    officeRoutingEnforced: sanitizeUnknownQualifiedMetric(
      value.officeRoutingEnforced,
      unavailableMetric("Office Routing enforcement evidence was unavailable.")
    ),
    officeRedirected: sanitizeUnknownQualifiedMetric(
      value.officeRedirected,
      unavailableMetric("Office redirect evidence was unavailable.")
    )
  };
}

function parseBenchmarkImportRecord(
  value: unknown,
  sourceRuns: readonly RunMetric[]
): { ok: true; run: BenchmarkRun } | { ok: false; error: string } {
  if (!isRecord(value)) {
    return { ok: false, error: "benchmark run must be an object." };
  }

  const configuration = parseBenchmarkConfiguration(value.configuration);
  if (!configuration) {
    return { ok: false, error: "configuration must be PLAIN_COPILOT or TOKEN_OPTIMIZER." };
  }

  const testCaseId = typeof value.testCaseId === "string" ? value.testCaseId : "";
  const testCase = getBenchmarkTestCaseDefinition(testCaseId);
  if (!testCase) {
    return { ok: false, error: "testCaseId is not defined in the benchmark manifest." };
  }

  const repetitionNumber = parsePositiveInteger(value.repetitionNumber) ?? 1;
  const runSequence = parsePositiveInteger(value.runSequence) ?? null;
  const promptHash = resolvePromptHash(value);
  if (!promptHash) {
    return { ok: false, error: "promptHash or prompt is required." };
  }

  if (configuration === "TOKEN_OPTIMIZER") {
    const sourceRunId =
      typeof value.sourceRunId === "string"
        ? value.sourceRunId
        : typeof value.optimizerRunId === "string"
          ? value.optimizerRunId
          : null;
    if (!sourceRunId) {
      return { ok: false, error: "TOKEN_OPTIMIZER benchmark runs require sourceRunId." };
    }
    const sourceRun = sourceRuns.find((run) => run.runId === sourceRunId);
    if (!sourceRun) {
      return { ok: false, error: "referenced optimizer runId was not found." };
    }
    return {
      ok: true,
      run: createOptimizerBenchmarkRun(
        typeof value.runId === "string"
          ? {
              sourceRun,
              experimentId: nullableString(value.experimentId),
              testCaseId,
              expectedInteractionCount: testCase.expectedInteractionCount,
              promptHash,
              repetitionNumber,
              runSequence,
              repositoryCommitHash: nullableString(value.repositoryCommitHash),
              modelName: nullableString(value.modelName ?? value.model),
              startingStateId: nullableString(value.startingStateId),
              mcpConfigurationId: nullableString(value.mcpConfigurationId),
              benchmarkConfigurationHash: nullableString(value.benchmarkConfigurationHash),
              cacheState: parseCacheState(value.cacheState) ?? "UNKNOWN",
              runId: value.runId
            }
          : {
              sourceRun,
              experimentId: nullableString(value.experimentId),
              testCaseId,
              expectedInteractionCount: testCase.expectedInteractionCount,
              promptHash,
              repetitionNumber,
              runSequence,
              repositoryCommitHash: nullableString(value.repositoryCommitHash),
              modelName: nullableString(value.modelName ?? value.model),
              startingStateId: nullableString(value.startingStateId),
              mcpConfigurationId: nullableString(value.mcpConfigurationId),
              benchmarkConfigurationHash: nullableString(value.benchmarkConfigurationHash),
              cacheState: parseCacheState(value.cacheState) ?? "UNKNOWN"
            }
      )
    };
  }

  return {
    ok: true,
    run: createPlainBenchmarkRun({
      value,
      testCaseId,
      testCaseTaskType: testCase.expectedTaskType,
      expectedInteractionCount: testCase.expectedInteractionCount,
      promptHash,
      repetitionNumber,
      runSequence
    })
  };
}

function createPlainBenchmarkRun(input: {
  readonly value: Record<string, any>;
  readonly testCaseId: string;
  readonly testCaseTaskType: TaskType;
  readonly expectedInteractionCount: number;
  readonly promptHash: string;
  readonly repetitionNumber: number;
  readonly runSequence: number | null;
}): BenchmarkRun {
  const metricsRecord = isRecord(input.value.metrics) ? input.value.metrics : {};
  const modelTier = parseModelTier(input.value.modelTier);

  return {
    schemaVersion: 1,
    runId: typeof input.value.runId === "string" ? input.value.runId : randomUUID(),
    sourceRunId: null,
    experimentId: nullableString(input.value.experimentId),
    testCaseId: input.testCaseId,
    configuration: "PLAIN_COPILOT",
    timestamp: parseTimestamp(input.value.timestamp) ?? Date.now(),
    repositoryCommitHash: nullableString(input.value.repositoryCommitHash),
    workspaceIdHash: resolveWorkspaceIdHash(input.value),
    taskType:
      parseTaskType(input.value.taskType) ??
      input.testCaseTaskType,
    modelName: nullableString(input.value.modelName ?? input.value.model),
    modelTier: modelTier
      ? importedMetric(modelTier, "baseline-import")
      : unavailableMetric("No baseline model tier was supplied."),
    promptHash: input.promptHash,
    runSequence: input.runSequence,
    repetitionNumber: input.repetitionNumber,
    startingStateId: nullableString(input.value.startingStateId),
    mcpConfigurationId: nullableString(input.value.mcpConfigurationId),
    benchmarkConfigurationHash: nullableString(input.value.benchmarkConfigurationHash),
    cacheState: parseCacheState(input.value.cacheState) ?? "UNKNOWN",
    metricSource:
      parseBenchmarkMetricSource(input.value.metricSource) ??
      "IMPORTED",
    qualityMethodology: null,
    qualityDimensions: [],
    selectedFiles: [],
    selectedSymbols: [],
    expectedInteractionCount: input.expectedInteractionCount,
    metrics: {
      actualInputTokens: parseImportedMetric(
        metricsRecord.actualInputTokens,
        isFiniteNumber,
        "baseline-import"
      ),
      actualOutputTokens: parseImportedMetric(
        metricsRecord.actualOutputTokens,
        isFiniteNumber,
        "baseline-import"
      ),
      totalLatencyMs: parseImportedMetric(
        metricsRecord.totalLatencyMs,
        isFiniteNumber,
        "baseline-import"
      ),
      taskSuccess: parseImportedTaskSuccessMetric(metricsRecord.taskSuccess),
      qualityScore: parseImportedMetric(
        metricsRecord.qualityScore,
        isQualityScore,
        "baseline-import"
      ),
      retryCount: parseImportedMetric(
        metricsRecord.retryCount,
        isNonNegativeInteger,
        "baseline-import"
      ),
      interactionCount: parseImportedMetric(
        metricsRecord.interactionCount,
        isPositiveInteger,
        "baseline-import"
      ),
      extraInteractionCount: unavailableMetric("Extra interaction count is derived after productivity evidence is recorded."),
      timeToFirstResultMs: parseImportedMetric(
        metricsRecord.timeToFirstResultMs,
        isNonNegativeNumber,
        "baseline-import"
      ),
      timeToSuccessfulResultMs: parseImportedMetric(
        metricsRecord.timeToSuccessfulResultMs,
        isNonNegativeNumber,
        "baseline-import"
      ),
      taskDurationMs: parseImportedMetric(
        metricsRecord.taskDurationMs,
        isNonNegativeNumber,
        "baseline-import"
      ),
      firstAttemptSuccess: unavailableMetric("First-attempt success is derived from task success, retries, and quality evidence."),
      developerInterventionCount: parseImportedMetric(
        metricsRecord.developerInterventionCount,
        isNonNegativeInteger,
        "baseline-import"
      ),
      deterministicCompletion: unavailableMetric("Deterministic completion is only meaningful for optimizer runs."),
      repositoryExplorationCount: unavailableMetric("Repository exploration count was not recorded."),
      llmInvocationCount: parseImportedMetric(
        metricsRecord.llmInvocationCount,
        isNonNegativeInteger,
        "baseline-import"
      ),
      contextReductionPercent: unavailableMetric("Context reduction percent is unavailable for plain baseline runs."),
      fileSelectionRate: unavailableMetric("File-selection rate requires repository exploration evidence."),
      inspectionEfficiency: unavailableMetric("Inspection efficiency requires repository exploration evidence."),
      filesAvoided: unavailableMetric("Files avoided requires repository exploration evidence."),
      fileRetrievalPrecision: unavailableMetric("No file-level retrieval evidence was recorded."),
      fileRetrievalRecall: unavailableMetric("No file-level retrieval evidence was recorded."),
      symbolRetrievalPrecision: unavailableMetric("No symbol-level retrieval evidence was recorded."),
      symbolRetrievalRecall: unavailableMetric("No symbol-level retrieval evidence was recorded."),
      retrievalPrecision: unavailableMetric("No retrieval precision evidence was recorded."),
      retrievalRecall: unavailableMetric("No retrieval recall evidence was recorded."),
      contextEfficiency: unavailableMetric("No context-efficiency evidence was recorded."),
      estimatedContextBefore: unavailableMetric(
        "Plain Copilot context-before metrics are not automatically observed."
      ),
      estimatedContextAfter: unavailableMetric(
        "Plain Copilot context-after metrics are not automatically observed."
      ),
      estimatedTokensAvoided: unavailableMetric(
        "Plain Copilot token-avoidance metrics are not automatically observed."
      ),
      estimatedReductionPercent: unavailableMetric(
        "Plain Copilot token-reduction metrics are not automatically observed."
      ),
      optimizerLlmInvocationAvoided: unavailableMetric(
        "LLM avoidance is only meaningful for optimizer runs."
      ),
      deterministicExecution: unavailableMetric(
        "Deterministic execution is only recorded for optimizer runs."
      ),
      llmRequired: unavailableMetric(
        "Plain Copilot does not expose optimizer llmRequired telemetry."
      ),
      executionPath: unavailableMetric(
        "Execution path is only recorded for optimizer runs."
      ),
      filesConsidered: unavailableMetric("Plain Copilot file-selection counts are unavailable."),
      filesInspected: unavailableMetric("Plain Copilot file-inspection counts are unavailable."),
      filesSelected: unavailableMetric("Plain Copilot file-selection counts are unavailable."),
      officeTaskDetected: unavailableMetric("Office Routing is only recorded for optimizer runs."),
      officeCategory: unavailableMetric("Office category is only recorded for optimizer runs."),
      officeRoutingEnabled: unavailableMetric("Office Routing status is only recorded for optimizer runs."),
      officeRoutingApplied: unavailableMetric("Office Routing application is only recorded for optimizer runs."),
      officeRoutingSource: unavailableMetric("Office Routing source is only recorded for optimizer runs."),
      officeRoutingEnforced: unavailableMetric("Office Routing enforcement is only recorded for optimizer runs."),
      officeRedirected: unavailableMetric("Office redirect status is only recorded for optimizer runs.")
    }
  };
}

function createOptimizerBenchmarkRun(input: {
  readonly sourceRun: RunMetric;
  readonly experimentId: string | null;
  readonly testCaseId: string;
  readonly expectedInteractionCount: number;
  readonly promptHash: string;
  readonly repetitionNumber: number;
  readonly runSequence: number | null;
  readonly repositoryCommitHash: string | null;
  readonly modelName: string | null;
  readonly startingStateId: string | null;
  readonly mcpConfigurationId: string | null;
  readonly benchmarkConfigurationHash: string | null;
  readonly cacheState: BenchmarkCacheState;
  readonly runId?: string;
}): BenchmarkRun {
  return {
    schemaVersion: 1,
    runId: input.runId ?? randomUUID(),
    sourceRunId: input.sourceRun.runId,
    experimentId: input.experimentId,
    testCaseId: input.testCaseId,
    configuration: "TOKEN_OPTIMIZER",
    timestamp: input.sourceRun.timestamp,
    repositoryCommitHash: input.repositoryCommitHash,
    workspaceIdHash: input.sourceRun.workspaceIdHash,
    taskType: input.sourceRun.taskType,
    modelName: input.modelName,
    modelTier: input.sourceRun.modelTier,
    promptHash: input.promptHash,
    runSequence: input.runSequence,
    repetitionNumber: input.repetitionNumber,
    startingStateId: input.startingStateId,
    mcpConfigurationId: input.mcpConfigurationId,
    benchmarkConfigurationHash: input.benchmarkConfigurationHash,
    cacheState: input.cacheState,
    metricSource: "AUTHORITATIVE",
    qualityMethodology: null,
    qualityDimensions: [],
    selectedFiles: [],
    selectedSymbols: [],
    expectedInteractionCount: input.expectedInteractionCount,
    metrics: {
      actualInputTokens: unavailableMetric(
        "Actual Copilot input tokens are not exposed by optimizer telemetry."
      ),
      actualOutputTokens: unavailableMetric(
        "Actual Copilot output tokens are not exposed by optimizer telemetry."
      ),
      totalLatencyMs: input.sourceRun.totalOptimizationLatencyMs,
      taskSuccess: unavailableMetric(
        "Task success requires explicit benchmark quality evidence."
      ),
      qualityScore: unavailableMetric("Quality scoring requires explicit benchmark evidence."),
      retryCount: unavailableMetric("Benchmark retry counts have not been recorded."),
      interactionCount: unavailableMetric("Interaction-count evidence has not been recorded."),
      extraInteractionCount: unavailableMetric("Extra interaction count is derived after productivity evidence is recorded."),
      timeToFirstResultMs: unavailableMetric("Time-to-first-result evidence has not been recorded."),
      timeToSuccessfulResultMs: unavailableMetric("Time-to-success evidence has not been recorded."),
      taskDurationMs: unavailableMetric("Task-duration evidence has not been recorded."),
      firstAttemptSuccess: unavailableMetric("First-attempt success is derived from task success, retries, and quality evidence."),
      developerInterventionCount: unavailableMetric("Developer-intervention evidence has not been recorded."),
      deterministicCompletion: unavailableMetric("Deterministic completion depends on task success evidence."),
      repositoryExplorationCount: input.sourceRun.filesInspected,
      llmInvocationCount:
        input.sourceRun.llmRequired.value === true
          ? authoritativeMetric(1, "optimizer-run-reference")
          : unavailableMetric("Optimizer LLM invocation count is only known when llmRequired is authoritative."),
      contextReductionPercent: input.sourceRun.estimatedReductionPercent,
      fileSelectionRate: deriveRateMetric(
        input.sourceRun.filesSelected.value,
        input.sourceRun.candidateFiles.value,
        "optimizer-file-selection-rate"
      ),
      inspectionEfficiency: deriveRateMetric(
        input.sourceRun.filesSelected.value,
        input.sourceRun.filesInspected.value,
        "optimizer-inspection-efficiency"
      ),
      filesAvoided: deriveDifferenceMetric(
        input.sourceRun.candidateFiles.value,
        input.sourceRun.filesInspected.value,
        "optimizer-files-avoided"
      ),
      fileRetrievalPrecision: unavailableMetric("No file-level retrieval evidence was recorded."),
      fileRetrievalRecall: unavailableMetric("No file-level retrieval evidence was recorded."),
      symbolRetrievalPrecision: unavailableMetric("No symbol-level retrieval evidence was recorded."),
      symbolRetrievalRecall: unavailableMetric("No symbol-level retrieval evidence was recorded."),
      retrievalPrecision: unavailableMetric("No retrieval precision evidence was recorded."),
      retrievalRecall: unavailableMetric("No retrieval recall evidence was recorded."),
      contextEfficiency: unavailableMetric("No context-efficiency evidence was recorded."),
      estimatedContextBefore: input.sourceRun.contextBeforeEstimatedTokens,
      estimatedContextAfter: input.sourceRun.contextAfterEstimatedTokens,
      estimatedTokensAvoided: input.sourceRun.estimatedTokensAvoided,
      estimatedReductionPercent: input.sourceRun.estimatedReductionPercent,
      optimizerLlmInvocationAvoided: input.sourceRun.avoidedLlmInvocation,
      deterministicExecution: input.sourceRun.deterministicExecution,
      llmRequired: input.sourceRun.llmRequired,
      executionPath: input.sourceRun.executionPath,
      filesConsidered: input.sourceRun.candidateFiles,
      filesInspected: input.sourceRun.filesInspected,
      filesSelected: input.sourceRun.filesSelected,
      officeTaskDetected: input.sourceRun.officeTaskDetected,
      officeCategory: input.sourceRun.officeCategory,
      officeRoutingEnabled: input.sourceRun.officeRoutingEnabled,
      officeRoutingApplied: input.sourceRun.officeRoutingApplied,
      officeRoutingSource: input.sourceRun.officeRoutingSource,
      officeRoutingEnforced: input.sourceRun.officeRoutingEnforced,
      officeRedirected: input.sourceRun.officeRedirected
    }
  };
}

function parseBenchmarkQualityRecord(
  value: unknown,
  runs: readonly BenchmarkRun[],
  testCases: ReadonlyMap<string, (typeof BENCHMARK_TEST_CASES)[number]>
):
  | {
      readonly ok: true;
      readonly runId: string;
      readonly evidence: ParsedBenchmarkQualityEvidence;
    }
  | { readonly ok: false; readonly error: string } {
  if (!isRecord(value) || typeof value.runId !== "string") {
    return { ok: false, error: "quality input must include a benchmark runId." };
  }

  const run = runs.find((candidate) => candidate.runId === value.runId);
  if (!run) {
    return { ok: false, error: "referenced benchmark run was not found." };
  }

  const testCase = testCases.get(run.testCaseId);
  if (!testCase) {
    return { ok: false, error: "referenced benchmark test case was not found." };
  }

  const source = parseRunMetricQuality(value.source) ?? "MANUAL";
  const score = parseOptionalQualityScore(value.qualityScore, source);
  if (score.error) {
    return { ok: false, error: score.error };
  }

  const taskSuccess = parseOptionalTaskSuccess(value.taskSuccess, source);
  if (taskSuccess.error) {
    return { ok: false, error: taskSuccess.error };
  }

  const retryCount = parseOptionalRetryCount(value.retryCount, source);
  if (retryCount.error) {
    return { ok: false, error: retryCount.error };
  }

  const interactionCount = parseOptionalPositiveInteger(
    value.interactionCount,
    source,
    "interactionCount"
  );
  if (interactionCount.error) {
    return { ok: false, error: interactionCount.error };
  }

  const timeToFirstResultMs = parseOptionalNonNegativeNumber(
    value.timeToFirstResultMs,
    source,
    "timeToFirstResultMs"
  );
  if (timeToFirstResultMs.error) {
    return { ok: false, error: timeToFirstResultMs.error };
  }

  const timeToSuccessfulResultMs = parseOptionalNonNegativeNumber(
    value.timeToSuccessfulResultMs,
    source,
    "timeToSuccessfulResultMs"
  );
  if (timeToSuccessfulResultMs.error) {
    return { ok: false, error: timeToSuccessfulResultMs.error };
  }

  const taskDurationMs = parseOptionalNonNegativeNumber(
    value.taskDurationMs,
    source,
    "taskDurationMs"
  );
  if (taskDurationMs.error) {
    return { ok: false, error: taskDurationMs.error };
  }

  const developerInterventionCount = parseOptionalNonNegativeInteger(
    value.developerInterventionCount,
    source,
    "developerInterventionCount"
  );
  if (developerInterventionCount.error) {
    return { ok: false, error: developerInterventionCount.error };
  }

  const llmInvocationCount = parseOptionalNonNegativeInteger(
    value.llmInvocationCount,
    source,
    "llmInvocationCount"
  );
  if (llmInvocationCount.error) {
    return { ok: false, error: llmInvocationCount.error };
  }

  const dimensions = parseQualityDimensions(value.dimensions, source);
  if (dimensions.error) {
    return { ok: false, error: dimensions.error };
  }

  const selectedFiles = parseIdentifierArray(value.selectedFiles);
  if (selectedFiles.error) {
    return { ok: false, error: selectedFiles.error };
  }

  const selectedSymbols = parseIdentifierArray(value.selectedSymbols);
  if (selectedSymbols.error) {
    return { ok: false, error: selectedSymbols.error };
  }

  const directContextEfficiency = parseOptionalPercent(
    value.contextEfficiency,
    source,
    "contextEfficiency"
  );
  if (directContextEfficiency.error) {
    return { ok: false, error: directContextEfficiency.error };
  }

  const qualityMethodology =
    nullableString(value.qualityMethodology) ??
    defaultQualityMethodology(source);
  const retrieval = computeRetrievalMetrics({
    groundTruth: testCase.groundTruth,
    selectedFiles: selectedFiles.value,
    selectedSymbols: selectedSymbols.value
  });

  const dimensionOutcomes = Object.fromEntries(
    dimensions.value.map((dimension) => [dimension.name, dimension.result])
  );
  const derivedScore = deriveQualityScoreFromOutcomes({
    applicableDimensions: testCase.qualityDimensions,
    outcomes: dimensionOutcomes
  });

  const qualityScore =
    score.value ??
    (derivedScore.score === null
      ? unavailableMetric<number>("Insufficient dimension evidence for deterministic quality scoring.")
      : derivedMetric(derivedScore.score, "deterministic-quality-rubric"));

  const contextEfficiency =
    directContextEfficiency.value ??
    deriveContextEfficiencyMetric({
      selectedFiles: selectedFiles.value,
      selectedSymbols: selectedSymbols.value,
      retrieval
    });
  const resolvedTaskSuccess =
    taskSuccess.value ?? unavailableMetric<TaskSuccessState>("Task success evidence was not supplied.");
  const resolvedRetryCount =
    retryCount.value ?? unavailableMetric<number>("Retry evidence was not supplied.");
  const firstAttemptSuccess = deriveFirstAttemptSuccessMetric({
    taskSuccess: resolvedTaskSuccess,
    retryCount: resolvedRetryCount,
    qualityScore
  });
  const resolvedInteractionCount =
    interactionCount.value ?? unavailableMetric<number>("Interaction-count evidence was not supplied.");
  const extraInteractionCount = deriveExtraInteractionMetric(
    resolvedInteractionCount,
    testCase.expectedInteractionCount
  );
  const deterministicCompletion = deriveDeterministicCompletionMetric(
    run.metrics.deterministicExecution,
    resolvedTaskSuccess
  );
  const resolvedLlmInvocationCount =
    llmInvocationCount.value ??
    deriveLlmInvocationCountMetric(run, resolvedTaskSuccess);
  const contextReductionPercent =
    run.metrics.estimatedReductionPercent.value !== null
      ? derivedMetric(run.metrics.estimatedReductionPercent.value, "context-reduction-percent")
      : unavailableMetric<number>("Context reduction percent was unavailable.");
  const fileSelectionRate = deriveRateMetric(
    run.metrics.filesSelected.value,
    run.metrics.filesConsidered.value,
    "file-selection-rate"
  );
  const inspectionEfficiency = deriveRateMetric(
    run.metrics.filesSelected.value,
    run.metrics.filesInspected.value,
    "inspection-efficiency"
  );
  const filesAvoided = deriveDifferenceMetric(
    run.metrics.filesConsidered.value,
    run.metrics.filesInspected.value,
    "files-avoided"
  );
  const repositoryExplorationCount =
    run.metrics.filesInspected.value !== null
      ? authoritativeMetric(run.metrics.filesInspected.value, "repository-exploration-count")
      : unavailableMetric<number>("Repository exploration count was unavailable.");

  return {
    ok: true,
    runId: value.runId,
    evidence: {
      qualityMethodology,
      qualityDimensions: dimensions.value,
      selectedFiles: selectedFiles.value,
      selectedSymbols: selectedSymbols.value,
      qualityScore,
      taskSuccess: resolvedTaskSuccess,
      retryCount: resolvedRetryCount,
      interactionCount: resolvedInteractionCount,
      timeToFirstResultMs:
        timeToFirstResultMs.value ?? unavailableMetric("Time-to-first-result evidence was not supplied."),
      timeToSuccessfulResultMs:
        timeToSuccessfulResultMs.value ?? unavailableMetric("Time-to-success evidence was not supplied."),
      taskDurationMs:
        taskDurationMs.value ?? unavailableMetric("Task-duration evidence was not supplied."),
      developerInterventionCount:
        developerInterventionCount.value ?? unavailableMetric("Developer-intervention evidence was not supplied."),
      llmInvocationCount: resolvedLlmInvocationCount,
      firstAttemptSuccess,
      extraInteractionCount,
      deterministicCompletion,
      repositoryExplorationCount,
      contextReductionPercent,
      fileSelectionRate,
      inspectionEfficiency,
      filesAvoided,
      fileRetrievalPrecision: retrieval.filePrecision,
      fileRetrievalRecall: retrieval.fileRecall,
      symbolRetrievalPrecision: retrieval.symbolPrecision,
      symbolRetrievalRecall: retrieval.symbolRecall,
      retrievalPrecision: retrieval.precision,
      retrievalRecall: retrieval.recall,
      contextEfficiency
    }
  };
}

function applyBenchmarkQualityEvidence(
  run: BenchmarkRun,
  evidence: ParsedBenchmarkQualityEvidence
): BenchmarkRun {
  return {
    ...run,
    qualityMethodology: evidence.qualityMethodology,
    qualityDimensions: evidence.qualityDimensions,
    selectedFiles: evidence.selectedFiles,
    selectedSymbols: evidence.selectedSymbols,
    metrics: {
      ...run.metrics,
      qualityScore: evidence.qualityScore,
      taskSuccess: evidence.taskSuccess,
      retryCount: evidence.retryCount,
      interactionCount: evidence.interactionCount,
      extraInteractionCount: evidence.extraInteractionCount,
      timeToFirstResultMs: evidence.timeToFirstResultMs,
      timeToSuccessfulResultMs: evidence.timeToSuccessfulResultMs,
      taskDurationMs: evidence.taskDurationMs,
      firstAttemptSuccess: evidence.firstAttemptSuccess,
      developerInterventionCount: evidence.developerInterventionCount,
      deterministicCompletion: evidence.deterministicCompletion,
      repositoryExplorationCount: evidence.repositoryExplorationCount,
      llmInvocationCount: evidence.llmInvocationCount,
      contextReductionPercent: evidence.contextReductionPercent,
      fileSelectionRate: evidence.fileSelectionRate,
      inspectionEfficiency: evidence.inspectionEfficiency,
      filesAvoided: evidence.filesAvoided,
      fileRetrievalPrecision: evidence.fileRetrievalPrecision,
      fileRetrievalRecall: evidence.fileRetrievalRecall,
      symbolRetrievalPrecision: evidence.symbolRetrievalPrecision,
      symbolRetrievalRecall: evidence.symbolRetrievalRecall,
      retrievalPrecision: evidence.retrievalPrecision,
      retrievalRecall: evidence.retrievalRecall,
      contextEfficiency: evidence.contextEfficiency
    }
  };
}

function createBenchmarkPair(
  plain: BenchmarkRun,
  optimizer: BenchmarkRun
): BenchmarkPair {
  const validationNotes: string[] = [];
  let status: BenchmarkComparisonStatus = "VALID";

  status = validateComparableField(
    status,
    validationNotes,
    plain.promptHash,
    optimizer.promptHash,
    "promptHash",
    true
  );
  status = validateComparableField(
    status,
    validationNotes,
    plain.repositoryCommitHash,
    optimizer.repositoryCommitHash,
    "repositoryCommitHash"
  );
  status = validateComparableField(
    status,
    validationNotes,
    plain.modelName,
    optimizer.modelName,
    "model"
  );
  status = validateComparableField(
    status,
    validationNotes,
    plain.workspaceIdHash,
    optimizer.workspaceIdHash,
    "workspaceIdHash"
  );
  status = validateComparableField(
    status,
    validationNotes,
    plain.startingStateId,
    optimizer.startingStateId,
    "startingStateId"
  );
  status = validateComparableField(
    status,
    validationNotes,
    plain.mcpConfigurationId,
    optimizer.mcpConfigurationId,
    "mcpConfigurationId"
  );
  status = validateComparableField(
    status,
    validationNotes,
    plain.benchmarkConfigurationHash ?? null,
    optimizer.benchmarkConfigurationHash ?? null,
    "benchmarkConfigurationHash"
  );
  status = validateComparableField(
    status,
    validationNotes,
    plain.cacheState ?? "UNKNOWN",
    optimizer.cacheState ?? "UNKNOWN",
    "cacheState"
  );

  const overhead =
    plain.metrics.totalLatencyMs.value !== null &&
    optimizer.metrics.totalLatencyMs.value !== null
      ? derivedMetric(
          optimizer.metrics.totalLatencyMs.value - plain.metrics.totalLatencyMs.value,
          "derived-from-paired-latencies"
        )
      : unavailableMetric<number>("Paired latency comparison was unavailable.");
  const qualityComparable = determineQualityComparability(plain, optimizer);
  const qualityDelta =
    qualityComparable.value === true &&
    plain.metrics.qualityScore.value !== null &&
    optimizer.metrics.qualityScore.value !== null
      ? derivedMetric(
          optimizer.metrics.qualityScore.value - plain.metrics.qualityScore.value,
          "paired-quality-delta"
        )
      : unavailableMetric<number>("Comparable quality evidence was unavailable.");
  const interactionDelta = derivePairedDifferenceMetric(
    optimizer.metrics.interactionCount.value,
    plain.metrics.interactionCount.value,
    "paired-interaction-delta"
  );
  const retryDelta = derivePairedDifferenceMetric(
    optimizer.metrics.retryCount.value,
    plain.metrics.retryCount.value,
    "paired-retry-delta"
  );
  const measuredTimeDeltaMs = derivePairedDifferenceMetric(
    plain.metrics.timeToSuccessfulResultMs.value,
    optimizer.metrics.timeToSuccessfulResultMs.value,
    "paired-measured-time-delta"
  );
  const timeToSuccessReductionPercent = derivePairedPercentReductionMetric(
    plain.metrics.timeToSuccessfulResultMs.value,
    optimizer.metrics.timeToSuccessfulResultMs.value,
    "paired-time-reduction-percent"
  );
  const qualityGuardrailStatus = derivePairQualityGuardrailStatus(
    qualityComparable,
    qualityDelta,
    plain.metrics.taskSuccess,
    optimizer.metrics.taskSuccess,
    optimizer.metrics.retrievalRecall
  );
  const productivityComparisonStatus = deriveProductivityComparisonStatus({
    qualityGuardrailStatus,
    interactionDelta,
    retryDelta,
    measuredTimeDeltaMs,
    plainFirstAttemptSuccess: plain.metrics.firstAttemptSuccess,
    optimizerFirstAttemptSuccess: optimizer.metrics.firstAttemptSuccess
  });

  return {
    plainRunId: plain.runId,
    optimizerRunId: optimizer.runId,
    testCaseId: plain.testCaseId,
    repetitionNumber: plain.repetitionNumber,
    status,
    controlClassification: classifyControlClassification(validationNotes, status),
    validationNotes,
    metrics: {
      plainTotalLatencyMs: plain.metrics.totalLatencyMs,
      optimizerTotalLatencyMs: optimizer.metrics.totalLatencyMs,
      optimizerOverheadMs: overhead,
      plainQualityScore: plain.metrics.qualityScore,
      optimizerQualityScore: optimizer.metrics.qualityScore,
      qualityDelta,
      plainTaskSuccess: plain.metrics.taskSuccess,
      optimizerTaskSuccess: optimizer.metrics.taskSuccess,
      qualityComparable,
      plainInteractions: plain.metrics.interactionCount,
      optimizerInteractions: optimizer.metrics.interactionCount,
      interactionDelta,
      plainExtraInteractions: plain.metrics.extraInteractionCount,
      optimizerExtraInteractions: optimizer.metrics.extraInteractionCount,
      plainRetries: plain.metrics.retryCount,
      optimizerRetries: optimizer.metrics.retryCount,
      retryDelta,
      plainTimeToSuccessMs: plain.metrics.timeToSuccessfulResultMs,
      optimizerTimeToSuccessMs: optimizer.metrics.timeToSuccessfulResultMs,
      measuredTimeDeltaMs,
      timeToSuccessReductionPercent,
      plainFirstAttemptSuccess: plain.metrics.firstAttemptSuccess,
      optimizerFirstAttemptSuccess: optimizer.metrics.firstAttemptSuccess,
      optimizerDeterministicCompletion: optimizer.metrics.deterministicCompletion,
      qualityGuardrailStatus,
      productivityComparisonStatus,
      optimizerEstimatedContextBefore: optimizer.metrics.estimatedContextBefore,
      optimizerEstimatedContextAfter: optimizer.metrics.estimatedContextAfter,
      optimizerEstimatedTokensAvoided: optimizer.metrics.estimatedTokensAvoided,
      optimizerEstimatedReductionPercent: optimizer.metrics.estimatedReductionPercent,
      optimizerLlmInvocationAvoided: optimizer.metrics.optimizerLlmInvocationAvoided
    }
  };
}

function validateComparableField(
  current: BenchmarkComparisonStatus,
  notes: string[],
  left: string | null,
  right: string | null,
  label: string,
  required = false
): BenchmarkComparisonStatus {
  if (left === null && right === null) {
    return current;
  }

  if (left && right) {
    if (left !== right) {
      notes.push(`${label} mismatch.`);
      return "INVALID";
    }
    return current;
  }

  if (required) {
    notes.push(`${label} mismatch.`);
    return "INVALID";
  }

  notes.push(`${label} unavailable.`);
  return current === "INVALID" ? current : "PARTIAL";
}

function classifyControlClassification(
  validationNotes: readonly string[],
  status: BenchmarkComparisonStatus
): BenchmarkControlClassification {
  if (status === "INVALID") {
    return "UNCONTROLLED";
  }
  if (validationNotes.length > 0 || status === "PARTIAL") {
    return "PARTIALLY_CONTROLLED";
  }
  return "CONTROLLED";
}

function sanitizeMetricValue(value: unknown): MetricValue | undefined {
  if (!isRecord(value) || typeof value.value !== "number" || typeof value.quality !== "string") {
    return undefined;
  }

  if (
    value.quality !== "MEASURED" &&
    value.quality !== "ESTIMATED" &&
    value.quality !== "DERIVED" &&
    value.quality !== "UNAVAILABLE"
  ) {
    return undefined;
  }

  return {
    value: value.value,
    quality: value.quality
  };
}

function isEventRecord(value: unknown): value is OptimizationEvent {
  return isRecord(value) &&
    typeof value.timestamp === "number" &&
    typeof value.taskType === "string" &&
    typeof value.complexity === "string" &&
    typeof value.deterministicCandidate === "boolean" &&
    typeof value.executionPath === "string" &&
    typeof value.recommendedModelTier === "string" &&
    Array.isArray(value.scriptsUsed) &&
    Array.isArray(value.providersUsed) &&
    Array.isArray(value.MCPsRecommended) &&
    typeof value.taskBoundaryDetected === "boolean" &&
    typeof value.durationMs === "number" &&
    typeof value.success === "boolean";
}

function isBenchmarkRunRecord(value: unknown): value is BenchmarkRun {
  return isRecord(value) &&
    value.schemaVersion === 1 &&
    typeof value.runId === "string" &&
    typeof value.testCaseId === "string" &&
    typeof value.configuration === "string" &&
    typeof value.timestamp === "number" &&
    typeof value.taskType === "string" &&
    typeof value.promptHash === "string" &&
    typeof value.repetitionNumber === "number" &&
    isRecord(value.modelTier) &&
    isRecord(value.metrics);
}

function isBenchmarkExperimentRecord(value: unknown): value is BenchmarkExperiment {
  return isRecord(value) &&
    value.schemaVersion === 1 &&
    typeof value.experimentId === "string" &&
    typeof value.experimentName === "string" &&
    typeof value.createdAt === "string" &&
    Array.isArray(value.testCaseIds) &&
    typeof value.targetRepetitions === "number" &&
    typeof value.benchmarkConfigurationHash === "string" &&
    typeof value.status === "string";
}

function isQualityDimensionMetricRecord(value: unknown): value is QualityDimensionMetric {
  return isRecord(value) &&
    isQualityDimensionName(value.name) &&
    isQualityDimensionOutcome(value.result) &&
    typeof value.quality === "string" &&
    typeof value.source === "string";
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null;
}

function sanitizeQualifiedMetric<T>(metric: QualifiedMetric<T>): QualifiedMetric<T> {
  return {
    value: metric.value,
    quality: metric.quality,
    source: metric.source
  };
}

function sanitizeUnknownQualifiedMetric<T>(
  metric: unknown,
  fallback: QualifiedMetric<T>
): QualifiedMetric<T> {
  if (!isRecord(metric) || typeof metric.quality !== "string" || typeof metric.source !== "string") {
    return fallback;
  }

  const quality = parseRunMetricQuality(metric.quality);
  if (!quality) {
    return fallback;
  }

  return {
    value: (metric.value ?? null) as T | null,
    quality,
    source: metric.source
  };
}

function authoritativeMetric<T>(value: T, source: string): QualifiedMetric<T> {
  return {
    value,
    quality: "AUTHORITATIVE",
    source
  };
}

function estimatedMetric(value: number, source: string): QualifiedMetric<number> {
  return {
    value,
    quality: "ESTIMATED",
    source
  };
}

function derivedMetric(value: number, source: string): QualifiedMetric<number> {
  return {
    value,
    quality: "DERIVED",
    source
  };
}

function definedNumberMetric(
  value: number | undefined,
  quality: RunMetricQuality,
  source: string
): QualifiedMetric<number> {
  if (value === undefined) {
    return {
      value: null,
      quality: "UNAVAILABLE",
      source
    };
  }

  return {
    value,
    quality,
    source
  };
}

function importedMetric<T>(value: T, source: string): QualifiedMetric<T> {
  return {
    value,
    quality: "IMPORTED",
    source
  };
}

function manualMetric<T>(value: T, source: string): QualifiedMetric<T> {
  return {
    value,
    quality: "MANUAL",
    source
  };
}

function unavailableMetric<T>(source: string): QualifiedMetric<T> {
  return {
    value: null,
    quality: "UNAVAILABLE",
    source
  };
}

function percentage(numerator: number, denominator: number): number | null {
  if (denominator <= 0) {
    return null;
  }
  return (numerator / denominator) * 100;
}

function average(values: readonly number[]): number | null {
  return values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? null;
  }
  const left = sorted[middle - 1];
  const right = sorted[middle];
  return left !== undefined && right !== undefined ? (left + right) / 2 : null;
}

function p95(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[index] ?? null;
}

function averageMcpReductionPercent(runs: readonly RunMetric[]): number | null {
  const percentages = runs
    .map((run) => {
      const available = run.availableMcpCount.value;
      const recommended = run.recommendedMcpCount.value;
      if (available === null || recommended === null || available <= 0) {
        return null;
      }
      return Math.max(0, ((available - recommended) / available) * 100);
    })
    .filter((value): value is number => value !== null);

  return average(percentages);
}

function sortBenchmarkRuns(left: BenchmarkRun, right: BenchmarkRun): number {
  const leftSequence = left.runSequence ?? Number.MAX_SAFE_INTEGER;
  const rightSequence = right.runSequence ?? Number.MAX_SAFE_INTEGER;
  return (
    left.repetitionNumber - right.repetitionNumber ||
    leftSequence - rightSequence ||
    left.timestamp - right.timestamp ||
    left.runId.localeCompare(right.runId)
  );
}

function parseImportedMetric<T>(
  value: unknown,
  isValue: (candidate: unknown) => candidate is T,
  source: string
): QualifiedMetric<T> {
  if (value === undefined || value === null) {
    return unavailableMetric("Imported metric was not supplied.");
  }

  if (isRecord(value)) {
    const parsedValue = value.value;
    const parsedQuality = parseRunMetricQuality(value.quality);
    const parsedSource = typeof value.source === "string" ? value.source : source;
    if (isValue(parsedValue) && parsedQuality) {
      return {
        value: parsedValue,
        quality: parsedQuality,
        source: parsedSource
      };
    }
  }

  if (isValue(value)) {
    return importedMetric(value, source);
  }

  return unavailableMetric("Imported metric value was invalid.");
}

function parseImportedTaskSuccessMetric(value: unknown): QualifiedMetric<TaskSuccessState> {
  if (value === undefined || value === null) {
    return unavailableMetric("Imported task-success evidence was not supplied.");
  }

  if (isRecord(value)) {
    const parsedSource = typeof value.source === "string" ? value.source : "baseline-import";
    const parsedQuality = parseRunMetricQuality(value.quality);
    const parsedState = normalizeTaskSuccessState(value.value);
    if (parsedQuality && parsedState) {
      return {
        value: parsedState,
        quality: parsedQuality,
        source: parsedSource
      };
    }
  }

  const parsedState = normalizeTaskSuccessState(value);
  return parsedState
    ? importedMetric(parsedState, "baseline-import")
    : unavailableMetric("Imported task-success evidence was invalid.");
}

function parseOptionalQualityScore(
  value: unknown,
  sourceQuality: RunMetricQuality
): { readonly value?: QualifiedMetric<number>; readonly error?: string } {
  if (value === undefined || value === null) {
    return {};
  }

  if (isRecord(value)) {
    const score = isQualityScore(value.value) ? value.value : null;
    const quality = parseRunMetricQuality(value.quality) ?? sourceQuality;
    const source = typeof value.source === "string" ? value.source : "benchmark-quality-input";
    if (score === null) {
      return { error: "qualityScore must be between 0.0 and 5.0." };
    }
    return { value: createQualifiedMetric(score, quality, source) };
  }

  if (!isQualityScore(value)) {
    return { error: "qualityScore must be between 0.0 and 5.0." };
  }

  return {
    value: createQualifiedMetric(
      value,
      sourceQuality,
      sourceQuality === "MANUAL" ? "manual-quality-entry" : "imported-quality-entry"
    )
  };
}

function parseOptionalTaskSuccess(
  value: unknown,
  sourceQuality: RunMetricQuality
): { readonly value?: QualifiedMetric<TaskSuccessState>; readonly error?: string } {
  if (value === undefined || value === null) {
    return {};
  }

  if (isRecord(value)) {
    const parsedState = normalizeTaskSuccessState(value.value);
    const parsedQuality = parseRunMetricQuality(value.quality) ?? sourceQuality;
    const parsedSource = typeof value.source === "string" ? value.source : "benchmark-quality-input";
    if (!parsedState) {
      return { error: "taskSuccess must be SUCCESS, PARTIAL, FAILURE, or UNAVAILABLE." };
    }
    return { value: createQualifiedMetric(parsedState, parsedQuality, parsedSource) };
  }

  const parsedState = normalizeTaskSuccessState(value);
  if (!parsedState) {
    return { error: "taskSuccess must be SUCCESS, PARTIAL, FAILURE, or UNAVAILABLE." };
  }

  return {
    value: createQualifiedMetric(
      parsedState,
      sourceQuality,
      sourceQuality === "MANUAL" ? "manual-task-success-entry" : "imported-task-success-entry"
    )
  };
}

function parseOptionalRetryCount(
  value: unknown,
  sourceQuality: RunMetricQuality
): { readonly value?: QualifiedMetric<number>; readonly error?: string } {
  if (value === undefined || value === null) {
    return {};
  }

  if (!isNonNegativeInteger(value)) {
    return { error: "retryCount must be a non-negative integer." };
  }

  return {
    value: createQualifiedMetric(
      value,
      sourceQuality,
      sourceQuality === "MANUAL" ? "manual-retry-entry" : "imported-retry-entry"
    )
  };
}

function parseOptionalPositiveInteger(
  value: unknown,
  sourceQuality: RunMetricQuality,
  label: string
): { readonly value?: QualifiedMetric<number>; readonly error?: string } {
  if (value === undefined || value === null) {
    return {};
  }
  if (!isPositiveInteger(value)) {
    return { error: `${label} must be a positive integer.` };
  }
  return {
    value: createQualifiedMetric(
      value,
      sourceQuality,
      sourceQuality === "MANUAL" ? `manual-${label}` : `imported-${label}`
    )
  };
}

function parseOptionalNonNegativeInteger(
  value: unknown,
  sourceQuality: RunMetricQuality,
  label: string
): { readonly value?: QualifiedMetric<number>; readonly error?: string } {
  if (value === undefined || value === null) {
    return {};
  }
  if (!isNonNegativeInteger(value)) {
    return { error: `${label} must be a non-negative integer.` };
  }
  return {
    value: createQualifiedMetric(
      value,
      sourceQuality,
      sourceQuality === "MANUAL" ? `manual-${label}` : `imported-${label}`
    )
  };
}

function parseOptionalNonNegativeNumber(
  value: unknown,
  sourceQuality: RunMetricQuality,
  label: string
): { readonly value?: QualifiedMetric<number>; readonly error?: string } {
  if (value === undefined || value === null) {
    return {};
  }
  if (!isNonNegativeNumber(value)) {
    return { error: `${label} must be a non-negative number.` };
  }
  return {
    value: createQualifiedMetric(
      value,
      sourceQuality,
      sourceQuality === "MANUAL" ? `manual-${label}` : `imported-${label}`
    )
  };
}

function parseQualityDimensions(
  value: unknown,
  sourceQuality: RunMetricQuality
): { readonly value: readonly QualityDimensionMetric[]; readonly error?: string } {
  if (value === undefined || value === null) {
    return { value: [] };
  }

  if (!isRecord(value)) {
    return { value: [], error: "dimensions must be an object keyed by supported dimension names." };
  }

  const dimensions: QualityDimensionMetric[] = [];
  for (const [name, result] of Object.entries(value)) {
    if (!isQualityDimensionName(name)) {
      return { value: [], error: `unsupported quality dimension: ${name}.` };
    }
    if (!isQualityDimensionOutcome(result)) {
      return { value: [], error: `invalid result for quality dimension: ${name}.` };
    }
    dimensions.push({
      name,
      result,
      quality: sourceQuality,
      source: sourceQuality === "MANUAL" ? "manual-quality-dimension" : "imported-quality-dimension"
    });
  }

  return { value: dimensions };
}

function parseIdentifierArray(
  value: unknown
): { readonly value: readonly string[]; readonly error?: string } {
  if (value === undefined || value === null) {
    return { value: [] };
  }
  if (!Array.isArray(value)) {
    return { value: [], error: "selectedFiles and selectedSymbols must be arrays of relative identifiers." };
  }
  for (const entry of value) {
    if (typeof entry !== "string" || !isRelativeIdentifier(entry)) {
      return { value: [], error: "selectedFiles and selectedSymbols must use relative identifiers only." };
    }
  }
  return { value };
}

function parseOptionalPercent(
  value: unknown,
  sourceQuality: RunMetricQuality,
  label: string
): { readonly value?: QualifiedMetric<number>; readonly error?: string } {
  if (value === undefined || value === null) {
    return {};
  }
  if (!isPercentage(value)) {
    return { error: `${label} must be between 0 and 100.` };
  }
  return {
    value: createQualifiedMetric(
      value,
      sourceQuality,
      sourceQuality === "MANUAL" ? `manual-${label}` : `imported-${label}`
    )
  };
}

function parseRunMetricQuality(value: unknown): RunMetricQuality | undefined {
  return value === "AUTHORITATIVE" ||
    value === "ESTIMATED" ||
    value === "DERIVED" ||
    value === "UNAVAILABLE" ||
    value === "MANUAL" ||
    value === "IMPORTED"
    ? value
    : undefined;
}

function parseBenchmarkConfiguration(value: unknown): BenchmarkConfiguration | undefined {
  return value === "PLAIN_COPILOT" || value === "TOKEN_OPTIMIZER"
    ? value
    : undefined;
}

function parseCacheState(value: unknown): BenchmarkCacheState | undefined {
  return value === "COLD" || value === "WARM" || value === "UNKNOWN"
    ? value
    : undefined;
}

function parseBenchmarkMetricSource(
  value: unknown
): BenchmarkRun["metricSource"] | undefined {
  return value === "AUTHORITATIVE" || value === "MANUAL" || value === "IMPORTED"
    ? value
    : undefined;
}

function parseModelTier(value: unknown): ModelTier | undefined {
  return value === "NONE" ||
    value === "LIGHTWEIGHT" ||
    value === "AUTO" ||
    value === "STANDARD" ||
    value === "ADVANCED"
    ? value
    : undefined;
}

function parseTaskType(value: unknown): TaskType | undefined {
  return typeof value === "string" ? (value as TaskType) : undefined;
}

function parsePositiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : undefined;
}

function parseTimestamp(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function resolvePromptHash(value: Record<string, any>): string | undefined {
  if (typeof value.promptHash === "string" && value.promptHash.trim().length > 0) {
    return value.promptHash;
  }
  if (typeof value.prompt === "string" && value.prompt.trim().length > 0) {
    return hashPrompt(value.prompt);
  }
  return undefined;
}

function resolveWorkspaceIdHash(value: Record<string, any>): string | null {
  if (typeof value.workspaceIdHash === "string" && value.workspaceIdHash.trim().length > 0) {
    return value.workspaceIdHash;
  }
  if (typeof value.workspaceId === "string" && value.workspaceId.trim().length > 0) {
    return hashIdentifier(value.workspaceId);
  }
  if (typeof value.workspaceRoot === "string" && value.workspaceRoot.trim().length > 0) {
    return hashIdentifier(value.workspaceRoot);
  }
  return null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isQualityScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 5;
}

function isPercentage(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function normalizeTaskSuccessState(value: unknown): TaskSuccessState | undefined {
  if (value === true) {
    return "SUCCESS";
  }
  if (value === false) {
    return "FAILURE";
  }
  return isTaskSuccessState(value) ? value : undefined;
}

function isTaskSuccessMetricInput(value: unknown): value is TaskSuccessState {
  return normalizeTaskSuccessState(value) !== undefined;
}

function createQualifiedMetric<T>(
  value: T,
  quality: RunMetricQuality,
  source: string
): QualifiedMetric<T> {
  if (quality === "MANUAL") {
    return manualMetric(value, source);
  }
  if (quality === "IMPORTED") {
    return importedMetric(value, source);
  }
  if (quality === "DERIVED") {
    return derivedMetric(value as unknown as number, source) as unknown as QualifiedMetric<T>;
  }
  if (quality === "ESTIMATED") {
    return estimatedMetric(value as unknown as number, source) as unknown as QualifiedMetric<T>;
  }
  if (quality === "AUTHORITATIVE") {
    return authoritativeMetric(value, source);
  }
  return unavailableMetric(source);
}

function defaultQualityMethodology(source: RunMetricQuality): string | null {
  if (source === "MANUAL") {
    return "manual-benchmark-quality-v1";
  }
  if (source === "IMPORTED") {
    return "imported-benchmark-quality-v1";
  }
  return null;
}

function computeRetrievalMetrics(input: {
  readonly groundTruth: BenchmarkGroundTruth | undefined;
  readonly selectedFiles: readonly string[];
  readonly selectedSymbols: readonly string[];
}): {
  readonly filePrecision: QualifiedMetric<number>;
  readonly fileRecall: QualifiedMetric<number>;
  readonly symbolPrecision: QualifiedMetric<number>;
  readonly symbolRecall: QualifiedMetric<number>;
  readonly precision: QualifiedMetric<number>;
  readonly recall: QualifiedMetric<number>;
} {
  const fileMetrics = computeOverlapMetrics(
    input.groundTruth?.requiredFiles,
    input.selectedFiles,
    "file-retrieval"
  );
  const symbolMetrics = computeOverlapMetrics(
    input.groundTruth?.requiredSymbols,
    input.selectedSymbols,
    "symbol-retrieval"
  );
  const precision = combineOverlapMetrics(
    fileMetrics.precision,
    symbolMetrics.precision,
    "combined-retrieval-precision"
  );
  const recall = combineOverlapMetrics(
    fileMetrics.recall,
    symbolMetrics.recall,
    "combined-retrieval-recall"
  );

  return {
    filePrecision: fileMetrics.precision,
    fileRecall: fileMetrics.recall,
    symbolPrecision: symbolMetrics.precision,
    symbolRecall: symbolMetrics.recall,
    precision,
    recall
  };
}

function computeOverlapMetrics(
  required: readonly string[] | undefined,
  selected: readonly string[],
  label: string
): {
  readonly precision: QualifiedMetric<number>;
  readonly recall: QualifiedMetric<number>;
} {
  if (!required || required.length === 0) {
    return {
      precision: unavailableMetric(`No ${label} ground truth was available.`),
      recall: unavailableMetric(`No ${label} ground truth was available.`)
    };
  }

  const requiredSet = new Set(required);
  const matches = selected.filter((item) => requiredSet.has(item)).length;
  const precisionValue = selected.length === 0 ? null : (matches / selected.length) * 100;
  const recallValue = required.length === 0 ? null : (matches / required.length) * 100;

  return {
    precision:
      precisionValue === null
        ? unavailableMetric(`No selected items were available for ${label} precision.`)
        : derivedMetric(precisionValue, `${label}-precision`),
    recall:
      recallValue === null
        ? unavailableMetric(`No required items were available for ${label} recall.`)
        : derivedMetric(recallValue, `${label}-recall`)
  };
}

function combineOverlapMetrics(
  left: QualifiedMetric<number>,
  right: QualifiedMetric<number>,
  source: string
): QualifiedMetric<number> {
  const values = [left.value, right.value].filter((value): value is number => value !== null);
  if (values.length === 0) {
    return unavailableMetric(`No overlap evidence was available for ${source}.`);
  }
  return derivedMetric(average(values) ?? 0, source);
}

function deriveContextEfficiencyMetric(input: {
  readonly selectedFiles: readonly string[];
  readonly selectedSymbols: readonly string[];
  readonly retrieval: {
    readonly filePrecision: QualifiedMetric<number>;
    readonly symbolPrecision: QualifiedMetric<number>;
    readonly precision: QualifiedMetric<number>;
  };
}): QualifiedMetric<number> {
  if (input.retrieval.precision.value !== null) {
    return estimatedMetric(
      input.retrieval.precision.value,
      "ground-truth-overlap-context-efficiency"
    );
  }
  if (input.selectedFiles.length === 0 && input.selectedSymbols.length === 0) {
    return unavailableMetric("No selected context identifiers were available for context efficiency.");
  }
  return unavailableMetric("Ground truth was unavailable for context efficiency.");
}

function deriveRateMetric(
  numerator: number | null,
  denominator: number | null,
  source: string
): QualifiedMetric<number> {
  if (numerator === null || denominator === null || denominator <= 0) {
    return unavailableMetric(`Rate was unavailable for ${source}.`);
  }
  return derivedMetric((numerator / denominator) * 100, source);
}

function deriveDifferenceMetric(
  left: number | null,
  right: number | null,
  source: string
): QualifiedMetric<number> {
  if (left === null || right === null) {
    return unavailableMetric(`Difference was unavailable for ${source}.`);
  }
  return derivedMetric(left - right, source);
}

function derivePairedDifferenceMetric(
  left: number | null,
  right: number | null,
  source: string
): QualifiedMetric<number> {
  if (left === null || right === null) {
    return unavailableMetric(`Paired difference was unavailable for ${source}.`);
  }
  return derivedMetric(left - right, source);
}

function derivePairedPercentReductionMetric(
  baseline: number | null,
  optimized: number | null,
  source: string
): QualifiedMetric<number> {
  if (baseline === null || optimized === null || baseline <= 0) {
    return unavailableMetric(`Paired percent reduction was unavailable for ${source}.`);
  }
  return derivedMetric(((baseline - optimized) / baseline) * 100, source);
}

function deriveFirstAttemptSuccessMetric(input: {
  readonly taskSuccess: QualifiedMetric<TaskSuccessState>;
  readonly retryCount: QualifiedMetric<number>;
  readonly qualityScore: QualifiedMetric<number>;
}): QualifiedMetric<boolean> {
  if (
    input.taskSuccess.value === null ||
    input.retryCount.value === null ||
    input.qualityScore.value === null
  ) {
    return unavailableMetric("First-attempt success requires task success, retry count, and quality evidence.");
  }
  return {
    value: input.taskSuccess.value === "SUCCESS" && input.retryCount.value === 0,
    quality: "DERIVED",
    source: "first-attempt-success"
  };
}

function deriveExtraInteractionMetric(
  interactionCount: QualifiedMetric<number>,
  expectedInteractionCount: number
): QualifiedMetric<number> {
  if (interactionCount.value === null) {
    return unavailableMetric("Extra interaction count requires interaction-count evidence.");
  }
  return derivedMetric(
    Math.max(0, interactionCount.value - expectedInteractionCount),
    "extra-interaction-count"
  );
}

function deriveDeterministicCompletionMetric(
  deterministicExecution: QualifiedMetric<boolean>,
  taskSuccess: QualifiedMetric<TaskSuccessState>
): QualifiedMetric<boolean> {
  if (deterministicExecution.value === null || taskSuccess.value === null) {
    return unavailableMetric("Deterministic completion requires deterministic-execution and task-success evidence.");
  }
  return authoritativeMetric(
    deterministicExecution.value === true && taskSuccess.value === "SUCCESS",
    "deterministic-completion"
  );
}

function deriveLlmInvocationCountMetric(
  run: BenchmarkRun,
  taskSuccess: QualifiedMetric<TaskSuccessState>
): QualifiedMetric<number> {
  if (run.configuration === "TOKEN_OPTIMIZER" && run.metrics.llmRequired.value !== null) {
    return authoritativeMetric(run.metrics.llmRequired.value === true ? 1 : 0, "optimizer-llm-invocation-count");
  }
  if (taskSuccess.value === null) {
    return unavailableMetric("LLM invocation count evidence was unavailable.");
  }
  return unavailableMetric("LLM invocation count was not directly observable.");
}

function derivePairQualityGuardrailStatus(
  qualityComparable: QualifiedMetric<boolean>,
  qualityDelta: QualifiedMetric<number>,
  plainTaskSuccess: QualifiedMetric<TaskSuccessState>,
  optimizerTaskSuccess: QualifiedMetric<TaskSuccessState>,
  optimizerRetrievalRecall: QualifiedMetric<number>
): QualifiedMetric<QualityPreservationStatus> {
  if (
    qualityComparable.value !== true ||
    qualityDelta.value === null ||
    plainTaskSuccess.value === null ||
    optimizerTaskSuccess.value === null
  ) {
    return authoritativeMetric("INSUFFICIENT_DATA", "pair-quality-guardrail");
  }
  if (
    qualityDelta.value < -DEFAULT_BENCHMARK_QUALITY_GUARDRAILS.maximumAverageQualityDrop ||
    (plainTaskSuccess.value === "SUCCESS" && optimizerTaskSuccess.value !== "SUCCESS") ||
    (optimizerRetrievalRecall.value !== null &&
      optimizerRetrievalRecall.value <
        DEFAULT_BENCHMARK_QUALITY_GUARDRAILS.minimumRetrievalRecall)
  ) {
    return authoritativeMetric("QUALITY_DEGRADED", "pair-quality-guardrail");
  }
  return authoritativeMetric("QUALITY_PRESERVED", "pair-quality-guardrail");
}

function deriveProductivityComparisonStatus(input: {
  readonly qualityGuardrailStatus: QualifiedMetric<QualityPreservationStatus>;
  readonly interactionDelta: QualifiedMetric<number>;
  readonly retryDelta: QualifiedMetric<number>;
  readonly measuredTimeDeltaMs: QualifiedMetric<number>;
  readonly plainFirstAttemptSuccess: QualifiedMetric<boolean>;
  readonly optimizerFirstAttemptSuccess: QualifiedMetric<boolean>;
}): QualifiedMetric<ProductivityComparisonStatus> {
  if (input.qualityGuardrailStatus.value !== "QUALITY_PRESERVED") {
    return authoritativeMetric(
      input.qualityGuardrailStatus.value === "QUALITY_DEGRADED"
        ? "PRODUCTIVITY_DEGRADED"
        : "INSUFFICIENT_DATA",
      "pair-productivity-status"
    );
  }
  if (
    input.interactionDelta.value === null &&
    input.retryDelta.value === null &&
    input.measuredTimeDeltaMs.value === null &&
    input.plainFirstAttemptSuccess.value === null &&
    input.optimizerFirstAttemptSuccess.value === null
  ) {
    return authoritativeMetric("INSUFFICIENT_DATA", "pair-productivity-status");
  }

  let improvementSignals = 0;
  let degradationSignals = 0;
  if (input.interactionDelta.value !== null) {
    if (input.interactionDelta.value < 0) improvementSignals += 1;
    if (input.interactionDelta.value > 0) degradationSignals += 1;
  }
  if (input.retryDelta.value !== null) {
    if (input.retryDelta.value < 0) improvementSignals += 1;
    if (input.retryDelta.value > 0) degradationSignals += 1;
  }
  if (input.measuredTimeDeltaMs.value !== null) {
    if (input.measuredTimeDeltaMs.value > 0) improvementSignals += 1;
    if (input.measuredTimeDeltaMs.value < 0) degradationSignals += 1;
  }
  if (
    input.plainFirstAttemptSuccess.value !== null &&
    input.optimizerFirstAttemptSuccess.value !== null
  ) {
    if (!input.plainFirstAttemptSuccess.value && input.optimizerFirstAttemptSuccess.value) {
      improvementSignals += 1;
    }
    if (input.plainFirstAttemptSuccess.value && !input.optimizerFirstAttemptSuccess.value) {
      degradationSignals += 1;
    }
  }

  if (degradationSignals > improvementSignals) {
    return authoritativeMetric("PRODUCTIVITY_DEGRADED", "pair-productivity-status");
  }
  if (improvementSignals > degradationSignals) {
    return authoritativeMetric("PRODUCTIVITY_IMPROVED", "pair-productivity-status");
  }
  return authoritativeMetric("PRODUCTIVITY_NEUTRAL", "pair-productivity-status");
}

function determineQualityComparability(
  plain: BenchmarkRun,
  optimizer: BenchmarkRun
): QualifiedMetric<boolean> {
  if (
    plain.metrics.qualityScore.value === null ||
    optimizer.metrics.qualityScore.value === null
  ) {
    return unavailableMetric("Comparable quality scores were unavailable.");
  }

  if (
    plain.qualityMethodology &&
    optimizer.qualityMethodology &&
    plain.qualityMethodology !== optimizer.qualityMethodology
  ) {
    return authoritativeMetric(false, "quality-methodology-mismatch");
  }

  if (
    plain.metrics.qualityScore.quality !== optimizer.metrics.qualityScore.quality &&
    (plain.qualityMethodology === null || optimizer.qualityMethodology === null)
  ) {
    return authoritativeMetric(false, "quality-source-mismatch");
  }

  return authoritativeMetric(true, "quality-methodology-match");
}

function resolveBenchmarkQualityGuardrails(
  overrides: Partial<BenchmarkQualityGuardrails>
): BenchmarkQualityGuardrails {
  return {
    maximumAverageQualityDrop:
      overrides.maximumAverageQualityDrop ??
      DEFAULT_BENCHMARK_QUALITY_GUARDRAILS.maximumAverageQualityDrop,
    maximumTaskSuccessDropPercentagePoints:
      overrides.maximumTaskSuccessDropPercentagePoints ??
      DEFAULT_BENCHMARK_QUALITY_GUARDRAILS.maximumTaskSuccessDropPercentagePoints,
    minimumRetrievalRecall:
      overrides.minimumRetrievalRecall ??
      DEFAULT_BENCHMARK_QUALITY_GUARDRAILS.minimumRetrievalRecall,
    minimumQualityCoveragePercent:
      overrides.minimumQualityCoveragePercent ??
      DEFAULT_BENCHMARK_QUALITY_GUARDRAILS.minimumQualityCoveragePercent
  };
}

function evaluateQualityPreservationStatus(input: {
  readonly averageQualityDelta: number | null;
  readonly taskSuccessDeltaPercentagePoints: number | null;
  readonly retrievalRecallAverage: number | null;
  readonly qualityCoveragePercent: number | null;
  readonly guardrails: BenchmarkQualityGuardrails;
}): QualityPreservationStatus {
  if (
    input.averageQualityDelta === null ||
    input.taskSuccessDeltaPercentagePoints === null ||
    input.retrievalRecallAverage === null ||
    input.qualityCoveragePercent === null ||
    input.qualityCoveragePercent < input.guardrails.minimumQualityCoveragePercent
  ) {
    return "INSUFFICIENT_DATA";
  }

  if (
    input.averageQualityDelta < -input.guardrails.maximumAverageQualityDrop ||
    input.taskSuccessDeltaPercentagePoints <
      -input.guardrails.maximumTaskSuccessDropPercentagePoints ||
    input.retrievalRecallAverage < input.guardrails.minimumRetrievalRecall
  ) {
    return "QUALITY_DEGRADED";
  }

  return "QUALITY_PRESERVED";
}

function summarizeProductivityStatus(
  aggregation: BenchmarkAggregation
): ProductivityComparisonStatus {
  if (
    aggregation.productivityMetricsCoveragePercent === null ||
    aggregation.productivityMetricsCoveragePercent <= 0
  ) {
    return "INSUFFICIENT_DATA";
  }
  if (aggregation.qualityDegradedPairCount > 0) {
    return "PRODUCTIVITY_DEGRADED";
  }
  if (aggregation.productivityImprovedPairCount > aggregation.productivityDegradedPairCount) {
    return "PRODUCTIVITY_IMPROVED";
  }
  if (aggregation.productivityDegradedPairCount > aggregation.productivityImprovedPairCount) {
    return "PRODUCTIVITY_DEGRADED";
  }
  return "PRODUCTIVITY_NEUTRAL";
}

function sumAvoidedFromOptimizerDelta(values: readonly (number | null)[]): number | null {
  const filtered = values.filter((value): value is number => typeof value === "number");
  if (filtered.length === 0) {
    return null;
  }
  return filtered.reduce((sum, value) => sum + Math.max(0, -value), 0);
}

function hashIdentifier(value: string): string {
  return createHash("sha256")
    .update(value.replace(/\\/g, "/").toLowerCase())
    .digest("hex")
    .slice(0, 16);
}

function hashPrompt(value: string): string {
  return createHash("sha256")
    .update(value.trim())
    .digest("hex")
    .slice(0, 16);
}

function safeNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function formatPercentValue(value: number | null): string {
  return value === null ? "Unavailable" : `${value.toFixed(1)}%`;
}

function formatQualifiedPercent(metric: QualifiedMetric<number>): string {
  return metric.value === null
    ? "Unavailable"
    : `${metric.value.toFixed(1)}% (${metric.quality})`;
}

function formatQualifiedNumber(metric: QualifiedMetric<number>): string {
  return metric.value === null
    ? "Unavailable"
    : `${formatInteger(metric.value)} (${metric.quality})`;
}

function formatQualifiedDelta(metric: QualifiedMetric<number>): string {
  return metric.value === null
    ? "Unavailable"
    : `${metric.value >= 0 ? "+" : ""}${metric.value.toFixed(2)} (${metric.quality})`;
}

function formatAnalyticsStatus(status: AnalyticsStatus): string {
  switch (status.reason) {
    case "READY":
      return "READY";
    case "ANALYTICS_DISABLED":
      return "DISABLED";
    case "LOCAL_METRICS_DISABLED":
      return "LOCAL METRICS DISABLED";
    case "LOCAL_STORAGE_DISABLED":
      return "LOCAL STORAGE DISABLED";
  }
}

function formatMilliseconds(value: number | null): string {
  return value === null ? "Unavailable" : `${Math.round(value)} ms`;
}

function formatSignedMilliseconds(value: number | null): string {
  return value === null ? "Unavailable" : `${value >= 0 ? "+" : ""}${Math.round(value)} ms`;
}

function formatDecimal(value: number | null): string {
  return value === null ? "Unavailable" : value.toFixed(2);
}

function formatInteger(value: number): string {
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

function formatSignedPercentPoints(value: number | null): string {
  return value === null ? "Unavailable" : `${value >= 0 ? "+" : ""}${value.toFixed(1)} pp`;
}

function isRelativeIdentifier(value: string): boolean {
  if (value.trim().length === 0 || value.includes("\n")) {
    return false;
  }
  if (value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value)) {
    return false;
  }
  return true;
}
