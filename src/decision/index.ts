import type { ClassifiedTask, TaskComplexity, TaskType } from "../classifier";

export type DeterministicCapability =
  | "REPOSITORY_SEARCH"
  | "FILE_SEARCH"
  | "FILE_LISTING"
  | "LINE_COUNTING"
  | "JSON_PARSING"
  | "JSON_VALIDATION"
  | "JSON_EXTRACTION"
  | "YAML_VALIDATION"
  | "GIT_STATUS"
  | "GIT_DIFF"
  | "DUPLICATE_DETECTION"
  | "FILE_STATISTICS"
  | "LOG_FILTERING"
  | "SQL_FORMATTING"
  | "KNOWN_TEST_EXECUTION"
  | "SYMBOL_REFERENCE_LOOKUP";

export type RecommendedScript =
  | "repository_search"
  | "file_search"
  | "file_listing"
  | "line_count"
  | "json_parse"
  | "json_validate"
  | "json_extract"
  | "yaml_validate"
  | "git_status"
  | "git_diff"
  | "duplicate_detection"
  | "file_statistics"
  | "log_filter"
  | "sql_format"
  | "known_test_execution"
  | "symbol_reference_lookup";

export type ModelTier = "NONE" | "LIGHTWEIGHT" | "STANDARD" | "ADVANCED";

export type RequiredContext =
  | "NONE"
  | "TASK_ONLY"
  | "TARGETED_FILES"
  | "REPOSITORY_SLICE"
  | "LOG_SNIPPET"
  | "DIFF_OR_STATUS";

export type OptimizationAction =
  | "USE_DETERMINISTIC_CAPABILITY"
  | "TARGETED_CONTEXT_EXTRACTION"
  | "TERMINAL_OUTPUT_REDUCTION"
  | "LIMIT_CONTEXT_TO_LIKELY_FILES"
  | "LIMIT_TO_REQUIRED_MCPS"
  | "AVOID_LLM";

export interface TaskDecision {
  readonly taskType: TaskType;
  readonly complexity: TaskComplexity;
  readonly deterministicCandidate: boolean;
  readonly deterministicCapability?: DeterministicCapability;
  readonly recommendedScript?: RecommendedScript;
  readonly requiresLLM: boolean;
  readonly recommendedModelTier: ModelTier;
  readonly requiredContext: RequiredContext;
  readonly requiredMCPs: readonly string[];
  readonly optimizationActions: readonly OptimizationAction[];
  readonly confidence: number;
  readonly explanation: string;
}

export interface DecisionEngine {
  decide(task: ClassifiedTask): TaskDecision;
}

export { DeterministicFirstDecisionEngine } from "./DeterministicFirstDecisionEngine";
