import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as fs from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import * as path from "node:path";

import type {
  DeterministicCapability,
  RecommendedScript,
  TaskDecision
} from "../decision";

const execFileAsync = promisify(execFile);
const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_OUTPUT_SIZE = 8_192;
const TEXT_ARGUMENT_PATTERN = /^[\w\s./:@=,+\-*?#[\](){}"]{1,2000}$/;
const DOT_PATH_PATTERN = /^[a-zA-Z0-9_.-]{1,200}$/;
const DEFAULT_IGNORED_DIRECTORIES = new Set([".git", "node_modules", "dist"]);

export type ScriptArgumentKind = "string" | "path" | "enum";
export type ScriptProvider = "builtin" | "external";
export type ScriptRuntime = "internal" | "process";

export interface ScriptArgumentDefinition {
  readonly name: string;
  readonly kind: ScriptArgumentKind;
  readonly required: boolean;
  readonly description: string;
  readonly pattern?: RegExp;
  readonly allowedValues?: readonly string[];
}

export interface ScriptInvocation {
  readonly [key: string]: string | undefined;
}

export interface ScriptDefinition {
  readonly id: RecommendedScript;
  readonly description: string;
  readonly capability: DeterministicCapability;
  readonly executable: string;
  readonly processArguments?: readonly string[];
  readonly allowedArguments: readonly ScriptArgumentDefinition[];
  readonly enabled: boolean;
  readonly timeoutMs: number;
  readonly maxOutputSize: number;
  readonly provider: ScriptProvider;
  readonly runtime: ScriptRuntime;
}

export interface ScriptMatch {
  readonly available: boolean;
  readonly scriptId?: RecommendedScript;
  readonly capability: DeterministicCapability;
  readonly reason?: string;
}

export interface ScriptResult {
  readonly scriptId: RecommendedScript;
  readonly capability: DeterministicCapability;
  readonly success: boolean;
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly truncated: boolean;
  readonly durationMs: number;
}

export interface ExecutionContext {
  readonly workspaceRoot: string;
}

export interface ScriptRegistry {
  register(definition: ScriptDefinition): void;
  list(): readonly ScriptDefinition[];
  getById(id: RecommendedScript): ScriptDefinition | undefined;
  getByCapability(capability: DeterministicCapability): readonly ScriptDefinition[];
}

export interface ScriptMatcher {
  matchCapability(capability: DeterministicCapability): ScriptMatch;
  matchDecision(decision: TaskDecision): ScriptMatch | undefined;
}

export interface ScriptExecutor {
  execute(
    scriptId: RecommendedScript,
    args: ScriptInvocation,
    context: ExecutionContext
  ): Promise<ScriptResult>;
}

export class ScriptRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScriptRegistryError";
  }
}

export class ScriptExecutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScriptExecutionError";
  }
}

export class InMemoryScriptRegistry implements ScriptRegistry {
  private readonly scriptsById = new Map<RecommendedScript, ScriptDefinition>();
  private readonly scriptsByCapability = new Map<
    DeterministicCapability,
    ScriptDefinition[]
  >();

  constructor(definitions: readonly ScriptDefinition[] = []) {
    for (const definition of definitions) {
      this.register(definition);
    }
  }

  register(definition: ScriptDefinition): void {
    if (this.scriptsById.has(definition.id)) {
      throw new ScriptRegistryError(
        `Duplicate script registration is not allowed: ${definition.id}`
      );
    }

    this.scriptsById.set(definition.id, definition);

    const existing = this.scriptsByCapability.get(definition.capability) ?? [];
    this.scriptsByCapability.set(definition.capability, [...existing, definition]);
  }

  list(): readonly ScriptDefinition[] {
    return [...this.scriptsById.values()];
  }

  getById(id: RecommendedScript): ScriptDefinition | undefined {
    return this.scriptsById.get(id);
  }

  getByCapability(
    capability: DeterministicCapability
  ): readonly ScriptDefinition[] {
    return this.scriptsByCapability.get(capability) ?? [];
  }
}

export class CapabilityScriptMatcher implements ScriptMatcher {
  constructor(private readonly registry: ScriptRegistry) {}

  matchCapability(capability: DeterministicCapability): ScriptMatch {
    const script = this.registry
      .getByCapability(capability)
      .find((candidate) => candidate.enabled);

    if (!script) {
      return {
        available: false,
        capability,
        reason: "No enabled registered implementation is available."
      };
    }

    return {
      available: true,
      capability,
      scriptId: script.id
    };
  }

