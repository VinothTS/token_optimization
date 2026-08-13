import assert from "node:assert/strict";
import test from "node:test";

import { DeterministicTaskClassifier } from "../src/classifier";
import {
  MetadataTaskBoundaryManager,
  createTaskContext
} from "../src/sessions";

const classifier = new DeterministicTaskClassifier();

function context(
  input: string,
  options: {
    keywords: readonly string[];
    activeFiles?: readonly string[];
    workspaceArea?: string;
    estimatedContextSize?: number;
    startedAt?: number;
    updatedAt?: number;
  }
) {
  const taskContextInput = {
    task: classifier.classify(input),
    keywords: options.keywords
  } as {
    task: ReturnType<DeterministicTaskClassifier["classify"]>;
    keywords: readonly string[];
    activeFiles?: readonly string[];
    workspaceArea?: string;
    estimatedContextSize?: number;
    startedAt?: number;
    updatedAt?: number;
  };

  if (options.activeFiles !== undefined) {
    taskContextInput.activeFiles = options.activeFiles;
  }
  if (options.workspaceArea !== undefined) {
    taskContextInput.workspaceArea = options.workspaceArea;
  }
  if (options.estimatedContextSize !== undefined) {
    taskContextInput.estimatedContextSize = options.estimatedContextSize;
  }
  if (options.startedAt !== undefined) {
    taskContextInput.startedAt = options.startedAt;
  }
  if (options.updatedAt !== undefined) {
    taskContextInput.updatedAt = options.updatedAt;
  }

  return createTaskContext(taskContextInput);
}

test("snowflake debugging to react feature is a new task", () => {
  const manager = new MetadataTaskBoundaryManager();
  manager.update(
    context("Debug Snowflake ingestion failure", {
      keywords: ["snowflake", "ingestion", "failure"],
      activeFiles: ["src/data/snowflake.ts"],
      workspaceArea: "src/data"
    })
  );

  const result = manager.update(
    context("Build React dashboard", {
      keywords: ["react", "dashboard", "ui"],
      activeFiles: ["src/ui/dashboard.tsx"],
      workspaceArea: "src/ui"
    })
  );

  assert.equal(result.boundaryDetected, true);
  assert.equal(result.recommendFreshSession, true);
});

test("same subsystem debugging follow-up stays in the same task", () => {
  const manager = new MetadataTaskBoundaryManager();
  manager.update(
    context("Debug customer ingestion", {
      keywords: ["customer", "ingestion", "debug"],
      activeFiles: ["src/ingestion/customer.ts"],
      workspaceArea: "src/ingestion"
    })
  );

  const result = manager.update(
    context("Check another failure in customer ingestion", {
      keywords: ["customer", "ingestion", "failure"],
      activeFiles: ["src/ingestion/customerRetry.ts"],
      workspaceArea: "src/ingestion"
    })
  );

  assert.equal(result.boundaryDetected, false);
  assert.equal(result.recommendFreshSession, false);
});

test("architecture to business writing is a new task", () => {
  const manager = new MetadataTaskBoundaryManager();
  manager.update(
    context("Design an event-driven ingestion architecture", {
      keywords: ["event-driven", "ingestion", "architecture"]
    })
  );

  const result = manager.update(
    context("Write a status email", {
      keywords: ["status", "email", "stakeholder"]
    })
  );

  assert.equal(result.boundaryDetected, true);
  assert.equal(result.recommendFreshSession, true);
});

test("minor keyword change does not trigger unnecessary reset", () => {
  const manager = new MetadataTaskBoundaryManager();
  manager.update(
    context("Refactor payment service", {
      keywords: ["payment", "service", "refactor"],
      activeFiles: ["src/payments/service.ts"],
      workspaceArea: "src/payments"
    })
  );

  const result = manager.update(
    context("Refactor payments service", {
      keywords: ["payments", "service", "refactor"],
      activeFiles: ["src/payments/service.ts"],
      workspaceArea: "src/payments"
    })
  );

  assert.equal(result.boundaryDetected, false);
  assert.equal(result.recommendFreshSession, false);
});

test("major workspace area change contributes to boundary", () => {
  const manager = new MetadataTaskBoundaryManager();
  manager.update(
    context("Debug API failure", {
      keywords: ["api", "failure", "debug"],
      activeFiles: ["src/api/handler.ts"],
      workspaceArea: "src/api"
    })
  );

  const result = manager.update(
    context("Debug React state issue", {
      keywords: ["react", "state", "debug"],
      activeFiles: ["src/ui/state.tsx"],
      workspaceArea: "src/ui"
    })
  );

  assert.equal(result.boundaryDetected, true);
});

test("manual reset clears stored metadata", () => {
  const manager = new MetadataTaskBoundaryManager();
  manager.update(
    context("Debug API failure", {
      keywords: ["api", "failure", "debug"]
    })
  );

  manager.reset();

  assert.equal(manager.getCurrentContext(), undefined);
});

test("no source-code contents are retained", () => {
  const taskContext = context("Debug API failure", {
    keywords: ["api", "failure", "debug"],
    activeFiles: ["src/api/handler.ts"]
  });

  assert.equal("sourceContents" in (taskContext as TaskContextShape), false);
  assert.equal("prompt" in (taskContext as TaskContextShape), false);
});

type TaskContextShape = {
  readonly sourceContents?: string;
  readonly prompt?: string;
};
