import type {
  OfficeRoutingConfig,
  OfficeRoutingEnforcement,
  OfficeRoutingSource
} from "../config";

export type OfficeCategory = "EXCEL" | "WORD" | "POWERPOINT";

export interface OfficeTaskDetection {
  readonly officeTaskDetected: boolean;
  readonly category?: OfficeCategory;
  readonly signals: readonly string[];
  readonly reason: string;
}

export interface EffectiveOfficeRouting {
  readonly enabled: boolean;
  readonly excelEnabled: boolean;
  readonly wordEnabled: boolean;
  readonly powerPointEnabled: boolean;
  readonly source: OfficeRoutingSource;
  readonly enforcement: OfficeRoutingEnforcement;
}

export interface OfficeRoutingDecision {
  readonly detection: OfficeTaskDetection;
  readonly effectiveConfig: EffectiveOfficeRouting;
  readonly applied: boolean;
}

export function getEffectiveOfficeRouting(
  config: OfficeRoutingConfig
): EffectiveOfficeRouting {
  return {
    enabled: config.enabled,
    excelEnabled: config.excel,
    wordEnabled: config.word,
    powerPointEnabled: config.powerPoint,
    source: config.source,
    enforcement: config.enforcement
  };
}

export function detectOfficeTask(input: string): OfficeTaskDetection {
  const normalized = normalize(input);

  const excelSignals = collectSignals(normalized, [
    { signal: "excel", pattern: /\bexcel\b/ },
    { signal: ".xlsx", pattern: /\.xlsx\b/ },
    { signal: ".xls", pattern: /\.xls\b/ },
    { signal: "openpyxl", pattern: /\bopenpyxl\b/ },
    { signal: "xlsxwriter", pattern: /\bxlsxwriter\b/ },
    {
      signal: "spreadsheet",
      pattern: /\b(spreadsheet|workbook)\b/,
      requires: /\b(excel|xlsx|xls|office|workbook|spreadsheet)\b/
    },
    {
      signal: "pandas-to-excel",
      pattern: /\bpandas\b.*\b(to|export|write|save|generate|create)\b.*\b(excel|xlsx|xls|workbook)\b|\b(to|export|write|save|generate|create)\b.*\b(excel|xlsx|xls|workbook)\b.*\bpandas\b/
    }
  ]);
  if (excelSignals.length > 0) {
    return detected("EXCEL", excelSignals);
  }

  const wordSignals = collectSignals(normalized, [
    { signal: "word document", pattern: /\bword document\b/ },
    { signal: ".docx", pattern: /\.docx\b/ },
    { signal: ".doc", pattern: /\.doc\b/ },
    { signal: "python-docx", pattern: /\bpython-docx\b/ },
    { signal: "docx", pattern: /\bdocx\b/ }
  ]);
  if (wordSignals.length > 0) {
    return detected("WORD", wordSignals);
  }

  const powerPointSignals = collectSignals(normalized, [
    { signal: "powerpoint", pattern: /\bpowerpoint\b/ },
    { signal: "pptx", pattern: /\bpptx\b|\.pptx\b/ },
    { signal: ".ppt", pattern: /\.ppt\b/ },
    { signal: "python-pptx", pattern: /\bpython-pptx\b/ },
    {
      signal: "deck",
      pattern: /\b(deck|slide deck)\b/,
      requires: /\b(powerpoint|pptx|ppt|presentation deck|slide deck)\b/
    }
  ]);
  if (powerPointSignals.length > 0) {
    return detected("POWERPOINT", powerPointSignals);
  }

  return {
    officeTaskDetected: false,
    signals: [],
    reason: "No Office artifact signal was detected."
  };
}

export function shouldApplyOfficeRouting(
  detection: OfficeTaskDetection,
  effectiveConfig: EffectiveOfficeRouting
): boolean {
  if (!effectiveConfig.enabled || !detection.category) {
    return false;
  }

  switch (detection.category) {
    case "EXCEL":
      return effectiveConfig.excelEnabled;
    case "WORD":
      return effectiveConfig.wordEnabled;
    case "POWERPOINT":
      return effectiveConfig.powerPointEnabled;
  }
}

function detected(
  category: OfficeCategory,
  signals: readonly string[]
): OfficeTaskDetection {
  return {
    officeTaskDetected: true,
    category,
    signals,
    reason: `artifact=${category}; signals=${signals.join(",")}`
  };
}

function collectSignals(
  input: string,
  matchers: readonly {
    readonly signal: string;
    readonly pattern: RegExp;
    readonly requires?: RegExp;
  }[]
): readonly string[] {
  return matchers
    .filter((matcher) =>
      matcher.pattern.test(input) &&
      (!matcher.requires || matcher.requires.test(input))
    )
    .map((matcher) => matcher.signal);
}

function normalize(input: string): string {
  return input.toLowerCase().replace(/\s+/g, " ").trim();
}
