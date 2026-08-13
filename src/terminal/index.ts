import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";

import type { ExternalToolConfig, TerminalOptimizationConfig, TokenOptimizerConfig } from "../config";
import type {
  ExternalToolCapability,
  ExternalToolStatus,
  IntegrationAdapter,
  IntegrationName
} from "../integrations";

const execFileAsync = promisify(execFile);

export type ToolCapability = Extract<
  ExternalToolCapability,
  | "COMMAND_OUTPUT_REDUCTION"
  | "LOG_REDUCTION"
  | "DIFF_REDUCTION"
  | "STRUCTURED_OUTPUT"
  | "SOURCE_READ_REDUCTION"
  | "TEST_OUTPUT_REDUCTION"
>;

export interface TerminalCommand {
  readonly executable: string;
  readonly args: readonly string[];
  readonly cwd?: string;
}

export interface CommandOptimizationRequest {
  readonly command: TerminalCommand;
  readonly stdout: string;
  readonly stderr: string;
  readonly exitCode: number;
  readonly workspaceRoot?: string;
  readonly requiredCapability?: ToolCapability;
}

export interface CommandOptimizationAnalytics {
  readonly providerSelected?: IntegrationName;
  readonly capabilityRequested: ToolCapability;
  readonly originalEstimatedSize: number;
  readonly reducedEstimatedSize: number;
  readonly fallbackUsed: boolean;
  readonly success: boolean;
}

export interface CommandOptimizationResult {
  readonly command: TerminalCommand;
  readonly capability: ToolCapability;
  readonly exitCode: number;
  readonly optimizedStdout: string;
  readonly stderr: string;
  readonly providerStatuses: readonly ExternalToolStatus[];
  readonly analytics: CommandOptimizationAnalytics;
  readonly fallbackUsed: boolean;
}

export interface CommandOutputOptimizer {
  optimize(
    request: CommandOptimizationRequest
  ): Promise<CommandOptimizationResult>;
}

export interface TerminalExecutor {
  runApproved(command: TerminalCommand): Promise<number>;
}

export interface CommandOutputProvider extends IntegrationAdapter {
  readonly capabilities: readonly ToolCapability[];
  getStatus(capability: ToolCapability): Promise<ExternalToolStatus>;
  optimizeOutput(
    request: CommandOptimizationRequest
  ): Promise<CommandProviderResult>;
}

export interface CommandProviderResult {
  readonly output?: string;
  readonly status: ExternalToolStatus;
}

interface CommandProviderContract {
  readonly probeArgs?: readonly string[];
  readonly versionArgs?: readonly string[];
  readonly buildArgs:
    (request: CommandOptimizationRequest) => Promise<readonly string[]> | readonly string[];
  readonly parseStdout:
    (stdout: string, request: CommandOptimizationRequest) => string;
}

interface ExternalCommandResult {
  readonly success: boolean;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly outputTruncated: boolean;
}

interface ResolvedCommand {
  readonly command: readonly string[];
  readonly source: "configured" | "path";
}

const ERROR_PATTERNS = [
  /error/i,
  /warning/i,
  /failed/i,
  /assert/i,
  /exception/i,
  /traceback/i,
  /caused by/i,
  /^\s+at\s/,
  /\b\d+\s+passed\b/i,
  /\b\d+\s+failed\b/i,
  /\b\d+\s+skipped\b/i,
  /:\d+:\d+/,
  /\.test\./i
] as const;

export class TerminalOutputOptimizationEngine implements CommandOutputOptimizer {
  constructor(
    private readonly config: TerminalOptimizationConfig,
    private readonly providers: readonly CommandOutputProvider[]
  ) {}

