export type TaskSuccessState = "SUCCESS" | "PARTIAL" | "FAILURE" | "UNAVAILABLE";

export type QualityDimensionOutcome = "PASS" | "PARTIAL" | "FAIL" | "UNAVAILABLE";

export type QualityDimensionName =
  | "correctness"
  | "completeness"
  | "relevance"
  | "unnecessaryInformation"
  | "rootCauseCorrect"
  | "failingComponentIdentified"
  | "fixCorrect"
  | "requiredFilesIdentified"
  | "expectedReferencesFound"
  | "falsePositiveCount"
  | "missedReferenceCount"
  | "responsibilitiesCovered"
  | "interfacesCovered"
  | "dependenciesCovered"
  | "errorHandlingCovered"
  | "majorComponentsIdentified"
  | "relationshipsCorrect"
  | "entryPointsIdentified"
  | "importantDependenciesIdentified"
  | "behaviorPreserved"
  | "duplicatedLogicIdentified"
  | "proposedChangeValid"
  | "testsConsidered"
  | "failingTestsIdentified"
  | "failureReasonCorrect"
  | "relevantStackTraceUsed"
  | "llmInvocationAvoided";

export interface BenchmarkGroundTruth {
  readonly requiredFiles?: readonly string[];
  readonly requiredSymbols?: readonly string[];
  readonly expectedRootCauseId?: string;
  readonly expectedCapability?: string;
  readonly expectedTaskType?: string;
  readonly expectedDeterministicPath?: boolean;
  readonly expectedFailingTests?: readonly string[];
}

export interface BenchmarkQualityGuardrails {
  readonly maximumAverageQualityDrop: number;
  readonly maximumTaskSuccessDropPercentagePoints: number;
  readonly minimumRetrievalRecall: number;
  readonly minimumQualityCoveragePercent: number;
}

export type QualityPreservationStatus =
  | "QUALITY_PRESERVED"
  | "QUALITY_DEGRADED"
  | "INSUFFICIENT_DATA";

export const QUALITY_DIMENSIONS: readonly QualityDimensionName[] = [
  "correctness",
  "completeness",
  "relevance",
  "unnecessaryInformation",
  "rootCauseCorrect",
  "failingComponentIdentified",
  "fixCorrect",
  "requiredFilesIdentified",
  "expectedReferencesFound",
  "falsePositiveCount",
  "missedReferenceCount",
  "responsibilitiesCovered",
  "interfacesCovered",
  "dependenciesCovered",
  "errorHandlingCovered",
  "majorComponentsIdentified",
  "relationshipsCorrect",
  "entryPointsIdentified",
  "importantDependenciesIdentified",
  "behaviorPreserved",
  "duplicatedLogicIdentified",
  "proposedChangeValid",
  "testsConsidered",
  "failingTestsIdentified",
  "failureReasonCorrect",
  "relevantStackTraceUsed",
  "llmInvocationAvoided"
] as const;

export const QUALITY_DIMENSION_SET = new Set<string>(QUALITY_DIMENSIONS);

export const DEFAULT_BENCHMARK_QUALITY_GUARDRAILS: BenchmarkQualityGuardrails = {
  maximumAverageQualityDrop: 0.2,
  maximumTaskSuccessDropPercentagePoints: 5,
  minimumRetrievalRecall: 85,
  minimumQualityCoveragePercent: 50
};

export function isQualityDimensionName(value: unknown): value is QualityDimensionName {
  return typeof value === "string" && QUALITY_DIMENSION_SET.has(value);
}

export function isQualityDimensionOutcome(value: unknown): value is QualityDimensionOutcome {
  return value === "PASS" ||
    value === "PARTIAL" ||
    value === "FAIL" ||
    value === "UNAVAILABLE";
}

export function isTaskSuccessState(value: unknown): value is TaskSuccessState {
  return value === "SUCCESS" ||
    value === "PARTIAL" ||
    value === "FAILURE" ||
    value === "UNAVAILABLE";
}

export function validateGroundTruth(
  value: BenchmarkGroundTruth | undefined
): { readonly ok: true } | { readonly ok: false; readonly error: string } {
  if (!value) {
    return { ok: true };
  }

  if (value.requiredFiles && !isIdentifierList(value.requiredFiles)) {
    return { ok: false, error: "requiredFiles must contain relative identifiers only." };
  }
  if (value.requiredSymbols && !isIdentifierList(value.requiredSymbols)) {
    return { ok: false, error: "requiredSymbols must contain identifier strings only." };
  }
  if (value.expectedFailingTests && !isIdentifierList(value.expectedFailingTests)) {
    return { ok: false, error: "expectedFailingTests must contain identifier strings only." };
  }

  return { ok: true };
}

export function deriveQualityScoreFromOutcomes(input: {
  readonly applicableDimensions: readonly QualityDimensionName[];
  readonly outcomes: Readonly<Record<string, QualityDimensionOutcome>>;
}): {
  readonly score: number | null;
  readonly evidenceCount: number;
  readonly requiredEvidenceCount: number;
} {
  const provided = input.applicableDimensions
    .map((name) => input.outcomes[name])
    .filter((value): value is QualityDimensionOutcome =>
      value === "PASS" || value === "PARTIAL" || value === "FAIL"
    );

  const requiredEvidenceCount = minimumQualityEvidenceCount(
    input.applicableDimensions.length
  );

  if (provided.length < requiredEvidenceCount) {
    return {
      score: null,
      evidenceCount: provided.length,
      requiredEvidenceCount
    };
  }

  const total = provided.reduce((sum, result) => sum + qualityOutcomeScore(result), 0);
  return {
    score: total / provided.length,
    evidenceCount: provided.length,
    requiredEvidenceCount
  };
}

export function minimumQualityEvidenceCount(applicableDimensionCount: number): number {
  if (applicableDimensionCount <= 0) {
    return 1;
  }
  if (applicableDimensionCount <= 2) {
    return 1;
  }
  return Math.ceil(applicableDimensionCount / 2);
}

export function qualityOutcomeScore(value: QualityDimensionOutcome): number {
  if (value === "PASS") {
    return 5;
  }
  if (value === "PARTIAL") {
    return 3;
  }
  if (value === "FAIL") {
    return 0;
  }
  return 0;
}

export function taskSuccessRate(states: readonly TaskSuccessState[]): number | null {
  const comparable = states.filter((state) => state !== "UNAVAILABLE");
  if (comparable.length === 0) {
    return null;
  }

  const successful = comparable.filter((state) => state === "SUCCESS").length;
  return (successful / comparable.length) * 100;
}

function isIdentifierList(values: readonly string[]): boolean {
  return values.every((value) => isRelativeIdentifier(value));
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
