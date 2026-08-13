import test from "node:test";
import assert from "node:assert/strict";

import type { ClassifiedTask } from "../src/classifier";
import type { TaskDecision } from "../src/decision";
import type { ModelSelection } from "../src/models";

test("phase 1 module contracts compile into usable shapes", () => {
  const task: ClassifiedTask = {
    taskType: "UNKNOWN",
    complexity: "SIMPLE",
    confidence: 0,
    intent: "placeholder",
    likelyFiles: [],
    likelyTools: [],
    likelyMCPs: [],
    technicalTask: false,
    requiresRepositoryContext: false,
    signals: []
  };

  const decision: TaskDecision = {
    taskType: "UNKNOWN",
    complexity: "SIMPLE",
    deterministicCandidate: false,
    requiresLLM: true,
    recommendedModelTier: "STANDARD",
    requiredContext: "TASK_ONLY",
    requiredMCPs: [],
    optimizationActions: [],
    confidence: 0.5,
    explanation: "placeholder"
  };

  const model: ModelSelection = {
    tier: "LIGHTWEIGHT",
    rationale: "placeholder"
  };

  assert.equal(task.taskType, "UNKNOWN");
  assert.equal(decision.recommendedModelTier, "STANDARD");
  assert.equal(model.tier, "LIGHTWEIGHT");
});
