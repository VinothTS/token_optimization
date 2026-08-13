# Optional Tools

Token Optimizer supports optional adapter surfaces for Snip, Headroom, RTK, Caveman, and Token Saver. The extension still works with zero external providers.

## Common Configuration Pattern

All providers currently use `tokenOptimizer.integrations.<provider>` with:

- `enabled`
- `command`
- `timeoutMs`
- `maxOutputSize`

Example:

```json
{
  "tokenOptimizer.integrations": {
    "snip": {
      "enabled": true,
      "command": ["/path/to/executable"],
      "timeoutMs": 1000,
      "maxOutputSize": 8192
    }
  }
}
```

The executable path is the first element of `command`.

Resolution priority:

1. Explicit `command` from VS Code settings
2. Executable name discovered through `PATH`
3. Safe fallback to optional missing / disabled behavior

## Availability Rules

A provider is considered available only when all of the following are true:

1. `enabled` is `true`.
2. `command` is present and non-empty.
3. The executable is a single token, or an explicit path that exists.
4. The provider probe succeeds.
5. A verified CLI contract is wired into the extension.

If any of those fail, Token Optimizer falls back safely to built-in behavior.

## Snip

- Setting key: `tokenOptimizer.integrations.snip`
- Enabled flag: `tokenOptimizer.integrations.snip.enabled`
- Executable setting: `tokenOptimizer.integrations.snip.command`
- Capability: targeted context extraction
- Detection: configuration validation plus provider probe
- Validation: `Token Optimizer: Setup` and `Token Optimizer: Validate Setup`
- Fallback: built-in context optimizer

Important: this repository exposes the Snip adapter surface, but the default pipeline does not bundle a verified Snip CLI contract. If you only set `enabled` and `command`, the provider can still remain optional/not configured and the built-in optimizer remains authoritative.

Install the company-approved Snip distribution, then configure its executable path.

## Headroom

- Setting key: `tokenOptimizer.integrations.headroom`
- Enabled flag: `tokenOptimizer.integrations.headroom.enabled`
- Executable setting: `tokenOptimizer.integrations.headroom.command`
- Capability: context compression
- Detection: configuration validation plus provider probe
- Validation: `Token Optimizer: Setup` and `Token Optimizer: Validate Setup`
- Fallback: built-in context optimizer

The same contract note applies here: the adapter surface exists, but the default pipeline does not bundle a verified Headroom CLI contract.

Install the company-approved Headroom distribution, then configure its executable path.

## RTK

- Setting key: `tokenOptimizer.integrations.rtk`
- Enabled flag: `tokenOptimizer.integrations.rtk.enabled`
- Executable setting: `tokenOptimizer.integrations.rtk.command`
- Capabilities: command output reduction, log reduction, diff reduction, structured output, test-output reduction
- Fallback: built-in terminal output reducer

## Caveman

- Setting key: `tokenOptimizer.integrations.caveman`
- Enabled flag: `tokenOptimizer.integrations.caveman.enabled`
- Executable setting: `tokenOptimizer.integrations.caveman.command`
- Capabilities: command output reduction, log reduction, source-read reduction
- Fallback: built-in terminal output reducer

## Token Saver

- Setting key: `tokenOptimizer.integrations.tokenSaver`
- Enabled flag: `tokenOptimizer.integrations.tokenSaver.enabled`
- Executable setting: `tokenOptimizer.integrations.tokenSaver.command`
- Capabilities: command output reduction, diff reduction, test-output reduction
- Fallback: built-in terminal output reducer

## Current Implementation Note

The current default pipeline creates these adapters, but does not bundle verified vendor CLI contracts for them. In practice that means:

- configuration keys are real
- setup/validation can inspect the configuration surface
- built-in reduction remains the reliable default path
- adapter activation beyond that requires code-level contract wiring, not just settings
