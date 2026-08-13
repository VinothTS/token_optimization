import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { createDefaultConfig } from "../src/config";
import type { ExternalToolStatus } from "../src/integrations";
import {
  CavemanAdapter,
  createCommandOutputOptimizer,
  RTKAdapter,
  TokenSaverAdapter,
  type CommandOptimizationResult
} from "../src/terminal";

const config = createDefaultConfig();

test("small output means no optimizer is called", async () => {
  let called = false;
  const optimizer = createCommandOutputOptimizer(
    {
      ...config,
      terminalOptimization: {
        ...config.terminalOptimization,
        outputThreshold: 100
      }
    },
    {
      rtkContract: createContract(async () => {
        called = true;
        return "reduced";
      })
    }
  );

  const result = await optimizer.optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "ok",
    stderr: "",
    exitCode: 0
  });

  assert.equal(called, false);
  assert.equal(result.optimizedStdout, "ok");
});

test("large output selects compatible provider", async () => {
  const enabled = {
    ...config,
    integrations: {
      ...config.integrations,
      rtk: configuredToolConfig()
    }
  };

  const optimizer = createCommandOutputOptimizer(enabled, {
    rtkContract: createContract(async () => "reduced by rtk")
  });

  const result = await optimizer.optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "x".repeat(5000),
    stderr: "",
    exitCode: 0,
    requiredCapability: "COMMAND_OUTPUT_REDUCTION"
  });

  assert.equal(result.analytics.providerSelected, "rtk");
});

test("provider selected by capability", async () => {
  const enabled = {
    ...config,
    integrations: {
      ...config.integrations,
      caveman: configuredToolConfig()
    }
  };

  const optimizer = createCommandOutputOptimizer(enabled, {
    cavemanContract: createContract(async () => "log reduced")
  });

  const result = await optimizer.optimize({
    command: { executable: "tail", args: ["-f", "app.log"] },
    stdout: "ERROR boom\n".repeat(200),
    stderr: "",
    exitCode: 1,
    requiredCapability: "LOG_REDUCTION"
  });

  assert.equal(result.analytics.providerSelected, "caveman");
});

test("disabled provider skipped", async () => {
  const disabled = {
    ...config,
    integrations: {
      ...config.integrations,
      rtk: { ...config.integrations.rtk, enabled: false }
    }
  };

  const optimizer = createCommandOutputOptimizer(disabled, {
    cavemanContract: createContract(async () => "reduced")
  });

  const result = await optimizer.optimize({
    command: { executable: "tail", args: ["app.log"] },
    stdout: "ERROR boom\n".repeat(200),
    stderr: "",
    exitCode: 1,
    requiredCapability: "LOG_REDUCTION"
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "rtk" && status.state === "DISABLED"), true);
});

test("unavailable provider skipped", async () => {
  const unavailable = {
    ...config,
    integrations: {
      ...config.integrations,
      rtk: {
        ...configuredToolConfig(["/no/such/rtk"]),
        command: ["/no/such/rtk"]
      },
      caveman: { ...config.integrations.caveman, enabled: false },
      tokenSaver: { ...config.integrations.tokenSaver, enabled: false }
    }
  };
  const optimizer = createCommandOutputOptimizer(unavailable, {
    rtkContract: createContract(async () => "unused"),
    cavemanContract: createContract(async () => "reduced")
  });

  const result = await optimizer.optimize({
    command: { executable: "tail", args: ["app.log"] },
    stdout: "ERROR boom\n".repeat(200),
    stderr: "",
    exitCode: 1,
    requiredCapability: "LOG_REDUCTION"
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "rtk" && status.state === "UNAVAILABLE"), true);
});

