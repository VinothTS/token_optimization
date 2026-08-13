import type { McpOptimizationConfig } from "../config";
import type { ClassifiedTask, TaskType } from "../classifier";

export type McpCapability =
  | "ISSUE_TRACKER"
  | "DATABASE_METADATA"
  | "CHAT_COLLABORATION"
  | "DOCUMENT_KNOWLEDGE"
  | "SOURCE_CONTROL"
  | "PROJECT_MANAGEMENT";

export interface MCPDefinition {
  readonly id: string;
  readonly name: string;
  readonly capabilities: readonly McpCapability[];
  readonly enabled: boolean;
  readonly priority: number;
  readonly taskTypes: readonly TaskType[];
  readonly description?: string;
}

export interface MCPRequirementDetection {
  readonly requiredCapabilities: readonly McpCapability[];
  readonly reason: string;
  readonly confidence: number;
}

export interface MCPRequirementDetector {
  detect(task: ClassifiedTask): MCPRequirementDetection;
}

export interface MCPSelectionPolicy {
  readonly maximumRecommendedMCPs: number;
  readonly workspacePreference: readonly string[];
}

export interface MCPSelectionResult {
  readonly selectedMCPs: readonly MCPDefinition[];
  readonly requiredCapabilities: readonly McpCapability[];
  readonly reason: string;
  readonly confidence: number;
  readonly excludedUnnecessaryMCPCount: number;
}

export interface MCPRegistry {
  list(): readonly MCPDefinition[];
  register(definition: MCPDefinition): void;
  getById(id: string): MCPDefinition | undefined;
}

export interface McpSelector {
  select(
    task: ClassifiedTask,
    options?: {
      readonly overrideIds?: readonly string[];
      readonly policy?: Partial<MCPSelectionPolicy>;
    }
  ): MCPSelectionResult;
}

export class InMemoryMCPRegistry implements MCPRegistry {
  private readonly definitions = new Map<string, MCPDefinition>();

  constructor(definitions: readonly MCPDefinition[] = []) {
    for (const definition of definitions) {
      this.register(definition);
    }
  }

  list(): readonly MCPDefinition[] {
    return [...this.definitions.values()];
  }

  register(definition: MCPDefinition): void {
    this.definitions.set(definition.id, definition);
  }

  getById(id: string): MCPDefinition | undefined {
    return this.definitions.get(id);
  }
}

export class DeterministicMCPRequirementDetector
  implements MCPRequirementDetector {
  detect(task: ClassifiedTask): MCPRequirementDetection {
    const signalValues = task.signals.map((signal) => signal.value.toLowerCase());

    if (
      task.taskType === "MCP_OPERATION" &&
      (task.likelyMCPs.includes("jira") ||
        task.likelyMCPs.includes("linear") ||
        signalValues.includes("ticket id"))
    ) {
      return {
        requiredCapabilities: ["ISSUE_TRACKER"],
        reason: "The task targets an issue or ticket workflow.",
        confidence: 0.93
      };
    }

    if (
      signalValues.includes("snowflake") ||
      signalValues.includes("table definition") ||
      signalValues.includes("database metadata")
    ) {
      return {
        requiredCapabilities: ["DATABASE_METADATA"],
        reason: "The task asks for database schema or metadata access.",
        confidence: 0.9
      };
    }

    if (task.taskType === "BUSINESS_WRITING" || task.taskType === "DOCUMENTATION") {
      return {
        requiredCapabilities: [],
        reason: "This task does not require an MCP by default.",
        confidence: 0.84
      };
    }

    if (task.taskType === "UNKNOWN" || task.technicalTask) {
      return {
        requiredCapabilities: [],
        reason: "No explicit MCP capability is required from the current task signals.",
        confidence: 0.72
      };
    }

    return {
      requiredCapabilities: [],
      reason: "No MCP requirement was detected.",
      confidence: 0.7
    };
  }
}

export class DeterministicMCPSelector implements McpSelector {
  constructor(
    private readonly registry: MCPRegistry,
    private readonly detector: MCPRequirementDetector,
    private readonly config: McpOptimizationConfig
  ) {}

  select(
    task: ClassifiedTask,
    options: {
      readonly overrideIds?: readonly string[];
      readonly policy?: Partial<MCPSelectionPolicy>;
    } = {}
  ): MCPSelectionResult {
    const detection = this.detector.detect(task);
    const policy = {
      maximumRecommendedMCPs:
        options.policy?.maximumRecommendedMCPs ??
        this.config.maximumRecommendedMCPs,
      workspacePreference:
        options.policy?.workspacePreference ?? this.config.workspacePreference
    };

    if (detection.requiredCapabilities.length === 0) {
      return {
        selectedMCPs: [],
        requiredCapabilities: [],
        reason: detection.reason,
        confidence: detection.confidence,
        excludedUnnecessaryMCPCount: this.registry.list().filter((mcp) => mcp.enabled).length
      };
    }

    const enabledDefinitions = this.registry.list().filter((definition) => definition.enabled);
    const overrideSelection = (options.overrideIds ?? [])
      .map((id) => this.registry.getById(id))
      .filter((definition): definition is MCPDefinition => definition !== undefined && definition.enabled)
      .filter((definition) =>
        definition.capabilities.some((capability) =>
          detection.requiredCapabilities.includes(capability)
        )
      );

    const selected = overrideSelection.length > 0
      ? overrideSelection.slice(0, policy.maximumRecommendedMCPs)
      : selectByCapability(
          enabledDefinitions,
          detection.requiredCapabilities,
          policy
        );

    const excluded = enabledDefinitions.length - selected.length;

    return {
      selectedMCPs: selected,
      requiredCapabilities: detection.requiredCapabilities,
      reason:
        selected.length > 0
          ? "Selected the minimum sufficient MCP set for the required capability."
          : "No enabled MCP matched the required capability.",
      confidence: selected.length > 0 ? detection.confidence : 0.75,
      excludedUnnecessaryMCPCount: Math.max(0, excluded)
    };
  }
}

export function createDefaultMCPRegistry(): MCPRegistry {
  return new InMemoryMCPRegistry([
    {
      id: "jira",
      name: "Jira MCP",
      capabilities: ["ISSUE_TRACKER"],
      enabled: true,
      priority: 1,
      taskTypes: ["MCP_OPERATION"]
    },
    {
      id: "snowflake",
      name: "Snowflake MCP",
      capabilities: ["DATABASE_METADATA"],
      enabled: true,
      priority: 1,
      taskTypes: ["DATA_ANALYSIS", "RESEARCH", "MCP_OPERATION"]
    }
  ]);
}

function selectByCapability(
  definitions: readonly MCPDefinition[],
  requiredCapabilities: readonly McpCapability[],
  policy: MCPSelectionPolicy
): readonly MCPDefinition[] {
  const preferredIds = new Map(
    policy.workspacePreference.map((id, index) => [id, index] as const)
  );

  return [...definitions]
    .filter((definition) =>
      definition.capabilities.some((capability) =>
        requiredCapabilities.includes(capability)
      )
    )
    .sort((left, right) => {
      const leftPreference = preferredIds.get(left.id) ?? Number.MAX_SAFE_INTEGER;
      const rightPreference = preferredIds.get(right.id) ?? Number.MAX_SAFE_INTEGER;
      if (leftPreference !== rightPreference) {
        return leftPreference - rightPreference;
      }
      if (left.priority !== right.priority) {
        return left.priority - right.priority;
      }
      return left.capabilities.length - right.capabilities.length;
    })
    .slice(0, policy.maximumRecommendedMCPs);
}
