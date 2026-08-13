import type { ClassifiedTask, TaskComplexity, TaskType } from "../classifier";

export interface TaskContext {
  readonly taskType: TaskType;
  readonly complexity: TaskComplexity;
  readonly keywords: readonly string[];
  readonly likelyFiles: readonly string[];
  readonly activeFiles: readonly string[];
  readonly workspaceArea?: string;
  readonly likelyTools: readonly string[];
  readonly likelyMCPs: readonly string[];
  readonly estimatedContextSize: number;
  readonly startedAt: number;
  readonly updatedAt: number;
}

export interface TaskBoundaryDecision {
  readonly boundaryDetected: boolean;
  readonly recommendFreshSession: boolean;
  readonly confidence: number;
  readonly reason: string;
}

export interface TaskBoundaryManager {
  update(next: TaskContext): TaskBoundaryDecision;
  getCurrentContext(): TaskContext | undefined;
  reset(): void;
}

export interface TaskContextInput {
  readonly task: ClassifiedTask;
  readonly keywords: readonly string[];
  readonly activeFiles?: readonly string[];
  readonly workspaceArea?: string;
  readonly estimatedContextSize?: number;
  readonly startedAt?: number;
  readonly updatedAt?: number;
}

export class MetadataTaskBoundaryManager implements TaskBoundaryManager {
  private currentContext: TaskContext | undefined;

  update(next: TaskContext): TaskBoundaryDecision {
    const previous = this.currentContext;
    this.currentContext = next;

    if (!previous) {
      return {
        boundaryDetected: false,
        recommendFreshSession: false,
        confidence: 0.9,
        reason: "No previous task context exists."
      };
    }

    const evaluation = evaluateBoundary(previous, next);
    return evaluation;
  }

  getCurrentContext(): TaskContext | undefined {
    return this.currentContext;
  }

  reset(): void {
    this.currentContext = undefined;
  }
}

export function createTaskContext(input: TaskContextInput): TaskContext {
  const activeFiles = input.activeFiles ?? [];
  const likelyFiles = input.task.likelyFiles;
  const combinedFiles = [...new Set([...activeFiles, ...likelyFiles])];
  const now = input.updatedAt ?? Date.now();
  const workspaceArea =
    input.workspaceArea ?? inferWorkspaceArea(combinedFiles);

  const context: TaskContext = {
    taskType: input.task.taskType,
    complexity: input.task.complexity,
    keywords: normalizeKeywords(input.keywords),
    likelyFiles,
    activeFiles,
    likelyTools: input.task.likelyTools,
    likelyMCPs: input.task.likelyMCPs,
    estimatedContextSize:
      input.estimatedContextSize ?? estimateContextSize(input.task, input.keywords),
    startedAt: input.startedAt ?? now,
    updatedAt: now
  };

  if (workspaceArea !== undefined) {
    return {
      ...context,
      workspaceArea
    };
  }

  return context;
}

function evaluateBoundary(
  previous: TaskContext,
  next: TaskContext
): TaskBoundaryDecision {
  let score = 0;
  const reasons: string[] = [];

  if (previous.taskType !== next.taskType) {
    score += 0.38;
    reasons.push("task type changed");
  }

  if (isTechnicalToBusinessTransition(previous, next)) {
    score += 0.45;
    reasons.push("technical and business-writing contexts diverged");
  }

  if (isArchitectureToImplementationTransition(previous, next)) {
    score += 0.32;
    reasons.push("architecture work shifted into an unrelated implementation flow");
  }

  const keywordSimilarity = calculateJaccard(previous.keywords, next.keywords);
  if (keywordSimilarity < 0.2) {
    score += 0.32;
    reasons.push("keywords are largely unrelated");
  } else if (keywordSimilarity < 0.45) {
    score += 0.12;
  }

  const fileSimilarity = calculateJaccard(
    collectFileAreas(previous),
    collectFileAreas(next)
  );
  if (fileSimilarity === 0 && hasMeaningfulFileSignal(previous, next)) {
    score += 0.22;
    reasons.push("workspace file areas changed");
  }

  if (
    previous.workspaceArea &&
    next.workspaceArea &&
    previous.workspaceArea !== next.workspaceArea
  ) {
    score += 0.2;
    reasons.push("workspace area changed");
  }

  const toolSimilarity = calculateJaccard(previous.likelyTools, next.likelyTools);
  if (toolSimilarity === 0 && previous.likelyTools.length > 0 && next.likelyTools.length > 0) {
    score += 0.12;
    reasons.push("tooling expectations changed");
  }

  const mcpSimilarity = calculateJaccard(previous.likelyMCPs, next.likelyMCPs);
  if (mcpSimilarity === 0 && previous.likelyMCPs.length > 0 && next.likelyMCPs.length > 0) {
    score += 0.14;
    reasons.push("MCP requirements changed");
  }

  const complexityShift = complexityDistance(previous.complexity, next.complexity);
  if (complexityShift >= 3) {
    score += 0.08;
  }

  const boundaryDetected = score >= 0.45;
  const recommendFreshSession = score >= 0.6;

  return {
    boundaryDetected,
    recommendFreshSession,
    confidence: Math.min(0.97, Number((0.5 + score / 2).toFixed(2))),
    reason:
      reasons[0] ??
      "Task metadata is still similar enough to continue the current session."
  };
}

