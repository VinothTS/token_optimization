import assert from "node:assert/strict";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import type { ClassifiedTask } from "../src/classifier";
import type { TaskDecision } from "../src/decision";
import { DeterministicPlatformRouter } from "../src/integrations";

const router = new DeterministicPlatformRouter(createDefaultConfig().m365Routing);

function task(overrides: Partial<ClassifiedTask>): ClassifiedTask {
  return {
    taskType: "UNKNOWN",
    complexity: "SIMPLE",
    confidence: 0.8,
    intent: "placeholder",
    likelyFiles: [],
    likelyTools: [],
    likelyMCPs: [],
    technicalTask: false,
    requiresRepositoryContext: false,
    signals: [],
    ...overrides
  };
}

function decision(overrides: Partial<TaskDecision>): TaskDecision {
  return {
    taskType: "UNKNOWN",
    complexity: "SIMPLE",
    deterministicCandidate: false,
    requiresLLM: true,
    recommendedModelTier: "STANDARD",
    requiredContext: "TASK_ONLY",
    requiredMCPs: [],
    optimizationActions: [],
    confidence: 0.8,
    explanation: "placeholder",
    ...overrides
  };
}

test("email drafting recommends m365", () => {
  const result = router.recommend(
    task({ taskType: "BUSINESS_WRITING", intent: "draft email" }),
    decision({})
  );

  assert.equal(result.recommendedPlatform, "M365_COPILOT");
});

test("teams message recommends m365", () => {
  const result = router.recommend(
    task({ taskType: "BUSINESS_WRITING", intent: "teams message" }),
    decision({})
  );

  assert.equal(result.recommendedPlatform, "M365_COPILOT");
});

test("meeting summary recommends m365", () => {
  const result = router.recommend(
    task({ taskType: "BUSINESS_WRITING", intent: "meeting summary" }),
    decision({})
  );

  assert.equal(result.recommendedPlatform, "M365_COPILOT");
});

test("technical documentation with repository context recommends github copilot", () => {
  const result = router.recommend(
    task({
      taskType: "DOCUMENTATION",
      technicalTask: true,
      requiresRepositoryContext: true,
      intent: "explain how this chain implementation works"
    }),
    decision({})
  );

  assert.equal(result.recommendedPlatform, "GITHUB_COPILOT");
});

test("code debugging recommends github copilot", () => {
  const result = router.recommend(
    task({ taskType: "DEBUGGING", technicalTask: true }),
    decision({})
  );

  assert.equal(result.recommendedPlatform, "GITHUB_COPILOT");
});

test("architecture recommends github copilot", () => {
  const result = router.recommend(
    task({ taskType: "ARCHITECTURE", technicalTask: true }),
    decision({})
  );

  assert.equal(result.recommendedPlatform, "GITHUB_COPILOT");
});

test("deterministic repository search recommends none", () => {
  const result = router.recommend(
    task({ taskType: "CODE_SEARCH", technicalTask: true }),
    decision({ requiresLLM: false, recommendedModelTier: "NONE" })
  );

  assert.equal(result.recommendedPlatform, "NONE");
});

test("unknown task uses safe recommendation", () => {
  const result = router.recommend(task({}), decision({}));

  assert.equal(result.recommendedPlatform, "NONE");
});

test("no external data sent", () => {
  const result = router.recommend(
    task({ taskType: "BUSINESS_WRITING", intent: "draft email" }),
    decision({})
  );

  assert.equal("data" in (result as typeof result & { data?: string }), false);
});
