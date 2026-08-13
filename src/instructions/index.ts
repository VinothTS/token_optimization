import * as fs from "node:fs/promises";
import * as path from "node:path";

import type { InstructionOptimizationConfig, TokenOptimizerConfig } from "../config";
import { DeterministicTokenEstimator, type TokenEstimate } from "../context";
import { validateWorkspacePath } from "../scripts";

const ALLOWED_FILENAMES = new Set([
  "AGENTS.md",
  "copilot-instructions.md",
  "SKILL.md"
]);

const ALLOWED_SUFFIXES = [".instructions.md", ".agent.md"];
const IGNORED_DIRECTORIES = new Set([
  ".git",
  "node_modules",
  "dist",
  "coverage"
]);
const SENSITIVE_NAMES = [".env", ".npmrc", "id_rsa", "id_dsa"];

export interface InstructionBundle {
  readonly system: readonly string[];
  readonly task: readonly string[];
}

export interface InstructionFinding {
  readonly type:
    | "duplicate"
    | "conflict"
    | "verbose"
    | "path-specific-candidate"
    | "skill-candidate"
    | "stale";
  readonly file: string;
  readonly detail: string;
  readonly estimatedTokens: TokenEstimate;
}

export interface InstructionRecommendation {
  readonly type:
    | "move-to-path-specific"
    | "extract-skill"
    | "remove-duplicate"
    | "trim-global"
    | "update-stale-reference";
  readonly file: string;
  readonly reason: string;
}

export interface InstructionReport {
  readonly filesAnalyzed: readonly string[];
  readonly estimatedInstructionTokens: TokenEstimate;
  readonly duplicateFindings: readonly InstructionFinding[];
  readonly conflictingFindings: readonly InstructionFinding[];
  readonly globalToPathSpecificCandidates: readonly InstructionFinding[];
  readonly skillCandidates: readonly InstructionFinding[];
  readonly staleCandidates: readonly InstructionFinding[];
  readonly estimatedRemovableTokens: TokenEstimate;
  readonly recommendations: readonly InstructionRecommendation[];
}

export interface InstructionAnalyzer {
  analyze(workspaceRoot: string): Promise<InstructionReport>;
}

export interface SkillAnalyzer {
  analyze(workspaceRoot: string): Promise<InstructionReport>;
}

export interface InstructionCleaner {
  clean(bundle: InstructionBundle): InstructionBundle;
}

interface InstructionFile {
  readonly path: string;
  readonly relativePath: string;
  readonly content: string;
}

export class NoOpInstructionCleaner implements InstructionCleaner {
  clean(bundle: InstructionBundle): InstructionBundle {
    return bundle;
  }
}

export class RepositoryInstructionAnalyzer
  implements InstructionAnalyzer, SkillAnalyzer {
  private readonly estimator = new DeterministicTokenEstimator();

  constructor(private readonly config: InstructionOptimizationConfig) {}

  async analyze(workspaceRoot: string): Promise<InstructionReport> {
    const root = path.resolve(workspaceRoot);
    const files = await collectInstructionFiles(root);
    const findings = analyzeInstructionFiles(files, this.config, this.estimator);
    return findings;
  }
}

export function createInstructionAnalyzer(
  config: TokenOptimizerConfig
): InstructionAnalyzer & SkillAnalyzer {
  return new RepositoryInstructionAnalyzer(config.instructionOptimization);
}

async function collectInstructionFiles(
  workspaceRoot: string
): Promise<readonly InstructionFile[]> {
  const files: InstructionFile[] = [];

  async function walk(currentPath: string): Promise<void> {
    const entries = await fs.readdir(currentPath, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (IGNORED_DIRECTORIES.has(entry.name)) {
          continue;
        }
        await walk(path.join(currentPath, entry.name));
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const fullPath = path.join(currentPath, entry.name);
      validateWorkspacePath(path.relative(workspaceRoot, fullPath), workspaceRoot);

      if (isSensitive(fullPath)) {
        continue;
      }

      if (!isInstructionFile(entry.name)) {
        continue;
      }

      files.push({
        path: fullPath,
        relativePath: path.relative(workspaceRoot, fullPath),
        content: await fs.readFile(fullPath, "utf8")
      });
    }
  }

  await walk(workspaceRoot);
  return files;
}