test("provider failure tries next compatible provider", async () => {
  const optimizer = createCommandOutputOptimizer(config, {
    rtkContract: createPassthroughContract(),
    tokenSaverContract: createContract(async () => "second provider")
  });

  const custom = {
    ...config,
    integrations: {
      ...config.integrations,
      rtk: configuredToolConfig([process.execPath, "-e", "process.exit(2)"]),
      tokenSaver: configuredToolConfig()
    },
    terminalOptimization: {
      ...config.terminalOptimization,
      providerPriority: ["rtk", "token-saver", "caveman"]
    }
  };

  const result = await createCommandOutputOptimizer(custom, {
    rtkContract: createPassthroughContract(),
    tokenSaverContract: createContract(async () => "second provider")
  }).optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "FAIL test one\n".repeat(100),
    stderr: "",
    exitCode: 1,
    requiredCapability: "TEST_OUTPUT_REDUCTION"
  });

  assert.equal(result.analytics.providerSelected, "token-saver");
});

test("all providers fail uses built-in fallback", async () => {
  const broken = {
    ...config,
    integrations: {
      ...config.integrations,
      rtk: configuredToolConfig([process.execPath, "-e", "process.exit(2)"]),
      caveman: configuredToolConfig([process.execPath, "-e", "process.exit(2)"])
    },
    terminalOptimization: {
      ...config.terminalOptimization,
      providerPriority: ["rtk", "caveman"]
    }
  };

  const result = await createCommandOutputOptimizer(broken, {
    rtkContract: createPassthroughContract(),
    cavemanContract: createPassthroughContract()
  }).optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "FAIL payment spec\n".repeat(100),
    stderr: "stderr here",
    exitCode: 1,
    requiredCapability: "TEST_OUTPUT_REDUCTION"
  });

  assert.equal(result.fallbackUsed, true);
});

test("command exit code preserved", async () => {
  const result = await createCommandOutputOptimizer(config).optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "FAIL sample\n".repeat(100),
    stderr: "",
    exitCode: 7
  });

  assert.equal(result.exitCode, 7);
});

test("stderr preserved", async () => {
  const result = await createCommandOutputOptimizer(config).optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "x".repeat(5000),
    stderr: "TypeError: boom",
    exitCode: 1
  });

  assert.equal(result.stderr, "TypeError: boom");
});

test("failed test names preserved", async () => {
  const result = await createCommandOutputOptimizer(config).optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: ["PASS a", "FAIL payment service should charge card", "PASS b"].join("\n").repeat(50),
    stderr: "",
    exitCode: 1,
    requiredCapability: "TEST_OUTPUT_REDUCTION"
  });

  assert.match(result.optimizedStdout, /FAIL payment service should charge card/);
});

test("stack trace preserved", async () => {
  const result = await createCommandOutputOptimizer(config).optimize({
    command: { executable: "node", args: ["app.js"] },
    stdout: ["Error: boom", "    at main (app.ts:10:2)", "    at run (index.ts:2:1)"].join("\n").repeat(40),
    stderr: "",
    exitCode: 1,
    requiredCapability: "LOG_REDUCTION"
  });

  assert.match(result.optimizedStdout, /at main \(app.ts:10:2\)/);
});

test("repeated lines reduced", async () => {
  const result = await createCommandOutputOptimizer(config).optimize({
    command: { executable: "node", args: ["app.js"] },
    stdout: "WARN duplicate\n".repeat(200),
    stderr: "",
    exitCode: 0,
    requiredCapability: "LOG_REDUCTION"
  });

  const matches = result.optimizedStdout.match(/WARN duplicate/g) ?? [];
  assert.equal(matches.length, 1);
});

test("output limit enforced", async () => {
  const cfg = {
    ...config,
    terminalOptimization: {
      ...config.terminalOptimization,
      maximumReducedOutputSize: 50
    }
  };

  const result = await createCommandOutputOptimizer(cfg).optimize({
    command: { executable: "node", args: ["app.js"] },
    stdout: "line\n".repeat(500),
    stderr: "",
    exitCode: 0
  });

  assert.equal(result.optimizedStdout.length <= 50, true);
});

test("timeout handled", async () => {
  const cfg = {
    ...config,
    integrations: {
      ...config.integrations,
      rtk: {
        ...configuredToolConfig([process.execPath, "-e", "setTimeout(() => {}, 500)"]),
        timeoutMs: 20
      }
    }
  };

  const result = await createCommandOutputOptimizer(cfg, {
    rtkContract: createPassthroughContract()
  }).optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "x".repeat(5000),
    stderr: "",
    exitCode: 0
  });

  assert.equal(result.providerStatuses.some((status) => status.provider === "rtk" && status.timedOut === true), true);
});

