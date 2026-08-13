import type { ClassifiedTask, TaskComplexity, TaskType } from "../classifier";

import type {
  DecisionEngine,
  DeterministicCapability,
  ModelTier,
  OptimizationAction,
  RecommendedScript,
  RequiredContext,
  TaskDecision
} from ".";

interface DeterministicRule {
  readonly capability: DeterministicCapability;
  readonly script: RecommendedScript;
  readonly explanation: string;
  readonly confidence: number;
  readonly requiredContext: RequiredContext;
  readonly actions: readonly OptimizationAction[];
  readonly taskTypes?: readonly TaskType[];
  readonly signalPatterns?: readonly RegExp[];
}

const DETERMINISTIC_RULES: readonly DeterministicRule[] = [
  {
    capability: "REPOSITORY_SEARCH",
    script: "repository_search",
    explanation: "Repository text search can answer this request without a model.",
    confidence: 0.95,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["CODE_SEARCH"],
    signalPatterns: [/\breference(s)?\b/, /\bfind\b/, /\busage(s)?\b/]
  },
  {
    capability: "SYMBOL_REFERENCE_LOOKUP",
    script: "symbol_reference_lookup",
    explanation: "Symbol lookup is cheaper and more reliable than an LLM for this query.",
    confidence: 0.93,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["CODE_SEARCH"],
    signalPatterns: [/\bsymbol\b/, /\breference(s)?\b/]
  },
  {
    capability: "JSON_VALIDATION",
    script: "json_validate",
    explanation: "JSON validation should be handled deterministically.",
    confidence: 0.97,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["FORMATTING"],
    signalPatterns: [/\bvalidate\b/, /\bjson\b/]
  },
  {
    capability: "JSON_PARSING",
    script: "json_parse",
    explanation: "JSON parsing is a deterministic preprocessing step.",
    confidence: 0.95,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["DATA_ANALYSIS", "FORMATTING"],
    signalPatterns: [/\bparse\b/, /\bjson\b/]
  },
  {
    capability: "JSON_EXTRACTION",
    script: "json_extract",
    explanation: "Extracting JSON fields can be done with deterministic parsing.",
    confidence: 0.94,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["DATA_ANALYSIS", "FORMATTING"],
    signalPatterns: [/\bextract\b/, /\bjson\b/]
  },
  {
    capability: "YAML_VALIDATION",
    script: "yaml_validate",
    explanation: "YAML validation does not require a model.",
    confidence: 0.96,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    signalPatterns: [/\byaml\b/, /\bvalidate\b/]
  },
  {
    capability: "GIT_STATUS",
    script: "git_status",
    explanation: "Git status is directly available from a deterministic command.",
    confidence: 0.98,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["TERMINAL"],
    signalPatterns: [/\bgit status\b/]
  },
  {
    capability: "GIT_DIFF",
    script: "git_diff",
    explanation: "Git diff should be fetched deterministically.",
    confidence: 0.97,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["TERMINAL"],
    signalPatterns: [/\bgit diff\b/]
  },
  {
    capability: "FILE_LISTING",
    script: "file_listing",
    explanation: "File listing is a deterministic filesystem task.",
    confidence: 0.95,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["FILE_OPERATION"],
    signalPatterns: [/\blist files\b/, /\bls\b/, /\bshow files\b/]
  },
  {
    capability: "FILE_SEARCH",
    script: "file_search",
    explanation: "Searching filenames is cheaper than model reasoning.",
    confidence: 0.95,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["FILE_OPERATION"],
    signalPatterns: [/\bfind file\b/, /\bsearch file\b/, /\bfilename\b/]
  },
  {
    capability: "LINE_COUNTING",
    script: "line_count",
    explanation: "Line counting is deterministic and should avoid an LLM.",
    confidence: 0.97,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    signalPatterns: [/\bline count\b/, /\bcount lines\b/, /\bwc -l\b/]
  },
  {
    capability: "DUPLICATE_DETECTION",
    script: "duplicate_detection",
    explanation: "Duplicate detection can start with deterministic analysis.",
    confidence: 0.92,
    requiredContext: "TARGETED_FILES",
    actions: [
      "USE_DETERMINISTIC_CAPABILITY",
      "TARGETED_CONTEXT_EXTRACTION",
      "LIMIT_CONTEXT_TO_LIKELY_FILES"
    ],
    taskTypes: ["DATA_ANALYSIS"],
    signalPatterns: [/\bduplicate(s)?\b/, /\bdedup\b/]
  },
  {
    capability: "FILE_STATISTICS",
    script: "file_statistics",
    explanation: "File statistics can be computed locally.",
    confidence: 0.94,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    signalPatterns: [/\bfile stat(s|istics)?\b/, /\bsize of files\b/]
  },
  {
    capability: "LOG_FILTERING",
    script: "log_filter",
    explanation: "Filter logs first to reduce noise before any model reasoning.",
    confidence: 0.91,
    requiredContext: "LOG_SNIPPET",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "TERMINAL_OUTPUT_REDUCTION"],
    taskTypes: ["DEBUGGING", "TERMINAL", "DATA_ANALYSIS"],
    signalPatterns: [/\blog(s)?\b/, /\bfilter\b/, /\bgrep\b/]
  },
  {
    capability: "SQL_FORMATTING",
    script: "sql_format",
    explanation: "SQL formatting is deterministic.",
    confidence: 0.96,
    requiredContext: "NONE",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "AVOID_LLM"],
    taskTypes: ["FORMATTING"],
    signalPatterns: [/\bsql\b/]
  },
  {
    capability: "KNOWN_TEST_EXECUTION",
    script: "known_test_execution",
    explanation: "Known test execution is deterministic and should run before model use.",
    confidence: 0.94,
    requiredContext: "TARGETED_FILES",
    actions: ["USE_DETERMINISTIC_CAPABILITY", "LIMIT_CONTEXT_TO_LIKELY_FILES"],
    taskTypes: ["TESTING"],
    signalPatterns: [/\brun tests?\b/, /\bunit tests?\b/, /\bintegration tests?\b/]
  }
];

