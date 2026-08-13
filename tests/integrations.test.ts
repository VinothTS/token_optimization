import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import {
  createDeterministicContextOptimizer,
  type ContextOptimizationResult
} from "../src/context";
import {
  HeadroomAdapter,
  ProviderAwareContextOptimizer,
  SnipAdapter,
  type ExternalToolStatus
} from "../src/integrations";

const config = createDefaultConfig();

test("both unavailable uses built-in fallback", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "small.ts"), "export const x = 1;\n");

  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config),
    new SnipAdapter({ ...config.integrations.snip, enabled: true }),
    new HeadroomAdapter({ ...config.integrations.headroom, enabled: true })
  );

  const result = await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["small.ts"]
  });

  assert.equal(result.items.length, 1);
  assert.equal(result.providerStatuses.every((status) => status.state !== "USED"), true);
});

test("built-in targeting sufficient means snip is not called", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "small.ts"), "export const x = 1;\n");

  let snipCalled = false;
  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config),
    new SnipAdapter(
      configuredToolConfig(),
      createJsonResultContract(async () => {
        snipCalled = true;
        return emptyOptimizationResult();
      })
    )
  );

  const result = await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["small.ts"]
  });

  assert.equal(snipCalled, false);
  assert.equal(result.providerStatuses[0]?.state, "SKIPPED");
});

test("snip available and targeting required selects snip", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));

  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config),
    new SnipAdapter(
      configuredToolConfig(),
      createJsonResultContract(async () => ({
        items: [
          {
            type: "FILE_RANGE",
            sourcePath: path.join(workspace, "big.ts"),
            content: "target",
            startLine: 1,
            endLine: 1,
            estimatedTokens: 2,
            estimated: true,
            relevance: 1,
            required: true,
            reason: "snip"
          }
        ],
        excludedSources: [],
        totalEstimatedTokens: 2,
        estimated: true,
        overBudget: false,
        compressionRecommended: false
      }))
    )
  );

  const result = await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["big.ts"],
    budget: {
      maximumEstimatedTokens: 100,
      reservedResponseBudget: 0,
      wholeFileTokenThreshold: 50
    }
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "snip" && status.state === "USED"), true);
});

test("snip failure uses safe fallback", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));

  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config),
    new SnipAdapter(
      configuredToolConfig([process.execPath, "-e", "process.exit(2)"]),
      createPassthroughContract(() => emptyOptimizationResult())
    )
  );

  const result = await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["big.ts"],
    budget: { maximumEstimatedTokens: 100, reservedResponseBudget: 0 }
  });

  assert.equal(result.overBudget, true);
  assert.equal(result.providerStatuses.some((status) => status.provider === "snip" && status.state === "FAILED"), true);
});

test("context within budget means headroom is not called", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "small.ts"), "export const x = 1;\n");

  let called = false;
  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config),
    undefined,
    new HeadroomAdapter(
      configuredToolConfig(),
      createJsonResultContract(async () => {
        called = true;
        return emptyOptimizationResult();
      })
    )
  );

  const result = await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["small.ts"]
  });

  assert.equal(called, false);
  assert.equal(result.providerStatuses[0]?.state, "SKIPPED");
});

test("context over budget means headroom is considered", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));

  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config),
    undefined,
    new HeadroomAdapter(
      configuredToolConfig(),
      createJsonResultContract(async () => ({
        ...emptyOptimizationResult(),
        items: [
          {
            type: "FILE_RANGE",
            sourcePath: path.join(workspace, "big.ts"),
            content: "compressed",
            estimatedTokens: 3,
            estimated: true,
            relevance: 1,
            required: true,
            reason: "headroom"
          }
        ],
        totalEstimatedTokens: 3,
        overBudget: false
      }))
    )
  );

  const result = await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["big.ts"],
    budget: { maximumEstimatedTokens: 100, reservedResponseBudget: 0 }
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "headroom" && status.state === "USED"), true);
});

