import * as fs from "node:fs/promises";
import * as path from "node:path";

import type {
  ContextOptimizationConfig,
  TokenOptimizerConfig
} from "../config";
import type { TaskComplexity, TaskType } from "../classifier";
import { ScriptExecutionError, validateWorkspacePath } from "../scripts";

const DEFAULT_SENSITIVE_NAMES = [
  ".env",
  ".env.local",
  ".env.production",
  ".npmrc",
  "id_rsa",
  "id_dsa"
] as const;

const SENSITIVE_PATTERNS = [
  /(^|\/)\.env(\.|$)/i,
  /secret/i,
  /credential/i,
  /\.pem$/i,
  /\.key$/i
];

export type ContextSourceType = "CODE" | "LOG" | "CONFIG" | "TEXT";
export type ContextItemType =
  | "FILE_RANGE"
  | "IMPORT_RANGE"
  | "LOG_RANGE"
  | "STACK_TRACE"
  | "CONFIG_RANGE";

export interface TokenEstimate {
  readonly estimatedTokens: number;
  readonly exact: false;
  readonly method: "chars_div_4";
}

export interface ContextItem {
  readonly type: ContextItemType;
  readonly sourcePath: string;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly content: string;
  readonly estimatedTokens: number;
  readonly estimated: true;
  readonly relevance: number;
  readonly required: boolean;
  readonly reason: string;
}

export interface ContextBudget {
  readonly maximumEstimatedTokens: number;
  readonly reservedResponseBudget: number;
  readonly perItemTokenLimit: number;
  readonly wholeFileTokenThreshold: number;
  readonly surroundingLineAllowance: number;
}

export interface ContextRequest {
  readonly workspaceRoot: string;
  readonly taskType?: TaskType;
  readonly complexity?: TaskComplexity;
  readonly paths: readonly string[];
  readonly sourceType?: ContextSourceType;
  readonly symbolName?: string;
  readonly query?: string;
  readonly errorText?: string;
  readonly budget?: Partial<ContextBudget>;
}

export interface AnalyzedContextRequest {
  readonly workspaceRoot: string;
  readonly sources: readonly AnalyzedSource[];
  readonly symbolName?: string;
  readonly query?: string;
  readonly errorText?: string;
  readonly budget: ContextBudget;
}

export interface AnalyzedSource {
  readonly path: string;
  readonly sourceType: ContextSourceType;
  readonly required: boolean;
}

export interface ContextOptimizationResult {
  readonly items: readonly ContextItem[];
  readonly excludedSources: readonly string[];
  readonly totalEstimatedTokens: number;
  readonly estimated: true;
  readonly overBudget: boolean;
  readonly compressionRecommended: boolean;
}

export interface ContextAnalyzer {
  analyze(request: ContextRequest): Promise<AnalyzedContextRequest>;
}

export interface ContextSelector {
  select(request: AnalyzedContextRequest): Promise<readonly ContextItem[]>;
}

export interface ContextReducer {
  reduce(
    items: readonly ContextItem[],
    budget: ContextBudget
  ): ContextOptimizationResult;
}

export interface TokenEstimator {
  estimate(text: string): TokenEstimate;
}

export interface ContextOptimizer {
  optimize(request: ContextRequest): Promise<ContextOptimizationResult>;
}

export class DeterministicTokenEstimator implements TokenEstimator {
  estimate(text: string): TokenEstimate {
    return {
      estimatedTokens: Math.max(1, Math.ceil(text.length / 4)),
      exact: false,
      method: "chars_div_4"
    };
  }
}

export class DeterministicContextAnalyzer implements ContextAnalyzer {
  constructor(private readonly config: ContextOptimizationConfig) {}