  matchDecision(decision: TaskDecision): ScriptMatch | undefined {
    if (!decision.deterministicCapability) {
      return undefined;
    }

    if (decision.recommendedScript) {
      const script = this.registry.getById(decision.recommendedScript);
      if (script?.enabled) {
        return {
          available: true,
          capability: decision.deterministicCapability,
          scriptId: script.id
        };
      }
    }

    return this.matchCapability(decision.deterministicCapability);
  }
}

export class SecureScriptExecutor implements ScriptExecutor {
  constructor(private readonly registry: ScriptRegistry) {}

  async execute(
    scriptId: RecommendedScript,
    args: ScriptInvocation,
    context: ExecutionContext
  ): Promise<ScriptResult> {
    const script = this.registry.getById(scriptId);

    if (!script) {
      throw new ScriptExecutionError(`Unknown script: ${scriptId}`);
    }

    if (!script.enabled) {
      throw new ScriptExecutionError(`Script is disabled: ${scriptId}`);
    }

    const workspaceRoot = path.resolve(context.workspaceRoot);
    const validatedArgs = validateInvocation(script, args, workspaceRoot);
    const start = Date.now();

    if (script.runtime === "internal") {
      const output = await executeInternal(script, validatedArgs, workspaceRoot);
      return finalizeResult(script, output, Date.now() - start);
    }

    const output = await executeProcess(script, validatedArgs, workspaceRoot);
    return finalizeResult(script, output, Date.now() - start);
  }
}

export function createBuiltInScriptRegistry(): ScriptRegistry {
  return new InMemoryScriptRegistry(getBuiltInScriptDefinitions());
}

export function getBuiltInScriptDefinitions(): readonly ScriptDefinition[] {
  const builtin = createInternalDefinition;

  const definitions: ScriptDefinition[] = [
    builtin(
      "repository_search",
      "Search repository text without loading whole files into AI context.",
      "REPOSITORY_SEARCH",
      [
        createTextArgument("query", true),
        createPathArgument("path", false)
      ]
    ),
    builtin(
      "file_search",
      "Search files by name.",
      "FILE_SEARCH",
      [
        createTextArgument("pattern", true),
        createPathArgument("path", false)
      ]
    ),
    builtin(
      "file_listing",
      "List files under a workspace path.",
      "FILE_LISTING",
      [createPathArgument("path", false)]
    ),
    builtin(
      "line_count",
      "Count lines in a workspace file.",
      "LINE_COUNTING",
      [createPathArgument("path", true)]
    ),
    builtin(
      "json_validate",
      "Validate JSON from a file path or direct input.",
      "JSON_VALIDATION",
      [
        createPathArgument("path", false),
        createTextArgument("input", false, /^.{1,50000}$/s)
      ]
    ),
    builtin(
      "json_extract",
      "Extract a JSON value from a file path or direct input.",
      "JSON_EXTRACTION",
      [
        createPathArgument("path", false),
        createTextArgument("input", false, /^.{1,50000}$/s),
        {
          name: "selector",
          kind: "string",
          required: true,
          description: "Dot-path selector for JSON extraction.",
          pattern: DOT_PATH_PATTERN
        }
      ]
    ),
    createProcessDefinition(
      "git_status",
      "Read git status from the workspace.",
      "GIT_STATUS",
      "git",
      [],
      ["status", "--short"]
    ),
    createProcessDefinition(
      "git_diff",
      "Read git diff from the workspace.",
      "GIT_DIFF",
      "git",
      [],
      ["diff", "--no-ext-diff", "--minimal"]
    ),
    builtin(
      "log_filter",
      "Filter logs from a file path or direct input.",
      "LOG_FILTERING",
      [
        createTextArgument("query", true),
        createPathArgument("path", false),
        createTextArgument("input", false, /^.{1,50000}$/s)
      ]
    ),
    builtin(
      "file_statistics",
      "Collect file size and line statistics without exposing full contents.",
      "FILE_STATISTICS",
      [createPathArgument("path", true)]
    ),
    createProcessDefinition(
      "known_test_execution",
      "Run a known approved test command.",
      "KNOWN_TEST_EXECUTION",
      "node",
      [
        {
          name: "runner",
          kind: "enum",
          required: true,
          description: "Approved test runner identifier.",
          allowedValues: ["node_test"]
        }
      ],
      []
    )
  ];

  return definitions;
}

