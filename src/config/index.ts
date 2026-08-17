import type { DeepPartial } from "../utils";

export type OptimizerMode = "recommendation" | "active";

export interface FeatureSection {
  readonly enabled: boolean;
}

export interface OptimizerConfig extends FeatureSection {
  readonly mode: OptimizerMode;
  readonly enforceSupportedCapabilitiesOnly: boolean;
}

export interface ClassificationConfig extends FeatureSection {
  readonly maxLikelyFiles: number;
  readonly maxLikelyTools: number;
  readonly maxLikelyMCPs: number;
}

export interface DeterministicExecutionConfig extends FeatureSection {
  readonly preferLocalScripts: boolean;
  readonly allowCaching: boolean;
  readonly maxCandidateCommands: number;
}

export interface ScriptsConfig extends FeatureSection {
  readonly allowWorkspaceScripts: boolean;
  readonly approvedScriptIds: readonly string[];
}

export interface ModelRoutingConfig extends FeatureSection {
  readonly lightweightModel: string;
  readonly standardModel: string;
  readonly advancedModel: string;
  readonly allowAdvancedFallback: boolean;
}

export interface ContextOptimizationConfig extends FeatureSection {
  readonly maxFileSlices: number;
  readonly preferRangeReads: boolean;
  readonly maxSummaryCharacters: number;
  readonly maximumEstimatedTokens: number;
  readonly reservedResponseBudget: number;
  readonly perItemTokenLimit: number;
  readonly wholeFileTokenThreshold: number;
  readonly surroundingLineAllowance: number;
}

export interface TerminalOptimizationConfig extends FeatureSection {
  readonly suggestSafeCommandsOnly: boolean;
  readonly captureCommandPatterns: boolean;
  readonly outputThreshold: number;
  readonly maximumReducedOutputSize: number;
  readonly builtInFallbackEnabled: boolean;
  readonly providerPriority: readonly string[];
}

export interface McpOptimizationConfig extends FeatureSection {
  readonly maxToolsPerTask: number;
  readonly allowRecommendationsOnly: boolean;
  readonly maximumRecommendedMCPs: number;
  readonly workspacePreference: readonly string[];
}

export interface InstructionOptimizationConfig extends FeatureSection {
  readonly trimRedundantInstructions: boolean;
  readonly preferTaskScopedInstructions: boolean;
  readonly maxGlobalInstructionSize: number;
  readonly duplicateDetection: boolean;
  readonly conflictDetection: boolean;
  readonly skillRecommendations: boolean;
  readonly pathSpecificRecommendations: boolean;
}

export interface SessionManagementConfig extends FeatureSection {
  readonly isolateTasks: boolean;
  readonly maxSessionHistoryEntries: number;
}

export interface M365RoutingConfig extends FeatureSection {
  readonly recommendForBusinessWriting: boolean;
  readonly recommendForDocumentTasks: boolean;
  readonly recommendationOnly: boolean;
}

export type OfficeRoutingSource =
  | "TEAM_POLICY"
  | "REPOSITORY_POLICY"
  | "DEVELOPER_SETTING"
  | "DEFAULT";

export type OfficeRoutingEnforcement = "LOCKED" | "OPTIONAL";

export interface OfficeRoutingConfig extends FeatureSection {
  readonly enforced: boolean;
  readonly excel: boolean;
  readonly word: boolean;
  readonly powerPoint: boolean;
  readonly source: OfficeRoutingSource;
  readonly enforcement: OfficeRoutingEnforcement;
}

export interface LessonsLearnedConfig extends FeatureSection {
  readonly maxEntries: number;
  readonly persistWorkspaceLearnings: boolean;
  readonly minimumPatternFrequency: number;
  readonly maximumRecommendations: number;
  readonly confidenceThreshold: number;
}

export interface AnalyticsConfig extends FeatureSection {
  readonly collectLocalMetrics: boolean;
  readonly retainDays: number;
  readonly localStorageEnabled: boolean;
  readonly maximumEvents: number;
  readonly sourceContentStorage: boolean;
}

