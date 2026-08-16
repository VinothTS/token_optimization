import * as vscode from "vscode";
import * as fs from "node:fs/promises";
import * as path from "node:path";

import { createConfigProvider } from "./config";
import { applyRepositoryPolicy, loadRepositoryPolicy } from "./config/policy";
import {
  createDashboardModel,
  createSLTDashboardModel,
  createSLTSummaryPayload,
  renderDashboardText,
  renderSLTDashboardHtml,
  renderSLTDashboardText,
  renderSLTReportMarkdown
} from "./dashboard";
import {
  createAnalyticsService,
  renderBenchmarkMarkdown,
  renderBenchmarkSummary,
  renderMetricsSummary,
  renderTeamScaleProjection,
  renderBenchmarkRunbook,
  type TeamScaleProjectionInput
} from "./analytics";
import { registerTokenOptimizerTool } from "./languageModelTool";
import { createDefaultOptimizationPipeline } from "./pipeline";
import { createOptimizationRuntimeState } from "./runtimeState";

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = vscode.window.createOutputChannel("Token Optimizer");
  output.appendLine("extension activated");
  const configProvider = createConfigProvider({
    get<T>(section: string): T | undefined {
      return vscode.workspace
        .getConfiguration("tokenOptimizer")
        .get<T>(section);
    }
  });
  const workspaceRoot = getWorkspaceRoot();
  output.appendLine(`active workspace resolved: ${workspaceRoot ? "yes" : "no"}`);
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
  const analyticsService = createAnalyticsService(config, analyticsStoragePath);
  const pipeline = createDefaultOptimizationPipeline({
    config,
    analyticsStoragePath,
    analyticsService,
    ...(workspaceRoot ? { workspaceRoot } : {})
  });
  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100
  );
  statusBar.text = "TokenOpt: READY";
  statusBar.command = "tokenOptimizer.showOptimizationStatus";
  statusBar.show();

  const runtimeState = createOptimizationRuntimeState();

  registerTokenOptimizerTool(context, pipeline, vscode, {
    onInvocationStarted(): void {
      output.appendLine("LM tool invocation started");
      output.appendLine(`active workspace resolved: ${getWorkspaceRoot() ? "yes" : "no"}`);
      output.appendLine("repository discovery started");
    },
    onInvocationSucceeded(result): void {
      const state = updateSharedResultState(result);
      const analyticsRecord = result.analyticsRecord;
      output.appendLine(
        `candidate file count=${result.runMetric?.candidateFiles.value ?? 0}`
      );
      output.appendLine(
        `files inspected count=${result.runMetric?.filesInspected.value ?? 0}`
      );
      output.appendLine(
        `files selected count=${result.runMetric?.filesSelected.value ?? 0}`
      );
      output.appendLine(
        `context before estimate=${formatLoggedMetric(result.estimatedContextBefore)}`
      );
      output.appendLine(
        `context after estimate=${formatLoggedMetric(result.estimatedContextAfter)}`
      );
      output.appendLine(
        `analytics status=${analyticsRecord?.status.reason ?? analyticsService.getStatus().reason}`
      );
      output.appendLine(
        `pipeline completed runId=${result.runMetric?.runId ?? "N/A"} taskType=${result.classification.taskType} executionPath=${result.executionPath}`
      );
      output.appendLine(
        `shared state updated runId=${result.runMetric?.runId ?? "N/A"} taskType=${result.classification.taskType} executionPath=${result.executionPath}`
      );
      output.appendLine(`analytics write started runId=${result.runMetric?.runId ?? "N/A"}`);
      if (analyticsRecord?.persisted) {
        output.appendLine(
          `analytics write completed runId=${result.runMetric?.runId ?? "N/A"} storedRunCount=${analyticsRecord.storedRunCount}`
        );
      } else {
        output.appendLine(
          `analytics write skipped runId=${result.runMetric?.runId ?? "N/A"} reason=${analyticsRecord?.status.reason ?? analyticsService.getStatus().reason}`
        );
      }
      statusBar.text = `TokenOpt: ${state.result.modelRouting.recommendedTier}`;
    }
  });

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
    const state = updateSharedResultState(result);
    statusBar.text = `TokenOpt: ${state.result.modelRouting.recommendedTier}`;

    output.clear();
    output.appendLine(state.dashboardText);
    output.show(true);
  }

  async function showDecision(): Promise<void> {
    output.clear();
    output.appendLine(
      runtimeState.getLastRun()?.decisionText ?? "No optimization result yet."
    );
    output.show(true);
  }

  async function showContextAnalysis(): Promise<void> {
    output.clear();
    output.appendLine(
      runtimeState.getLastRun()?.contextAnalysisText ?? "No optimization result yet."
    );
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
    runtimeState.reset();
    statusBar.text = "TokenOpt: RESET";
    await vscode.window.showInformationMessage("Task context reset.");
  }

  async function showOptimizationStatus(): Promise<void> {
    output.clear();
    output.appendLine(
      runtimeState.getLastRun()?.dashboardText ?? "Token Optimizer is ready."
    );
    output.show(true);
  }

  async function showMetricsSummary(): Promise<void> {
    output.clear();
    output.appendLine("analytics read started");
    const report = await pipeline.getMetricsReport();
    output.appendLine(`stored run count=${report.storedRunCount}`);
    output.appendLine("aggregation completed");
    output.appendLine(renderMetricsSummary(report));
    output.show(true);
  }

  async function exportMetrics(): Promise<void> {
    const payload = await pipeline.exportMetrics();
    const exportPath = path.join(
      context.globalStorageUri.fsPath,
      "token-optimizer-metrics.json"
    );
    await fs.mkdir(path.dirname(exportPath), { recursive: true });
    await fs.writeFile(exportPath, JSON.stringify(payload, null, 2), "utf8");

    output.clear();
    output.appendLine("Metrics Export");
    output.appendLine(`- Path: ${exportPath}`);
    output.appendLine(`- Schema Version: ${payload.schemaVersion}`);
    output.show(true);
  }

  async function importBenchmarkRuns(): Promise<void> {
    const [selection] = (await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { JSON: ["json"] },
      openLabel: "Import Benchmark Runs"
    })) ?? [];

    if (!selection) {
      return;
    }

    const raw = await fs.readFile(selection.fsPath, "utf8");
    const payload = JSON.parse(raw) as unknown;
    const result = await pipeline.importBenchmarkRuns(payload);

    output.clear();
    output.appendLine("Benchmark Import");
    output.appendLine(`- Imported: ${result.importedRuns}`);
    output.appendLine(`- Rejected: ${result.rejectedRuns}`);
    for (const error of result.errors.slice(0, 10)) {
      output.appendLine(`- Error: ${error}`);
    }
    output.show(true);
  }

  async function showBaselineComparison(): Promise<void> {
    const report = await pipeline.getBenchmarkReport();
    output.clear();
    output.appendLine(renderBenchmarkSummary(report));
    output.show(true);
  }

  async function recordBenchmarkQuality(): Promise<void> {
    const [selection] = (await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { JSON: ["json"] },
      openLabel: "Record Benchmark Quality"
    })) ?? [];

    if (!selection) {
      return;
    }

    const raw = await fs.readFile(selection.fsPath, "utf8");
    const payload = JSON.parse(raw) as unknown;
    const result = await pipeline.recordBenchmarkQuality(payload);

    output.clear();
    output.appendLine("Benchmark Quality");
    output.appendLine(`- Updated: ${result.updatedRuns}`);
    output.appendLine(`- Rejected: ${result.rejectedRuns}`);
    for (const error of result.errors.slice(0, 10)) {
      output.appendLine(`- Error: ${error}`);
    }
    output.show(true);
  }

  async function showQualitySummary(): Promise<void> {
    const report = await pipeline.getBenchmarkReport();
    output.clear();
    output.appendLine(renderBenchmarkSummary(report));
    output.show(true);
  }

  async function showProductivitySummary(): Promise<void> {
    const report = await pipeline.getBenchmarkReport();
    output.clear();
    output.appendLine(renderBenchmarkSummary(report));
    output.show(true);
  }

  async function createBenchmarkExperiment(): Promise<void> {
    const workspaceRoot = getWorkspaceRoot();
    const experimentName = await vscode.window.showInputBox({
      prompt: "Benchmark experiment name",
      placeHolder: "Phase 6 benchmark"
    });
    if (!experimentName) {
      return;
    }
    const targetRepetitions = await promptForNumber({
      prompt: "Target repetitions",
      placeHolder: "5",
      value: "5"
    });
    if (targetRepetitions === undefined) {
      return;
    }

    const experiment = await pipeline.createBenchmarkExperiment({
      experimentName,
      targetRepetitions,
      ...(workspaceRoot ? { workspaceRoot } : {}),
      vscodeVersion: vscode.version
    });

    output.clear();
    output.appendLine("Benchmark Experiment");
    output.appendLine(`- ID: ${experiment.experimentId}`);
    output.appendLine(`- Name: ${experiment.experimentName}`);
    output.appendLine(`- Repetitions: ${experiment.targetRepetitions}`);
    output.show(true);
  }

  async function showBenchmarkProgress(): Promise<void> {
    const experiment = await selectBenchmarkExperiment();
    if (!experiment) {
      return;
    }

    const report = await pipeline.getBenchmarkReport({ experimentId: experiment.experimentId });
    output.clear();
    output.appendLine(renderBenchmarkSummary(report));
    if (report.completion) {
      output.appendLine("");
      output.appendLine("Experiment Progress");
      output.appendLine(`- Expected Runs: ${report.completion.expectedRuns}`);
      output.appendLine(`- Recorded Runs: ${report.completion.recordedRuns}`);
      output.appendLine(`- Missing Runs: ${report.completion.missingRuns}`);
      output.appendLine(
        `- Completion: ${report.completion.benchmarkCompletionPercent?.toFixed(1) ?? "N/A"}%`
      );
    }
    output.show(true);
  }

  async function showScaleProjection(): Promise<void> {
    const projection = await promptForScaleProjection();
    if (!projection) {
      return;
    }

    const report = await pipeline.getBenchmarkReport({ projection });
    output.clear();
    if (report.scaleProjection) {
      output.appendLine(renderTeamScaleProjection(report.scaleProjection));
    } else {
      output.appendLine("Scale projection unavailable.");
    }
    output.show(true);
  }

  async function exportScaleProjection(): Promise<void> {
    const projection = await promptForScaleProjection();
    if (!projection) {
      return;
    }

    const payload = await pipeline.exportBenchmark({ projection });
    const exportPath = path.join(
      context.globalStorageUri.fsPath,
      "token-optimizer-scale-projection.json"
    );
    await fs.mkdir(path.dirname(exportPath), { recursive: true });
    await fs.writeFile(exportPath, JSON.stringify(payload, null, 2), "utf8");

    output.clear();
    output.appendLine("Scale Projection Export");
    output.appendLine(`- Path: ${exportPath}`);
    output.appendLine(`- Schema Version: ${payload.schemaVersion}`);
    output.show(true);
  }

  async function exportBenchmark(): Promise<void> {
    const payload = await pipeline.exportBenchmark();
    const exportPath = path.join(
      context.globalStorageUri.fsPath,
      "token-optimizer-benchmark.json"
    );
    await fs.mkdir(path.dirname(exportPath), { recursive: true });
    await fs.writeFile(exportPath, JSON.stringify(payload, null, 2), "utf8");

    output.clear();
    output.appendLine("Benchmark Export");
    output.appendLine(`- Path: ${exportPath}`);
    output.appendLine(`- Schema Version: ${payload.schemaVersion}`);
    output.show(true);
  }

  async function exportBenchmarkReport(): Promise<void> {
    const experiment = await selectBenchmarkExperiment();
    if (!experiment) {
      return;
    }

    const report = await pipeline.getBenchmarkReport({ experimentId: experiment.experimentId });
    const payload = await pipeline.exportBenchmark({
      experimentId: experiment.experimentId,
      includeRuns: true,
      includePairs: true
    });
    const baseDir = path.join(
      context.globalStorageUri.fsPath,
      experiment.experimentId
    );
    await fs.mkdir(baseDir, { recursive: true });
    await fs.writeFile(
      path.join(baseDir, "benchmark-results.json"),
      JSON.stringify(payload, null, 2),
      "utf8"
    );
    await fs.writeFile(
      path.join(baseDir, "benchmark-summary.json"),
      JSON.stringify(
        {
          summary: payload.summary,
          aggregates: payload.aggregates,
          completion: payload.completion,
          evidenceCoverage: payload.evidenceCoverage,
          confidence: payload.confidence,
          hypothesis: payload.hypothesis,
          summaryTable: payload.summaryTable
        },
        null,
        2
      ),
      "utf8"
    );
    await fs.writeFile(
      path.join(baseDir, "BENCHMARK.md"),
      report.markdownReport ?? renderBenchmarkMarkdown(report),
      "utf8"
    );
    await fs.writeFile(
      path.join(baseDir, "RUNBOOK.md"),
      report.runbook ?? renderBenchmarkRunbook(report),
      "utf8"
    );

    output.clear();
    output.appendLine("Benchmark Report Export");
    output.appendLine(`- Directory: ${baseDir}`);
    output.show(true);
  }

  async function showSLTDashboard(): Promise<void> {
    const experiment = await selectBenchmarkExperiment();
    if (!experiment) {
      return;
    }

    const projection = await promptForScaleProjection();
    if (!projection) {
      return;
    }

    const report = await pipeline.getBenchmarkReport({
      experimentId: experiment.experimentId,
      projection
    });
    const model = createSLTDashboardModel(report);
    const panel = vscode.window.createWebviewPanel(
      "tokenOptimizerSltDashboard",
      `SLT Dashboard: ${experiment.experimentName}`,
      vscode.ViewColumn.Active,
      { enableScripts: false }
    );
    panel.webview.html = renderSLTDashboardHtml(model);

    output.clear();
    output.appendLine(renderSLTDashboardText(model));
    output.show(true);
  }

  async function exportSLTReport(): Promise<void> {
    const experiment = await selectBenchmarkExperiment();
    if (!experiment) {
      return;
    }

    const projection = await promptForScaleProjection();
    if (!projection) {
      return;
    }

    const report = await pipeline.getBenchmarkReport({
      experimentId: experiment.experimentId,
      projection
    });
    const model = createSLTDashboardModel(report);
    const baseDir = path.join(
      context.globalStorageUri.fsPath,
      experiment.experimentId
    );
    await fs.mkdir(baseDir, { recursive: true });
    await fs.writeFile(
      path.join(baseDir, "SLT-REPORT.md"),
      renderSLTReportMarkdown(model),
      "utf8"
    );
    await fs.writeFile(
      path.join(baseDir, "slt-summary.json"),
      JSON.stringify(createSLTSummaryPayload(model), null, 2),
      "utf8"
    );
    await fs.writeFile(
      path.join(baseDir, "slt-dashboard.html"),
      renderSLTDashboardHtml(model),
      "utf8"
    );

    output.clear();
    output.appendLine("SLT Report Export");
    output.appendLine(`- Directory: ${baseDir}`);
    output.appendLine("- Files: SLT-REPORT.md, slt-summary.json, slt-dashboard.html");
    output.show(true);
  }

  async function selectBenchmarkExperiment() {
    const experiments = await pipeline.listBenchmarkExperiments();
    if (experiments.length === 0) {
      await vscode.window.showWarningMessage("No benchmark experiments found.");
      return undefined;
    }

    if (experiments.length === 1) {
      return experiments[0];
    }

    const selected = await vscode.window.showQuickPick(
      experiments.map((experiment) => ({
        label: experiment.experimentName,
        description: experiment.experimentId,
        experiment
      })),
      { placeHolder: "Select a benchmark experiment" }
    );

    return selected?.experiment;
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
    vscode.commands.registerCommand(
      "tokenOptimizer.showMetricsSummary",
      showMetricsSummary
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.exportMetrics",
      exportMetrics
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.importBenchmarkRuns",
      importBenchmarkRuns
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showBaselineComparison",
      showBaselineComparison
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.recordBenchmarkQuality",
      recordBenchmarkQuality
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showQualitySummary",
      showQualitySummary
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showProductivitySummary",
      showProductivitySummary
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.createBenchmarkExperiment",
      createBenchmarkExperiment
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showBenchmarkProgress",
      showBenchmarkProgress
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showScaleProjection",
      showScaleProjection
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.exportBenchmark",
      exportBenchmark
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.exportScaleProjection",
      exportScaleProjection
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.exportBenchmarkReport",
      exportBenchmarkReport
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.showSLTDashboard",
      showSLTDashboard
    ),
    vscode.commands.registerCommand(
      "tokenOptimizer.exportSLTReport",
      exportSLTReport
    ),
    vscode.commands.registerCommand("tokenOptimizer.setup", setup),
    vscode.commands.registerCommand(
      "tokenOptimizer.validateSetup",
      validateSetup
    )
  );

  function updateSharedResultState(result: Parameters<typeof runtimeState.update>[0]) {
    return runtimeState.update(result);
  }
}