test("headroom unavailable retains phase 6 result", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));

  const builtIn = createDeterministicContextOptimizer(config);
  const expected = await builtIn.optimize({
    workspaceRoot: workspace,
    paths: ["big.ts"],
    budget: { maximumEstimatedTokens: 100, reservedResponseBudget: 0 }
  });

  const optimizer = new ProviderAwareContextOptimizer(
    builtIn,
    undefined,
    new HeadroomAdapter({ ...config.integrations.headroom, enabled: true })
  );

  const result = await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["big.ts"],
    budget: { maximumEstimatedTokens: 100, reservedResponseBudget: 0 }
  });

  assert.equal(result.totalEstimatedTokens, expected.totalEstimatedTokens);
});

test("headroom failure uses safe fallback", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));

  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config),
    undefined,
    new HeadroomAdapter(
      configuredToolConfig([process.execPath, "-e", "process.exit(2)"]),
      createPassthroughContract(() => emptyOptimizationResult())
    )
  );

  const result = await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["big.ts"],
    budget: { maximumEstimatedTokens: 100, reservedResponseBudget: 0 }
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "headroom" && status.state === "FAILED"), true);
  assert.equal(result.overBudget, true);
});

test("both available use correct ordering", async () => {
  const workspace = await createWorkspace();
  await fs.writeFile(path.join(workspace, "big.ts"), "x".repeat(5000));
  const order: string[] = [];

  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config),
    new SnipAdapter(
      configuredToolConfig(),
      createJsonResultContract(async () => {
        order.push("snip");
        return {
          ...emptyOptimizationResult(),
          items: [requiredItem(path.join(workspace, "big.ts"), "still big", 300)],
          totalEstimatedTokens: 300,
          overBudget: true,
          compressionRecommended: true
        };
      })
    ),
    new HeadroomAdapter(
      configuredToolConfig(),
      createJsonResultContract(async () => {
        order.push("headroom");
        return {
          ...emptyOptimizationResult(),
          items: [requiredItem(path.join(workspace, "big.ts"), "small", 10)],
          totalEstimatedTokens: 10,
          overBudget: false
        };
      })
    )
  );

  await optimizer.optimize({
    workspaceRoot: workspace,
    paths: ["big.ts"],
    budget: { maximumEstimatedTokens: 100, reservedResponseBudget: 0 }
  });

  assert.deepEqual(order, ["snip", "headroom"]);
});

test("disabled provider never executes", async () => {
  const status = await new SnipAdapter(config.integrations.snip).getStatus();
  assert.equal(status.state, "DISABLED");
});

test("timeout handled", async () => {
  const status = await new SnipAdapter(
    {
      ...configuredToolConfig([process.execPath, "-e", "setTimeout(() => {}, 500)"]),
      timeoutMs: 20
    },
    createPassthroughContract(() => emptyOptimizationResult())
  ).extract(
    { workspaceRoot: "/path/to/project", paths: [] },
    emptyOptimizationResult()
  );

  assert.equal(status.status.state, "FAILED");
  assert.equal(status.status.timedOut, true);
});

test("oversized provider output bounded", async () => {
  const result = await new SnipAdapter(
    {
      ...configuredToolConfig([process.execPath, "-e", "process.stdout.write('x'.repeat(2000))"]),
      maxOutputSize: 100
    },
    createPassthroughContract(() => emptyOptimizationResult())
  ).extract(
    { workspaceRoot: "/path/to/project", paths: [] },
    emptyOptimizationResult()
  );

  assert.equal(result.status.outputTruncated, true);
  assert.equal(result.status.state, "USED");
});

test("provider can auto-discover executable through PATH", async () => {
  const status = await withPathExecutable(
    "snip",
    process.execPath,
    async () =>
      new SnipAdapter(
        {
          enabled: true,
          timeoutMs: 100,
          maxOutputSize: 8_192
        },
        createJsonResultContract(async () => emptyOptimizationResult())
      ).extract(
        { workspaceRoot: "/Users/testuser/project", paths: [] },
        emptyOptimizationResult()
      )
  );

  assert.equal(status.status.state, "USED");
});

