import * as fs from "node:fs/promises";
import * as path from "node:path";

import type { AnalyticsConfig, TokenOptimizerConfig } from "../config";
import type { TaskComplexity, TaskType } from "../classifier";
import type { ModelTier } from "../models";

export type MetricQuality = "MEASURED" | "ESTIMATED" | "UNAVAILABLE";
export type ExecutionPath =
  | "DETERMINISTIC"
  | "LIGHTWEIGHT_MODEL"
  | "AUTO_MODEL"
  | "STANDARD_MODEL"
  | "ADVANCED_MODEL";

export interface MetricValue {
  readonly value: number;
  readonly quality: MetricQuality;
}

export interface OptimizationEvent {
  readonly timestamp: number;
  readonly taskType: TaskType;
  readonly complexity: TaskComplexity;
  readonly deterministicCandidate: boolean;
  readonly executionPath: ExecutionPath;
  readonly recommendedModelTier: ModelTier;
  readonly scriptsUsed: readonly string[];
  readonly providersUsed: readonly string[];
  readonly MCPsRecommended: readonly string[];
  readonly contextBeforeEstimate: MetricValue;
  readonly contextAfterEstimate: MetricValue;
  readonly estimatedTokensAvoided: MetricValue;
  readonly taskBoundaryDetected: boolean;
  readonly durationMs: number;
  readonly success: boolean;
}

export interface OptimizationMetrics {
  readonly totalEvents: number;
  readonly successCount: number;
  readonly failureCount: number;
  readonly averageDurationMs: number;
  readonly estimatedTokensAvoided: MetricValue;
}

export interface AnalyticsStore {
  list(): Promise<readonly OptimizationEvent[]>;
  append(event: OptimizationEvent): Promise<void>;
  clear(): Promise<void>;
}

export interface AnalyticsService {
  record(event: OptimizationEvent): Promise<void>;
  listEvents(): Promise<readonly OptimizationEvent[]>;
  getMetrics(): Promise<OptimizationMetrics>;
  clearHistory(): Promise<void>;
}

interface PersistedAnalyticsPayload {
  readonly events: readonly OptimizationEvent[];
}

export class FileAnalyticsStore implements AnalyticsStore {
  constructor(
    private readonly storagePath: string,
    private readonly config: AnalyticsConfig
  ) {}

  async list(): Promise<readonly OptimizationEvent[]> {
    if (!this.config.localStorageEnabled) {
      return [];
    }

    try {
      const raw = await fs.readFile(this.storagePath, "utf8");
      const parsed = JSON.parse(raw) as PersistedAnalyticsPayload;
      return Array.isArray(parsed.events) ? parsed.events : [];
    } catch {
      return [];
    }
  }

  async append(event: OptimizationEvent): Promise<void> {
    if (!this.config.localStorageEnabled) {
      return;
    }

    const events = [...(await this.list()), sanitizeEvent(event)];
    const bounded = applyRetention(events, this.config);
    await fs.mkdir(path.dirname(this.storagePath), { recursive: true });
    await fs.writeFile(
      this.storagePath,
      JSON.stringify({ events: bounded }),
      "utf8"
    );
  }

  async clear(): Promise<void> {
    if (!this.config.localStorageEnabled) {
      return;
    }

    await fs.rm(this.storagePath, { force: true });
  }
}

export class DeterministicAnalyticsService implements AnalyticsService {
  constructor(
    private readonly config: AnalyticsConfig,
    private readonly store: AnalyticsStore
  ) {}

  async record(event: OptimizationEvent): Promise<void> {
    if (!this.config.enabled || !this.config.collectLocalMetrics) {
      return;
    }
    await this.store.append(sanitizeEvent(event));
  }

  async listEvents(): Promise<readonly OptimizationEvent[]> {
    if (!this.config.enabled || !this.config.collectLocalMetrics) {
      return [];
    }
    return this.store.list();
  }

  async getMetrics(): Promise<OptimizationMetrics> {
    const events = await this.listEvents();
    const successCount = events.filter((event) => event.success).length;
    const failureCount = events.length - successCount;
    const averageDurationMs =
      events.length === 0
        ? 0
        : events.reduce((sum, event) => sum + event.durationMs, 0) / events.length;

    const avoidedValues = events
      .map((event) => event.estimatedTokensAvoided)
      .filter((metric) => metric.quality !== "UNAVAILABLE");

    const totalAvoided = avoidedValues.reduce((sum, metric) => sum + metric.value, 0);
    const quality =
      avoidedValues.length === 0
        ? "UNAVAILABLE"
        : avoidedValues.every((metric) => metric.quality === "MEASURED")
          ? "MEASURED"
          : "ESTIMATED";

    return {
      totalEvents: events.length,
      successCount,
      failureCount,
      averageDurationMs,
      estimatedTokensAvoided: {
        value: totalAvoided,
        quality
      }
    };
  }

  async clearHistory(): Promise<void> {
    await this.store.clear();
  }
}

export function createAnalyticsService(
  config: TokenOptimizerConfig,
  storagePath: string
): AnalyticsService {
  return new DeterministicAnalyticsService(
    config.analytics,
    new FileAnalyticsStore(storagePath, config.analytics)
  );
}

function sanitizeEvent(event: OptimizationEvent): OptimizationEvent {
  return {
    ...event,
    scriptsUsed: [...event.scriptsUsed],
    providersUsed: [...event.providersUsed],
    MCPsRecommended: [...event.MCPsRecommended]
  };
}

function applyRetention(
  events: readonly OptimizationEvent[],
  config: AnalyticsConfig
): readonly OptimizationEvent[] {
  const cutoff = Date.now() - config.retainDays * 24 * 60 * 60 * 1000;

  return [...events]
    .filter((event) => event.timestamp >= cutoff)
    .slice(-config.maximumEvents);
}