export function deactivate(): void {
  // No-op.
}

function getWorkspaceRoot(): string | undefined {
  const activePath = vscode.window.activeTextEditor?.document.uri.fsPath;
  if (activePath) {
    const folder = vscode.workspace.getWorkspaceFolder(
      vscode.Uri.file(activePath)
    );
    if (folder) {
      return folder.uri.fsPath;
    }
  }

  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function formatLoggedMetric(metric: { readonly value: number; readonly quality: string }): string {
  return `${metric.value} (${metric.quality})`;
}

async function promptForScaleProjection():
  Promise<TeamScaleProjectionInput | undefined> {
  const developerCount = await promptForNumber({
    prompt: "Developer count",
    placeHolder: "100",
    value: "100"
  });
  if (developerCount === undefined) {
    return undefined;
  }
  const tasksPerDeveloperPerDay = await promptForNumber({
    prompt: "Tasks per developer per day",
    placeHolder: "10",
    value: "10"
  });
  if (tasksPerDeveloperPerDay === undefined) {
    return undefined;
  }
  const workingDaysPerMonth = await promptForNumber({
    prompt: "Working days per month",
    placeHolder: "20",
    value: "20"
  });
  if (workingDaysPerMonth === undefined) {
    return undefined;
  }
  const adoptionRatePercent = await promptForNumber({
    prompt: "Adoption rate percent",
    placeHolder: "70",
    value: "70"
  });
  if (adoptionRatePercent === undefined) {
    return undefined;
  }
  const optimizerUsageRatePercent = await promptForNumber({
    prompt: "Optimizer usage rate percent",
    placeHolder: "60",
    value: "60"
  });
  if (optimizerUsageRatePercent === undefined) {
    return undefined;
  }

  return {
    scenarioId: inferScenarioId(developerCount),
    developerCount,
    tasksPerDeveloperPerDay,
    workingDaysPerMonth,
    adoptionRatePercent,
    optimizerUsageRatePercent
  };
}

async function promptForNumber(input: {
  readonly prompt: string;
  readonly placeHolder: string;
  readonly value: string;
}): Promise<number | undefined> {
  const result = await vscode.window.showInputBox(input);
  if (result === undefined) {
    return undefined;
  }
  const value = Number(result);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${input.prompt} must be a non-negative number.`);
  }
  return value;
}

function inferScenarioId(developerCount: number): TeamScaleProjectionInput["scenarioId"] {
  if (developerCount === 50) return "SMALL_TEAM";
  if (developerCount === 100) return "MEDIUM_TEAM";
  if (developerCount === 500) return "LARGE_TEAM";
  if (developerCount === 1000) return "ENTERPRISE";
  return "CUSTOM";
}
