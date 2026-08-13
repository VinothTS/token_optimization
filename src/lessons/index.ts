import type { TokenOptimizerConfig } from "../config";
import type { AnalyticsService, OptimizationEvent } from "../analytics";

export type UsagePattern =
  | "REPOSITORY_SEARCH"
  | "SYMBOL_LOOKUP"
  | "LOG_FILTERING"
  | "GIT_INSPECTION"
  | "TEST_OUTPUT_REDUCTION"
  | "CONTEXT_COMPRESSION"
  | "MCP_COMBINATION"
  | "MODEL_OVERQUALIFICATION"
  | "TASK_RESET"
  | "INSTRUCTION_CLEANUP";

export type LessonRecommendationType =
  | "CREATE_SCRIPT"
  | "REUSE_SCRIPT"
  | "COMBINE_SCRIPTS"
  | "CREATE_WORKFLOW"
  | "CREATE_SKILL"
  | "CREATE_PATH_INSTRUCTION"
  | "REDUCE_MODEL_TIER"
  | "REDUCE_CONTEXT"
  | "REDUCE_MCP_SET";

export interface LessonRecommendation {
  readonly type: LessonRecommendationType;
  readonly reason: string;
  readonly frequency: number;
  readonly estimatedSaving: number;
  readonly confidence: number;
  readonly suggestedAction: string;
}

export interface LessonsLearnedReport {
  readonly patternsAnalyzed: readonly UsagePattern[];
  readonly recommendations: readonly LessonRecommendation[];
}

export interface LessonsLearnedEngine {
  analyze(): Promise<LessonsLearnedReport>;
}

export class DeterministicLessonsLearnedEngine
  implements LessonsLearnedEngine {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly config: TokenOptimizerConfig["lessonsLearned"]
  ) {}

  async analyze(): Promise<LessonsLearnedReport> {
    if (!this.config.enabled) {
      return {
        patternsAnalyzed: [],
        recommendations: []
      };
    }

    const events = await this.analyticsService.listEvents();
    const aggregates = aggregatePatterns(events);

    const recommendations = Object.entries(aggregates)
      .filter(([, aggregate]) => aggregate.frequency >= this.config.minimumPatternFrequency)
      .map(([pattern, aggregate]) =>
        createRecommendation(
          pattern as UsagePattern,
          aggregate.frequency,
          aggregate.estimatedSaving,
          aggregate.confidence
        )
      )
      .filter(
        (recommendation) =>
          recommendation.confidence >= this.config.confidenceThreshold
      )
      .sort((left, right) => {
        if (right.frequency !== left.frequency) {
          return right.frequency - left.frequency;
        }
        return right.estimatedSaving - left.estimatedSaving;
      })
      .slice(0, this.config.maximumRecommendations);

    return {
      patternsAnalyzed: Object.keys(aggregates) as UsagePattern[],
      recommendations
    };
  }
}

export function createLessonsLearnedEngine(
  analyticsService: AnalyticsService,
  config: TokenOptimizerConfig
): LessonsLearnedEngine {
  return new DeterministicLessonsLearnedEngine(
    analyticsService,
    config.lessonsLearned
  );
}

function aggregatePatterns(
  events: readonly OptimizationEvent[]
): Record<
  UsagePattern,
  { readonly frequency: number; readonly estimatedSaving: number; readonly confidence: number }
