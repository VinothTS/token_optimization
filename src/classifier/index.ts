export type TaskType =
  | "DOCUMENTATION"
  | "FORMATTING"
  | "REFACTORING"
  | "SIMPLE_CODE_GENERATION"
  | "CODE_SEARCH"
  | "FILE_OPERATION"
  | "DEBUGGING"
  | "ARCHITECTURE"
  | "DATA_ANALYSIS"
  | "TERMINAL"
  | "MCP_OPERATION"
  | "RESEARCH"
  | "TESTING"
  | "MOBILE_DEVELOPMENT"
  | "BUSINESS_WRITING"
  | "OFFICE_RELATED"
  | "UNKNOWN";

export type TaskComplexity =
  | "TRIVIAL"
  | "SIMPLE"
  | "MODERATE"
  | "COMPLEX"
  | "ADVANCED";

export interface TaskSignal {
  readonly source: "keyword" | "verb" | "path" | "command" | "pattern";
  readonly value: string;
  readonly weight: number;
}

export interface ClassifiedTask {
  readonly taskType: TaskType;
  readonly complexity: TaskComplexity;
  readonly confidence: number;
  readonly intent: string;
  readonly likelyFiles: readonly string[];
  readonly likelyTools: readonly string[];
  readonly likelyMCPs: readonly string[];
  readonly technicalTask: boolean;
  readonly requiresRepositoryContext: boolean;
  readonly signals: readonly TaskSignal[];
}

export interface TaskClassifier {
  classify(input: string): ClassifiedTask;
}

export interface TaskClassifierOptions {
  readonly maxLikelyFiles?: number;
  readonly maxLikelyTools?: number;
  readonly maxLikelyMCPs?: number;
}

export { DeterministicTaskClassifier } from "./deterministicTaskClassifier";