export interface DashboardConfig extends FeatureSection {
  readonly showStatusBarSummary: boolean;
  readonly refreshIntervalSeconds: number;
}

export interface ExternalToolConfig extends FeatureSection {
  readonly command?: readonly string[];
  readonly baseUrl?: string;
  readonly timeoutMs: number;
  readonly maxOutputSize: number;
}

export interface IntegrationsConfig extends FeatureSection {
  readonly snip: ExternalToolConfig;
  readonly headroom: ExternalToolConfig;
  readonly rtk: ExternalToolConfig;
  readonly caveman: ExternalToolConfig;
  readonly tokenSaver: ExternalToolConfig;
}

export interface TokenOptimizerConfig {
  readonly optimizer: OptimizerConfig;
  readonly classification: ClassificationConfig;
  readonly deterministicExecution: DeterministicExecutionConfig;
  readonly scripts: ScriptsConfig;
  readonly modelRouting: ModelRoutingConfig;
  readonly contextOptimization: ContextOptimizationConfig;
  readonly terminalOptimization: TerminalOptimizationConfig;
  readonly mcpOptimization: McpOptimizationConfig;
  readonly instructionOptimization: InstructionOptimizationConfig;
  readonly sessionManagement: SessionManagementConfig;
  readonly m365Routing: M365RoutingConfig;
  readonly officeRouting: OfficeRoutingConfig;
  readonly lessonsLearned: LessonsLearnedConfig;
  readonly analytics: AnalyticsConfig;
  readonly dashboard: DashboardConfig;
  readonly integrations: IntegrationsConfig;
}

export interface ConfigProvider {
  getConfig(): TokenOptimizerConfig;
}

export interface ConfigurationReader {
  get<T>(section: string): T | undefined;
}

export class ConfigurationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[]
  ) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export const CONFIGURATION_SECTIONS = [
  "optimizer",
  "classification",
  "deterministicExecution",
  "scripts",
  "modelRouting",
  "contextOptimization",
  "terminalOptimization",
  "mcpOptimization",
  "instructionOptimization",
  "sessionManagement",
  "m365Routing",
  "officeRouting",
  "lessonsLearned",
  "analytics",
  "dashboard",
  "integrations"
] as const;

type ConfigurationSection = (typeof CONFIGURATION_SECTIONS)[number];

const DEFAULT_EXTERNAL_TOOL: ExternalToolConfig = {
  enabled: false,
  timeoutMs: 1_000,
  maxOutputSize: 8_192
};