function collectFileAreas(context: TaskContext): readonly string[] {
  const files = [...context.likelyFiles, ...context.activeFiles];
  return [...new Set(files.map((file) => inferFileArea(file)).filter(Boolean))];
}

function inferFileArea(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const [root, area] = normalized.split("/");
  const safeRoot = root ?? normalized;
  return area ? `${safeRoot}/${area}` : safeRoot;
}

function inferWorkspaceArea(files: readonly string[]): string | undefined {
  if (files.length === 0) {
    return undefined;
  }

  const [firstFile] = files;
  return firstFile ? inferFileArea(firstFile) : undefined;
}

function estimateContextSize(
  task: ClassifiedTask,
  keywords: readonly string[]
): number {
  return (
    keywords.join(" ").length +
    task.likelyFiles.join("").length +
    task.likelyTools.join("").length +
    task.likelyMCPs.join("").length
  );
}

function normalizeKeywords(keywords: readonly string[]): readonly string[] {
  return [...new Set(keywords.map((keyword) => keyword.trim().toLowerCase()).filter(Boolean))];
}

function calculateJaccard(
  left: readonly string[],
  right: readonly string[]
): number {
  if (left.length === 0 && right.length === 0) {
    return 1;
  }

  const leftSet = new Set(left);
  const rightSet = new Set(right);
  const intersection = [...leftSet].filter((value) => rightSet.has(value)).length;
  const union = new Set([...leftSet, ...rightSet]).size;
  return union === 0 ? 1 : intersection / union;
}

function complexityDistance(
  left: TaskComplexity,
  right: TaskComplexity
): number {
  const order: readonly TaskComplexity[] = [
    "TRIVIAL",
    "SIMPLE",
    "MODERATE",
    "COMPLEX",
    "ADVANCED"
  ];

  return Math.abs(order.indexOf(left) - order.indexOf(right));
}

function isTechnicalToBusinessTransition(
  previous: TaskContext,
  next: TaskContext
): boolean {
  return (
    previous.taskType !== "BUSINESS_WRITING" &&
    next.taskType === "BUSINESS_WRITING"
  ) || (
    previous.taskType === "BUSINESS_WRITING" &&
    next.taskType !== "BUSINESS_WRITING"
  );
}

function isArchitectureToImplementationTransition(
  previous: TaskContext,
  next: TaskContext
): boolean {
  const implementationTypes: readonly TaskType[] = [
    "REFACTORING",
    "SIMPLE_CODE_GENERATION",
    "DEBUGGING",
    "TESTING",
    "FILE_OPERATION"
  ];

  return (
    previous.taskType === "ARCHITECTURE" &&
    implementationTypes.includes(next.taskType) &&
    calculateJaccard(previous.keywords, next.keywords) < 0.2
  );
}

function hasMeaningfulFileSignal(
  previous: TaskContext,
  next: TaskContext
): boolean {
  return (
    previous.likelyFiles.length + previous.activeFiles.length > 0 &&
    next.likelyFiles.length + next.activeFiles.length > 0
  );
}