function createInternalDefinition(
  id: RecommendedScript,
  description: string,
  capability: DeterministicCapability,
  allowedArguments: readonly ScriptArgumentDefinition[]
): ScriptDefinition {
  return {
    id,
    description,
    capability,
    executable: `internal:${id}`,
    allowedArguments,
    enabled: true,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxOutputSize: DEFAULT_MAX_OUTPUT_SIZE,
    provider: "builtin",
    runtime: "internal"
  };
}

function createProcessDefinition(
  id: RecommendedScript,
  description: string,
  capability: DeterministicCapability,
  executable: string,
  allowedArguments: readonly ScriptArgumentDefinition[],
  fixedArgs: readonly string[]
): ScriptDefinition {
  return {
    id,
    description,
    capability,
    executable,
    processArguments: fixedArgs,
    allowedArguments,
    enabled: true,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxOutputSize: DEFAULT_MAX_OUTPUT_SIZE,
    provider: "builtin",
    runtime: "process"
  };
}

function createTextArgument(
  name: string,
  required: boolean,
  pattern = TEXT_ARGUMENT_PATTERN
): ScriptArgumentDefinition {
  return {
    name,
    kind: "string",
    required,
    description: `${name} argument`,
    pattern
  };
}

function createPathArgument(
  name: string,
  required: boolean
): ScriptArgumentDefinition {
  return {
    name,
    kind: "path",
    required,
    description: `${name} argument`
  };
}

function validateInvocation(
  script: ScriptDefinition,
  args: ScriptInvocation,
  workspaceRoot: string
): ScriptInvocation {
  const allowedNames = new Set(script.allowedArguments.map((argument) => argument.name));

  for (const argName of Object.keys(args)) {
    if (!allowedNames.has(argName)) {
      throw new ScriptExecutionError(
        `Unexpected argument "${argName}" for script ${script.id}.`
      );
    }
  }

  const validated: Record<string, string> = {};

  for (const argument of script.allowedArguments) {
    const rawValue = args[argument.name];

    if (rawValue === undefined || rawValue.length === 0) {
      if (argument.required) {
        throw new ScriptExecutionError(
          `Missing required argument "${argument.name}" for script ${script.id}.`
        );
      }
      continue;
    }

    if (argument.kind === "enum") {
      if (!argument.allowedValues?.includes(rawValue)) {
        throw new ScriptExecutionError(
          `Invalid value for "${argument.name}" on script ${script.id}.`
        );
      }
      validated[argument.name] = rawValue;
      continue;
    }

    if (argument.kind === "path") {
      validated[argument.name] = validateWorkspacePath(rawValue, workspaceRoot);
      continue;
    }

    if (argument.pattern && !argument.pattern.test(rawValue)) {
      throw new ScriptExecutionError(
        `Unsafe or invalid value for "${argument.name}" on script ${script.id}.`
      );
    }

    validated[argument.name] = rawValue;
  }

  validateSourceArguments(script.id, validated);
  return validated;
}

export function validateWorkspacePath(rawPath: string, workspaceRoot: string): string {
  const resolvedWorkspaceRoot = resolveIfExists(path.resolve(workspaceRoot));
  const candidate = path.resolve(resolvedWorkspaceRoot, rawPath);
  const relative = path.relative(resolvedWorkspaceRoot, candidate);

  if (
    relative.startsWith("..") ||
    path.isAbsolute(relative) ||
    (relative.length === 0 && candidate !== resolvedWorkspaceRoot)
  ) {
    throw new ScriptExecutionError(
      `Path escapes the workspace root: ${rawPath}`
    );
  }

  const resolvedCandidate = resolveIfExists(candidate);
  const resolvedRelative = path.relative(
    resolvedWorkspaceRoot,
    resolvedCandidate
  );
  if (resolvedRelative.startsWith("..") || path.isAbsolute(resolvedRelative)) {
    throw new ScriptExecutionError(
      `Path escapes the workspace root through a symbolic link: ${rawPath}`
    );
  }

  return candidate;
}

function validateSourceArguments(
  scriptId: RecommendedScript,
  args: ScriptInvocation
): void {
  if (
    (scriptId === "json_validate" ||
      scriptId === "json_extract" ||
      scriptId === "log_filter") &&
    !args.path &&
    !args.input
  ) {
    throw new ScriptExecutionError(
      `${scriptId} requires either a path or direct input.`
    );
  }

  if (
    (scriptId === "json_validate" || scriptId === "json_extract") &&
    args.path &&
    args.input
  ) {
    throw new ScriptExecutionError(
      `${scriptId} accepts either a path or direct input, not both.`
    );
  }
}