  async analyze(request: ContextRequest): Promise<AnalyzedContextRequest> {
    const workspaceRoot = path.resolve(request.workspaceRoot);
    const excludedSources: string[] = [];
    const sources: AnalyzedSource[] = [];

    for (const rawPath of request.paths) {
      const validatedPath = validateWorkspacePath(rawPath, workspaceRoot);

      if (isSensitivePath(validatedPath)) {
        excludedSources.push(rawPath);
        continue;
      }

      sources.push({
        path: validatedPath,
        sourceType: request.sourceType ?? inferSourceType(validatedPath),
        required: true
      });
    }

    const analysis: AnalyzedContextRequest = {
      workspaceRoot,
      sources,
      budget: {
        maximumEstimatedTokens:
          request.budget?.maximumEstimatedTokens ??
          this.config.maximumEstimatedTokens,
        reservedResponseBudget:
          request.budget?.reservedResponseBudget ??
          this.config.reservedResponseBudget,
        perItemTokenLimit:
          request.budget?.perItemTokenLimit ?? this.config.perItemTokenLimit,
        wholeFileTokenThreshold:
          request.budget?.wholeFileTokenThreshold ??
          this.config.wholeFileTokenThreshold,
        surroundingLineAllowance:
          request.budget?.surroundingLineAllowance ??
          this.config.surroundingLineAllowance
      }
    };

    if (request.symbolName !== undefined) {
      Object.assign(analysis, { symbolName: request.symbolName });
    }
    if (request.query !== undefined) {
      Object.assign(analysis, { query: request.query });
    }
    if (request.errorText !== undefined) {
      Object.assign(analysis, { errorText: request.errorText });
    }

    return analysis;
  }
}

export class DeterministicContextSelector implements ContextSelector {
  constructor(private readonly tokenEstimator: TokenEstimator) {}

  async select(request: AnalyzedContextRequest): Promise<readonly ContextItem[]> {
    const items: ContextItem[] = [];

    for (const source of request.sources) {
      const content = await fs.readFile(source.path, "utf8");
      const estimate = this.tokenEstimator.estimate(content).estimatedTokens;
      const hasTargetingSignal =
        request.symbolName !== undefined ||
        request.query !== undefined ||
        request.errorText !== undefined;

      if (
        !hasTargetingSignal &&
        source.sourceType !== "LOG" &&
        estimate <= request.budget.wholeFileTokenThreshold
      ) {
        items.push(
          createContextItem(
            this.tokenEstimator,
            "FILE_RANGE",
            source.path,
            content,
            1,
            countLines(content),
            0.9,
            true,
            "Small file fits within the whole-file threshold."
          )
        );
        continue;
      }

      if (source.sourceType === "LOG") {
        items.push(
          ...selectLogContext(
            this.tokenEstimator,
            source.path,
            content,
            request
          )
        );
        continue;
      }

      items.push(
        ...selectCodeContext(
          this.tokenEstimator,
          source.path,
          content,
          request
        )
      );
    }

    return items;
  }
}

export class DeterministicContextReducer implements ContextReducer {
  constructor(private readonly tokenEstimator: TokenEstimator) {}

  reduce(
    items: readonly ContextItem[],
    budget: ContextBudget
  ): ContextOptimizationResult {
    const deduplicated = removeDuplicateItems(items);
    const merged = mergeOverlappingItems(deduplicated, this.tokenEstimator);
    const reduced = merged.map((item) =>
      item.type === "LOG_RANGE" || item.type === "STACK_TRACE"
        ? reduceLogItem(item, this.tokenEstimator)
        : normalizeWhitespaceItem(item, this.tokenEstimator)
    );

    const requiredItems = reduced.filter((item) => item.required);
    const optionalItems = reduced.filter((item) => !item.required);
    const maxInputBudget = Math.max(
      0,
      budget.maximumEstimatedTokens - budget.reservedResponseBudget
    );

    let selected = [...requiredItems];
    let total = sumTokens(selected);
    let overBudget = total > maxInputBudget;

    if (!overBudget) {
      for (const item of optionalItems.sort((a, b) => b.relevance - a.relevance)) {
        if (item.estimatedTokens > budget.perItemTokenLimit) {
          continue;
        }
        if (total + item.estimatedTokens > maxInputBudget) {
          continue;
        }
        selected.push(item);
        total += item.estimatedTokens;
      }
    }

    return {
      items: selected,
      excludedSources: [],
      totalEstimatedTokens: sumTokens(selected),
      estimated: true,
      overBudget,
      compressionRecommended: overBudget
    };
  }
}

export class DeterministicContextOptimizationEngine implements ContextOptimizer {
  constructor(
    private readonly analyzer: ContextAnalyzer,
    private readonly selector: ContextSelector,
    private readonly reducer: ContextReducer
  ) {}

  async optimize(request: ContextRequest): Promise<ContextOptimizationResult> {
    const analysis = await this.analyzer.analyze(request);
    const selected = await this.selector.select(analysis);
    const reduced = this.reducer.reduce(selected, analysis.budget);

    const excludedSources = request.paths.filter((rawPath) => {
      try {
        const validatedPath = validateWorkspacePath(rawPath, analysis.workspaceRoot);
        return isSensitivePath(validatedPath);
      } catch {
        return false;
      }
    });

    return {
      ...reduced,
      excludedSources
    };
  }
}

