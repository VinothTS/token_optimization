export interface SecurityPolicy {
  readonly allowModelExecution: boolean;
  readonly allowExternalTools: boolean;
}

export interface SecurityGuard {
  evaluate(taskId: string): SecurityPolicy;
}