  async optimize(
    request: CommandOptimizationRequest
  ): Promise<CommandOptimizationResult> {
    const capability = request.requiredCapability ?? inferCapability(request);
    const originalEstimatedSize = estimateSize(request.stdout, request.stderr);
    const statuses: ExternalToolStatus[] = [];

    if (originalEstimatedSize <= this.config.outputThreshold) {
      for (const provider of this.providers) {
        statuses.push(
          createStatus(
            provider.name,
            capability,
            "SKIPPED",
            provider.enabled,
            false,
            "Output is already below the optimization threshold."
          )
        );
      }

      return createResult(
        request,
        capability,
        request.stdout,
        statuses,
        undefined,
        false,
        true
      );
    }

    const selection = await selectProviders(
      capability,
      this.providers,
      this.config.providerPriority
    );
    statuses.push(...selection.preselectionStatuses);

    let attempts = 0;
    for (const provider of selection.compatibleProviders.slice(0, 2)) {
      attempts += 1;
      const result = await provider.optimizeOutput(request);
      statuses.push(result.status);

      if (result.output !== undefined) {
        const bounded = boundText(
          result.output,
          this.config.maximumReducedOutputSize
        );
        return createResult(
          request,
          capability,
          bounded.text,
          statuses,
          provider.name,
          false,
          true
        );
      }
    }

    const fallbackOutput = this.config.builtInFallbackEnabled
      ? reduceOutputDeterministically(
          request,
          this.config.maximumReducedOutputSize
        )
      : boundText(request.stdout, this.config.maximumReducedOutputSize).text;

    if (attempts === 0) {
      for (const provider of this.providers) {
        if (selection.preselectionStatuses.some((status) => status.provider === provider.name)) {
          continue;
        }
        statuses.push(
          createStatus(
            provider.name,
            capability,
            "SKIPPED",
            provider.enabled,
            false,
            "No compatible provider was selected."
          )
        );
      }
    }

    return createResult(
      request,
      capability,
      fallbackOutput,
      statuses,
      undefined,
      true,
      true
    );
  }
}

abstract class BaseCommandOutputProvider implements CommandOutputProvider {
  abstract readonly name: IntegrationName;
  abstract readonly capabilities: readonly ToolCapability[];
  readonly enabled: boolean;

  constructor(
    protected readonly config: ExternalToolConfig,
    protected readonly contract?: CommandProviderContract
  ) {
    this.enabled = config.enabled;
  }

  async getStatus(capability: ToolCapability): Promise<ExternalToolStatus> {
    if (!this.enabled) {
      return createStatus(
        this.name,
        capability,
        "DISABLED",
        false,
        false,
        "Provider is disabled in configuration."
      );
    }

    if (!supportsCapability(this.capabilities, capability)) {
      return createStatus(
        this.name,
        capability,
        "SKIPPED",
        false,
        false,
        "Provider does not support the requested capability."
      );
    }

    if (!this.contract) {
      return createStatus(
        this.name,
        capability,
        "NOT_CONFIGURED",
        false,
        false,
        "No verified CLI contract is configured."
      );
    }

    const resolvedCommand = resolveProviderCommand(this.name, this.config.command);
    if (!resolvedCommand) {
      return createStatus(
        this.name,
        capability,
        "NOT_CONFIGURED",
        false,
        false,
        "No executable command is configured."
      );
    }

    const probe = await probeCommand(resolvedCommand.command, this.config, this.contract);
    if (!probe.available) {
      return createStatus(
        this.name,
        capability,
        "UNAVAILABLE",
        false,
        false,
        probe.reason,
        probe.version,
        probe.timedOut,
        probe.outputTruncated
      );
    }

    return createStatus(
      this.name,
      capability,
      "SKIPPED",
      true,
      false,
      resolvedCommand.source === "path"
        ? "Provider is available for optional use through PATH discovery."
        : "Provider is available for optional use.",
      probe.version,
      probe.timedOut,
      probe.outputTruncated
    );
  }