export function createContextBudget(
  config: TokenOptimizerConfig
): ContextBudget {
  return {
    maximumEstimatedTokens: config.contextOptimization.maximumEstimatedTokens,
    reservedResponseBudget: config.contextOptimization.reservedResponseBudget,
    perItemTokenLimit: config.contextOptimization.perItemTokenLimit,
    wholeFileTokenThreshold: config.contextOptimization.wholeFileTokenThreshold,
    surroundingLineAllowance: config.contextOptimization.surroundingLineAllowance
  };
}

export function createDeterministicContextOptimizer(
  config: TokenOptimizerConfig
): ContextOptimizer {
  const estimator = new DeterministicTokenEstimator();
  return new DeterministicContextOptimizationEngine(
    new DeterministicContextAnalyzer(config.contextOptimization),
    new DeterministicContextSelector(estimator),
    new DeterministicContextReducer(estimator)
  );
}

function createContextItem(
  estimator: TokenEstimator,
  type: ContextItemType,
  sourcePath: string,
  content: string,
  startLine: number | undefined,
  endLine: number | undefined,
  relevance: number,
  required: boolean,
  reason: string
): ContextItem {
  const item: ContextItem = {
    type,
    sourcePath,
    content,
    estimatedTokens: estimator.estimate(content).estimatedTokens,
    estimated: true,
    relevance,
    required,
    reason
  };

  if (startLine !== undefined) {
    Object.assign(item, { startLine });
  }
  if (endLine !== undefined) {
    Object.assign(item, { endLine });
  }

  return item;
}

function selectCodeContext(
  estimator: TokenEstimator,
  sourcePath: string,
  content: string,
  request: AnalyzedContextRequest
): readonly ContextItem[] {
  const lines = content.split(/\r?\n/);
  const items: ContextItem[] = [];
  const symbolRange = locateSymbolRange(lines, request.symbolName);
  const targetRange =
    symbolRange ??
    locateQueryRange(lines, request.query ?? request.errorText);

  if (!targetRange) {
    return [
      createContextItem(
        estimator,
        "FILE_RANGE",
        sourcePath,
        sliceLines(lines, 1, Math.min(lines.length, request.budget.surroundingLineAllowance * 2 + 1)),
        1,
        Math.min(lines.length, request.budget.surroundingLineAllowance * 2 + 1),
        0.5,
        true,
        "No narrower symbol or query match was found."
      )
    ];
  }

  const startLine = symbolRange
    ? targetRange.start
    : Math.max(1, targetRange.start - request.budget.surroundingLineAllowance);
  const endLine = symbolRange
    ? targetRange.end
    : Math.min(lines.length, targetRange.end + request.budget.surroundingLineAllowance);
  const selectedContent = sliceLines(lines, startLine, endLine);
  items.push(
    createContextItem(
      estimator,
      "FILE_RANGE",
      sourcePath,
      selectedContent,
      startLine,
      endLine,
      0.95,
      true,
      request.symbolName
        ? `Targeted symbol extraction for ${request.symbolName}.`
        : "Targeted range matched the relevant query."
    )
  );

  const importRange = locateRelevantImports(lines, selectedContent);
  if (importRange) {
    items.push(
      createContextItem(
        estimator,
        "IMPORT_RANGE",
        sourcePath,
        sliceLines(lines, importRange.start, importRange.end),
        importRange.start,
        importRange.end,
        0.78,
        false,
        "Relevant imports retained for referenced symbols."
      )
    );
  }

  return items;
}

function selectLogContext(
  estimator: TokenEstimator,
  sourcePath: string,
  content: string,
  request: AnalyzedContextRequest
): readonly ContextItem[] {
  const lines = content.split(/\r?\n/);
  const matchedIndices = findRelevantLogLines(lines, request.query ?? request.errorText);
  const ranges = mergeLineRanges(
    matchedIndices.map((index) => ({
      start: Math.max(1, index + 1 - request.budget.surroundingLineAllowance),
      end: Math.min(lines.length, index + 1 + request.budget.surroundingLineAllowance)
    }))
  );

  const items: ContextItem[] = [];

  for (const range of ranges) {
    const block = sliceLines(lines, range.start, range.end);
    const type = /(^|\n)\s*at\s/.test(block) || /caused by/i.test(block)
      ? "STACK_TRACE"
      : "LOG_RANGE";
    items.push(
      createContextItem(
        estimator,
        type,
        sourcePath,
        block,
        range.start,
        range.end,
        0.92,
        true,
        "Relevant error, warning, or stack-trace log range."
      )
    );
  }

  if (items.length === 0) {
    items.push(
      createContextItem(
        estimator,
        "LOG_RANGE",
        sourcePath,
        sliceLines(lines, 1, Math.min(lines.length, request.budget.surroundingLineAllowance * 2 + 1)),
        1,
        Math.min(lines.length, request.budget.surroundingLineAllowance * 2 + 1),
        0.5,
        true,
        "No explicit error match was found; returning the smallest relevant log window."
      )
    );
  }

  return items;
}