const DEFAULT_CONFIG: TokenOptimizerConfig = {
  optimizer: {
    enabled: true,
    mode: "recommendation",
    enforceSupportedCapabilitiesOnly: true
  },
  classification: {
    enabled: true,
    maxLikelyFiles: 6,
    maxLikelyTools: 4,
    maxLikelyMCPs: 3
  },
  deterministicExecution: {
    enabled: true,
    preferLocalScripts: true,
    allowCaching: true,
    maxCandidateCommands: 5
  },
  scripts: {
    enabled: true,
    allowWorkspaceScripts: false,
    approvedScriptIds: []
  },
  modelRouting: {
    enabled: true,
    lightweightModel: "lightweight",
    standardModel: "standard",
    advancedModel: "advanced",
    allowAdvancedFallback: true
  },
  contextOptimization: {
    enabled: true,
    maxFileSlices: 8,
    preferRangeReads: true,
    maxSummaryCharacters: 1_200,
    maximumEstimatedTokens: 1_600,
    reservedResponseBudget: 400,
    perItemTokenLimit: 700,
    wholeFileTokenThreshold: 220,
    surroundingLineAllowance: 3
  },
  terminalOptimization: {
    enabled: true,
    suggestSafeCommandsOnly: true,
    captureCommandPatterns: true,
    outputThreshold: 600,
    maximumReducedOutputSize: 2_000,
    builtInFallbackEnabled: true,
    providerPriority: ["rtk", "caveman", "token-saver"]
  },
  mcpOptimization: {
    enabled: true,
    maxToolsPerTask: 4,
    allowRecommendationsOnly: true,
    maximumRecommendedMCPs: 2,
    workspacePreference: []
  },
  instructionOptimization: {
    enabled: true,
    trimRedundantInstructions: true,
    preferTaskScopedInstructions: true,
    maxGlobalInstructionSize: 800,
    duplicateDetection: true,
    conflictDetection: true,
    skillRecommendations: true,
    pathSpecificRecommendations: true
  },
  sessionManagement: {
    enabled: true,
    isolateTasks: true,
    maxSessionHistoryEntries: 20
  },
  m365Routing: {
    enabled: true,
    recommendForBusinessWriting: true,
    recommendForDocumentTasks: true,
    recommendationOnly: true
  },
  officeRouting: {
    enabled: false,
    enforced: false,
    excel: true,
    word: true,
    powerPoint: true,
    source: "DEFAULT",
    enforcement: "OPTIONAL"
  },
  lessonsLearned: {
    enabled: false,
    maxEntries: 200,
    persistWorkspaceLearnings: false,
    minimumPatternFrequency: 3,
    maximumRecommendations: 5,
    confidenceThreshold: 0.7
  },
  analytics: {
    enabled: true,
    collectLocalMetrics: true,
    retainDays: 14,
    localStorageEnabled: true,
    maximumEvents: 500,
    sourceContentStorage: false
  },
  dashboard: {
    enabled: true,
    showStatusBarSummary: true,
    refreshIntervalSeconds: 30
  },
  integrations: {
    enabled: true,
    snip: DEFAULT_EXTERNAL_TOOL,
    headroom: DEFAULT_EXTERNAL_TOOL,
    rtk: DEFAULT_EXTERNAL_TOOL,
    caveman: DEFAULT_EXTERNAL_TOOL,
    tokenSaver: DEFAULT_EXTERNAL_TOOL
  }
};

export function createDefaultConfig(): TokenOptimizerConfig {
  return deepClone(DEFAULT_CONFIG);
}

export function createConfigProvider(
  reader?: ConfigurationReader,
  baseConfig: TokenOptimizerConfig = createDefaultConfig()
): ConfigProvider {
  return {
    getConfig(): TokenOptimizerConfig {
      return loadConfig(reader, baseConfig);
    }
  };
}

export function loadConfig(
  reader?: ConfigurationReader,
  baseConfig: TokenOptimizerConfig = createDefaultConfig()
): TokenOptimizerConfig {
  const overrides = readConfigurationOverrides(reader);
  const merged = normalizeOfficeRoutingSource(
    mergeConfig(baseConfig, overrides),
    overrides.officeRouting ? "DEVELOPER_SETTING" : undefined
  );
  validateConfig(merged);
  return merged;
}

export function readConfigurationOverrides(
  reader?: ConfigurationReader
): DeepPartial<TokenOptimizerConfig> {
  if (!reader) {
    return {};
  }

  const overrides: Record<string, unknown> = {};

  for (const section of CONFIGURATION_SECTIONS) {
    const value = reader.get<DeepPartial<TokenOptimizerConfig[ConfigurationSection]>>(
      section
    );

    if (value !== undefined) {
      overrides[section] = value;
    }
  }

  return overrides as DeepPartial<TokenOptimizerConfig>;
}

export function mergeConfig(
  baseConfig: TokenOptimizerConfig,
  overrides: DeepPartial<TokenOptimizerConfig>
): TokenOptimizerConfig {
  return deepMerge(baseConfig, overrides);
}

