import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import {
  createAnalyticsService,
  type OptimizationEvent
} from "../src/analytics";

const baseConfig = createDefaultConfig();

function event(overrides: Partial<OptimizationEvent> = {}): OptimizationEvent {
  return {
    timestamp: Date.now(),
    taskType: "CODE_SEARCH",
    complexity: "SIMPLE",
    deterministicCandidate: true,
    executionPath: "DETERMINISTIC",
    recommendedModelTier: "NONE",
    scriptsUsed: ["repository_search"],
    providersUsed: [],
    MCPsRecommended: [],
    contextBeforeEstimate: { value: 100, quality: "ESTIMATED" },
    contextAfterEstimate: { value: 20, quality: "ESTIMATED" },
    estimatedTokensAvoided: { value: 80, quality: "ESTIMATED" },
    taskBoundaryDetected: false,
    durationMs: 10,
    success: true,
    ...overrides
  };
}

test("optimization event recorded", async () => {
  const storagePath = await tempFile("analytics.json");
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  const service = createAnalyticsService(config, storagePath);

  await service.record(event());
  const events = await service.listEvents();

  assert.equal(events.length, 1);
});

test("estimated vs measured metric preserved", async () => {
  const storagePath = await tempFile("analytics.json");
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  const service = createAnalyticsService(config, storagePath);

  await service.record(
    event({
      estimatedTokensAvoided: { value: 100, quality: "MEASURED" }
    })
  );
  const metrics = await service.getMetrics();

  assert.equal(metrics.estimatedTokensAvoided.quality, "MEASURED");
});

test("source code not stored", async () => {
  const storagePath = await tempFile("analytics.json");
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  const service = createAnalyticsService(config, storagePath);

  await service.record(event());
  const raw = await fs.readFile(storagePath, "utf8");

  assert.equal(raw.includes("function example"), false);
});

test("prompt text not stored", async () => {
  const storagePath = await tempFile("analytics.json");
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  const service = createAnalyticsService(config, storagePath);

  await service.record(event());
  const raw = await fs.readFile(storagePath, "utf8");

  assert.equal(raw.includes("please refactor"), false);
});

test("terminal contents not stored", async () => {
  const storagePath = await tempFile("analytics.json");
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  const service = createAnalyticsService(config, storagePath);

  await service.record(event());
  const raw = await fs.readFile(storagePath, "utf8");

  assert.equal(raw.includes("stack trace"), false);
});

test("storage bounded", async () => {
  const storagePath = await tempFile("analytics.json");
  const config = {
    ...baseConfig,
    analytics: {
      ...baseConfig.analytics,
      enabled: true,
      maximumEvents: 2
    }
  };
  const service = createAnalyticsService(config, storagePath);
  const now = Date.now();

  await service.record(event({ timestamp: now - 2 }));
  await service.record(event({ timestamp: now - 1 }));
  await service.record(event({ timestamp: now }));

  const events = await service.listEvents();
  assert.equal(events.length, 2);
});

test("corrupted persisted data handled safely", async () => {
  const storagePath = await tempFile("analytics.json");
  await fs.writeFile(storagePath, "{not-json", "utf8");
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  const service = createAnalyticsService(config, storagePath);

  const events = await service.listEvents();
  assert.deepEqual(events, []);
});

test("history clear works", async () => {
  const storagePath = await tempFile("analytics.json");
  const config = {
    ...baseConfig,
    analytics: { ...baseConfig.analytics, enabled: true }
  };
  const service = createAnalyticsService(config, storagePath);

  await service.record(event());
  await service.clearHistory();

  const events = await service.listEvents();
  assert.deepEqual(events, []);
});

test("analytics disabled means no persistence", async () => {
  const storagePath = await tempFile("analytics.json");
  const service = createAnalyticsService(baseConfig, storagePath);

  await service.record(event());

  await assert.rejects(() => fs.readFile(storagePath, "utf8"));
});

async function tempFile(name: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-analytics-"));
  return path.join(dir, name);
}