  async optimizeOutput(
    request: CommandOptimizationRequest
  ): Promise<CommandProviderResult> {
    const capability = request.requiredCapability ?? inferCapability(request);
    const status = await this.getStatus(capability);
    const resolvedCommand = resolveProviderCommand(this.name, this.config.command);

    if (!status.available || !this.contract || !resolvedCommand) {
      return { status };
    }

    try {
      const args = await this.contract.buildArgs(request);
      const execution = await executeExternalCommand(
        resolvedCommand.command,
        args,
        this.config
      );

      if (!execution.success) {
        return {
          status: createStatus(
            this.name,
            capability,
            "FAILED",
            true,
            true,
            execution.stderr || "Provider execution failed.",
            status.version,
            execution.timedOut,
            execution.outputTruncated
          )
        };
      }

      try {
        const output = this.contract.parseStdout(execution.stdout, request);
        return {
          output,
          status: createStatus(
            this.name,
            capability,
            "USED",
            true,
            true,
            "Provider completed successfully.",
            status.version,
            execution.timedOut,
            execution.outputTruncated
          )
        };
      } catch (error: unknown) {
        return {
          status: createStatus(
            this.name,
            capability,
            "FAILED",
            true,
            true,
            error instanceof Error ? error.message : "Provider output could not be parsed.",
            status.version,
            execution.timedOut,
            execution.outputTruncated
          )
        };
      }
    } catch (error: unknown) {
      return {
        status: createStatus(
          this.name,
          capability,
          "FAILED",
          true,
          true,
          error instanceof Error ? error.message : "Provider execution failed.",
          status.version
        )
      };
    }
  }
}

export class RTKAdapter extends BaseCommandOutputProvider {
  readonly name = "rtk";
  readonly capabilities = [
    "COMMAND_OUTPUT_REDUCTION",
    "LOG_REDUCTION",
    "DIFF_REDUCTION",
    "STRUCTURED_OUTPUT",
    "TEST_OUTPUT_REDUCTION"
  ] as const;
}

export class CavemanAdapter extends BaseCommandOutputProvider {
  readonly name = "caveman";
  readonly capabilities = [
    "COMMAND_OUTPUT_REDUCTION",
    "LOG_REDUCTION",
    "SOURCE_READ_REDUCTION"
  ] as const;
}

export class TokenSaverAdapter extends BaseCommandOutputProvider {
  readonly name = "token-saver";
  readonly capabilities = [
    "COMMAND_OUTPUT_REDUCTION",
    "DIFF_REDUCTION",
    "TEST_OUTPUT_REDUCTION"
  ] as const;
}

export function createCommandOutputOptimizer(
  config: TokenOptimizerConfig,
  options: {
    rtkContract?: CommandProviderContract;
    cavemanContract?: CommandProviderContract;
    tokenSaverContract?: CommandProviderContract;
  } = {}
): CommandOutputOptimizer {
  return new TerminalOutputOptimizationEngine(config.terminalOptimization, [
    new RTKAdapter(config.integrations.rtk, options.rtkContract),
    new CavemanAdapter(config.integrations.caveman, options.cavemanContract),
    new TokenSaverAdapter(config.integrations.tokenSaver, options.tokenSaverContract)
  ]);
}

async function selectProviders(
  capability: ToolCapability,
  providers: readonly CommandOutputProvider[],
  priority: readonly string[]
): Promise<{
  readonly compatibleProviders: readonly CommandOutputProvider[];
  readonly preselectionStatuses: readonly ExternalToolStatus[];
}> {
  const prioritized = [...providers].sort((left, right) => {
    const leftIndex = priority.indexOf(left.name);
    const rightIndex = priority.indexOf(right.name);
    const safeLeft = leftIndex === -1 ? Number.MAX_SAFE_INTEGER : leftIndex;
    const safeRight = rightIndex === -1 ? Number.MAX_SAFE_INTEGER : rightIndex;
    return safeLeft - safeRight;
  });

  const preselectionStatuses: ExternalToolStatus[] = [];
  const compatibleProviders: CommandOutputProvider[] = [];

  for (const provider of prioritized) {
    const status = await provider.getStatus(capability);
    if (!status.available) {
      preselectionStatuses.push(status);
      continue;
    }

    if (!supportsCapability(provider.capabilities, capability)) {
      preselectionStatuses.push(status);
      continue;
    }

    compatibleProviders.push(provider);
  }

  return {
    compatibleProviders,
    preselectionStatuses
  };
}

