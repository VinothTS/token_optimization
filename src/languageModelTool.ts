import { existsSync, realpathSync } from "node:fs";
import * as path from "node:path";

import type * as vscode from "vscode";

import type {
  OptimizationPipeline,
  OptimizationResult
} from "./pipeline";
import { validateWorkspacePath } from "./scripts";

export const TOKEN_OPTIMIZER_TOOL_NAME = "token_optimizer";
const MAX_CONTEXT_ITEMS = 12;
const MAX_LIST_ITEMS = 8;
const MAX_WARNINGS = 4;
const MAX_ERRORS = 4;
const MAX_TEXT_CHARS = 1_200;

export interface TokenOptimizerToolInput {
  readonly task: string;
  readonly relevantPath?: string;
  readonly selection?: {
    readonly startLine: number;
    readonly endLine: number;
  };
}

export interface TokenOptimizerToolHooks {
  readonly onInvocationStarted?: () => void;
  readonly onInvocationSucceeded?: (result: OptimizationResult) => void | Promise<void>;
}

interface ToolRuntime {
  readonly workspace: {
    readonly workspaceFolders:
      | readonly { readonly uri: { readonly fsPath: string } }[]
      | undefined;
    asRelativePath(path: string, includeWorkspaceFolder?: boolean): string;
  };
  readonly window?: Pick<typeof vscode.window, "activeTextEditor">;
  readonly lm: Pick<typeof vscode.lm, "registerTool">;
  readonly LanguageModelTextPart: new (value: string) => vscode.LanguageModelTextPart;
  readonly LanguageModelToolResult: new (
    content: Array<vscode.LanguageModelTextPart | unknown>
  ) => vscode.LanguageModelToolResult;
}

export function registerTokenOptimizerTool(
  context: vscode.ExtensionContext,
  pipeline: OptimizationPipeline,
  runtime: ToolRuntime,
  hooks?: TokenOptimizerToolHooks
): void {
  context.subscriptions.push(
    runtime.lm.registerTool(
      TOKEN_OPTIMIZER_TOOL_NAME,
      createTokenOptimizerTool(pipeline, runtime, hooks)
    )
  );
}

export function createTokenOptimizerTool(
  pipeline: OptimizationPipeline,
  runtime: ToolRuntime,
  hooks?: TokenOptimizerToolHooks
): vscode.LanguageModelTool<TokenOptimizerToolInput> {
  return {
    prepareInvocation(
      options: vscode.LanguageModelToolInvocationPrepareOptions<TokenOptimizerToolInput>
    ): vscode.PreparedToolInvocation {
      const task = normalizeTask(options.input.task);
      const pathLabel = options.input.relevantPath
        ? ` in ${options.input.relevantPath}`
        : "";

      return {
        invocationMessage: `Optimizing context for "${task}"${pathLabel}.`,
        confirmationMessages: {
          title: "Run Token Optimizer",
          message:
            "Analyze the task with the existing deterministic-first optimization pipeline and return only reduced context and metadata."
        }
      };
    },
    async invoke(
      options: vscode.LanguageModelToolInvocationOptions<TokenOptimizerToolInput>
    ): Promise<vscode.LanguageModelToolResult> {
      hooks?.onInvocationStarted?.();
      const workspaceRoot = resolveActiveWorkspaceRoot(runtime, options.input.relevantPath);
      if (!workspaceRoot) {
        return createToolResult(runtime, {
          llmRequired: false,
          error: "Open a workspace to use token_optimizer."
        });
      }

      const normalizedTask = normalizeTask(options.input.task);
      if (normalizedTask.length === 0) {
        return createToolResult(runtime, {
          llmRequired: false,
          error: "The tool input must include a non-empty task."
        });
      }

      let normalizedPath: string | undefined;
      if (options.input.relevantPath) {
        try {
          normalizedPath = normalizeWorkspacePath(
            options.input.relevantPath,
            workspaceRoot,
            runtime.workspace
          );
        } catch (error: unknown) {
          return createToolResult(runtime, {
            llmRequired: false,
            error: getErrorMessage(error, "The provided path is not allowed.")
          });
        }
      }

      const selection = normalizeSelection(options.input.selection);
      const result = await pipeline.analyze({
        taskText: normalizedTask,
        workspaceRoot,
        ...(normalizedPath
          ? {
              activeFiles: [normalizedPath],
              contextPaths: [normalizedPath]
            }
          : {}),
        ...(normalizedPath && selection
          ? {
              workspaceArea: `${normalizedPath}:${selection.startLine}-${selection.endLine}`
            }
          : {})
      });
      await hooks?.onInvocationSucceeded?.(result);

      return createToolResult(
        runtime,
        buildToolResponse(result, workspaceRoot, normalizedPath, selection)
      );
    }
  };
}

