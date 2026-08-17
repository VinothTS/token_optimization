import assert from "node:assert/strict";
import test from "node:test";

import {
  type ConfigurationReader,
  ConfigurationError,
  createDefaultConfig,
  loadConfig,
  mergeConfig
} from "../src/config";
import { applyRepositoryPolicy } from "../src/config/policy";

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

test("default office routing is disabled with enabled categories", () => {
  const config = createDefaultConfig();

  assert.equal(config.officeRouting.enabled, false);
  assert.equal(config.officeRouting.excel, true);
  assert.equal(config.officeRouting.word, true);
  assert.equal(config.officeRouting.powerPoint, true);
  assert.equal(config.officeRouting.source, "DEFAULT");
  assert.equal(config.officeRouting.enforcement, "OPTIONAL");
});

test("developer office routing settings set developer source", () => {
  const reader: ConfigurationReader = {
    get<T>(section: string): T | undefined {
      if (section === "officeRouting") {
        return {
          enabled: true,
          excel: false,
          word: true,
          powerPoint: false
        } as T;
      }
      return undefined;
    }
  };

  const config = loadConfig(reader);

  assert.equal(config.officeRouting.enabled, true);
  assert.equal(config.officeRouting.excel, false);
  assert.equal(config.officeRouting.word, true);
  assert.equal(config.officeRouting.powerPoint, false);
  assert.equal(config.officeRouting.source, "DEVELOPER_SETTING");
  assert.equal(config.officeRouting.enforcement, "OPTIONAL");
});

test("repository policy supplies office routing defaults", () => {
  const config = applyRepositoryPolicy(createDefaultConfig(), {
    version: 1,
    config: {
      officeRouting: {
        enabled: true,
        enforced: false,
        excel: true,
        word: false,
        powerPoint: true
      }
    }
  });

  assert.equal(config.officeRouting.enabled, true);
  assert.equal(config.officeRouting.word, false);
  assert.equal(config.officeRouting.source, "REPOSITORY_POLICY");
  assert.equal(config.officeRouting.enforcement, "OPTIONAL");
});

test("enforced team policy locks office routing over developer settings", () => {
  const developerConfig = loadConfig({
    get<T>(section: string): T | undefined {
      if (section === "officeRouting") {
        return {
          enabled: false,
          excel: false,
          powerPoint: true
        } as T;
      }
      return undefined;
    }
  });

  const config = applyRepositoryPolicy(developerConfig, {
    version: 1,
    config: {
      officeRouting: {
        enabled: true,
        enforced: true,
        excel: true,
        word: true,
        powerPoint: false
      }
    }
  });

  assert.equal(config.officeRouting.enabled, true);
  assert.equal(config.officeRouting.excel, true);
  assert.equal(config.officeRouting.word, true);
  assert.equal(config.officeRouting.powerPoint, false);
  assert.equal(config.officeRouting.source, "TEAM_POLICY");
  assert.equal(config.officeRouting.enforcement, "LOCKED");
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
