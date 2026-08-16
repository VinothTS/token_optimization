import assert from "node:assert/strict";
import test from "node:test";

import {
  type ConfigurationReader,
  ConfigurationError,
  createDefaultConfig,
  loadConfig,
  mergeConfig
} from "../src/config";

test("configuration applies targeted overrides", () => {
  const overrides: Record<string, unknown> = {
    optimizer: { mode: "active" },
    classification: { maxLikelyFiles: 3 },
    integrations: {
      snip: {
        enabled: true,
        command: ["snip", "--stdio"],
        timeoutMs: 2_500
      }
    }
  };

  const reader: ConfigurationReader = {
    get<T>(section: string): T | undefined {
      return overrides[section] as T | undefined;
    }
  };
  const config = loadConfig(reader);

  assert.equal(config.optimizer.mode, "active");
  assert.equal(config.classification.maxLikelyFiles, 3);
  assert.equal(config.integrations.snip.enabled, true);
  assert.deepEqual(config.integrations.snip.command, ["snip", "--stdio"]);
  assert.equal(config.integrations.headroom.enabled, false);
});

test("configuration merge preserves defaults for untouched sections", () => {
  const base = createDefaultConfig();
  const merged = mergeConfig(base, {
    analytics: {
      enabled: true
    }
  });

  assert.equal(merged.analytics.enabled, true);
  assert.equal(merged.analytics.retainDays, base.analytics.retainDays);
  assert.equal(merged.optimizer.enabled, base.optimizer.enabled);
});

test("default analytics are enabled with metadata-only local persistence", () => {
  const config = createDefaultConfig();

  assert.equal(config.analytics.enabled, true);
  assert.equal(config.analytics.collectLocalMetrics, true);
  assert.equal(config.analytics.localStorageEnabled, true);
  assert.equal(config.analytics.sourceContentStorage, false);
});

test("configuration validation rejects invalid values", () => {
  const reader: ConfigurationReader = {
    get<T>(section: string): T | undefined {
      if (section === "classification") {
        return { maxLikelyFiles: 0 } as T;
      }

      return undefined;
    }
  };

  assert.throws(
    () => loadConfig(reader),
    (error: unknown) =>
      error instanceof ConfigurationError &&
      error.issues.some((issue) =>
        issue.includes("classification.maxLikelyFiles")
      )
  );
});
