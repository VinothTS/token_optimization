import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";

import type { ExternalToolConfig, TokenOptimizerConfig } from "../config";
import type {
  ContextItem,
  ContextOptimizationResult,
  ContextOptimizer,
  ContextRequest
} from "../context";

const execFileAsync = promisify(execFile);

export type IntegrationName =
  | "snip"
  | "headroom"
  | "rtk"
  | "caveman"
  | "token-saver"
  | "m365-copilot";

export type ExternalToolCapability =
  | "TARGETED_CONTEXT_EXTRACTION"
  | "CONTEXT_COMPRESSION"
  | "COMMAND_OUTPUT_REDUCTION"
  | "LOG_REDUCTION"
  | "DIFF_REDUCTION"
  | "STRUCTURED_OUTPUT"
  | "SOURCE_READ_REDUCTION"
  | "TEST_OUTPUT_REDUCTION";

export type ExternalToolState =
  | "DISABLED"
  | "NOT_CONFIGURED"
  | "UNAVAILABLE"
  | "SKIPPED"
  | "FAILED"
  | "USED";

export interface IntegrationAdapter {
  readonly name: IntegrationName;
  readonly enabled: boolean;
}

export interface ExternalToolStatus {
  readonly provider: IntegrationName;
  readonly capability: ExternalToolCapability;
  readonly state: ExternalToolState;
  readonly enabled: boolean;
  readonly available: boolean;
  readonly selected: boolean;
  readonly version?: string;
  readonly reason?: string;
  readonly timedOut?: boolean;
  readonly outputTruncated?: boolean;
}

export interface ProviderAwareContextOptimizationResult
  extends ContextOptimizationResult {
  readonly providerStatuses: readonly ExternalToolStatus[];
}

export interface TargetedContextProvider extends IntegrationAdapter {
  getStatus(): Promise<ExternalToolStatus>;
  extract(
    request: ContextRequest,
    builtInResult: ContextOptimizationResult
  ): Promise<ProviderInvocationResult<ContextOptimizationResult>>;
}

export interface ContextCompressionProvider extends IntegrationAdapter {
  getStatus(): Promise<ExternalToolStatus>;
  compress(
    request: ContextRequest,
    currentResult: ContextOptimizationResult
  ): Promise<ProviderInvocationResult<ContextOptimizationResult>>;
}

export interface ProviderInvocationResult<T> {
  readonly value?: T;
  readonly status: ExternalToolStatus;
}

interface ExternalToolContract<TInput, TOutput> {
  readonly probeArgs?: readonly string[];
  readonly versionArgs?: readonly string[];
  readonly buildArgs: (input: TInput) => Promise<readonly string[]> | readonly string[];
  readonly parseStdout: (stdout: string, input: TInput) => TOutput;
}

interface ExternalCommandResult {
  readonly success: boolean;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly outputTruncated: boolean;
}

interface ResolvedExternalCommand {
  readonly command: readonly string[];
  readonly source: "configured" | "path";
}

type SnipInput = {
  readonly request: ContextRequest;
  readonly builtInResult: ContextOptimizationResult;
};

type HeadroomInput = {
  readonly request: ContextRequest;
  readonly currentResult: ContextOptimizationResult;
};

export class SnipAdapter implements TargetedContextProvider {
  readonly name = "snip";
  readonly enabled: boolean;

  constructor(
    private readonly config: ExternalToolConfig,
    private readonly contract?: ExternalToolContract<
      SnipInput,
      ContextOptimizationResult
    >
  ) {
    this.enabled = config.enabled;
  }

  async getStatus(): Promise<ExternalToolStatus> {
    return getToolStatus(this.name, "TARGETED_CONTEXT_EXTRACTION", this.config, this.contract);
  }

  async extract(
    request: ContextRequest,
    builtInResult: ContextOptimizationResult
  ): Promise<ProviderInvocationResult<ContextOptimizationResult>> {
    return invokeProvider(
      this.name,
      "TARGETED_CONTEXT_EXTRACTION",
      this.config,
      this.contract,
      { request, builtInResult }
    );
  }
}

export class HeadroomAdapter implements ContextCompressionProvider {
  readonly name = "headroom";
  readonly enabled: boolean;

  constructor(
    private readonly config: ExternalToolConfig,
    private readonly contract?: ExternalToolContract<
      HeadroomInput,
      ContextOptimizationResult
    >
  ) {
    this.enabled = config.enabled;
  }

  async getStatus(): Promise<ExternalToolStatus> {
    return getToolStatus(this.name, "CONTEXT_COMPRESSION", this.config, this.contract);
  }