function inferCapability(request: CommandOptimizationRequest): ToolCapability {
  const commandText = [request.command.executable, ...request.command.args].join(" ");
  const combined = `${request.stdout}\n${request.stderr}`;

  if (/git\s+diff\b/i.test(commandText)) {
    return "DIFF_REDUCTION";
  }
  if (/test|jest|vitest|mocha|pytest|cargo test/i.test(commandText) || /failed|passed|skipped/i.test(combined)) {
    return "TEST_OUTPUT_REDUCTION";
  }
  if (/trace|exception|error|warn|log/i.test(combined)) {
    return "LOG_REDUCTION";
  }
  return "COMMAND_OUTPUT_REDUCTION";
}

function supportsCapability(
  providerCapabilities: readonly ToolCapability[],
  requiredCapability: ToolCapability
): boolean {
  return (
    providerCapabilities.includes(requiredCapability) ||
    providerCapabilities.includes("COMMAND_OUTPUT_REDUCTION")
  );
}

function reduceOutputDeterministically(
  request: CommandOptimizationRequest,
  maxSize: number
): string {
  const lines = request.stdout.split(/\r?\n/);
  const first = lines.slice(0, 20);
  const last = lines.slice(-20);
  const relevant = dedupeLines(
    lines.filter((line) => ERROR_PATTERNS.some((pattern) => pattern.test(line)))
  );

  const ordered = dedupeLines([...relevant, ...first, ...last]);
  return boundText(ordered.join("\n"), maxSize).text;
}

function createResult(
  request: CommandOptimizationRequest,
  capability: ToolCapability,
  optimizedStdout: string,
  providerStatuses: readonly ExternalToolStatus[],
  providerSelected: IntegrationName | undefined,
  fallbackUsed: boolean,
  success: boolean
): CommandOptimizationResult {
  const analytics: CommandOptimizationAnalytics = {
    capabilityRequested: capability,
    originalEstimatedSize: estimateSize(request.stdout, request.stderr),
    reducedEstimatedSize: estimateSize(optimizedStdout, request.stderr),
    fallbackUsed,
    success
  };

  if (providerSelected !== undefined) {
    Object.assign(analytics, { providerSelected });
  }

  return {
    command: request.command,
    capability,
    exitCode: request.exitCode,
    optimizedStdout,
    stderr: request.stderr,
    providerStatuses,
    analytics,
    fallbackUsed
  };
}

async function probeCommand(
  command: readonly string[],
  config: ExternalToolConfig,
  contract: CommandProviderContract
): Promise<{
  readonly available: boolean;
  readonly version?: string;
  readonly reason?: string;
  readonly timedOut?: boolean;
  readonly outputTruncated?: boolean;
}> {
  const [executable] = command;
  if (!executable) {
    return { available: false, reason: "Missing executable." };
  }

  if (/\s/.test(executable) && !hasPathSeparator(executable)) {
    return {
      available: false,
      reason: "Executable must be configured as a single path token."
    };
  }

  if (hasPathSeparator(executable)) {
    try {
      await fs.access(executable);
    } catch {
      return {
        available: false,
        reason: "Configured executable path does not exist."
      };
    }
  }

  const probeArgs = contract.probeArgs ?? contract.versionArgs;
  if (!probeArgs) {
    return { available: true };
  }

  const result = await executeExternalCommand(command, probeArgs, config);
  if (!result.success) {
    return {
      available: false,
      reason: result.stderr || "Probe command failed.",
      timedOut: result.timedOut,
      outputTruncated: result.outputTruncated
    };
  }

  const status: {
    readonly available: boolean;
    readonly version?: string;
    readonly outputTruncated?: boolean;
  } = {
    available: true,
    outputTruncated: result.outputTruncated
  };

  if (contract.versionArgs) {
    const version = result.stdout.trim();
    if (version) {
      Object.assign(status, { version });
    }
  }

  return status;
}

