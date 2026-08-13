import * as vscode from "vscode";
import * as path from "node:path";

import { createConfigProvider } from "./config";
import { applyRepositoryPolicy, loadRepositoryPolicy } from "./config/policy";
import { createDashboardModel, renderDashboardText } from "./dashboard";
import { registerTokenOptimizerTool } from "./languageModelTool";
import { createDefaultOptimizationPipeline } from "./pipeline";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const configProvider = createConfigProvider({
    get<T>(section: string): T | undefined {
      return vscode.workspace
        .getConfiguration("tokenOptimizer")
        .get<T>(section);
    }
  });
  const workspaceRoot = getWorkspaceRoot();
  let config = configProvider.getConfig();
  if (workspaceRoot) {
    try {
      const policy = await loadRepositoryPolicy(workspaceRoot);
      if (policy.found) {
        config = applyRepositoryPolicy(config, policy.policy);
      }
    } catch (error: unknown) {
      void vscode.window.showWarningMessage(
        error instanceof Error
          ? `Token Optimizer policy ignored: ${error.message}`
          : "Token Optimizer policy could not be loaded."
      );
    }
  }
  const analyticsStoragePath = path.join(
    context.globalStorageUri.fsPath,
    "analytics.json"
  );
  const pipeline = createDefaultOptimizationPipeline({
    config,
    analyticsStoragePath,
    ...(workspaceRoot ? { workspaceRoot } : {})
  });
  const output = vscode.window.createOutputChannel("Token Optimizer");
  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100
  );
  statusBar.text = "TokenOpt: READY";
  statusBar.command = "tokenOptimizer.showOptimizationStatus";
  statusBar.show();

  let lastDashboard = "Token Optimizer is ready.";
  let lastResultText = "No optimization result yet.";

  registerTokenOptimizerTool(context, pipeline, vscode);

  async function analyzeCurrentTask(): Promise<void> {
    const workspaceRoot = getWorkspaceRoot();
    if (!workspaceRoot) {
      await vscode.window.showErrorMessage("Open a workspace to use token_optimizer.");
      return;
    }

    const editor = vscode.window.activeTextEditor;
    const selectedText = editor?.document.getText(editor.selection).trim();
    const taskText = selectedText || await vscode.window.showInputBox({
      prompt: "Describe the current task",
      placeHolder: "Find all references to customer_id"
    });

    if (!taskText) {
      return;
    }

    const activeFile = editor
      ? vscode.workspace.asRelativePath(editor.document.uri.fsPath, false)
      : undefined;
    const request = {
      taskText,
      workspaceRoot,
      activeFiles: activeFile ? [activeFile] : [],
      contextPaths: activeFile ? [activeFile] : []
    } as const;
    const result = await pipeline.analyze(
      selectedText
        ? { ...request, inlineInput: selectedText }
        : request
    );

    lastDashboard = renderDashboardText(
      createDashboardModel({ result })
    );
    lastResultText = formatOptimizationResult(result);
    statusBar.text = `TokenOpt: ${result.modelRouting.recommendedTier}`;

    output.clear();
    output.appendLine(lastDashboard);
    output.show(true);
  }

  async function showDecision(): Promise<void> {
    output.clear();
    output.appendLine(lastResultText);
    output.show(true);
  }

  async function showContextAnalysis(): Promise<void> {
    output.clear();
    output.appendLine(lastResultText);
    output.show(true);
  }

  async function showScriptRegistry(): Promise<void> {
    output.clear();
    output.appendLine("Script Registry");
    for (const line of pipeline.listScriptRegistry()) {
      output.appendLine(`- ${line}`);
    }
    output.show(true);
  }

  async function analyzeInstructions(): Promise<void> {
    const workspaceRoot = getWorkspaceRoot();
    if (!workspaceRoot) {
      await vscode.window.showErrorMessage("Open a workspace to analyze instructions.");
      return;
    }

    const report = await pipeline.analyzeInstructions(workspaceRoot);
    output.clear();
    output.appendLine("Instruction Analysis");
    output.appendLine(`- Files analyzed: ${report.filesAnalyzed.length}`);
    output.appendLine(`- Estimated instruction tokens: ${report.estimatedInstructionTokens.estimatedTokens}`);
    output.appendLine(`- Recommendations: ${report.recommendations.length}`);
    output.show(true);
  }

  async function showLessonsLearned(): Promise<void> {
    const report = await pipeline.getLessonsLearned();
    output.clear();
    output.appendLine("Lessons Learned");
    if (report.recommendations.length === 0) {
      output.appendLine("- No recommendations yet.");
    } else {
      for (const recommendation of report.recommendations.slice(0, 5)) {
        output.appendLine(
          `- ${recommendation.type}: ${recommendation.suggestedAction}`
        );
      }
    }
    output.show(true);
  }

  async function resetTaskContext(): Promise<void> {
    pipeline.resetTaskContext();
    statusBar.text = "TokenOpt: RESET";
    await vscode.window.showInformationMessage("Task context reset.");
  }

  async function showOptimizationStatus(): Promise<void> {
    output.clear();
    output.appendLine(lastDashboard);
    output.show(true);
  }

  async function setup(): Promise<void> {
    const workspaceRoot = getWorkspaceRoot();
    if (!workspaceRoot) {
      await vscode.window.showErrorMessage("Open a workspace to run setup.");
      return;
    }

    const report = await pipeline.inspectSetup(workspaceRoot);
    output.clear();
    output.appendLine("Setup");
    for (const item of report.items) {
      output.appendLine(`- ${item.label}: ${item.status}${item.detail ? ` - ${item.detail}` : ""}`);
    }
    for (const recommendation of report.recommendations) {
      output.appendLine(`- Recommendation: ${recommendation}`);
    }
    output.show(true);
  }

  async function validateSetup(): Promise<void> {
    const workspaceRoot = getWorkspaceRoot();
    if (!workspaceRoot) {
      await vscode.window.showErrorMessage("Open a workspace to validate setup.");
      return;
    }

    const report = await pipeline.validateSetup(workspaceRoot, analyticsStoragePath);
    output.clear();
    output.appendLine("Validate Setup");
    for (const item of report.items) {
      output.appendLine(`- ${item.label}: ${item.status}${item.detail ? ` - ${item.detail}` : ""}`);
    }
    output.show(true);
  }

  context.subscriptions.push(
    output,
    statusBar,
    vscode.commands.registerCommand(
      "tokenOptimizer.analyzeCurrentTask",
      analyzeCurrentTask
    ),
    vscode.commands.registerCommand("tokenOptimizer.showDecision", showDecision),
    vscode.commands.registerCommand(
      "tokenOptimizer.showContextAnalysis",
      showContextAnalysis
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showScriptRegistry",
      showScriptRegistry
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.analyzeInstructions",
      analyzeInstructions
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showLessonsLearned",
      showLessonsLearned
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.resetTaskContext",
      resetTaskContext
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showOptimizationStatus",
      showOptimizationStatus
    ),
    vscode.commands.registerCommand("tokenOptimizer.setup", setup),
    vscode.commands.registerCommand(
      "tokenOptimizer.validateSetup",
      validateSetup
    )
  );
}

export function deactivate(): void {
  // No-op.
}

function getWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function formatOptimizationResult(result: {
  readonly classification: { readonly taskType: string; readonly complexity: string };
  readonly decision: {
    readonly deterministicCandidate: boolean;
    readonly recommendedModelTier: string;
  };
  readonly executionPath: string;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
}): string {
  const lines = [
    "Decision",
    `- Task type: ${result.classification.taskType}`,
    `- Complexity: ${result.classification.complexity}`,
    `- Deterministic candidate: ${result.decision.deterministicCandidate ? "YES" : "NO"}`,
    `- Execution path: ${result.executionPath}`,
    `- Recommended tier: ${result.decision.recommendedModelTier}`
  ];

  for (const warning of result.warnings) {
    lines.push(`- Warning: ${warning}`);
  }
  for (const error of result.errors) {
    lines.push(`- Error: ${error}`);
  }

  return lines.join("\n");
}
