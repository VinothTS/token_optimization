import type {
  ClassifiedTask,
  TaskClassifier,
  TaskClassifierOptions,
  TaskComplexity,
  TaskSignal,
  TaskType
} from ".";

interface TypeRule {
  readonly type: TaskType;
  readonly intent: string;
  readonly patterns: readonly PatternRule[];
  readonly likelyTools: readonly string[];
  readonly likelyMCPs: readonly string[];
  readonly technicalTask: boolean;
  readonly requiresRepositoryContext: boolean;
  readonly baseComplexity: TaskComplexity;
}

interface PatternRule {
  readonly source: TaskSignal["source"];
  readonly regex: RegExp;
  readonly weight: number;
  readonly value: string;
}

interface ScoreEntry {
  readonly rule: TypeRule;
  readonly score: number;
  readonly signals: readonly TaskSignal[];
}

const DEFAULT_MAX_LIKELY_FILES = 6;
const DEFAULT_MAX_LIKELY_TOOLS = 4;
const DEFAULT_MAX_LIKELY_MCPS = 3;

const TYPE_RULES: readonly TypeRule[] = [
  {
    type: "CODE_SEARCH",
    intent: "Find code references or symbols.",
    patterns: [
      keywordRule(/\bfind\b/, 2.2, "find"),
      keywordRule(/\breference(s)?\b/, 3.4, "references"),
      keywordRule(/\bwhere is\b/, 2.6, "where is"),
      keywordRule(/\busage(s)?\b/, 2.4, "usages"),
      keywordRule(/\bgrep\b/, 2.5, "grep"),
      keywordRule(/\brg\b/, 2.5, "rg")
    ],
    likelyTools: ["rg", "symbol-search"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: true,
    baseComplexity: "SIMPLE"
  },
  {
    type: "FORMATTING",
    intent: "Format or normalize content.",
    patterns: [
      keywordRule(/\bformat\b/, 3.5, "format"),
      keywordRule(/\bprettify\b/, 2.8, "prettify"),
      keywordRule(/\blint fix\b/, 2.5, "lint fix"),
      keywordRule(/\bjson\b/, 1.8, "json"),
      keywordRule(/\bmarkdown\b/, 1.6, "markdown"),
      keywordRule(/\bsql\b/, 1.8, "sql")
    ],
    likelyTools: ["formatter"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: false,
    baseComplexity: "TRIVIAL"
  },
  {
    type: "REFACTORING",
    intent: "Restructure existing code safely.",
    patterns: [
      keywordRule(/\brefactor\b/, 3.8, "refactor"),
      keywordRule(/\bcleanup\b/, 1.8, "cleanup"),
      keywordRule(/\brewrite\b/, 1.9, "rewrite"),
      keywordRule(/\bextract\b/, 2.2, "extract"),
      keywordRule(/\brename\b/, 1.7, "rename")
    ],
    likelyTools: ["ast-analysis", "tests"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: true,
    baseComplexity: "MODERATE"
  },
  {
    type: "SIMPLE_CODE_GENERATION",
    intent: "Generate bounded code or tests.",
    patterns: [
      keywordRule(/\bgenerate\b/, 2.9, "generate"),
      keywordRule(/\bcreate\b/, 1.8, "create"),
      keywordRule(/\bwrite\b/, 1.2, "write"),
      keywordRule(/\bunit tests?\b/, 3.3, "unit tests"),
      keywordRule(/\bmethod\b/, 1.6, "method"),
      keywordRule(/\bfunction\b/, 1.6, "function")
    ],
    likelyTools: ["editor", "tests"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: true,
    baseComplexity: "SIMPLE"
  },
  {
    type: "FILE_OPERATION",
    intent: "Inspect or manipulate specific files.",
    patterns: [
      keywordRule(/\bopen\b/, 2.1, "open"),
      keywordRule(/\bmove\b/, 2, "move"),
      keywordRule(/\brename file\b/, 2.6, "rename file"),
      keywordRule(/\bcopy\b/, 2, "copy"),
      keywordRule(/\bdelete\b/, 1.9, "delete"),
      keywordRule(/\bfile\b/, 1.2, "file")
    ],
    likelyTools: ["file-system"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: false,
    baseComplexity: "SIMPLE"
  },
  {
    type: "DEBUGGING",
    intent: "Diagnose and resolve a failure.",
    patterns: [
      keywordRule(/\bdebug\b/, 3.8, "debug"),
      keywordRule(/\bfailure\b/, 2.6, "failure"),
      keywordRule(/\berror\b/, 2.3, "error"),
      keywordRule(/\bexception\b/, 2.3, "exception"),
      keywordRule(/\btrace\b/, 1.7, "trace"),
      keywordRule(/\bspark\b/, 2.1, "spark")
    ],
    likelyTools: ["logs", "tests", "terminal"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: true,
    baseComplexity: "COMPLEX"
  },
  {
    type: "ARCHITECTURE",
    intent: "Design or evaluate a system architecture.",
    patterns: [
      keywordRule(/\bdesign\b/, 2.4, "design"),
      keywordRule(/\barchitecture\b/, 3.8, "architecture"),
      keywordRule(/\bevent-driven\b/, 2.5, "event-driven"),
      keywordRule(/\bingestion\b/, 2, "ingestion"),
      keywordRule(/\bsystem design\b/, 3.3, "system design")
    ],
    likelyTools: ["docs", "diagrams"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: false,
    baseComplexity: "ADVANCED"
  },
  {
    type: "DATA_ANALYSIS",
    intent: "Analyze data, metrics, or tabular outputs.",
    patterns: [
      keywordRule(/\banaly(z|s)e\b/, 2.8, "analyze"),
      keywordRule(/\bdataset\b/, 2.4, "dataset"),
      keywordRule(/\bcsv\b/, 1.9, "csv"),
      keywordRule(/\bmetric(s)?\b/, 1.8, "metrics"),
      keywordRule(/\bquery results?\b/, 1.8, "query results"),
      keywordRule(/\bduplicate(s)?\b/, 2.4, "duplicates"),
      keywordRule(/\blog(s)?\b/, 2.3, "logs"),
      keywordRule(/\bfilter\b/, 1.9, "filter")
    ],
    likelyTools: ["tables", "scripts"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: false,
    baseComplexity: "MODERATE"
  },
  {
    type: "TERMINAL",
    intent: "Run or explain terminal commands.",
    patterns: [
      keywordRule(/\bgit status\b/, 4.4, "git status"),
      keywordRule(/\bgit diff\b/, 4.4, "git diff"),
      commandRule(/(^|\s)(npm|pnpm|yarn|git|cargo|go|python|node|ls|cd|cat|sed|rg)\b/, 3.4, "shell command"),
      keywordRule(/\bterminal\b/, 2.6, "terminal"),
      keywordRule(/\bcommand\b/, 1.6, "command"),
      keywordRule(/\bshell\b/, 1.8, "shell")
    ],
    likelyTools: ["terminal"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: false,
    baseComplexity: "SIMPLE"
  },
  {
    type: "MCP_OPERATION",
    intent: "Use an external system through a connector or MCP.",
    patterns: [
      patternRule("pattern", /\b[A-Z]{2,10}-\d+\b/, 3.7, "ticket id"),
      keywordRule(/\bjira\b/, 4, "jira"),
      keywordRule(/\blinear\b/, 3.2, "linear"),
      keywordRule(/\bnotion\b/, 2.9, "notion"),
      keywordRule(/\bslack\b/, 2.9, "slack"),
      keywordRule(/\bmcp\b/, 2.5, "mcp")
    ],
    likelyTools: ["connector"],
    likelyMCPs: ["jira", "linear", "notion", "slack"],
    technicalTask: false,
    requiresRepositoryContext: false,
    baseComplexity: "SIMPLE"
  },
  {
    type: "RESEARCH",
    intent: "Gather information or compare options.",
    patterns: [
      keywordRule(/\bresearch\b/, 3.6, "research"),
      keywordRule(/\bcompare\b/, 2.2, "compare"),
      keywordRule(/\bpros and cons\b/, 2.8, "pros and cons"),
      keywordRule(/\binvestigate\b/, 2, "investigate")
    ],
    likelyTools: ["search"],
    likelyMCPs: [],
    technicalTask: false,
    requiresRepositoryContext: false,
    baseComplexity: "MODERATE"
  },
  {
    type: "TESTING",
    intent: "Create, update, or run tests.",
    patterns: [
      keywordRule(/\btest(s|ing)?\b/, 3.3, "test"),
      keywordRule(/\bunit tests?\b/, 4.8, "unit tests"),
      keywordRule(/\bintegration tests?\b/, 4.8, "integration tests"),
      keywordRule(/\bcoverage\b/, 1.7, "coverage")
    ],
    likelyTools: ["tests", "terminal"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: true,
    baseComplexity: "MODERATE"
  },
  {
    type: "MOBILE_DEVELOPMENT",
    intent: "Build or adapt mobile experiences.",
    patterns: [
      keywordRule(/\bios\b/, 3.6, "ios"),
      keywordRule(/\bandroid\b/, 3.6, "android"),
      keywordRule(/\bmobile\b/, 3, "mobile"),
      keywordRule(/\breact native\b/, 2.8, "react native"),
      keywordRule(/\bswift\b/, 2.3, "swift"),
      keywordRule(/\bkotlin\b/, 2.3, "kotlin")
    ],
    likelyTools: ["mobile-sdk", "editor"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: true,
    baseComplexity: "ADVANCED"
  },
  {
    type: "BUSINESS_WRITING",
    intent: "Draft business communication or status updates.",
    patterns: [
      keywordRule(/\bstatus email\b/, 4, "status email"),
      keywordRule(/\bemail\b/, 2.8, "email"),
      keywordRule(/\bsummary\b/, 1.6, "summary"),
      keywordRule(/\bproposal\b/, 1.6, "proposal"),
      keywordRule(/\bstakeholder\b/, 1.7, "stakeholder")
    ],
    likelyTools: ["editor"],
    likelyMCPs: ["m365-copilot"],
    technicalTask: false,
    requiresRepositoryContext: false,
    baseComplexity: "TRIVIAL"
  },
  {
    type: "DOCUMENTATION",
    intent: "Create or update technical documentation.",
    patterns: [
      keywordRule(/\bdocument\b/, 2.8, "document"),
      keywordRule(/\bdocs?\b/, 2.6, "docs"),
      keywordRule(/\breadme\b/, 2.6, "readme"),
      keywordRule(/\bguide\b/, 1.8, "guide"),
      keywordRule(/\bexplain\b/, 1.7, "explain")
    ],
    likelyTools: ["editor"],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: true,
    baseComplexity: "SIMPLE"
  }
];

const ADVANCED_COMPLEXITY_PATTERNS = [
  /\bevent-driven\b/,
  /\bdistributed\b/,
  /\bios\b.*\bandroid\b/,
  /\bscalab(le|ility)\b/,
  /\bmulti[- ]service\b/
];

const COMPLEX_COMPLEXITY_PATTERNS = [
  /\bdebug\b/,
  /\barchitecture\b/,
  /\bfailure\b/,
  /\bintegration\b/,
  /\bmigration\b/
];

const MODERATE_COMPLEXITY_PATTERNS = [
  /\brefactor\b/,
  /\bunit tests?\b/,
  /\bmultiple\b/,
  /\bseveral\b/,
  /\bcompare\b/
];

const PATH_PATTERN =
  /(?:\.{0,2}\/)?(?:[\w-]+\/)*[\w.-]+\.(?:ts|tsx|js|jsx|json|md|py|java|kt|swift|yaml|yml|sql|sh|go|rs|cs)/g;

const IDENTIFIER_PATTERN = /\b[a-zA-Z_][a-zA-Z0-9_]*\b/g;

export class DeterministicTaskClassifier implements TaskClassifier {
  private readonly maxLikelyFiles: number;
  private readonly maxLikelyTools: number;
  private readonly maxLikelyMCPs: number;

  constructor(options: TaskClassifierOptions = {}) {
    this.maxLikelyFiles =
      options.maxLikelyFiles ?? DEFAULT_MAX_LIKELY_FILES;
    this.maxLikelyTools =
      options.maxLikelyTools ?? DEFAULT_MAX_LIKELY_TOOLS;
    this.maxLikelyMCPs =
      options.maxLikelyMCPs ?? DEFAULT_MAX_LIKELY_MCPS;
  }

  classify(input: string): ClassifiedTask {
    const normalized = normalizeInput(input);
    const likelyFiles = detectLikelyFiles(input, this.maxLikelyFiles);
    const scores = scoreTaskTypes(normalized);
    const best = pickBestScore(scores);
    const fallbackSignals = deriveFallbackSignals(normalized, likelyFiles);

    if (!best) {
      return {
        taskType: "UNKNOWN",
        complexity: inferComplexity(normalized, "UNKNOWN"),
        confidence: 0.15,
        intent: "Clarify the request before choosing an execution path.",
        likelyFiles,
        likelyTools: deriveGenericTools(normalized).slice(
          0,
          this.maxLikelyTools
        ),
        likelyMCPs: [],
        technicalTask: looksTechnical(normalized),
        requiresRepositoryContext: likelyFiles.length > 0,
        signals: fallbackSignals
      };
    }

    const likelyMCPs = refineLikelyMCPs(
      best.rule,
      normalized,
      this.maxLikelyMCPs
    );

    return {
      taskType: best.rule.type,
      complexity: inferComplexity(normalized, best.rule.baseComplexity),
      confidence: scoreToConfidence(best.score, best.signals.length),
      intent: best.rule.intent,
      likelyFiles,
      likelyTools: best.rule.likelyTools.slice(0, this.maxLikelyTools),
      likelyMCPs,
      technicalTask: best.rule.technicalTask,
      requiresRepositoryContext:
        best.rule.requiresRepositoryContext || likelyFiles.length > 0,
      signals: best.signals.length > 0 ? best.signals : fallbackSignals
    };
  }
}

function scoreTaskTypes(input: string): readonly ScoreEntry[] {
  return TYPE_RULES.map((rule) => {
    const signals: TaskSignal[] = [];
    let score = 0;

    for (const pattern of rule.patterns) {
      if (pattern.regex.test(input)) {
        score += pattern.weight;
        signals.push({
          source: pattern.source,
          value: pattern.value,
          weight: pattern.weight
        });
      }
    }

    return {
      rule,
      score,
      signals
    };
  }).filter((entry) => entry.score > 0);
}

function pickBestScore(scores: readonly ScoreEntry[]): ScoreEntry | undefined {
  return [...scores].sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }

    return right.signals.length - left.signals.length;
  })[0];
}

function inferComplexity(
  input: string,
  baseComplexity: TaskComplexity | "UNKNOWN"
): TaskComplexity {
  if (matchesAny(input, ADVANCED_COMPLEXITY_PATTERNS)) {
    return "ADVANCED";
  }

  if (baseComplexity === "UNKNOWN") {
    return matchesAny(input, COMPLEX_COMPLEXITY_PATTERNS)
      ? "COMPLEX"
      : "SIMPLE";
  }

  if (matchesAny(input, COMPLEX_COMPLEXITY_PATTERNS)) {
    return promoteComplexity(baseComplexity);
  }

  if (matchesAny(input, MODERATE_COMPLEXITY_PATTERNS)) {
    return atLeastModerate(baseComplexity);
  }

  return baseComplexity;
}

function promoteComplexity(complexity: TaskComplexity): TaskComplexity {
  switch (complexity) {
    case "TRIVIAL":
      return "SIMPLE";
    case "SIMPLE":
      return "MODERATE";
    case "MODERATE":
      return "COMPLEX";
    case "COMPLEX":
      return "ADVANCED";
    case "ADVANCED":
      return "ADVANCED";
  }
}

function atLeastModerate(complexity: TaskComplexity): TaskComplexity {
  if (complexity === "TRIVIAL" || complexity === "SIMPLE") {
    return "MODERATE";
  }

  return complexity;
}

function scoreToConfidence(score: number, signalCount: number): number {
  const raw = 0.35 + score * 0.08 + signalCount * 0.03;
  return roundConfidence(Math.min(0.98, raw));
}

function roundConfidence(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeInput(input: string): string {
  return input.trim().toLowerCase();
}

function detectLikelyFiles(input: string, maxLikelyFiles: number): readonly string[] {
  const matches = input.match(PATH_PATTERN) ?? [];
  const uniquePaths = [...new Set(matches.map((match) => match.trim()))];
  return uniquePaths.slice(0, maxLikelyFiles);
}

function deriveFallbackSignals(
  input: string,
  likelyFiles: readonly string[]
): readonly TaskSignal[] {
  const signals: TaskSignal[] = [];

  if (likelyFiles.length > 0) {
    const [firstFile] = likelyFiles;

    if (firstFile) {
    signals.push({
      source: "path",
      value: firstFile,
      weight: 1.5
    });
    }
  }

  const identifier = detectInterestingIdentifier(input);
  if (identifier) {
    signals.push({
      source: "pattern",
      value: identifier,
      weight: 1
    });
  }

  return signals;
}

function detectInterestingIdentifier(input: string): string | undefined {
  const identifiers = input.match(IDENTIFIER_PATTERN) ?? [];
  return identifiers.find(
    (identifier) =>
      identifier.includes("_") ||
      /^[a-z]+[A-Z][a-zA-Z]+$/.test(identifier)
  );
}

function deriveGenericTools(input: string): readonly string[] {
  if (/(npm|git|cargo|python|node|rg)\b/.test(input)) {
    return ["terminal"];
  }

  if (/\bjson\b/.test(input)) {
    return ["formatter"];
  }

  return ["editor"];
}

function refineLikelyMCPs(
  rule: TypeRule,
  input: string,
  maxLikelyMCPs: number
): readonly string[] {
  if (rule.type !== "MCP_OPERATION") {
    return rule.likelyMCPs.slice(0, maxLikelyMCPs);
  }

  const detected = new Set<string>();

  if (/\bjira\b|\b[A-Z]{2,10}-\d+\b/.test(input)) {
    detected.add("jira");
  }
  if (/\blinear\b/.test(input)) {
    detected.add("linear");
  }
  if (/\bnotion\b/.test(input)) {
    detected.add("notion");
  }
  if (/\bslack\b/.test(input)) {
    detected.add("slack");
  }

  return [...detected].slice(0, maxLikelyMCPs);
}

function looksTechnical(input: string): boolean {
  return /(code|file|function|method|test|debug|terminal|json|api|ios|android|architecture)/.test(
    input
  );
}

function matchesAny(input: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(input));
}

function keywordRule(
  regex: RegExp,
  weight: number,
  value: string
): PatternRule {
  return patternRule("keyword", regex, weight, value);
}

function commandRule(
  regex: RegExp,
  weight: number,
  value: string
): PatternRule {
  return patternRule("command", regex, weight, value);
}

function patternRule(
  source: TaskSignal["source"],
  regex: RegExp,
  weight: number,
  value: string
): PatternRule {
  return {
    source,
    regex,
    weight,
    value
  };
}
