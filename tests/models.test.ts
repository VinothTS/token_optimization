import assert from "node:assert/strict";
import test from "node:test";

import { DeterministicTaskClassifier } from "../src/classifier";
import { DeterministicFirstDecisionEngine } from "../src/decision";
import {
  DeterministicModelRouter,
  type ModelRoutingPolicy
} from "../src/models";

const classifier = new DeterministicTaskClassifier();
const engine = new DeterministicFirstDecisionEngine();
const router = new DeterministicModelRouter();

function route(
  input: string,
  options: {
    userOverride?: "NONE" | "LIGHTWEIGHT" | "AUTO" | "STANDARD" | "ADVANCED";
    workspacePolicy?: ModelRoutingPolicy;
  } = {}
) {
  const task = classifier.classify(input);
  const decision = engine.decide(task);
  const routingInput = {
    task,
    decision
  } as {
    task: typeof task;
    decision: typeof decision;
    userOverride?: typeof options.userOverride;
    workspacePolicy?: ModelRoutingPolicy;
  };

  if (options.userOverride !== undefined) {
    routingInput.userOverride = options.userOverride;
  }

  if (options.workspacePolicy !== undefined) {
    routingInput.workspacePolicy = options.workspacePolicy;
  }

  return router.route(routingInput);
}

test("deterministic task routes to none", () => {
  const result = route("Find all references to customer_id");

  assert.equal(result.recommendedTier, "NONE");
  assert.equal(result.source, "deterministic-decision");
});

test("documentation routes to lightweight", () => {
  const result = route("Write documentation for this API");

  assert.equal(result.recommendedTier, "LIGHTWEIGHT");
});

test("formatting routes to lightweight", () => {
  const result = route("Format this markdown note");

  assert.equal(result.recommendedTier, "LIGHTWEIGHT");
});

test("simple refactor routes to lightweight", () => {
  const result = route("Refactor this function");

  assert.equal(result.recommendedTier, "LIGHTWEIGHT");
});

test("normal debugging routes to standard", () => {
  const result = route("Debug this null pointer error in src/service.ts");

  assert.equal(result.recommendedTier, "STANDARD");
});

test("architecture routes to advanced", () => {
  const result = route("Design an event-driven ingestion architecture");

  assert.equal(result.recommendedTier, "ADVANCED");
});

test("distributed-system debugging routes to advanced", () => {
  const result = route(
    "Why is this distributed Spark pipeline creating duplicate events?"
  );

  assert.equal(result.recommendedTier, "ADVANCED");
});

test("valid override respected", () => {
  const result = route("Write documentation for this API", {
    userOverride: "ADVANCED"
  });

  assert.equal(result.recommendedTier, "ADVANCED");
  assert.equal(result.source, "user-override");
});

test("invalid override safely handled", () => {
  const task = classifier.classify("Write documentation for this API");
  const decision = engine.decide(task);
  const result = router.route({
    task,
    decision,
    userOverride: "INVALID" as "AUTO"
  });

  assert.equal(result.recommendedTier, "LIGHTWEIGHT");
  assert.notEqual(result.source, "user-override");
});

test("safe fallback routes to auto", () => {
  const task = classifier.classify("Handle this thing somehow");
  const decision = {
    ...engine.decide(task),
    recommendedModelTier: "STANDARD" as const
  };
  const result = router.route({
    task,
    decision,
    workspacePolicy: {
      defaultTier: "AUTO",
      taskTypePreferences: {},
      complexityPreferences: {}
    }
  });

  assert.equal(result.recommendedTier, "AUTO");
});