test("provider tolerates portable workspace-root fixtures", async () => {
  const fixtures = [
    "/Users/testuser/project",
    "/home/testuser/project",
    "C:\\Users\\testuser\\project"
  ];

  for (const workspaceRoot of fixtures) {
    const status = await new SnipAdapter(
      configuredToolConfig([process.execPath, "-e", "process.stdout.write('ok')"]),
      createPassthroughContract(() => emptyOptimizationResult())
    ).extract(
      { workspaceRoot, paths: [] },
      emptyOptimizationResult()
    );

    assert.equal(status.status.state, "USED");
  }
});

test("invalid path rejected", async () => {
  const workspace = await createWorkspace();
  const optimizer = new ProviderAwareContextOptimizer(
    createDeterministicContextOptimizer(config)
  );

  await assert.rejects(
    () =>
      optimizer.optimize({
        workspaceRoot: workspace,
        paths: ["../oops.ts"]
      })
  );
});

test("no arbitrary shell execution", async () => {
  const status = await new SnipAdapter(
    {
      enabled: true,
      command: ["node -e process.exit(0)"],
      timeoutMs: 100,
      maxOutputSize: 200
    },
    createJsonResultContract(async () => emptyOptimizationResult())
  ).getStatus();

  assert.equal(status.available, false);
});

test("provider status reported correctly", async () => {
  const status = await new HeadroomAdapter(
    configuredToolConfig([process.execPath]),
    createJsonResultContract(async () => emptyOptimizationResult(), {
      versionArgs: ["-e", "process.stdout.write('1.2.3')"]
    })
  ).getStatus();

  assert.equal(status.available, true);
  assert.equal(status.version, "1.2.3");
});

test("no source content stored in status", async () => {
  const status = await new SnipAdapter(
    configuredToolConfig(),
    createJsonResultContract(async () => emptyOptimizationResult())
  ).getStatus();

  assert.equal("content" in (status as ExternalToolStatus & { content?: string }), false);
});

function configuredToolConfig(
  command: readonly string[] = [process.execPath]
) {
  return {
    enabled: true,
    command,
    timeoutMs: 300,
    maxOutputSize: 8_192
  };
}

function createJsonResultContract(
  factory: () => Promise<ContextOptimizationResult>,
  options: {
    probeArgs?: readonly string[];
    versionArgs?: readonly string[];
  } = {}
) {
  const contract: {
    probeArgs?: readonly string[];
    versionArgs?: readonly string[];
    buildArgs: () => Promise<string[]>;
    parseStdout: (stdout: string) => ContextOptimizationResult;
  } = {
    async buildArgs() {
      return ["-e", `process.stdout.write(${JSON.stringify(JSON.stringify(await factory()))})`];
    },
    parseStdout(stdout: string) {
      return JSON.parse(stdout) as ContextOptimizationResult;
    }
  };

  if (options.probeArgs !== undefined) {
    contract.probeArgs = options.probeArgs;
  }
  if (options.versionArgs !== undefined) {
    contract.versionArgs = options.versionArgs;
  }

  return contract;
}

function createPassthroughContract(
  parser: () => ContextOptimizationResult
) {
  return {
    async buildArgs() {
      return [];
    },
    parseStdout() {
      return parser();
    }
  };
}

function emptyOptimizationResult(): ContextOptimizationResult {
  return {
    items: [],
    excludedSources: [],
    totalEstimatedTokens: 0,
    estimated: true,
    overBudget: true,
    compressionRecommended: true
  };
}

function requiredItem(sourcePath: string, content: string, estimatedTokens: number) {
  return {
    type: "FILE_RANGE" as const,
    sourcePath,
    content,
    estimatedTokens,
    estimated: true as const,
    relevance: 1,
    required: true,
    reason: "test"
  };
}

async function createWorkspace(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-integrations-"));
}

async function withPathExecutable<T>(
  name: string,
  targetExecutable: string,
  run: () => Promise<T>
): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-path-"));
  const executable = path.join(dir, name);
  await fs.symlink(targetExecutable, executable);

  const previousPath = process.env.PATH ?? "";
  process.env.PATH = `${dir}${path.delimiter}${previousPath}`;

  try {
    return await run();
  } finally {
    process.env.PATH = previousPath;
  }
}
