import assert from "node:assert/strict";
import test from "node:test";

import { DeterministicTaskClassifier } from "../src/classifier";
import { DeterministicFirstDecisionEngine } from "../src/decision";

const classifier = new DeterministicTaskClassifier();
const engine = new DeterministicFirstDecisionEngine();

function decide(input: string) {
  return engine.decide(classifier.classify(input));
}

test("repository search resolves to deterministic with no model", () => {
  const decision = decide("Find all references to customer_id");

  assert.equal(decision.deterministicCandidate, true);
  assert.equal(decision.requiresLLM, false);
  assert.equal(decision.recommendedScript, "repository_search");
  assert.equal(decision.recommendedModelTier, "NONE");
});

test("json validation resolves to deterministic with no model", () => {
  const decision = decide("Validate this JSON");

  assert.equal(decision.deterministicCandidate, true);
  assert.equal(decision.recommendedScript, "json_validate");
  assert.equal(decision.recommendedModelTier, "NONE");
});

test("git status resolves to deterministic with no model", () => {
  const decision = decide("Run git status");

  assert.equal(decision.deterministicCandidate, true);
  assert.equal(decision.recommendedScript, "git_status");
  assert.equal(decision.recommendedModelTier, "NONE");
});

test("log filtering resolves to deterministic with no model", () => {
  const decision = decide("Filter these logs for timeout errors");

  assert.equal(decision.deterministicCandidate, true);
  assert.equal(decision.recommendedScript, "log_filter");
  assert.equal(decision.recommendedModelTier, "NONE");
});

test("sql formatting resolves to deterministic with no model", () => {
  const decision = decide("Format this SQL query");

  assert.equal(decision.deterministicCandidate, true);
  assert.equal(decision.recommendedScript, "sql_format");
  assert.equal(decision.recommendedModelTier, "NONE");
});

test("documentation falls back to lightweight model", () => {
  const decision = decide("Write documentation for this API");

  assert.equal(decision.requiresLLM, true);
  assert.equal(decision.recommendedModelTier, "LIGHTWEIGHT");
});

test("simple refactoring falls back to lightweight model", () => {
  const decision = decide("Refactor this function");

  assert.equal(decision.requiresLLM, true);
  assert.equal(decision.recommendedModelTier, "LIGHTWEIGHT");
  assert.ok(decision.optimizationActions.includes("TARGETED_CONTEXT_EXTRACTION"));
});

test("normal debugging falls back to standard model", () => {
  const decision = decide("Debug this null pointer error in src/service.ts");

  assert.equal(decision.requiresLLM, true);
  assert.equal(decision.recommendedModelTier, "STANDARD");
});

test("architecture falls back to advanced model", () => {
  const decision = decide("Design an event-driven ingestion architecture");

  assert.equal(decision.requiresLLM, true);
  assert.equal(decision.recommendedModelTier, "ADVANCED");
});

test("deep distributed spark debugging falls back to advanced model", () => {
  const decision = decide(
    "Why is this distributed Spark pipeline creating duplicate events?"
  );

  assert.equal(decision.deterministicCandidate, false);
  assert.equal(decision.requiresLLM, true);
  assert.equal(decision.recommendedModelTier, "ADVANCED");
});

test("unknown task uses safe standard fallback", () => {
  const decision = decide("Handle this thing somehow");

  assert.equal(decision.deterministicCandidate, false);
  assert.equal(decision.requiresLLM, true);
  assert.equal(decision.recommendedModelTier, "STANDARD");
});

test("deterministic preprocessing can coexist with LLM requirement", () => {
  const decision = decide(
    "Analyze duplicate events in these logs and explain the likely root cause"
  );

  assert.equal(decision.requiresLLM, true);
  assert.equal(decision.recommendedScript, "duplicate_detection");
  assert.ok(decision.optimizationActions.includes("TARGETED_CONTEXT_EXTRACTION"));
});

test("same input always produces the same decision", () => {
  const first = decide("Find all references to customer_id");
  const second = decide("Find all references to customer_id");

  assert.deepEqual(first, second);
});

test("decision engine has no llm dependency in its output contract", () => {
  const decision = decide("Write a status email");

  assert.equal("requiresLLM" in decision, true);
  assert.equal(
    Object.values(decision).some(
      (value) => typeof value === "string" && value.toLowerCase().includes("llm-client")
    ),
    false
  );
});
