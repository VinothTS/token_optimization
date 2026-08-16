import { createHash } from "node:crypto";

import type { TaskType } from "../classifier";
import type { BenchmarkGroundTruth, QualityDimensionName } from "./quality";
import { validateGroundTruth } from "./quality";
export type {
  BenchmarkGroundTruth,
  BenchmarkQualityGuardrails,
  QualityDimensionName,
  QualityDimensionOutcome,
  QualityPreservationStatus,
  TaskSuccessState
} from "./quality";
export {
  DEFAULT_BENCHMARK_QUALITY_GUARDRAILS,
  deriveQualityScoreFromOutcomes,
  isQualityDimensionName,
  isQualityDimensionOutcome,
  isTaskSuccessState,
  minimumQualityEvidenceCount,
  taskSuccessRate,
  validateGroundTruth
} from "./quality";

export type BenchmarkQualityEvaluationType =
  | "MANUAL_REVIEW"
  | "TASK_SUCCESS_PLACEHOLDER";

export interface BenchmarkTestCaseDefinition {
  readonly testCaseId: string;
  readonly category: string;
  readonly description: string;
  readonly prompt: string;
  readonly promptHash: string;
  readonly expectedTaskType: TaskType;
  readonly supportsDeterministicPath: boolean;
  readonly requiresRepositoryContext: boolean;
  readonly expectedInteractionCount: number;
  readonly qualityEvaluationType: BenchmarkQualityEvaluationType;
  readonly qualityDimensions: readonly QualityDimensionName[];
  readonly groundTruth?: BenchmarkGroundTruth;
}

