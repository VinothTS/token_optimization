import type { ClassifiedTask } from "../classifier";
import type { M365RoutingConfig } from "../config";
import type { TaskDecision } from "../decision";

export type RecommendedPlatform =
  | "GITHUB_COPILOT"
  | "M365_COPILOT"
  | "NONE";

export interface PlatformRecommendation {
  readonly recommendedPlatform: RecommendedPlatform;
  readonly reason: string;
  readonly confidence: number;
}

export interface PlatformRouter {
  recommend(task: ClassifiedTask, decision: TaskDecision): PlatformRecommendation;
}

export class DeterministicPlatformRouter implements PlatformRouter {
  constructor(private readonly config: M365RoutingConfig) {}

  recommend(
    task: ClassifiedTask,
    decision: TaskDecision
  ): PlatformRecommendation {
    if (!this.config.enabled) {
      return {
        recommendedPlatform: "NONE",
        reason: "Platform routing recommendations are disabled.",
        confidence: 0.9
      };
    }

    if (!decision.requiresLLM) {
      return {
        recommendedPlatform: "NONE",
        reason: "A deterministic local operation is sufficient for this task.",
        confidence: 0.97
      };
    }

    if (
      task.technicalTask ||
      task.requiresRepositoryContext ||
      task.taskType === "DEBUGGING" ||
      task.taskType === "ARCHITECTURE" ||
      task.taskType === "REFACTORING" ||
      task.taskType === "TESTING" ||
      task.taskType === "CODE_SEARCH"
    ) {
      return {
        recommendedPlatform: "GITHUB_COPILOT",
        reason: "The task is technical and fits development-focused assistance.",
        confidence: 0.9
      };
    }

    if (
      this.config.recommendForBusinessWriting &&
      (task.taskType === "BUSINESS_WRITING" ||
        task.taskType === "DOCUMENTATION")
    ) {
      return {
        recommendedPlatform: "M365_COPILOT",
        reason: "This is a non-development writing task better suited to an M365 recommendation.",
        confidence: 0.88
      };
    }

    if (
      this.config.recommendForDocumentTasks &&
      (task.taskType === "BUSINESS_WRITING" ||
        task.intent.toLowerCase().includes("email") ||
        task.intent.toLowerCase().includes("summary"))
    ) {
      return {
        recommendedPlatform: "M365_COPILOT",
        reason: "The task aligns with business communication or summarization workflows.",
        confidence: 0.86
      };
    }

    return {
      recommendedPlatform: "NONE",
      reason: "No strong platform recommendation is safe for the current task.",
      confidence: 0.72
    };
  }
}