export class DeterministicFirstDecisionEngine implements DecisionEngine {
  decide(task: ClassifiedTask): TaskDecision {
    const primaryRule = findBestDeterministicRule(task);
    const modelTier = chooseModelTier(task);
    const preprocessingActions = inferPreprocessingActions(task, primaryRule);
    const requiredMCPs = task.likelyMCPs;

    if (primaryRule && !shouldEscalateBeyondDeterministic(task)) {
      return {
        taskType: task.taskType,
        complexity: task.complexity,
        deterministicCandidate: true,
        deterministicCapability: primaryRule.capability,
        recommendedScript: primaryRule.script,
        requiresLLM: false,
        recommendedModelTier: "NONE",
        requiredContext: primaryRule.requiredContext,
        requiredMCPs,
        optimizationActions: dedupeActions(primaryRule.actions),
        confidence: primaryRule.confidence,
        explanation: primaryRule.explanation
      };
    }

    if (primaryRule) {
      return {
        taskType: task.taskType,
        complexity: task.complexity,
        deterministicCandidate: false,
        deterministicCapability: primaryRule.capability,
        recommendedScript: primaryRule.script,
        requiresLLM: true,
        recommendedModelTier: modelTier,
        requiredContext: deriveRequiredContext(task, true),
        requiredMCPs,
        optimizationActions: dedupeActions(preprocessingActions),
        confidence: deriveFallbackConfidence(task, true),
        explanation: `Deterministic preprocessing can reduce context, but ${describeNeedForModel(task)}`
      };
    }

    return {
      taskType: task.taskType,
      complexity: task.complexity,
      deterministicCandidate: false,
      requiresLLM: true,
      recommendedModelTier: modelTier,
      requiredContext: deriveRequiredContext(task, false),
      requiredMCPs,
      optimizationActions: dedupeActions(preprocessingActions),
      confidence: deriveFallbackConfidence(task, false),
      explanation: buildFallbackExplanation(task, modelTier)
    };
  }
}

function findBestDeterministicRule(
  task: ClassifiedTask
): DeterministicRule | undefined {
  const signalValues = task.signals.map((signal) => signal.value.toLowerCase());

  return DETERMINISTIC_RULES.find((rule) => {
    const typeMatches =
      rule.taskTypes === undefined || rule.taskTypes.includes(task.taskType);
    const signalMatches =
      rule.signalPatterns === undefined ||
      rule.signalPatterns.some((pattern) =>
        signalValues.some((value) => pattern.test(value))
      );

    return typeMatches && signalMatches;
  });
}

function shouldEscalateBeyondDeterministic(task: ClassifiedTask): boolean {
  if (task.taskType === "DEBUGGING" && requiresAdvancedDebugging(task)) {
    return true;
  }

  if (task.taskType === "DATA_ANALYSIS" && requiresInterpretiveAnalysis(task)) {
    return true;
  }

  return false;
}

