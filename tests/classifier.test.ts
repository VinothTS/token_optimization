import assert from "node:assert/strict";
import test from "node:test";

import { DeterministicTaskClassifier } from "../src/classifier";

const classifier = new DeterministicTaskClassifier();

test("classifies code search requests deterministically", () => {
  const result = classifier.classify("Find all references to customer_id");

  assert.equal(result.taskType, "CODE_SEARCH");
  assert.equal(result.complexity, "SIMPLE");
  assert.equal(result.technicalTask, true);
  assert.equal(result.requiresRepositoryContext, true);
});

test("classifies formatting requests", () => {
  const result = classifier.classify("Format this JSON");

  assert.equal(result.taskType, "FORMATTING");
  assert.equal(result.complexity, "TRIVIAL");
  assert.deepEqual(result.likelyTools, ["formatter"]);
});

test("classifies refactoring requests", () => {
  const result = classifier.classify("Refactor this function");

  assert.equal(result.taskType, "REFACTORING");
  assert.equal(result.complexity, "MODERATE");
});

test("classifies unit test generation as testing-oriented", () => {
  const result = classifier.classify(
    "Generate unit tests for this method"
  );

  assert.equal(result.taskType, "TESTING");
  assert.equal(result.complexity, "MODERATE");
});

test("classifies debugging requests", () => {
  const result = classifier.classify("Debug this Spark failure");

  assert.equal(result.taskType, "DEBUGGING");
  assert.equal(result.complexity, "ADVANCED");
  assert.deepEqual(result.likelyTools, ["logs", "tests", "terminal"]);
});

test("classifies architecture requests", () => {
  const result = classifier.classify(
    "Design an event-driven ingestion architecture"
  );

  assert.equal(result.taskType, "ARCHITECTURE");
  assert.equal(result.complexity, "ADVANCED");
  assert.equal(result.requiresRepositoryContext, true);
});

test("architecture analysis requests require repository context", () => {
  const result = classifier.classify(
    "Analyze the architecture of this repository. Identify the major components and explain how they interact."
  );

  assert.equal(result.taskType, "ARCHITECTURE");
  assert.equal(result.requiresRepositoryContext, true);
});

test("classifies ticket checks as MCP operations", () => {
  const result = classifier.classify("Check Jira ABC-123");

  assert.equal(result.taskType, "MCP_OPERATION");
  assert.deepEqual(result.likelyMCPs, ["jira"]);
  assert.equal(result.technicalTask, false);
});

test("classifies business writing requests", () => {
  const result = classifier.classify("Write a status email");

  assert.equal(result.taskType, "BUSINESS_WRITING");
  assert.equal(result.complexity, "TRIVIAL");
});

test("classifies mobile development requests", () => {
  const result = classifier.classify(
    "Build this feature for iOS and Android"
  );

  assert.equal(result.taskType, "MOBILE_DEVELOPMENT");
  assert.equal(result.complexity, "ADVANCED");
  assert.equal(result.requiresRepositoryContext, true);
});

test("extracts likely file references without reading repository files", () => {
  const result = classifier.classify(
    "Refactor src/services/customer.ts and update tests/customer.test.ts"
  );

  assert.deepEqual(result.likelyFiles, [
    "src/services/customer.ts",
    "tests/customer.test.ts"
  ]);
});