export function validateConfig(config: TokenOptimizerConfig): void {
  const issues: string[] = [];

  expectBoolean(issues, "optimizer.enabled", config.optimizer.enabled);
  expectBoolean(issues, "optimizer.enforceSupportedCapabilitiesOnly", config.optimizer.enforceSupportedCapabilitiesOnly);
  expectOneOf(
    issues,
    "optimizer.mode",
    config.optimizer.mode,
    ["recommendation", "active"]
  );

  expectPositiveInt(issues, "classification.maxLikelyFiles", config.classification.maxLikelyFiles, 1);
  expectPositiveInt(issues, "classification.maxLikelyTools", config.classification.maxLikelyTools, 1);
  expectPositiveInt(issues, "classification.maxLikelyMCPs", config.classification.maxLikelyMCPs, 0);

  expectBoolean(issues, "deterministicExecution.preferLocalScripts", config.deterministicExecution.preferLocalScripts);
  expectBoolean(issues, "deterministicExecution.allowCaching", config.deterministicExecution.allowCaching);
  expectPositiveInt(issues, "deterministicExecution.maxCandidateCommands", config.deterministicExecution.maxCandidateCommands, 1);

  expectBoolean(issues, "scripts.allowWorkspaceScripts", config.scripts.allowWorkspaceScripts);
  expectStringArray(issues, "scripts.approvedScriptIds", config.scripts.approvedScriptIds);

  expectNonEmptyString(issues, "modelRouting.lightweightModel", config.modelRouting.lightweightModel);
  expectNonEmptyString(issues, "modelRouting.standardModel", config.modelRouting.standardModel);
  expectNonEmptyString(issues, "modelRouting.advancedModel", config.modelRouting.advancedModel);
  expectBoolean(issues, "modelRouting.allowAdvancedFallback", config.modelRouting.allowAdvancedFallback);

  expectPositiveInt(issues, "contextOptimization.maxFileSlices", config.contextOptimization.maxFileSlices, 1);
  expectBoolean(issues, "contextOptimization.preferRangeReads", config.contextOptimization.preferRangeReads);
  expectPositiveInt(issues, "contextOptimization.maxSummaryCharacters", config.contextOptimization.maxSummaryCharacters, 100);
  expectPositiveInt(issues, "contextOptimization.maximumEstimatedTokens", config.contextOptimization.maximumEstimatedTokens, 100);
  expectPositiveInt(issues, "contextOptimization.reservedResponseBudget", config.contextOptimization.reservedResponseBudget, 0);
  expectPositiveInt(issues, "contextOptimization.perItemTokenLimit", config.contextOptimization.perItemTokenLimit, 1);
  expectPositiveInt(issues, "contextOptimization.wholeFileTokenThreshold", config.contextOptimization.wholeFileTokenThreshold, 1);
  expectPositiveInt(issues, "contextOptimization.surroundingLineAllowance", config.contextOptimization.surroundingLineAllowance, 0);

  expectBoolean(issues, "terminalOptimization.suggestSafeCommandsOnly", config.terminalOptimization.suggestSafeCommandsOnly);
  expectBoolean(issues, "terminalOptimization.captureCommandPatterns", config.terminalOptimization.captureCommandPatterns);
  expectPositiveInt(issues, "terminalOptimization.outputThreshold", config.terminalOptimization.outputThreshold, 1);
  expectPositiveInt(issues, "terminalOptimization.maximumReducedOutputSize", config.terminalOptimization.maximumReducedOutputSize, 1);
  expectBoolean(issues, "terminalOptimization.builtInFallbackEnabled", config.terminalOptimization.builtInFallbackEnabled);
  expectStringArray(issues, "terminalOptimization.providerPriority", config.terminalOptimization.providerPriority);

  expectPositiveInt(issues, "mcpOptimization.maxToolsPerTask", config.mcpOptimization.maxToolsPerTask, 0);
  expectBoolean(issues, "mcpOptimization.allowRecommendationsOnly", config.mcpOptimization.allowRecommendationsOnly);
  expectPositiveInt(issues, "mcpOptimization.maximumRecommendedMCPs", config.mcpOptimization.maximumRecommendedMCPs, 0);
  expectStringArray(issues, "mcpOptimization.workspacePreference", config.mcpOptimization.workspacePreference);

  expectBoolean(issues, "instructionOptimization.trimRedundantInstructions", config.instructionOptimization.trimRedundantInstructions);
  expectBoolean(issues, "instructionOptimization.preferTaskScopedInstructions", config.instructionOptimization.preferTaskScopedInstructions);
  expectPositiveInt(issues, "instructionOptimization.maxGlobalInstructionSize", config.instructionOptimization.maxGlobalInstructionSize, 1);
  expectBoolean(issues, "instructionOptimization.duplicateDetection", config.instructionOptimization.duplicateDetection);
  expectBoolean(issues, "instructionOptimization.conflictDetection", config.instructionOptimization.conflictDetection);
  expectBoolean(issues, "instructionOptimization.skillRecommendations", config.instructionOptimization.skillRecommendations);
  expectBoolean(issues, "instructionOptimization.pathSpecificRecommendations", config.instructionOptimization.pathSpecificRecommendations);

  expectBoolean(issues, "sessionManagement.isolateTasks", config.sessionManagement.isolateTasks);
  expectPositiveInt(issues, "sessionManagement.maxSessionHistoryEntries", config.sessionManagement.maxSessionHistoryEntries, 1);

  expectBoolean(issues, "m365Routing.recommendForBusinessWriting", config.m365Routing.recommendForBusinessWriting);
  expectBoolean(issues, "m365Routing.recommendForDocumentTasks", config.m365Routing.recommendForDocumentTasks);
  expectBoolean(issues, "m365Routing.recommendationOnly", config.m365Routing.recommendationOnly);

  expectBoolean(issues, "officeRouting.enabled", config.officeRouting.enabled);
  expectBoolean(issues, "officeRouting.enforced", config.officeRouting.enforced);
  expectBoolean(issues, "officeRouting.excel", config.officeRouting.excel);
  expectBoolean(issues, "officeRouting.word", config.officeRouting.word);
  expectBoolean(issues, "officeRouting.powerPoint", config.officeRouting.powerPoint);
  expectOneOf(
    issues,
    "officeRouting.source",
    config.officeRouting.source,
    ["TEAM_POLICY", "REPOSITORY_POLICY", "DEVELOPER_SETTING", "DEFAULT"]
  );
  expectOneOf(
    issues,
    "officeRouting.enforcement",
    config.officeRouting.enforcement,
    ["LOCKED", "OPTIONAL"]
  );

  expectPositiveInt(issues, "lessonsLearned.maxEntries", config.lessonsLearned.maxEntries, 0);
  expectBoolean(issues, "lessonsLearned.persistWorkspaceLearnings", config.lessonsLearned.persistWorkspaceLearnings);
  expectPositiveInt(issues, "lessonsLearned.minimumPatternFrequency", config.lessonsLearned.minimumPatternFrequency, 1);
  expectPositiveInt(issues, "lessonsLearned.maximumRecommendations", config.lessonsLearned.maximumRecommendations, 1);
  expectUnitInterval(issues, "lessonsLearned.confidenceThreshold", config.lessonsLearned.confidenceThreshold);

  expectBoolean(issues, "analytics.collectLocalMetrics", config.analytics.collectLocalMetrics);
  expectPositiveInt(issues, "analytics.retainDays", config.analytics.retainDays, 1);
  expectBoolean(issues, "analytics.localStorageEnabled", config.analytics.localStorageEnabled);
  expectPositiveInt(issues, "analytics.maximumEvents", config.analytics.maximumEvents, 1);
  expectBoolean(issues, "analytics.sourceContentStorage", config.analytics.sourceContentStorage);

  expectBoolean(issues, "dashboard.showStatusBarSummary", config.dashboard.showStatusBarSummary);
  expectPositiveInt(issues, "dashboard.refreshIntervalSeconds", config.dashboard.refreshIntervalSeconds, 5);

  validateExternalTool(issues, "integrations.snip", config.integrations.snip);
  validateExternalTool(issues, "integrations.headroom", config.integrations.headroom);
  validateExternalTool(issues, "integrations.rtk", config.integrations.rtk);
  validateExternalTool(issues, "integrations.caveman", config.integrations.caveman);
  validateExternalTool(issues, "integrations.tokenSaver", config.integrations.tokenSaver);

  if (issues.length > 0) {
    throw new ConfigurationError("Invalid token_optimizer configuration.", issues);
  }
}