async function executeInternal(
  script: ScriptDefinition,
  args: ScriptInvocation,
  workspaceRoot: string
): Promise<RawScriptOutput> {
  switch (script.id) {
    case "repository_search":
      return {
        exitCode: 0,
        stdout: await repositorySearch(
          workspaceRoot,
          args.query!,
          args.path ?? workspaceRoot
        ),
        stderr: ""
      };
    case "file_search":
      return {
        exitCode: 0,
        stdout: await fileSearch(
          workspaceRoot,
          args.pattern!,
          args.path ?? workspaceRoot
        ),
        stderr: ""
      };
    case "file_listing":
      return {
        exitCode: 0,
        stdout: await fileListing(workspaceRoot, args.path ?? workspaceRoot),
        stderr: ""
      };
    case "line_count":
      return {
        exitCode: 0,
        stdout: await lineCount(args.path!),
        stderr: ""
      };
    case "json_validate":
      return jsonValidate(args);
    case "json_extract":
      return jsonExtract(args);
    case "log_filter":
      return logFilter(args);
    case "file_statistics":
      return fileStatistics(args.path!, workspaceRoot);
    default:
      throw new ScriptExecutionError(
        `No internal implementation is registered for ${script.id}.`
      );
  }
}

interface RawScriptOutput {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function executeProcess(
  script: ScriptDefinition,
  args: ScriptInvocation,
  workspaceRoot: string
): Promise<RawScriptOutput> {
  const command = buildProcessCommand(script, args);

  try {
    const result = await execFileAsync(script.executable, command, {
      cwd: workspaceRoot,
      timeout: script.timeoutMs,
      maxBuffer: Math.max(script.maxOutputSize * 4, 32_768),
      windowsHide: true,
      shell: false
    });

    return {
      exitCode: 0,
      stdout: result.stdout,
      stderr: result.stderr
    };
  } catch (error: unknown) {
    const executionError = error as {
      code?: number | string;
      signal?: string;
      stdout?: string;
      stderr?: string;
      killed?: boolean;
    };

    if (executionError.killed || executionError.signal === "SIGTERM") {
      return {
        exitCode: -1,
        stdout: executionError.stdout ?? "",
        stderr: executionError.stderr
          ? `${executionError.stderr}\nExecution timed out.`
          : "Execution timed out."
      };
    }

    return {
      exitCode:
        typeof executionError.code === "number" ? executionError.code : 1,
      stdout: executionError.stdout ?? "",
      stderr: executionError.stderr ?? ""
    };
  }
}

function buildProcessCommand(
  script: ScriptDefinition,
  args: ScriptInvocation
): readonly string[] {
  if (script.processArguments) {
    return script.processArguments;
  }

  switch (script.id) {
    case "git_status":
      return ["status", "--short"];
    case "git_diff":
      return ["diff", "--no-ext-diff", "--minimal"];
    case "known_test_execution":
      if (args.runner === "node_test") {
        return ["--test"];
      }
      throw new ScriptExecutionError(`Unsupported test runner: ${args.runner}`);
    default:
      return [];
  }
}

function finalizeResult(
  script: ScriptDefinition,
  output: RawScriptOutput,
  durationMs: number
): ScriptResult {
  const stdout = truncateText(output.stdout, script.maxOutputSize);
  const remaining = Math.max(script.maxOutputSize - stdout.text.length, 0);
  const stderr = truncateText(output.stderr, remaining);
  const truncated = stdout.truncated || stderr.truncated;

  return {
    scriptId: script.id,
    capability: script.capability,
    success: output.exitCode === 0,
    exitCode: output.exitCode,
    stdout: stdout.text,
    stderr: stderr.text,
    truncated,
    durationMs
  };
}

function truncateText(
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
    text: input.slice(0, Math.max(0, maxLength)),
    truncated: true
  };
}

async function repositorySearch(
  workspaceRoot: string,
  query: string,
  startPath: string
): Promise<string> {
  const files = await collectFiles(startPath, workspaceRoot);
  const results: string[] = [];

  for (const filePath of files) {
    const content = await safeReadText(filePath);
    const lines = content.split(/\r?\n/);

    for (let index = 0; index < lines.length; index += 1) {
      if (lines[index]?.includes(query)) {
        results.push(`${path.relative(workspaceRoot, filePath)}:${index + 1}`);
      }
    }
  }

  return results.join("\n");
}

async function fileSearch(
  workspaceRoot: string,
  pattern: string,
  startPath: string
): Promise<string> {
  const files = await collectFiles(startPath, workspaceRoot);
  return files
    .filter((filePath) => filePath.toLowerCase().includes(pattern.toLowerCase()))
    .map((filePath) => path.relative(workspaceRoot, filePath))
    .join("\n");
}