  async compress(
    request: ContextRequest,
    currentResult: ContextOptimizationResult
  ): Promise<ProviderInvocationResult<ContextOptimizationResult>> {
    return invokeProvider(
      this.name,
      "CONTEXT_COMPRESSION",
      this.config,
      this.contract,
      { request, currentResult }
    );
  }
}

export class ProviderAwareContextOptimizer implements ContextOptimizer {
  constructor(
    private readonly builtInOptimizer: ContextOptimizer,
    private readonly targetedProvider?: TargetedContextProvider,
    private readonly compressionProvider?: ContextCompressionProvider
  ) {}

  async optimize(
    request: ContextRequest
  ): Promise<ProviderAwareContextOptimizationResult> {
    const providerStatuses: ExternalToolStatus[] = [];
    let currentResult = await this.builtInOptimizer.optimize(request);

    if (!currentResult.overBudget) {
      if (this.targetedProvider) {
        providerStatuses.push({
          ...(await this.targetedProvider.getStatus()),
          state: "SKIPPED",
          selected: false,
          reason: "Built-in targeting was already sufficient."
        });
      }
      if (this.compressionProvider) {
        providerStatuses.push({
          ...(await this.compressionProvider.getStatus()),
          state: "SKIPPED",
          selected: false,
          reason: "Context is within budget."
        });
      }

      return {
        ...currentResult,
        providerStatuses
      };
    }

    if (this.targetedProvider) {
      const targetedStatus = await this.targetedProvider.getStatus();
      if (targetedStatus.available) {
        const targetedResult = await this.targetedProvider.extract(
          request,
          currentResult
        );
        providerStatuses.push(targetedResult.status);
        if (targetedResult.value) {
          currentResult = targetedResult.value;
        }
      } else {
        providerStatuses.push(targetedStatus);
      }
    }

    if (!currentResult.overBudget) {
      if (this.compressionProvider) {
        providerStatuses.push({
          ...(await this.compressionProvider.getStatus()),
          state: "SKIPPED",
          selected: false,
          reason: "Context is within budget after targeted extraction."
        });
      }

      return {
        ...currentResult,
        providerStatuses
      };
    }

    if (this.compressionProvider) {
      const compressionStatus = await this.compressionProvider.getStatus();
      if (compressionStatus.available) {
        const compressionResult = await this.compressionProvider.compress(
          request,
          currentResult
        );
        providerStatuses.push(compressionResult.status);
        if (compressionResult.value) {
          currentResult = compressionResult.value;
        }
      } else {
        providerStatuses.push(compressionStatus);
      }
    }

    return {
      ...currentResult,
      providerStatuses
    };
  }
}

export function createProviderAwareContextOptimizer(
  config: TokenOptimizerConfig,
  builtInOptimizer: ContextOptimizer,
  options: {
    snipContract?: ExternalToolContract<SnipInput, ContextOptimizationResult>;
    headroomContract?: ExternalToolContract<
      HeadroomInput,
      ContextOptimizationResult
    >;
  } = {}
): ContextOptimizer {
  const targetedProvider = new SnipAdapter(
    config.integrations.snip,
    options.snipContract
  );
  const compressionProvider = new HeadroomAdapter(
    config.integrations.headroom,
    options.headroomContract
  );

  return new ProviderAwareContextOptimizer(
    builtInOptimizer,
    targetedProvider,
    compressionProvider
  );
}

async function getToolStatus<TInput, TOutput>(
  provider: IntegrationName,
  capability: ExternalToolCapability,
  config: ExternalToolConfig,
  contract?: ExternalToolContract<TInput, TOutput>
): Promise<ExternalToolStatus> {
  if (!config.enabled) {
    return createStatus(provider, capability, "DISABLED", false, false, "Provider is disabled in configuration.");
  }

  if (!contract) {
    return createStatus(provider, capability, "NOT_CONFIGURED", false, false, "No verified CLI contract is configured.");
  }

  const resolvedCommand = resolveExternalCommand(provider, config.command);
  if (!resolvedCommand) {
    return createStatus(provider, capability, "NOT_CONFIGURED", false, false, "No executable command is configured.");
  }

  const commandStatus = await probeCommand(resolvedCommand.command, config, contract);
  if (!commandStatus.available) {
    return createStatus(
      provider,
      capability,
      "UNAVAILABLE",
      false,
      false,
      commandStatus.reason,
      commandStatus.version,
      commandStatus.timedOut,
      commandStatus.outputTruncated
    );
  }

  return createStatus(
    provider,
    capability,
    "SKIPPED",
    true,
    false,
    resolvedCommand.source === "path"
      ? "Provider is available for optional use through PATH discovery."
      : "Provider is available for optional use.",
    commandStatus.version,
    commandStatus.timedOut,
    commandStatus.outputTruncated
  );
}