function chooseModelTier(task: ClassifiedTask): ModelTier {
  switch (task.taskType) {
    case "ARCHITECTURE":
    case "MOBILE_DEVELOPMENT":
      return "ADVANCED";
    case "DEBUGGING":
      return requiresAdvancedDebugging(task) ? "ADVANCED" : "STANDARD";
    case "DOCUMENTATION":
    case "BUSINESS_WRITING":
    case "RESEARCH":
      return "LIGHTWEIGHT";
    case "REFACTORING":
      return task.complexity === "MODERATE" ? "LIGHTWEIGHT" : "STANDARD";
    case "SIMPLE_CODE_GENERATION":
      return task.complexity === "SIMPLE" ? "LIGHTWEIGHT" : "STANDARD";
    case "UNKNOWN":
      return "STANDARD";
    default:
      return task.complexity === "ADVANCED" ? "ADVANCED" : "STANDARD";
  }
}

function requiresAdvancedDebugging(task: ClassifiedTask): boolean {
  const signalValues = task.signals.map((signal) => signal.value.toLowerCase());

  return (
    task.complexity === "ADVANCED" &&
    (signalValues.includes("spark") ||
      signalValues.includes("distributed") ||
      signalValues.includes("failure"))
  );
}

function requiresInterpretiveAnalysis(task: ClassifiedTask): boolean {
  const signalValues = task.signals.map((signal) => signal.value.toLowerCase());

  return (
    (signalValues.includes("analyze") || task.complexity === "ADVANCED") &&
    (signalValues.includes("duplicates") || signalValues.includes("dataset"))
  );
}

function inferPreprocessingActions(
  task: ClassifiedTask,
  rule?: DeterministicRule
): readonly OptimizationAction[] {
  const actions: OptimizationAction[] = [];

  if (rule) {
    actions.push(...rule.actions);
  }

  if (task.requiresRepositoryContext || task.likelyFiles.length > 0) {
    actions.push("TARGETED_CONTEXT_EXTRACTION", "LIMIT_CONTEXT_TO_LIKELY_FILES");
  }

  if (task.taskType === "DEBUGGING" || task.taskType === "TERMINAL") {
    actions.push("TERMINAL_OUTPUT_REDUCTION");
  }

  if (task.likelyMCPs.length > 0) {
    actions.push("LIMIT_TO_REQUIRED_MCPS");
  }

  return actions.filter((action) => action !== "AVOID_LLM");
}

function deriveRequiredContext(
  task: ClassifiedTask,
  hasDeterministicPreprocessing: boolean
): RequiredContext {
  if (task.taskType === "DEBUGGING") {
    return hasDeterministicPreprocessing ? "LOG_SNIPPET" : "REPOSITORY_SLICE";
  }

  if (task.taskType === "TERMINAL") {
    return "DIFF_OR_STATUS";
  }

  if (task.requiresRepositoryContext || task.likelyFiles.length > 0) {
    return "TARGETED_FILES";
  }

  if (task.taskType === "DOCUMENTATION" || task.taskType === "BUSINESS_WRITING") {
    return "TASK_ONLY";
  }

  return "TASK_ONLY";
}

function deriveFallbackConfidence(
  task: ClassifiedTask,
  hasDeterministicPreprocessing: boolean
): number {
  const base = hasDeterministicPreprocessing ? 0.82 : 0.7;
  const modifier = task.confidence * 0.15;
  return Math.min(0.95, Math.round((base + modifier) * 100) / 100);
}

function buildFallbackExplanation(
  task: ClassifiedTask,
  modelTier: ModelTier
): string {
  switch (task.taskType) {
    case "DOCUMENTATION":
      return "Documentation work is usually handled well by a lightweight model with task-scoped context.";
    case "REFACTORING":
      return "This refactoring request benefits from lightweight model assistance after limiting context to the affected code.";
    case "DEBUGGING":
      return `Debugging requires reasoning over code and evidence, so ${modelTier.toLowerCase()} model use is the safer fallback.`;
    case "ARCHITECTURE":
      return "Architecture design requires deeper reasoning, so an advanced model is the safest recommendation.";
    case "UNKNOWN":
      return "The task is not specific enough for a deterministic path, so a standard model is the safe fallback.";
    default:
      return `No reliable deterministic capability matched, so ${modelTier.toLowerCase()} model use is recommended.`;
  }
}

function describeNeedForModel(task: ClassifiedTask): string {
  if (task.taskType === "DEBUGGING") {
    return "root-cause analysis still requires deeper reasoning.";
  }

  if (task.taskType === "DATA_ANALYSIS") {
    return "interpreting the processed output still requires model reasoning.";
  }

  return "model reasoning is still needed.";
}

function dedupeActions(
  actions: readonly OptimizationAction[]
): readonly OptimizationAction[] {
  return [...new Set(actions)];
}