export function normalizeOfficeRoutingSource(
  config: TokenOptimizerConfig,
  source?: OfficeRoutingSource
): TokenOptimizerConfig {
  const effectiveSource = source ?? config.officeRouting.source;
  const enforcement: OfficeRoutingEnforcement =
    config.officeRouting.enforced || config.officeRouting.enforcement === "LOCKED"
      ? "LOCKED"
      : "OPTIONAL";

  return {
    ...config,
    officeRouting: {
      ...config.officeRouting,
      source: effectiveSource,
      enforced: enforcement === "LOCKED",
      enforcement
    }
  };
}

function validateExternalTool(
  issues: string[],
  path: string,
  tool: ExternalToolConfig
): void {
  expectBoolean(issues, `${path}.enabled`, tool.enabled);
  expectPositiveInt(issues, `${path}.timeoutMs`, tool.timeoutMs, 1);
  expectPositiveInt(issues, `${path}.maxOutputSize`, tool.maxOutputSize, 1);

  if (tool.command !== undefined) {
    expectStringArray(issues, `${path}.command`, tool.command);
  }

  if (tool.baseUrl !== undefined) {
    expectNonEmptyString(issues, `${path}.baseUrl`, tool.baseUrl);
  }
}

function expectBoolean(
  issues: string[],
  path: string,
  value: unknown
): void {
  if (typeof value !== "boolean") {
    issues.push(`${path} must be a boolean.`);
  }
}