test("invalid executable path rejected", async () => {
  const adapter = new RTKAdapter(
    {
      enabled: true,
      command: ["/missing/rtk"],
      timeoutMs: 100,
      maxOutputSize: 100
    },
    createContract(async () => "x")
  );

  const status = await adapter.getStatus("COMMAND_OUTPUT_REDUCTION");
  assert.equal(status.available, false);
});

test("no arbitrary shell execution", async () => {
  const adapter = new RTKAdapter(
    {
      enabled: true,
      command: ["node -e process.exit(0)"],
      timeoutMs: 100,
      maxOutputSize: 100
    },
    createContract(async () => "x")
  );

  const status = await adapter.getStatus("COMMAND_OUTPUT_REDUCTION");
  assert.equal(status.available, false);
});

test("analytics stores metadata only", async () => {
  const result = await createCommandOutputOptimizer(config).optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "FAIL one\n".repeat(100),
    stderr: "",
    exitCode: 1
  });

  assert.equal("stdout" in (result.analytics as CommandOptimizationResult["analytics"] & { stdout?: string }), false);
});

test("provider chaining is bounded", async () => {
  const custom = {
    ...config,
    integrations: {
      ...config.integrations,
      rtk: configuredToolConfig([process.execPath, "-e", "process.exit(2)"]),
      caveman: configuredToolConfig([process.execPath, "-e", "process.exit(2)"]),
      tokenSaver: configuredToolConfig([process.execPath, "-e", "process.exit(2)"])
    },
    terminalOptimization: {
      ...config.terminalOptimization,
      providerPriority: ["rtk", "caveman", "token-saver"]
    }
  };

  const result = await createCommandOutputOptimizer(custom, {
    rtkContract: createPassthroughContract(),
    cavemanContract: createPassthroughContract(),
    tokenSaverContract: createPassthroughContract()
  }).optimize({
    command: { executable: "npm", args: ["test"] },
    stdout: "FAIL x\n".repeat(100),
    stderr: "",
    exitCode: 1
  });

  const attempts = result.providerStatuses.filter(
    (status) => status.state === "FAILED" || status.state === "USED"
  );
  assert.equal(attempts.length <= 2, true);
});

test("terminal provider can auto-discover executable through PATH", async () => {
  const result = await withPathExecutable(
    "rtk",
    process.execPath,
    async () =>
      createCommandOutputOptimizer(
        {
          ...config,
          integrations: {
            ...config.integrations,
            rtk: {
              enabled: true,
              timeoutMs: 100,
              maxOutputSize: 8_192
            }
          }
        },
        {
          rtkContract: createContract(async () => "reduced by path")
        }
      ).optimize({
        command: { executable: "npm", args: ["test"] },
        stdout: "FAIL one\n".repeat(100),
        stderr: "",
        exitCode: 1,
        requiredCapability: "TEST_OUTPUT_REDUCTION"
      })
  );

  assert.equal(result.analytics.providerSelected, "rtk");
});

function configuredToolConfig(command: readonly string[] = [process.execPath]) {
  return {
    enabled: true,
    command,
    timeoutMs: 100,
    maxOutputSize: 8_192
  };
}

function createContract(
  output: () => Promise<string>,
  options: {
    probeArgs?: readonly string[];
    versionArgs?: readonly string[];
  } = {}
) {
  const contract: {
    probeArgs?: readonly string[];
    versionArgs?: readonly string[];
    buildArgs: () => Promise<string[]>;
    parseStdout: (stdout: string) => string;
  } = {
    async buildArgs() {
      return ["-e", `process.stdout.write(${JSON.stringify(await output())})`];
    },
    parseStdout(stdout: string) {
      return stdout;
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

function createPassthroughContract() {
  return {
    async buildArgs() {
      return [];
    },
    parseStdout(stdout: string) {
      return stdout;
    }
  };
}

async function withPathExecutable<T>(
  name: string,
  targetExecutable: string,
  run: () => Promise<T>
): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "token-optimizer-terminal-path-"));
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