async function fileListing(
  workspaceRoot: string,
  startPath: string
): Promise<string> {
  const files = await collectFiles(startPath, workspaceRoot);
  return files.map((filePath) => path.relative(workspaceRoot, filePath)).join("\n");
}

async function lineCount(filePath: string): Promise<string> {
  const content = await safeReadText(filePath);
  const lineTotal = content.length === 0 ? 0 : content.split(/\r?\n/).length;
  return `${lineTotal}\t${path.basename(filePath)}`;
}

async function jsonValidate(args: ScriptInvocation): Promise<RawScriptOutput> {
  try {
    JSON.parse(await loadInput(args));
    return {
      exitCode: 0,
      stdout: "valid",
      stderr: ""
    };
  } catch (error: unknown) {
    return {
      exitCode: 1,
      stdout: "",
      stderr: error instanceof Error ? error.message : "Invalid JSON."
    };
  }
}

async function jsonExtract(args: ScriptInvocation): Promise<RawScriptOutput> {
  try {
    const input = JSON.parse(await loadInput(args)) as Record<string, unknown>;
    const extracted = selectJsonValue(input, args.selector!);
    return {
      exitCode: extracted === undefined ? 1 : 0,
      stdout:
        extracted === undefined ? "" : JSON.stringify(extracted, undefined, 2),
      stderr: extracted === undefined ? "Selector not found." : ""
    };
  } catch (error: unknown) {
    return {
      exitCode: 1,
      stdout: "",
      stderr: error instanceof Error ? error.message : "JSON extraction failed."
    };
  }
}

async function logFilter(args: ScriptInvocation): Promise<RawScriptOutput> {
  const input = await loadInput(args);
  const query = args.query!;
  const matches = input
    .split(/\r?\n/)
    .filter((line) => line.includes(query))
    .join("\n");

  return {
    exitCode: 0,
    stdout: matches,
    stderr: ""
  };
}

async function fileStatistics(
  filePath: string,
  workspaceRoot: string
): Promise<RawScriptOutput> {
  const stats = await fs.stat(filePath);
  const content = await safeReadText(filePath);
  const result = {
    path: path.relative(workspaceRoot, filePath),
    sizeBytes: stats.size,
    lineCount: content.length === 0 ? 0 : content.split(/\r?\n/).length
  };

  return {
    exitCode: 0,
    stdout: JSON.stringify(result),
    stderr: ""
  };
}

async function loadInput(args: ScriptInvocation): Promise<string> {
  if (args.input !== undefined) {
    return args.input;
  }

  if (args.path !== undefined) {
    return safeReadText(args.path);
  }

  throw new ScriptExecutionError("No input source provided.");
}

function selectJsonValue(
  input: Record<string, unknown>,
  selector: string
): unknown {
  return selector.split(".").reduce<unknown>((current, segment) => {
    if (
      current !== null &&
      typeof current === "object" &&
      segment in current
    ) {
      return (current as Record<string, unknown>)[segment];
    }

    return undefined;
  }, input);
}

async function collectFiles(
  startPath: string,
  workspaceRoot: string
): Promise<readonly string[]> {
  const startStats = await fs.lstat(startPath);
  if (startStats.isSymbolicLink()) {
    throw new ScriptExecutionError(
      `Symbolic link traversal is not allowed: ${path.basename(startPath)}`
    );
  }

  if (startStats.isFile()) {
    return [path.resolve(startPath)];
  }

  const entries = await fs.readdir(startPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (DEFAULT_IGNORED_DIRECTORIES.has(entry.name)) {
      continue;
    }

    const entryPath = path.join(startPath, entry.name);
    if (entry.isSymbolicLink()) {
      continue;
    }

    if (entry.isDirectory()) {
      files.push(...(await collectFiles(entryPath, workspaceRoot)));
      continue;
    }

    if (entry.isFile()) {
      files.push(entryPath);
    }
  }

  return files
    .map((entryPath) => path.resolve(entryPath))
    .filter((entryPath) => !path.relative(workspaceRoot, entryPath).startsWith(".."));
}

async function safeReadText(filePath: string): Promise<string> {
  const buffer = await fs.readFile(filePath);
  return buffer.toString("utf8");
}

function resolveIfExists(inputPath: string): string {
  try {
    return existsSync(inputPath) ? realpathSync(inputPath) : inputPath;
  } catch {
    return inputPath;
  }
}