function analyzeInstructionFiles(
  files: readonly InstructionFile[],
  config: InstructionOptimizationConfig,
  estimator: DeterministicTokenEstimator
): InstructionReport {
  const duplicateFindings: InstructionFinding[] = [];
  const conflictingFindings: InstructionFinding[] = [];
  const globalCandidates: InstructionFinding[] = [];
  const skillCandidates: InstructionFinding[] = [];
  const staleCandidates: InstructionFinding[] = [];
  const recommendations: InstructionRecommendation[] = [];
  const normalizedRuleMap = new Map<string, string[]>();
  const filesAnalyzed = files.map((file) => file.relativePath);

  for (const file of files) {
    const lines = extractMeaningfulLines(file.content);

    for (const line of lines) {
      const normalized = normalizeInstruction(line);
      const seen = normalizedRuleMap.get(normalized) ?? [];
      seen.push(file.relativePath);
      normalizedRuleMap.set(normalized, seen);
    }

    if (config.maxGlobalInstructionSize > 0 &&
      isGlobalInstructionFile(file.relativePath) &&
      estimator.estimate(file.content).estimatedTokens > config.maxGlobalInstructionSize) {
      const finding = createFinding(
        estimator,
        "verbose",
        file.relativePath,
        "Global instruction file is larger than the configured threshold."
      );
      globalCandidates.push(finding);
      recommendations.push({
        type: "trim-global",
        file: file.relativePath,
        reason: "Reduce global instructions and move specialized guidance to narrower scopes."
      });
    }

    if (config.pathSpecificRecommendations &&
      isGlobalInstructionFile(file.relativePath) &&
      /spark|snowflake|react|ios|android/i.test(file.content)) {
      const finding = createFinding(
        estimator,
        "path-specific-candidate",
        file.relativePath,
        "Specialized rules appear to be loaded globally."
      );
      globalCandidates.push(finding);
      recommendations.push({
        type: "move-to-path-specific",
        file: file.relativePath,
        reason: "Move subsystem-specific guidance into nested instructions or path-specific files."
      });
    }

    if (config.skillRecommendations &&
      /always use|when working with|for every/i.test(file.content)) {
      const finding = createFinding(
        estimator,
        "skill-candidate",
        file.relativePath,
        "Repeated procedural guidance may fit better as a skill."
      );
      skillCandidates.push(finding);
      recommendations.push({
        type: "extract-skill",
        file: file.relativePath,
        reason: "Move repeated workflows into a reusable skill."
      });
    }

    if (/TODO|TBD|FIXME|coming soon/i.test(file.content)) {
      const finding = createFinding(
        estimator,
        "stale",
        file.relativePath,
        "Potentially stale placeholder or unfinished reference detected."
      );
      staleCandidates.push(finding);
      recommendations.push({
        type: "update-stale-reference",
        file: file.relativePath,
        reason: "Review and update stale or placeholder guidance."
      });
    }

    if (config.conflictDetection) {
      const conflictPairs = findConflicts(lines);
      for (const detail of conflictPairs) {
        conflictingFindings.push(
          createFinding(estimator, "conflict", file.relativePath, detail)
        );
      }
    }
  }

  if (config.duplicateDetection) {
    for (const [rule, locations] of normalizedRuleMap.entries()) {
      if (locations.length < 2) {
        continue;
      }
      for (const location of locations) {
        duplicateFindings.push(
          createFinding(
            estimator,
            "duplicate",
            location,
            `Repeated instruction: "${rule}".`
          )
        );
        recommendations.push({
          type: "remove-duplicate",
          file: location,
          reason: "Remove repeated instruction text across files."
        });
      }
    }
  }

  const estimatedInstructionTokens = estimator.estimate(
    files.map((file) => file.content).join("\n")
  );
  const estimatedRemovableTokens = estimator.estimate(
    [
      ...duplicateFindings,
      ...conflictingFindings,
      ...globalCandidates,
      ...skillCandidates,
      ...staleCandidates
    ]
      .map((finding) => finding.detail)
      .join("\n")
  );

  return {
    filesAnalyzed,
    estimatedInstructionTokens,
    duplicateFindings,
    conflictingFindings,
    globalToPathSpecificCandidates: globalCandidates,
    skillCandidates,
    staleCandidates,
    estimatedRemovableTokens,
    recommendations: dedupeRecommendations(recommendations)
  };
}

function isInstructionFile(fileName: string): boolean {
  return (
    ALLOWED_FILENAMES.has(fileName) ||
    ALLOWED_SUFFIXES.some((suffix) => fileName.endsWith(suffix))
  );
}

function isSensitive(filePath: string): boolean {
  const baseName = path.basename(filePath);
  return (
    SENSITIVE_NAMES.includes(baseName) ||
    /secret|credential|token/i.test(baseName)
  );
}

function extractMeaningfulLines(content: string): readonly string[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

function normalizeInstruction(line: string): string {
  return line.replace(/^[-*]\s*/, "").replace(/\s+/g, " ").toLowerCase();
}

function createFinding(
  estimator: DeterministicTokenEstimator,
  type: InstructionFinding["type"],
  file: string,
  detail: string
): InstructionFinding {
  return {
    type,
    file,
    detail,
    estimatedTokens: estimator.estimate(detail)
  };
}

function findConflicts(lines: readonly string[]): readonly string[] {
  const conflicts: string[] = [];
  const normalized = lines.map((line) => normalizeInstruction(line));
  if (
    normalized.some((line) => line.includes("always")) &&
    normalized.some((line) => line.includes("never"))
  ) {
    conflicts.push("Contains both absolute 'always' and 'never' style rules that may conflict.");
  }
  if (
    normalized.some((line) => line.includes("be concise")) &&
    normalized.some((line) => line.includes("be detailed"))
  ) {
    conflicts.push("Contains both concise and detailed guidance in the same scope.");
  }
  return conflicts;
}

function isGlobalInstructionFile(relativePath: string): boolean {
  return (
    relativePath === "AGENTS.md" ||
    relativePath === path.join(".github", "copilot-instructions.md")
  );
}

function dedupeRecommendations(
  recommendations: readonly InstructionRecommendation[]
): readonly InstructionRecommendation[] {
  const seen = new Set<string>();
  return recommendations.filter((recommendation) => {
    const key = `${recommendation.type}:${recommendation.file}:${recommendation.reason}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