async function executeExternalCommand(
  command: readonly string[],
  args: readonly string[],
  config: ExternalToolConfig
): Promise<ExternalCommandResult> {
  const [executable, ...baseArgs] = command;
  if (!executable) {
    return {
      success: false,
      stdout: "",
      stderr: "Missing executable.",
      timedOut: false,
      outputTruncated: false
    };
  }

  try {
    const result = await execFileAsync(executable, [...baseArgs, ...args], {
      timeout: config.timeoutMs,
      maxBuffer: Math.max(config.maxOutputSize * 4, 32_768),
      shell: false,
      windowsHide: true
    });

    const stdout = boundText(result.stdout, config.maxOutputSize);
    const stderr = boundText(result.stderr, config.maxOutputSize);

    return {
      success: true,
      stdout: stdout.text,
      stderr: stderr.text,
      timedOut: false,
      outputTruncated: stdout.truncated || stderr.truncated
    };
  } catch (error: unknown) {
    const failure = error as {
      stdout?: string;
      stderr?: string;
      killed?: boolean;
      signal?: string;
    };
    const stdout = boundText(failure.stdout ?? "", config.maxOutputSize);
    const stderr = boundText(failure.stderr ?? "", config.maxOutputSize);

    return {
      success: false,
      stdout: stdout.text,
      stderr: stderr.text || "External provider command failed.",
      timedOut: failure.killed === true || failure.signal === "SIGTERM",
      outputTruncated: stdout.truncated || stderr.truncated
    };
  }
}

function createStatus(
  provider: IntegrationName,
  capability: ToolCapability,
  state: ExternalToolStatus["state"],
  available: boolean,
  selected: boolean,
  reason?: string,
  version?: string,
  timedOut?: boolean,
  outputTruncated?: boolean
): ExternalToolStatus {
  const status: ExternalToolStatus = {
    provider,
    capability,
    state,
    enabled: state !== "DISABLED",
    available,
    selected
  };

  if (reason !== undefined) {
    Object.assign(status, { reason });
  }
  if (version !== undefined) {
    Object.assign(status, { version });
  }
  if (timedOut !== undefined) {
    Object.assign(status, { timedOut });
  }
  if (outputTruncated !== undefined) {
    Object.assign(status, { outputTruncated });
  }

  return status;
}

function boundText(
  input: string,
  maxLength: number
): { readonly text: string; readonly truncated: boolean } {
  if (input.length <= maxLength) {
    return {
      text: input,
      truncated: false
    };
  }

  return {
    text: input.slice(0, maxLength),
    truncated: true
  };
}

function dedupeLines(lines: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  const kept: string[] = [];

  for (const line of lines) {
    if (seen.has(line)) {
      continue;
    }
    seen.add(line);
    kept.push(line);
  }

  return kept;
}

function estimateSize(stdout: string, stderr: string): number {
  return stdout.length + stderr.length;
}

function hasPathSeparator(input: string): boolean {
  return input.includes("/") || input.includes(path.sep);
}

function resolveProviderCommand(
  provider: IntegrationName,
  configuredCommand?: readonly string[]
): ResolvedCommand | undefined {
  if (configuredCommand && configuredCommand.length > 0) {
    return {
      command: configuredCommand,
      source: "configured"
    };
  }

  const executable = defaultExecutableName(provider);
  if (!executable) {
    return undefined;
  }

  return {
    command: [executable],
    source: "path"
  };
}

function defaultExecutableName(provider: IntegrationName): string | undefined {
  switch (provider) {
    case "rtk":
      return "rtk";
    case "caveman":
      return "caveman";
    case "token-saver":
      return "token-saver";
    default:
      return undefined;
  }
}