function resolveActiveWorkspaceRoot(
  runtime: ToolRuntime,
  relevantPath?: string
): string | undefined {
  const folders = runtime.workspace.workspaceFolders ?? [];
  if (folders.length === 0) {
    return undefined;
  }

  const editorPath = runtime.window?.activeTextEditor?.document.uri.fsPath;
  const editorWorkspace = editorPath
    ? findWorkspaceRootForPath(
        folders.map((folder) => folder.uri.fsPath),
        editorPath
      )
    : undefined;
  if (editorWorkspace) {
    return editorWorkspace;
  }

  if (relevantPath && path.isAbsolute(relevantPath)) {
    const requestedWorkspace = findWorkspaceRootForPath(
      folders.map((folder) => folder.uri.fsPath),
      relevantPath
    );
    if (requestedWorkspace) {
      return requestedWorkspace;
    }
  }

  return folders[0]?.uri.fsPath;
}

function findWorkspaceRootForPath(
  workspaceRoots: readonly string[],
  targetPath: string
): string | undefined {
  const resolvedTarget = resolveIfExists(targetPath);
  let bestMatch: string | undefined;

  for (const workspaceRoot of workspaceRoots) {
    const resolvedRoot = resolveIfExists(workspaceRoot);
    const relative = normalizeSeparators(path.relative(resolvedRoot, resolvedTarget));
    if (relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))) {
      if (!bestMatch || resolvedRoot.length > resolveIfExists(bestMatch).length) {
        bestMatch = workspaceRoot;
      }
    }
  }

  return bestMatch;
}

function buildToolResponse(
  result: OptimizationResult,
  workspaceRoot: string,
  requestedPath?: string,
  selection?: { readonly startLine: number; readonly endLine: number }
): Record<string, unknown> {
  const baseMetadata = {
    taskType: result.classification.taskType,
    complexity: result.classification.complexity,
    executionPath: result.executionPath,
    warnings: result.warnings.slice(0, MAX_WARNINGS),
    errors: result.errors.slice(0, MAX_ERRORS),
    estimatedTokensAvoided: result.estimatedTokensAvoided,
    estimatedContextBefore: result.estimatedContextBefore,
    estimatedContextAfter: result.estimatedContextAfter
  };

  if (result.executionPath === "DETERMINISTIC" && result.deterministicResult) {
    return {
      llmRequired: false,
      deterministicResult: {
        scriptId: result.deterministicResult.scriptId,
        success: result.deterministicResult.success,
        exitCode: result.deterministicResult.exitCode,
        stdout: truncateText(result.deterministicResult.stdout),
        stderr: truncateText(result.deterministicResult.stderr),
        truncated: result.deterministicResult.truncated,
        durationMs: result.deterministicResult.durationMs
      },
      optimizationMetadata: baseMetadata
    };
  }

  if (result.executionPath === "OFFICE_REDIRECT" && result.officeRouting?.applied) {
    return {
      llmRequired: false,
      officeRouting: {
        taskCategory: "OFFICE_RELATED",
        officeCategory: result.officeRouting.detection.category,
        platformRecommendation: result.platformRecommendation.recommendedPlatform,
        modelTier: result.modelRouting.recommendedTier,
        source: result.officeRouting.effectiveConfig.source,
        enforcement: result.officeRouting.effectiveConfig.enforcement,
        reason: result.officeRouting.detection.reason
      },
      optimizationMetadata: baseMetadata
    };
  }

  const contextItems = (result.contextOptimization?.items ?? [])
    .slice(0, MAX_CONTEXT_ITEMS)
    .map((item) => ({
      path: toDisplayPath(workspaceRoot, item.sourcePath),
      type: item.type,
      startLine: item.startLine,
      endLine: item.endLine,
      estimatedTokens: item.estimatedTokens,
      reason: item.reason
    }));

  const relevantFiles = dedupeStrings([
    ...(requestedPath ? [requestedPath] : []),
    ...contextItems.map((item) => item.path)
  ]).slice(0, MAX_LIST_ITEMS);

  return {
    llmRequired: true,
    optimizedContext: {
      items: contextItems,
      excludedSources: (result.contextOptimization?.excludedSources ?? [])
        .slice(0, MAX_LIST_ITEMS)
        .map((source) => toDisplayPath(workspaceRoot, source)),
      totalEstimatedTokens: result.contextOptimization?.totalEstimatedTokens ?? 0,
      overBudget: result.contextOptimization?.overBudget ?? false,
      compressionRecommended:
        result.contextOptimization?.compressionRecommended ?? false
    },
    relevantFiles,
    ...(selection ? { relevantSelection: selection } : {}),
    recommendedModelTier: result.modelRouting.recommendedTier,
    requiredCapabilities: {
      deterministic: result.decision.deterministicCapability ?? null,
      mcp: result.mcpRecommendations.slice(0, MAX_LIST_ITEMS)
    },
    optimizationMetadata: {
      ...baseMetadata,
      recommendedScript: result.decision.recommendedScript ?? null,
      providersUsed: result.providersUsed.slice(0, MAX_LIST_ITEMS)
    }
  };
}

