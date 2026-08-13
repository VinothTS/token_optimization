import * as fs from "node:fs/promises";
import * as path from "node:path";

import type { DeepPartial } from "../utils";
import type { TokenOptimizerConfig } from "./index";
import { mergeConfig, validateConfig } from "./index";

export const REPOSITORY_POLICY_PATH = path.join(
  ".token-optimizer",
  "policy.json"
);

export interface RepositoryPolicy {
  readonly version: 1;
  readonly description?: string;
  readonly config?: DeepPartial<TokenOptimizerConfig>;
}

export interface RepositoryPolicyLoadResult {
  readonly path: string;
  readonly policy?: RepositoryPolicy;
  readonly found: boolean;
}

export async function loadRepositoryPolicy(
  workspaceRoot: string
): Promise<RepositoryPolicyLoadResult> {
  const policyPath = path.join(workspaceRoot, REPOSITORY_POLICY_PATH);

  try {
    const raw = await fs.readFile(policyPath, "utf8");
    const parsed = JSON.parse(raw) as RepositoryPolicy;

    if (parsed.version !== 1) {
      throw new Error("Repository policy version must be 1.");
    }

    return {
      path: policyPath,
      policy: parsed,
      found: true
    };
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return {
        path: policyPath,
        found: false
      };
    }

    throw error;
  }
}

export function applyRepositoryPolicy(
  baseConfig: TokenOptimizerConfig,
  policy?: RepositoryPolicy
): TokenOptimizerConfig {
  if (!policy?.config) {
    return baseConfig;
  }

  const merged = mergeConfig(baseConfig, policy.config);
  validateConfig(merged);
  return merged;
}