async function probeCommand<TInput, TOutput>(
  command: readonly string[],
  config: ExternalToolConfig,
  contract: ExternalToolContract<TInput, TOutput>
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
      return { available: false, reason: "Configured executable path does not exist." };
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

  const version = contract.versionArgs ? result.stdout.trim() || undefined : undefined;
  const status: {
    readonly available: boolean;
    readonly version?: string;
    readonly outputTruncated?: boolean;
  } = {
    available: true,
    outputTruncated: result.outputTruncated
  };

  if (version !== undefined) {
    Object.assign(status, { version });
  }

  return status;
}

async function invokeProvider<TInput>(
  provider: IntegrationName,
  capability: ExternalToolCapability,
  config: ExternalToolConfig,
  contract: ExternalToolContract<TInput, ContextOptimizationResult> | undefined,
  input: TInput
): Promise<ProviderInvocationResult<ContextOptimizationResult>> {
  const status = await getToolStatus(provider, capability, config, contract);
  const resolvedCommand = resolveExternalCommand(provider, config.command);
  if (!status.available || !contract || !resolvedCommand) {
    return {
      status
    };
  }

  try {
    const args = await contract.buildArgs(input);
    const result = await executeExternalCommand(resolvedCommand.command, args, config);

    if (!result.success) {
      return {
        status: createStatus(
          provider,
          capability,
          "FAILED",
          true,
          true,
          result.stderr || "Provider execution failed.",
          status.version,
          result.timedOut,
          result.outputTruncated
        )
      };
    }

    try {
      const value = contract.parseStdout(result.stdout, input);
      return {
        value,
        status: createStatus(
          provider,
          capability,
          "USED",
          true,
          true,
          "Provider completed successfully.",
          status.version,
          result.timedOut,
          result.outputTruncated
        )
      };
    } catch (error: unknown) {
      return {
        status: createStatus(
          provider,
          capability,
          "FAILED",
          true,
          true,
          error instanceof Error ? error.message : "Provider output could not be parsed.",
          status.version,
          result.timedOut,
          result.outputTruncated
        )
      };
    }
  } catch (error: unknown) {
    return {
      status: createStatus(
        provider,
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

async function executeExternalCommand(
  command: readonly string[],
  args: readonly string[],
  config: ExternalToolConfig
): Promise<ExternalCommandResult> {
  const [executable, ...baseArgs] = command;
  if (!executable) {
    return {
      success: false,
      exitCode: 1,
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
      exitCode: 0,
      stdout: stdout.text,
      stderr: stderr.text,
      timedOut: false,
      outputTruncated: stdout.truncated || stderr.truncated
    };
  } catch (error: unknown) {
    const failure = error as {
      code?: number | string;
      stdout?: string;
      stderr?: string;
      killed?: boolean;
      signal?: string;
    };
    const stdout = boundText(failure.stdout ?? "", config.maxOutputSize);
    const stderr = boundText(failure.stderr ?? "", config.maxOutputSize);

    return {
      success: false,
      exitCode: typeof failure.code === "number" ? failure.code : 1,
      stdout: stdout.text,
      stderr: stderr.text || "External provider command failed.",
      timedOut: failure.killed === true || failure.signal === "SIGTERM",
      outputTruncated: stdout.truncated || stderr.truncated
    };
  }
}

function createStatus(
  provider: IntegrationName,
  capability: ExternalToolCapability,
  state: ExternalToolState,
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
  maxOutputSize: number
): { readonly text: string; readonly truncated: boolean } {
  if (input.length <= maxOutputSize) {
    return {
      text: input,
      truncated: false
    };
  }

  return {
    text: input.slice(0, maxOutputSize),
    truncated: true
  };
}

function hasPathSeparator(input: string): boolean {
  return input.includes("/") || input.includes(path.sep);
}

function resolveExternalCommand(
  provider: IntegrationName,
  configuredCommand?: readonly string[]
): ResolvedExternalCommand | undefined {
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
    case "snip":
      return "snip";
    case "headroom":
      return "headroom";
    default:
      return undefined;
  }
}

export {
  DeterministicPlatformRouter,
  type PlatformRecommendation,
  type PlatformRouter,
  type RecommendedPlatform
} from "./platformRouter";