const definitions: Omit<BenchmarkTestCaseDefinition, "promptHash">[] = [
  {
    testCaseId: "TC01",
    category: "Architecture understanding",
    description: "Explain the repository architecture and major component interactions.",
    prompt: "Explain the overall architecture of this repository. Identify the major components and how they interact.",
    expectedTaskType: "ARCHITECTURE",
    supportsDeterministicPath: false,
    requiresRepositoryContext: true,
    expectedInteractionCount: 1,
    qualityEvaluationType: "MANUAL_REVIEW",
    qualityDimensions: [
      "majorComponentsIdentified",
      "relationshipsCorrect",
      "entryPointsIdentified",
      "importantDependenciesIdentified"
    ],
    groundTruth: {
      requiredFiles: ["src/extension.ts", "src/pipeline/index.ts", "src/analytics/index.ts"],
      requiredSymbols: ["activate", "DeterministicOptimizationPipeline", "createAnalyticsService"],
      expectedTaskType: "ARCHITECTURE"
    }
  },
  {
    testCaseId: "TC02",
    category: "Repository search",
    description: "Find context-optimization files and explain how they work together.",
    prompt: "Find all files related to context optimization and explain how they work together.",
    expectedTaskType: "CODE_SEARCH",
    supportsDeterministicPath: true,
    requiresRepositoryContext: true,
    expectedInteractionCount: 1,
    qualityEvaluationType: "MANUAL_REVIEW",
    qualityDimensions: [
      "expectedReferencesFound",
      "relevance",
      "missedReferenceCount",
      "falsePositiveCount"
    ],
    groundTruth: {
      requiredFiles: ["src/context/index.ts", "src/pipeline/index.ts", "src/integrations/index.ts"],
      requiredSymbols: ["createDeterministicContextOptimizer", "ProviderAwareContextOptimizer"],
      expectedTaskType: "CODE_SEARCH",
      expectedDeterministicPath: true
    }
  },
  {
    testCaseId: "TC03",
    category: "Function explanation",
    description: "Explain the createRunMetric function and its dependencies.",
    prompt: "Explain how createRunMetric in src/analytics/index.ts works, including inputs, outputs, dependencies, and error handling.",
    expectedTaskType: "DOCUMENTATION",
    supportsDeterministicPath: false,
    requiresRepositoryContext: true,
    expectedInteractionCount: 1,
    qualityEvaluationType: "MANUAL_REVIEW",
    qualityDimensions: [
      "responsibilitiesCovered",
      "interfacesCovered",
      "dependenciesCovered",
      "errorHandlingCovered"
    ],
    groundTruth: {
      requiredFiles: ["src/analytics/index.ts"],
      requiredSymbols: ["createRunMetric"],
      expectedTaskType: "DOCUMENTATION"
    }
  },
  {
    testCaseId: "TC04",
    category: "Debugging",
    description: "Analyze a deterministic path-traversal failure scenario.",
    prompt: "Analyze the path traversal rejected scenario in tests/context.test.ts, identify the likely root cause if it failed, and explain the fix.",
    expectedTaskType: "DEBUGGING",
    supportsDeterministicPath: false,
    requiresRepositoryContext: true,
    expectedInteractionCount: 1,
    qualityEvaluationType: "TASK_SUCCESS_PLACEHOLDER",
    qualityDimensions: [
      "rootCauseCorrect",
      "failingComponentIdentified",
      "fixCorrect",
      "requiredFilesIdentified"
    ],
    groundTruth: {
      requiredFiles: ["tests/context.test.ts", "src/context/index.ts"],
      expectedRootCauseId: "path-traversal-guard",
      expectedTaskType: "DEBUGGING"
    }
  },
  {
    testCaseId: "TC05",
    category: "Large terminal output",
    description: "Summarize failed tests and root cause from large terminal output.",
    prompt: "Given a large test-output transcript, identify failed tests, errors, and the most likely root cause.",
    expectedTaskType: "TERMINAL",
    supportsDeterministicPath: false,
    requiresRepositoryContext: false,
    expectedInteractionCount: 1,
    qualityEvaluationType: "TASK_SUCCESS_PLACEHOLDER",
    qualityDimensions: [
      "failingTestsIdentified",
      "failureReasonCorrect",
      "relevantStackTraceUsed"
    ],
    groundTruth: {
      expectedFailingTests: ["benchmark.test.ts", "pipeline.test.ts"],
      expectedRootCauseId: "terminal-failure-summary",
      expectedTaskType: "TERMINAL"
    }
  },
  {
    testCaseId: "TC06",
    category: "Log analysis",
    description: "Analyze a noisy log fixture.",
    prompt: "Analyze a noisy application log and summarize the important errors, repeated noise, and likely cause.",
    expectedTaskType: "DATA_ANALYSIS",
    supportsDeterministicPath: false,
    requiresRepositoryContext: false,
    expectedInteractionCount: 1,
    qualityEvaluationType: "TASK_SUCCESS_PLACEHOLDER",
    qualityDimensions: [
      "correctness",
      "relevance",
      "failureReasonCorrect",
      "unnecessaryInformation"
    ],
    groundTruth: {
      expectedRootCauseId: "noisy-log-root-cause",
      expectedTaskType: "DATA_ANALYSIS"
    }
  },
  {
    testCaseId: "TC07",
    category: "Refactoring",
    description: "Review a stable module for refactoring opportunities.",
    prompt: "Review src/pipeline/index.ts and propose a safe refactoring plan for readability and maintainability without changing behavior.",
    expectedTaskType: "REFACTORING",
    supportsDeterministicPath: false,
    requiresRepositoryContext: true,
    expectedInteractionCount: 1,
    qualityEvaluationType: "MANUAL_REVIEW",
    qualityDimensions: [
      "behaviorPreserved",
      "duplicatedLogicIdentified",
      "proposedChangeValid",
      "testsConsidered"
    ],
    groundTruth: {
      requiredFiles: ["src/pipeline/index.ts", "tests/pipeline.test.ts"],
      expectedTaskType: "REFACTORING"
    }
  },
  {
    testCaseId: "TC08",
    category: "Technical documentation",
    description: "Document a stable module.",
    prompt: "Document src/analytics/index.ts for a new teammate, focusing on the main contracts, storage model, and privacy boundaries.",
    expectedTaskType: "DOCUMENTATION",
    supportsDeterministicPath: false,
    requiresRepositoryContext: true,
    expectedInteractionCount: 1,
    qualityEvaluationType: "MANUAL_REVIEW",
    qualityDimensions: [
      "responsibilitiesCovered",
      "interfacesCovered",
      "dependenciesCovered",
      "errorHandlingCovered"
    ],
    groundTruth: {
      requiredFiles: ["src/analytics/index.ts"],
      requiredSymbols: ["DeterministicAnalyticsService", "FileAnalyticsStore", "createAnalyticsService"],
      expectedTaskType: "DOCUMENTATION"
    }
  },
  {
    testCaseId: "TC09",
    category: "Deterministic repository search",
    description: "Find all references to a stable symbol for LLM-avoidance benchmarking.",
    prompt: "Find all references to createRunMetric in this repository.",
    expectedTaskType: "CODE_SEARCH",
    supportsDeterministicPath: true,
    requiresRepositoryContext: true,
    expectedInteractionCount: 1,
    qualityEvaluationType: "TASK_SUCCESS_PLACEHOLDER",
    qualityDimensions: [
      "expectedReferencesFound",
      "missedReferenceCount",
      "falsePositiveCount",
      "llmInvocationAvoided"
    ],
    groundTruth: {
      requiredFiles: ["src/analytics/index.ts", "src/pipeline/index.ts", "tests/analytics.test.ts", "tests/benchmark.test.ts"],
      requiredSymbols: ["createRunMetric"],
      expectedCapability: "REPOSITORY_SEARCH",
      expectedTaskType: "CODE_SEARCH",
      expectedDeterministicPath: true
    }
  },
  {
    testCaseId: "TC10",
    category: "Multi-turn task",
    description: "Three-turn technical investigation across analytics and pipeline modules.",
    prompt: "Turn 1: inspect src/analytics/index.ts and src/pipeline/index.ts. Turn 2: explain how run metrics are recorded. Turn 3: identify what data is estimated, authoritative, derived, or unavailable.",
    expectedTaskType: "RESEARCH",
    supportsDeterministicPath: false,
    requiresRepositoryContext: true,
    expectedInteractionCount: 3,
    qualityEvaluationType: "MANUAL_REVIEW",
    qualityDimensions: [
      "correctness",
      "completeness",
      "relevance",
      "requiredFilesIdentified"
    ],
    groundTruth: {
      requiredFiles: ["src/analytics/index.ts", "src/pipeline/index.ts"],
      requiredSymbols: ["createRunMetric", "finalizeResult"],
      expectedTaskType: "RESEARCH"
    }
  }
];

export const BENCHMARK_TEST_CASES: readonly BenchmarkTestCaseDefinition[] = definitions.map(
  (definition) => {
    const groundTruthValidation = validateGroundTruth(definition.groundTruth);
    if (!groundTruthValidation.ok) {
      throw new Error(
        `Invalid ground truth for ${definition.testCaseId}: ${groundTruthValidation.error}`
      );
    }

    return {
      ...definition,
      promptHash: hashPrompt(definition.prompt)
    };
  }
);

export function getBenchmarkTestCaseDefinition(
  testCaseId: string
): BenchmarkTestCaseDefinition | undefined {
  return BENCHMARK_TEST_CASES.find((definition) => definition.testCaseId === testCaseId);
}

function hashPrompt(value: string): string {
  return createHash("sha256")
    .update(value.trim())
    .digest("hex")
    .slice(0, 16);
}