function locateSymbolRange(
  lines: readonly string[],
  symbolName?: string
): { readonly start: number; readonly end: number } | undefined {
  if (!symbolName) {
    return undefined;
  }

  const symbolPatterns = [
    new RegExp(`\\bfunction\\s+${escapeRegExp(symbolName)}\\b`),
    new RegExp(`\\bclass\\s+${escapeRegExp(symbolName)}\\b`),
    new RegExp(`\\b${escapeRegExp(symbolName)}\\s*[:=]\\s*(async\\s*)?\\(`),
    new RegExp(`\\b${escapeRegExp(symbolName)}\\s*\\(`)
  ];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!symbolPatterns.some((pattern) => pattern.test(line))) {
      continue;
    }

    return {
      start: index + 1,
      end: findBlockEnd(lines, index)
    };
  }

  return undefined;
}

function locateQueryRange(
  lines: readonly string[],
  query?: string
): { readonly start: number; readonly end: number } | undefined {
  if (!query) {
    return undefined;
  }

  for (let index = 0; index < lines.length; index += 1) {
    if ((lines[index] ?? "").includes(query)) {
      return {
        start: index + 1,
        end: Math.min(lines.length, index + 1)
      };
    }
  }

  return undefined;
}

function locateRelevantImports(
  lines: readonly string[],
  selectedContent: string
): { readonly start: number; readonly end: number } | undefined {
  const identifiers = new Set(
    (selectedContent.match(/\b[A-Za-z_][A-Za-z0-9_]*\b/g) ?? []).filter(
      (identifier) => identifier.length > 2
    )
  );

  let start: number | undefined;
  let end: number | undefined;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!line.startsWith("import ")) {
      continue;
    }
    const importedNames = parseImportedNames(line);
    if (!importedNames.some((identifier) => identifiers.has(identifier))) {
      continue;
    }
    start ??= index + 1;
    end = index + 1;
  }

  return start && end ? { start, end } : undefined;
}

function parseImportedNames(line: string): readonly string[] {
  const namedMatch = line.match(/\{([^}]+)\}/);
  if (namedMatch?.[1]) {
    return namedMatch[1]
      .split(",")
      .map((entry) => entry.trim().split(/\s+as\s+/i)[0] ?? "")
      .filter(Boolean);
  }

  const defaultMatch = line.match(/^import\s+([A-Za-z_][A-Za-z0-9_]*)\s+from/);
  return defaultMatch?.[1] ? [defaultMatch[1]] : [];
}

function findBlockEnd(lines: readonly string[], startIndex: number): number {
  let depth = 0;
  let seenOpening = false;

  for (let index = startIndex; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    for (const char of line) {
      if (char === "{") {
        depth += 1;
        seenOpening = true;
      } else if (char === "}") {
        depth -= 1;
        if (seenOpening && depth <= 0) {
          return index + 1;
        }
      }
    }
  }

  return Math.min(lines.length, startIndex + 1);
}

function findRelevantLogLines(
  lines: readonly string[],
  query?: string
): readonly number[] {
  const indices: number[] = [];
  const matcher = query ? new RegExp(escapeRegExp(query), "i") : undefined;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (
      /error|warn|exception|caused by|traceback|failed/i.test(line) ||
      /^(\s+at\s)/.test(line) ||
      (matcher ? matcher.test(line) : false)
    ) {
      indices.push(index);
    }
  }

  return indices;
}

