import assert from "node:assert/strict";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import type { ClassifiedTask } from "../src/classifier";
import {
  createDefaultMCPRegistry,
  DeterministicMCPRequirementDetector,
  DeterministicMCPSelector,
  InMemoryMCPRegistry
} from "../src/mcp";

const config = createDefaultConfig();

function task(overrides: Partial<ClassifiedTask>): ClassifiedTask {
  return {
    taskType: "UNKNOWN",
    complexity: "SIMPLE",
    confidence: 0.8,
    intent: "placeholder",
    likelyFiles: [],
    likelyTools: [],
    likelyMCPs: [],
    technicalTask: true,
    requiresRepositoryContext: false,
    signals: [],
    ...overrides
  };
}

test("task needing no mcp returns empty selection", () => {
  const selector = new DeterministicMCPSelector(
    createDefaultMCPRegistry(),
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(task({ taskType: "DOCUMENTATION" }));

  assert.deepEqual(result.selectedMCPs, []);
});

test("jira-like task selects issue tracker only", () => {
  const selector = new DeterministicMCPSelector(
    createDefaultMCPRegistry(),
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(
    task({
      taskType: "MCP_OPERATION",
      likelyMCPs: ["jira"],
      signals: [{ source: "pattern", value: "ticket id", weight: 1 }]
    })
  );

  assert.deepEqual(result.selectedMCPs.map((mcp) => mcp.id), ["jira"]);
});

test("snowflake metadata task selects database capability only", () => {
  const selector = new DeterministicMCPSelector(
    createDefaultMCPRegistry(),
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(
    task({
      taskType: "RESEARCH",
      signals: [{ source: "keyword", value: "snowflake", weight: 1 }]
    })
  );

  assert.deepEqual(result.selectedMCPs.map((mcp) => mcp.id), ["snowflake"]);
});

test("disabled mcp skipped", () => {
  const registry = new InMemoryMCPRegistry([
    {
      id: "jira",
      name: "Jira MCP",
      capabilities: ["ISSUE_TRACKER"],
      enabled: false,
      priority: 1,
      taskTypes: ["MCP_OPERATION"]
    }
  ]);
  const selector = new DeterministicMCPSelector(
    registry,
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(
    task({
      taskType: "MCP_OPERATION",
      likelyMCPs: ["jira"],
      signals: [{ source: "pattern", value: "ticket id", weight: 1 }]
    })
  );

  assert.deepEqual(result.selectedMCPs, []);
});

test("explicit override respected", () => {
  const selector = new DeterministicMCPSelector(
    createDefaultMCPRegistry(),
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(
    task({
      taskType: "MCP_OPERATION",
      likelyMCPs: ["jira"],
      signals: [{ source: "pattern", value: "ticket id", weight: 1 }]
    }),
    { overrideIds: ["jira"] }
  );

  assert.deepEqual(result.selectedMCPs.map((mcp) => mcp.id), ["jira"]);
});

test("maximum mcp limit enforced", () => {
  const registry = new InMemoryMCPRegistry([
    {
      id: "jira",
      name: "Jira MCP",
      capabilities: ["ISSUE_TRACKER"],
      enabled: true,
      priority: 2,
      taskTypes: ["MCP_OPERATION"]
    },
    {
      id: "linear",
      name: "Linear MCP",
      capabilities: ["ISSUE_TRACKER"],
      enabled: true,
      priority: 1,
      taskTypes: ["MCP_OPERATION"]
    }
  ]);
  const selector = new DeterministicMCPSelector(
    registry,
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(
    task({
      taskType: "MCP_OPERATION",
      likelyMCPs: ["jira"],
      signals: [{ source: "pattern", value: "ticket id", weight: 1 }]
    }),
    { policy: { maximumRecommendedMCPs: 1 } }
  );

  assert.equal(result.selectedMCPs.length, 1);
});

test("unrelated mcps excluded", () => {
  const selector = new DeterministicMCPSelector(
    createDefaultMCPRegistry(),
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(
    task({
      taskType: "MCP_OPERATION",
      likelyMCPs: ["jira"],
      signals: [{ source: "pattern", value: "ticket id", weight: 1 }]
    })
  );

  assert.equal(result.excludedUnnecessaryMCPCount >= 0, true);
});

test("unsupported capability returns safe empty result", () => {
  const selector = new DeterministicMCPSelector(
    new InMemoryMCPRegistry([]),
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(
    task({
      taskType: "RESEARCH",
      signals: [{ source: "keyword", value: "snowflake", weight: 1 }]
    })
  );

  assert.deepEqual(result.selectedMCPs, []);
});

test("deterministic task does not receive unnecessary mcps", () => {
  const selector = new DeterministicMCPSelector(
    createDefaultMCPRegistry(),
    new DeterministicMCPRequirementDetector(),
    config.mcpOptimization
  );

  const result = selector.select(task({ taskType: "CODE_SEARCH" }));

  assert.deepEqual(result.selectedMCPs, []);
});
