import type { ClassifiedTask, TaskComplexity, TaskType } from "../classifier";
import type { ModelTier as DecisionModelTier, TaskDecision } from "../decision";

export type ModelTier = DecisionModelTier | "AUTO";

export type RoutingSource =
  | "deterministic-decision"
  | "user-override"
  | "workspace-policy"
  | "task-analysis"
  | "safe-fallback";

export interface ModelRoutingPolicy {
  readonly defaultTier: Exclude<ModelTier, "NONE">;
  readonly taskTypePreferences?: Partial<Record<TaskType, ModelTier>>;
  readonly complexityPreferences?: Partial<Record<TaskComplexity, ModelTier>>;
}

export interface ModelRoutingDecision {
  readonly recommendedTier: ModelTier;
  readonly reason: string;
  readonly source: RoutingSource;
  readonly confidence: number;
}

export interface ModelRoutingInput {
  readonly task: ClassifiedTask;
  readonly decision: TaskDecision;
  readonly userOverride?: ModelTier;
  readonly workspacePolicy?: ModelRoutingPolicy;
}

export interface ModelRouter {
  route(input: ModelRoutingInput): ModelRoutingDecision;
}

const VALID_OVERRIDE_TIERS: readonly ModelTier[] = [
  "NONE",
  "LIGHTWEIGHT",
  "AUTO",
  "STANDARD",
  "ADVANCED"
] as const;

const DEFAULT_POLICY: ModelRoutingPolicy = {
  defaultTier: "AUTO",
  taskTypePreferences: {
    DOCUMENTATION: "LIGHTWEIGHT",
    FORMATTING: "LIGHTWEIGHT",
    REFACTORING: "LIGHTWEIGHT",
    SIMPLE_CODE_GENERATION: "LIGHTWEIGHT",
    TESTING: "LIGHTWEIGHT",
    ARCHITECTURE: "ADVANCED",
    MOBILE_DEVELOPMENT: "ADVANCED"
  },
  complexityPreferences: {
    TRIVIAL: "LIGHTWEIGHT",
    SIMPLE: "LIGHTWEIGHT",
    MODERATE: "AUTO",
    COMPLEX: "STANDARD",
    ADVANCED: "ADVANCED"
  }
};

export class DeterministicModelRouter implements ModelRouter {
  route(input: ModelRoutingInput): ModelRoutingDecision {
    if (!input.decision.requiresLLM) {
      return {
        recommendedTier: "NONE",
        reason: "The deterministic decision completes the task without an LLM.",
        source: "deterministic-decision",
        confidence: 0.98
      };
    }

    if (isValidOverride(input.userOverride)) {
      return {
        recommendedTier: input.userOverride,
        reason: "A valid explicit user override takes priority over policy routing.",
        source: "user-override",
        confidence: 0.95
      };
    }

    const workspaceTier = resolveWorkspacePolicyTier(input);
    if (workspaceTier) {
      return {
        recommendedTier: workspaceTier,
        reason: "Workspace policy provided a deterministic routing preference.",
        source: "workspace-policy",
        confidence: 0.88
      };
    }

    const taskTier = deriveTaskTier(input.task, input.decision);
    if (taskTier) {
      return {
        recommendedTier: taskTier,
        reason: "Task type and complexity indicate the cheapest reliable model tier.",
        source: "task-analysis",
        confidence: 0.84
      };
    }

    return {
      recommendedTier: "AUTO",
      reason: "No stronger routing signal was available, so AUTO is the safe fallback.",
      source: "safe-fallback",
      confidence: 0.7
    };
  }
}

function resolveWorkspacePolicyTier(
  input: ModelRoutingInput
): ModelTier | undefined {
  const policy = input.workspacePolicy;

  if (!policy) {
    return undefined;
  }

  const byTaskType = policy.taskTypePreferences?.[input.task.taskType];
  if (byTaskType) {
    return byTaskType;
  }

  const byComplexity = policy.complexityPreferences?.[input.task.complexity];
  if (byComplexity) {
    return byComplexity;
  }

  return policy.defaultTier;
}

function deriveTaskTier(
  task: ClassifiedTask,
  decision: TaskDecision
): ModelTier | undefined {
  if (decision.recommendedModelTier === "ADVANCED") {
    return "ADVANCED";
  }

  if (
    task.taskType === "ARCHITECTURE" ||
    task.taskType === "MOBILE_DEVELOPMENT"
  ) {
    return "ADVANCED";
  }

  if (task.taskType === "DEBUGGING") {
    if (hasDistributedDebugSignal(task)) {
      return "ADVANCED";
    }
    return "STANDARD";
  }

  if (
    task.taskType === "DOCUMENTATION" ||
    task.taskType === "FORMATTING" ||
    task.taskType === "BUSINESS_WRITING"
  ) {
    return "LIGHTWEIGHT";
  }

  if (
    task.taskType === "REFACTORING" ||
    task.taskType === "SIMPLE_CODE_GENERATION" ||
    task.taskType === "TESTING"
  ) {
    return task.complexity === "SIMPLE" || task.complexity === "TRIVIAL"
      ? "LIGHTWEIGHT"
      : "LIGHTWEIGHT";
  }

  if (
    task.taskType === "UNKNOWN" &&
    decision.recommendedModelTier === "STANDARD"
  ) {
    return undefined;
  }

  if (
    task.taskType === "CODE_SEARCH" ||
    task.taskType === "FILE_OPERATION" ||
    task.taskType === "DATA_ANALYSIS" ||
    task.taskType === "TERMINAL" ||
    task.taskType === "MCP_OPERATION" ||
    task.taskType === "RESEARCH"
  ) {
    return "AUTO";
  }

  if (task.likelyFiles.length > 1 || task.requiresRepositoryContext) {
    return "STANDARD";
  }

  return mapDecisionTier(decision.recommendedModelTier);
}

function mapDecisionTier(tier: DecisionModelTier): ModelTier {
  switch (tier) {
    case "NONE":
      return "NONE";
    case "LIGHTWEIGHT":
      return "LIGHTWEIGHT";
    case "ADVANCED":
      return "ADVANCED";
    case "STANDARD":
      return "STANDARD";
  }
}

function hasDistributedDebugSignal(task: ClassifiedTask): boolean {
  const signalValues = task.signals.map((signal) => signal.value.toLowerCase());
  return (
    signalValues.includes("spark") ||
    signalValues.includes("distributed") ||
    signalValues.includes("failure")
  );
}

function isValidOverride(value?: string): value is ModelTier {
  return value !== undefined &&
    (VALID_OVERRIDE_TIERS as readonly string[]).includes(value);
}

export interface ModelSelection {
  readonly tier: ModelTier;
  readonly rationale: string;
}

export function createDefaultModelRoutingPolicy(): ModelRoutingPolicy {
  return {
    defaultTier: DEFAULT_POLICY.defaultTier,
    taskTypePreferences: { ...DEFAULT_POLICY.taskTypePreferences },
    complexityPreferences: { ...DEFAULT_POLICY.complexityPreferences }
  };
}