function createToolResult(
  runtime: Pick<
    ToolRuntime,
    "LanguageModelTextPart" | "LanguageModelToolResult"
  >,
  payload: Record<string, unknown>
): vscode.LanguageModelToolResult {
  return new runtime.LanguageModelToolResult([
    new runtime.LanguageModelTextPart(JSON.stringify(payload, null, 2))
  ]);
}

function normalizeWorkspacePath(
  rawPath: string,
  workspaceRoot: string,
  workspace: ToolRuntime["workspace"]
): string {
  const absolutePath = validateWorkspacePath(rawPath, workspaceRoot);
  const resolvedWorkspaceRoot = resolveIfExists(workspaceRoot);
  const normalizedFromWorkspace = normalizeSeparators(
    path.relative(resolvedWorkspaceRoot, absolutePath)
  );

  if (!normalizedFromWorkspace.startsWith("..")) {
    return normalizedFromWorkspace;
  }

  return normalizeSeparators(workspace.asRelativePath(absolutePath, false));
}

function normalizeSelection(
  selection: TokenOptimizerToolInput["selection"]
): TokenOptimizerToolInput["selection"] | undefined {
  if (!selection) {
    return undefined;
  }

  if (
    !Number.isInteger(selection.startLine) ||
    !Number.isInteger(selection.endLine) ||
    selection.startLine < 1 ||
    selection.endLine < selection.startLine
  ) {
    return undefined;
  }

  return selection;
}

function normalizeTask(task: string): string {
  return task.trim().replace(/\s+/g, " ");
}

function truncateText(value: string): string {
  if (value.length <= MAX_TEXT_CHARS) {
    return value;
  }

  return `${value.slice(0, MAX_TEXT_CHARS)}...`;
}

function toDisplayPath(workspaceRoot: string, sourcePath: string): string {
  if (!path.isAbsolute(sourcePath)) {
    return normalizeSeparators(sourcePath);
  }

  return normalizeSeparators(path.relative(workspaceRoot, sourcePath));
}

function normalizeSeparators(value: string): string {
  return value.split(path.sep).join("/");
}

function dedupeStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function resolveIfExists(targetPath: string): string {
  try {
    return existsSync(targetPath) ? realpathSync(targetPath) : targetPath;
  } catch {
    return targetPath;
  }
}