> {
  const buckets: Record<
    UsagePattern,
    { frequency: number; estimatedSaving: number; confidence: number }
  > = {
    REPOSITORY_SEARCH: { frequency: 0, estimatedSaving: 0, confidence: 0.75 },
    SYMBOL_LOOKUP: { frequency: 0, estimatedSaving: 0, confidence: 0.75 },
    LOG_FILTERING: { frequency: 0, estimatedSaving: 0, confidence: 0.8 },
    GIT_INSPECTION: { frequency: 0, estimatedSaving: 0, confidence: 0.78 },
    TEST_OUTPUT_REDUCTION: { frequency: 0, estimatedSaving: 0, confidence: 0.78 },
    CONTEXT_COMPRESSION: { frequency: 0, estimatedSaving: 0, confidence: 0.8 },
    MCP_COMBINATION: { frequency: 0, estimatedSaving: 0, confidence: 0.74 },
    MODEL_OVERQUALIFICATION: { frequency: 0, estimatedSaving: 0, confidence: 0.82 },
    TASK_RESET: { frequency: 0, estimatedSaving: 0, confidence: 0.7 },
    INSTRUCTION_CLEANUP: { frequency: 0, estimatedSaving: 0, confidence: 0.74 }
  };

  for (const event of events) {
    for (const script of event.scriptsUsed) {
      if (script === "repository_search") {
        increment(buckets.REPOSITORY_SEARCH, event);
      }
      if (script === "symbol_reference_lookup") {
        increment(buckets.SYMBOL_LOOKUP, event);
      }
      if (script === "log_filter") {
        increment(buckets.LOG_FILTERING, event);
      }
      if (script === "git_status" || script === "git_diff") {
        increment(buckets.GIT_INSPECTION, event);
      }
    }

    for (const provider of event.providersUsed) {
      if (provider === "rtk" || provider === "caveman" || provider === "token-saver") {
        increment(buckets.TEST_OUTPUT_REDUCTION, event);
      }
      if (provider === "headroom") {
        increment(buckets.CONTEXT_COMPRESSION, event);
      }
    }

    if (event.MCPsRecommended.length > 1) {
      increment(buckets.MCP_COMBINATION, event);
    }

    if (
      event.recommendedModelTier === "ADVANCED" &&
      (event.taskType === "DOCUMENTATION" ||
        event.taskType === "FORMATTING" ||
        event.complexity === "SIMPLE")
    ) {
      increment(buckets.MODEL_OVERQUALIFICATION, event);
    }

    if (event.taskBoundaryDetected) {
      increment(buckets.TASK_RESET, event);
    }

    if (event.providersUsed.includes("instruction-cleaner")) {
      increment(buckets.INSTRUCTION_CLEANUP, event);
    }
  }

  return buckets;
}

function increment(
  bucket: { frequency: number; estimatedSaving: number; confidence: number },
  event: OptimizationEvent
): void {
  bucket.frequency += 1;
  bucket.estimatedSaving += event.estimatedTokensAvoided.value;
}

function createRecommendation(
  pattern: UsagePattern,
  frequency: number,
  estimatedSaving: number,
  baseConfidence: number
): LessonRecommendation {
  switch (pattern) {
    case "REPOSITORY_SEARCH":
      return {
        type: "CREATE_SCRIPT",
        reason: "Repository search is repeated often enough to justify a reusable deterministic workflow.",
        frequency,
        estimatedSaving,
        confidence: baseConfidence,
        suggestedAction: "Create or reuse a repository-search script or command palette workflow."
      };
    case "LOG_FILTERING":
      return {
        type: "CREATE_WORKFLOW",
        reason: "Repeated log filtering suggests a reusable deterministic reduction workflow.",
        frequency,
        estimatedSaving,
        confidence: baseConfidence,
        suggestedAction: "Create a reusable log filtering workflow with stable filters."
      };
    case "MODEL_OVERQUALIFICATION":
      return {
        type: "REDUCE_MODEL_TIER",
        reason: "Repeated advanced-model recommendations on simpler work suggest a lower tier may be sufficient.",
        frequency,
        estimatedSaving,
        confidence: baseConfidence,
        suggestedAction: "Adjust routing policy to prefer a lower model tier for these tasks."
      };
    case "MCP_COMBINATION":
      return {
        type: "REDUCE_MCP_SET",
        reason: "Repeated multi-MCP recommendations suggest the set may be broader than necessary.",
        frequency,
        estimatedSaving,
        confidence: baseConfidence,
        suggestedAction: "Reduce recommended MCP sets to the minimum sufficient capability."
      };
    case "TEST_OUTPUT_REDUCTION":
      return {
        type: "COMBINE_SCRIPTS",
        reason: "Repeated test-output reduction suggests a shared reduction workflow would help.",
        frequency,
        estimatedSaving,
        confidence: baseConfidence,
        suggestedAction: "Combine deterministic test failure extraction with output reduction."
      };
    default:
      return {
        type: "REUSE_SCRIPT",
        reason: "Repeated metadata patterns suggest reusable deterministic automation.",
        frequency,
        estimatedSaving,
        confidence: baseConfidence,
        suggestedAction: "Review this repeated pattern for a reusable script, workflow, or scoped instruction."
      };
  }
}