function removeDuplicateItems(items: readonly ContextItem[]): readonly ContextItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.sourcePath}:${item.startLine ?? 0}:${item.endLine ?? 0}:${item.content}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function mergeOverlappingItems(
  items: readonly ContextItem[],
  estimator: TokenEstimator
): readonly ContextItem[] {
  const grouped = new Map<string, ContextItem[]>();

  for (const item of items) {
    const key = `${item.sourcePath}:${item.type}`;
    const group = grouped.get(key) ?? [];
    group.push(item);
    grouped.set(key, group);
  }

  const merged: ContextItem[] = [];

  for (const group of grouped.values()) {
    const sorted = [...group].sort(
      (left, right) => (left.startLine ?? 0) - (right.startLine ?? 0)
    );
    let current = sorted[0];

    for (let index = 1; index < sorted.length; index += 1) {
      const next = sorted[index];
      if (!current || !next) {
        continue;
      }
      if (
        current.startLine !== undefined &&
        current.endLine !== undefined &&
        next.startLine !== undefined &&
        next.endLine !== undefined &&
        next.startLine <= current.endLine + 1
      ) {
        current = createContextItem(
          estimator,
          current.type,
          current.sourcePath,
          mergeContents(current.content, next.content),
          current.startLine,
          Math.max(current.endLine, next.endLine),
          Math.max(current.relevance, next.relevance),
          current.required || next.required,
          current.reason
        );
      } else {
        merged.push(current);
        current = next;
      }
    }

    if (current) {
      merged.push(current);
    }
  }

  return merged;
}

function reduceLogItem(
  item: ContextItem,
  estimator: TokenEstimator
): ContextItem {
  const lines = item.content.split(/\r?\n/);
  const kept: string[] = [];
  const seenCounts = new Map<string, number>();

  for (const line of lines) {
    const key = line.trim();
    const count = seenCounts.get(key) ?? 0;
    const shouldKeep =
      count < 2 ||
      /exception|caused by|^\s+at\s/i.test(line);

    if (shouldKeep) {
      kept.push(line);
    }

    seenCounts.set(key, count + 1);
  }

  const reduced = kept.join("\n");
  return createContextItem(
    estimator,
    item.type,
    item.sourcePath,
    reduced,
    item.startLine,
    item.endLine,
    item.relevance,
    item.required,
    item.reason
  );
}

function normalizeWhitespaceItem(
  item: ContextItem,
  estimator: TokenEstimator
): ContextItem {
  const normalized = item.content.replace(/[ \t]+\n/g, "\n");
  return createContextItem(
    estimator,
    item.type,
    item.sourcePath,
    normalized,
    item.startLine,
    item.endLine,
    item.relevance,
    item.required,
    item.reason
  );
}

function mergeLineRanges(
  ranges: readonly { readonly start: number; readonly end: number }[]
): readonly { readonly start: number; readonly end: number }[] {
  if (ranges.length === 0) {
    return [];
  }

  const sorted = [...ranges].sort((left, right) => left.start - right.start);
  const merged = [sorted[0]!];

  for (let index = 1; index < sorted.length; index += 1) {
    const current = merged[merged.length - 1]!;
    const next = sorted[index]!;

    if (next.start <= current.end + 1) {
      merged[merged.length - 1] = {
        start: current.start,
        end: Math.max(current.end, next.end)
      };
      continue;
    }

    merged.push(next);
  }

  return merged;
}

function inferSourceType(filePath: string): ContextSourceType {
  if (/\.(log|out|err|trace)$/i.test(filePath)) {
    return "LOG";
  }
  if (/\.(json|ya?ml|toml|ini|conf)$/i.test(filePath)) {
    return "CONFIG";
  }
  if (/\.(ts|tsx|js|jsx|py|java|go|rs|kt|swift|cs|sql)$/i.test(filePath)) {
    return "CODE";
  }
  return "TEXT";
}

function isSensitivePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, "/");
  const baseName = path.basename(normalized);
  return (
    DEFAULT_SENSITIVE_NAMES.some((name) => baseName === name) ||
    SENSITIVE_PATTERNS.some((pattern) => pattern.test(baseName))
  );
}

function sumTokens(items: readonly ContextItem[]): number {
  return items.reduce((total, item) => total + item.estimatedTokens, 0);
}

function sliceLines(
  lines: readonly string[],
  startLine: number,
  endLine: number
): string {
  return lines.slice(startLine - 1, endLine).join("\n");
}

function countLines(input: string): number {
  return input.length === 0 ? 0 : input.split(/\r?\n/).length;
}

function mergeContents(left: string, right: string): string {
  const leftLines = left.split(/\r?\n/);
  const rightLines = right.split(/\r?\n/);
  const merged = [...leftLines];

  for (const line of rightLines) {
    if (merged[merged.length - 1] === line) {
      continue;
    }
    merged.push(line);
  }

  return merged.join("\n");
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