function expectOneOf(
  issues: string[],
  path: string,
  value: unknown,
  allowed: readonly string[]
): void {
  if (typeof value !== "string" || !allowed.includes(value)) {
    issues.push(`${path} must be one of: ${allowed.join(", ")}.`);
  }
}

function expectPositiveInt(
  issues: string[],
  path: string,
  value: unknown,
  minimum: number
): void {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < minimum
  ) {
    issues.push(`${path} must be an integer >= ${minimum}.`);
  }
}

function expectStringArray(
  issues: string[],
  path: string,
  value: unknown
): void {
  if (
    !Array.isArray(value) ||
    value.some((item) => typeof item !== "string" || item.length === 0)
  ) {
    issues.push(`${path} must be an array of non-empty strings.`);
  }
}

function expectNonEmptyString(
  issues: string[],
  path: string,
  value: unknown
): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    issues.push(`${path} must be a non-empty string.`);
  }
}

function expectUnitInterval(
  issues: string[],
  path: string,
  value: unknown
): void {
  if (typeof value !== "number" || Number.isNaN(value) || value < 0 || value > 1) {
    issues.push(`${path} must be a number between 0 and 1.`);
  }
}

function deepClone<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => deepClone(entry)) as T;
  }

  if (isRecord(value)) {
    const clone: Record<string, unknown> = {};

    for (const [key, entry] of Object.entries(value)) {
      clone[key] = deepClone(entry);
    }

    return clone as T;
  }

  return value;
}

function deepMerge<T>(base: T, override: DeepPartial<T>): T {
  if (!isRecord(base) || !isRecord(override)) {
    return (override === undefined ? base : override) as T;
  }

  const merged: Record<string, unknown> = { ...base };

  for (const [key, overrideValue] of Object.entries(override)) {
    if (overrideValue === undefined) {
      continue;
    }

    const baseValue = merged[key];

    if (Array.isArray(overrideValue)) {
      merged[key] = [...overrideValue];
      continue;
    }

    if (isRecord(baseValue) && isRecord(overrideValue)) {
      merged[key] = deepMerge(baseValue, overrideValue);
      continue;
    }

    merged[key] = overrideValue;
  }

  return merged as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
