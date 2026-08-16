# Token Optimizer

## Overview

Token Optimizer is a VS Code extension that reduces unnecessary GitHub Copilot context and model usage without changing repository business logic.

Core principle:

`deterministic tool/script -> local/cached processing -> lightweight model -> standard model -> advanced model`

Token Optimizer estimates context tokens handled by its own pipeline. These are not authoritative GitHub Copilot billing tokens.

## Key Capabilities

- Deterministic-first execution for repository search, file listing, line counting, git inspection, and similar local tasks.
- Bounded repository-context discovery instead of broad whole-repo reads.
- Targeted context reduction with file slices, range reads, and output reduction.
- Before/after estimated context token reporting.
- Model-tier recommendations instead of always escalating to the strongest model.
- MCP minimization to the smallest recommended set.
- Task/session boundary detection.
- Optional adapter surfaces for Snip, Headroom, RTK, Caveman, and Token Saver.
- Local analytics and Lessons Learned support.
- M365 recommendation for nontechnical writing and document-style tasks.

## Architecture

```mermaid
flowchart TD
    D[Developer] --> C[Copilot Agent]
    C --> T[#tokenOptimizer]
    T --> TC[Task Classifier]
    TC --> DF[Deterministic-First Decision]

    DF -->|Deterministic task| SR[Script Registry / Executor]
    SR --> R1[Result]
    R1 --> NLLM[No LLM]

    DF -->|AI-required task| RCD[Repository Context Discovery]
    RCD --> CB[Context Before Estimate]
    CB --> CO[Context Optimizer]
    CO --> OEP[Optional External Providers]
    OEP --> CA[Context After Estimate]
    CA --> MCP[MCP Selector]
    MCP --> MR[Model Router]
    MR --> COP[Copilot]
    COP --> AN[Analytics]
    AN --> LL[Lessons Learned]
```

```mermaid
flowchart LR
    subgraph L1[Layer 1]
      A[Copilot-native configuration and instructions]
    end
    subgraph L2[Layer 2]
      B[VS Code Token Optimizer extension]
    end
    A --> B
```

More module-level detail is in [docs/architecture.md](docs/architecture.md).

## Request Flow

For `#tokenOptimizer <task>`, the extension classifies the task, checks whether a deterministic path is sufficient, and only prepares reduced AI context when deterministic handling is not enough.

Deterministic example:

```text
#tokenOptimizer Find all files referencing ChatPromptTemplate
```

Conceptually:

- Deterministic: `YES`
- LLM required: `NO`
- Model tier: `NONE`
- Capability: `REPOSITORY_SEARCH`

AI-required example:

```text
#tokenOptimizer Explain how this project creates and executes a basic chain.
```

Conceptually, Token Optimizer will:

1. Discover likely relevant files.
2. Estimate raw context size.
3. Reduce context to targeted file slices or summaries.
4. Estimate final context size.
5. Recommend a model tier.
6. Return reduced context and metadata through the VS Code Language Model Tool API.

## Prerequisites

- VS Code: `^1.95.0` from `package.json`.
- Node.js: no minimum version is declared in `package.json`.
- npm: required to install dependencies and run scripts.
- GitHub Copilot access: required to use `#tokenOptimizer` in Copilot Chat.
- OS: no repository-specific OS restriction is declared.

## Setup on a New Laptop

Exact command sequence:

```bash
git clone <your-repo-url>
cd <cloned-repo-dir>
npm install
npm run build
npm run test
npx vsce package --no-dependencies
ls -lh ./token-optimizer-0.1.0.vsix
```

This repository does not currently define a lint script in `package.json`.

Detailed setup notes are in [docs/SETUP.md](docs/SETUP.md).

## Build

```bash
npm run build
```

A successful build emits compiled files under `dist/`, including `dist/src/extension.js` and compiled tests under `dist/tests/`.

## Tests

Full test command:

```bash
npm run test
```

This currently runs:

```bash
npm run build && node --test dist/tests/*.test.js
```

`npm run test:all` is also defined and currently matches the same full suite.

## Package VSIX

Package command:

```bash
npx vsce package --no-dependencies
```

The generated artifact is `./token-optimizer-0.1.0.vsix`.

Helpful inspection commands:

```bash
ls -lh ./token-optimizer-0.1.0.vsix
unzip -l ./token-optimizer-0.1.0.vsix | sed -n '1,80p'
```

## Install VSIX

CLI:

```bash
code --install-extension ./token-optimizer-0.1.0.vsix --force
```

UI:

1. Open Extensions.
2. Open the `...` menu.
3. Choose `Install from VSIX...`.

If `code` is missing on macOS:

1. Open the Command Palette.
2. Run `Shell Command: Install 'code' command in PATH`.

## First-Time Setup

Run:

1. `Token Optimizer: Setup`
2. `Token Optimizer: Validate Setup`

Expected statuses:

- `READY`: working as expected.
- `DISABLED`: intentionally off in configuration.
- `OPTIONAL_MISSING`: optional item is not configured or not present.
- `MISCONFIGURED`: configured incorrectly.
- `ERROR`: validation failed.

Optional missing tools do not make the core extension unusable.

## GitHub Copilot Integration

1. Sign into GitHub Copilot in VS Code.
2. Open Copilot Chat.
3. Switch to Agent mode.
4. Verify `#tokenOptimizer` appears as an available tool.
5. Invoke it, for example:

```text
#tokenOptimizer Explain how this repository initializes its chain.
```

The extension uses VS Code's official Language Model Tool mechanism. It does not transparently intercept every Copilot prompt.

## Token Metrics

The dashboard and tool output expose:

- `Context Before`: estimated input context before optimization.
- `Context After`: estimated input context after optimization.
- `Estimated Tokens Avoided`: `Context Before - Context After`.
- `Reduction %`: estimated reduction percentage.

## Team-Scale Projection

Phase 5 extends the existing benchmark report with a configurable team-scale projection model. It projects organizational impact from measured benchmark evidence plus explicit user-supplied assumptions.

Primary inputs:

- `developerCount`
- `tasksPerDeveloperPerDay`
- `workingDaysPerMonth`
- `adoptionRatePercent`
- `optimizerUsageRatePercent`

Optional assumptions:

- `averageInputPricePerMillionTokens`
- `averageOutputPricePerMillionTokens`
- `averageMinutesPerRetry`
- `averageMinutesPerExtraInteraction`

Projection labels are intentionally explicit:

- `MEASURED BENCHMARK METRIC`: observed benchmark evidence.
- `PROJECTED`: organizational impact extrapolated from measured benchmark rates.
- `ESTIMATED`: token or effort values based on estimates or explicit assumptions.
- `HYPOTHETICAL COST SCENARIO`: optional price-based scenario, not realized savings.
- `UNAVAILABLE`: not enough compatible source data or assumptions.

Important guardrails:

- Estimated context tokens are not GitHub Copilot billing tokens.
- LLM invocations avoided are not premium requests saved.
- Task-resolution elapsed-time reduction is not equivalent to productive developer hours saved.
- Hypothetical cost scenarios are not realized financial savings.

The projection includes:

- Monthly and annual estimated context-token reduction.
- Monthly and annual projected LLM-invocation avoidance.
- Projected model-routing distribution across `NONE`, `LIGHTWEIGHT`, `STANDARD`, and `ADVANCED`.
- Projected retries avoided, extra interactions avoided, and task-resolution elapsed-time delta.
- Optional assumption-based developer-effort estimates.
- Sensitivity analysis across adoption and optimizer-usage rates.
- Deterministic evidence confidence classification: `HIGH`, `MEDIUM`, `LOW`, or `INSUFFICIENT_DATA`.

Commands:

- `Token Optimizer: Show Scale Projection`
- `Token Optimizer: Export Scale Projection`

## Repeatable Benchmark Suite

Phase 6 adds a repeatable benchmark experiment runner on top of the existing benchmark and analytics system.

What it adds:

- Benchmark experiments with explicit test-case selection and repetition targets.
- Expected run slots for `PLAIN_COPILOT` and `TOKEN_OPTIMIZER`.
- Completion tracking for expected, recorded, missing, valid, partial, and invalid runs.
- Experimental-control classification: `CONTROLLED`, `PARTIALLY_CONTROLLED`, `UNCONTROLLED`.
- Cache-state tracking: `COLD`, `WARM`, `UNKNOWN`.
- Evidence coverage, benchmark evidence confidence, variance, and outlier reporting.
- Human-readable runbook and engineering evidence report generation.

Core commands:

- `Token Optimizer: Create Benchmark Experiment`
- `Token Optimizer: Show Benchmark Progress`
- `Token Optimizer: Export Benchmark Report`
- `Token Optimizer: Show SLT Dashboard`
- `Token Optimizer: Export SLT Report`

Recommended procedure:

1. Check out the exact repository commit to benchmark.
2. Record the model and MCP configuration you intend to use.
3. Create a benchmark experiment with the desired repetition count.
4. Run the Plain Copilot case in a fresh controlled chat where applicable.
5. Import or record the Plain Copilot evidence.
6. Run the equivalent `#tokenOptimizer` case.
7. Associate the optimizer run with the experiment, test case, and repetition.
8. Record benchmark quality and productivity evidence.
9. Repeat for all configured test cases and repetitions.
10. Validate progress and review completion, controls, and evidence coverage.
11. Export `benchmark-results.json`, `benchmark-summary.json`, `BENCHMARK.md`, and `RUNBOOK.md`.
12. Export `SLT-REPORT.md`, `slt-summary.json`, and `slt-dashboard.html` for leadership review.

## SLT Dashboard And Executive Report

Phase 7 adds a presentation layer on top of the existing benchmark evidence. It does not change optimization behavior or benchmark methodology.

The SLT view is organized around seven outcome questions:

- context efficiency
- AI avoidance
- model efficiency
- quality preservation
- developer efficiency
- scale
- evidence strength

Headline KPIs are derived from existing Phase 1-6 metrics and retain explicit evidence labels such as `ESTIMATED`, `DERIVED`, `MANUAL`, `PROJECTED`, or `UNAVAILABLE`.

Commands:

- `Token Optimizer: Show SLT Dashboard`
- `Token Optimizer: Export SLT Report`

Exported artifacts:

- `SLT-REPORT.md`: executive markdown report
- `slt-summary.json`: compact structured summary payload
- `slt-dashboard.html`: self-contained local dashboard export

Guardrails remain explicit:

- Estimated context tokens are not GitHub Copilot billing tokens.
- Actual Copilot billing savings remain `UNAVAILABLE` unless compatible evidence exists.
- Team-scale values are projections based on user-supplied assumptions plus measured benchmark rates.
- Task-time deltas are not equivalent to productive engineering hours saved.

Important distinctions:

- `AUTHORITATIVE`: directly observed trustworthy runtime evidence.
- `ESTIMATED`: optimizer or scenario estimate, not authoritative billing.
- `DERIVED`: deterministic calculation from recorded evidence.
- `PROJECTED`: scaled scenario output from measured benchmark evidence.
- `MANUAL`: explicitly entered by a human reviewer.
- `IMPORTED`: externally supplied benchmark record.
- `UNAVAILABLE`: not observed or not safely inferable.
- Metric quality: currently `ESTIMATED` for the pipeline's context-token calculations.

Example POC result from the project brief, not a guaranteed saving:

- Before: `63,800` estimated tokens
- After: `4,099` estimated tokens
- Avoided: `59,701` estimated tokens
- Reduction: `93.6%`

These are estimated context tokens handled by Token Optimizer, not authoritative GitHub Copilot billing or usage tokens.

Token Optimizer also records local metadata-only run metrics for reporting and later benchmark aggregation. Those metrics distinguish:

- Authoritative optimizer decisions such as `llmRequired`, execution path, model tier, and platform recommendation.
- Estimated context metrics such as `Context Before`, `Context After`, and `Estimated Tokens Avoided`.
- Derived metrics such as reduction percentages and avoidance rates.

The extension does not claim access to actual GitHub Copilot billing tokens, premium requests, or dollar savings.

### Baseline Comparison

Phase 2 adds a controlled benchmark layer for comparing:

- `PLAIN_COPILOT`: baseline runs imported from JSON because plain Copilot usage is not automatically intercepted here.
- `TOKEN_OPTIMIZER`: benchmark runs that reference existing Phase 1 optimizer telemetry by `runId`.

Pairing is based on benchmark metadata such as `testCaseId`, `promptHash`, `repetitionNumber`, and `repositoryCommitHash` when available.

Pair status is:

- `VALID` when comparable benchmark conditions match.
- `PARTIAL` when no mismatch is known but an important condition such as model metadata is missing.
- `INVALID` when important conditions such as prompt hash, commit, or model explicitly differ.

Important limitation:

- `Estimated Context Reduction` is an optimizer-side estimate derived from Token Optimizer context metrics.
- `Actual Copilot Token Reduction` is not claimed unless imported baseline data includes actual token measurements.
- Missing plain Copilot token data remains `UNAVAILABLE`; optimizer estimates are never substituted for it.

### Quality Measurement

Phase 3 adds deterministic/manual quality measurement on top of the existing benchmark model.

Quality score:

- `0.0` to `5.0`
- `5.0` = fully correct and complete
- `4.x` = correct with minor omissions
- `3.x` = partially correct but usable
- `0-2.x` = materially incomplete or incorrect

Task success states:

- `SUCCESS`
- `PARTIAL`
- `FAILURE`
- `UNAVAILABLE`

Quality evidence can be:

- `MANUAL`
- `IMPORTED`
- `DERIVED`
- `ESTIMATED`
- `AUTHORITATIVE`
- `UNAVAILABLE`

Token Optimizer does not currently use an LLM to grade its own output. Quality scoring in this phase is deterministic and/or manual, which avoids circular self-evaluation.

Quality dimensions are task-specific and reusable. Examples include:

- Common: `correctness`, `completeness`, `relevance`, `unnecessaryInformation`
- Debugging: `rootCauseCorrect`, `failingComponentIdentified`, `fixCorrect`, `requiredFilesIdentified`
- Code Search: `expectedReferencesFound`, `falsePositiveCount`, `missedReferenceCount`
- Documentation: `responsibilitiesCovered`, `interfacesCovered`, `dependenciesCovered`, `errorHandlingCovered`
- Architecture: `majorComponentsIdentified`, `relationshipsCorrect`, `entryPointsIdentified`, `importantDependenciesIdentified`
- Refactoring: `behaviorPreserved`, `duplicatedLogicIdentified`, `proposedChangeValid`, `testsConsidered`
- Test/Terminal analysis: `failingTestsIdentified`, `failureReasonCorrect`, `relevantStackTraceUsed`

Ground truth remains metadata-only and optional. Benchmark definitions may include identifiers such as:

- required files
- required symbols
- expected root-cause IDs
- expected deterministic capability/path

Ground truth is used for:

- `retrievalPrecision`
- `retrievalRecall`
- proxy-based `contextEfficiency`

If the evidence is incomplete, these metrics remain `UNAVAILABLE` rather than being fabricated.

Quality preservation guardrails are configurable and default to:

- maximum average quality drop: `0.2`
- maximum task-success drop: `5` percentage points
- minimum retrieval recall: `85%`
- minimum quality coverage: `50%`

Guardrail output is:

- `QUALITY_PRESERVED`
- `QUALITY_DEGRADED`
- `INSUFFICIENT_DATA`

### Productivity Metrics

Phase 4 extends the same benchmark and quality evidence model with developer-productivity metrics that remain deterministic, explainable, and privacy-safe.

Recorded or derived metrics include:

- `firstAttemptSuccess`
- `interactionCount`
- `extraInteractionCount` relative to the benchmark case's expected interaction count
- `retryCount` and retry-rate deltas
- `timeToFirstResultMs`
- `timeToSuccessfulResultMs`
- `deterministicCompletion`
- `repositoryExplorationCount`
- `fileSelectionRate`
- `inspectionEfficiency`
- `filesAvoided`

Productivity comparison never overrides quality guardrails:

- If quality is degraded, productivity status is treated as degraded.
- If productivity evidence is incomplete, the status remains `INSUFFICIENT_DATA`.
- Reduced interactions or retries do not claim developer hours saved. Any future time or cost projection must be presented as an explicit estimate, not as observed fact.

## Commands

Current contributed commands from `package.json`:

- `Token Optimizer: Analyze Current Task`
- `Token Optimizer: Show Decision`
- `Token Optimizer: Show Context Analysis`
- `Token Optimizer: Show Script Registry`
- `Token Optimizer: Analyze Instructions`
- `Token Optimizer: Show Lessons Learned`
- `Token Optimizer: Reset Task Context`
- `Token Optimizer: Show Optimization Status`
- `Token Optimizer: Show Metrics Summary`
- `Token Optimizer: Export Metrics`
- `Token Optimizer: Import Benchmark Runs`
- `Token Optimizer: Show Baseline Comparison`
- `Token Optimizer: Record Benchmark Quality`
- `Token Optimizer: Show Quality Summary`
- `Token Optimizer: Show Productivity Summary`
- `Token Optimizer: Export Benchmark`
- `Token Optimizer: Show SLT Dashboard`
- `Token Optimizer: Export SLT Report`
- `Token Optimizer: Setup`
- `Token Optimizer: Validate Setup`

## Optional External Tools

External tools are optional adapters. Token Optimizer works with zero external providers.

| Provider | Capability | Required? | Fallback |
| --- | --- | --- | --- |
| Snip | Targeted context extraction | No | Built-in context optimizer |
| Headroom | Context compression | No | Built-in context optimizer |
| RTK | Command/log/diff/test-output reduction | No | Built-in terminal output reducer |
| Caveman | Command/log/source-read reduction | No | Built-in terminal output reducer |
| Token Saver | Command/diff/test-output reduction | No | Built-in terminal output reducer |

### How Optional Providers Work

```mermaid
flowchart LR
    I[Install approved optional tool]
    I --> C[Configure executable command]
    C --> E[Enable provider]
    E --> S[Token Optimizer: Setup]
    S --> V[Token Optimizer: Validate Setup]
    V --> R[Provider READY]
    R --> U[Optimizer selects it only when capability is needed]
```

Capability-based selection is:

`task -> required capability -> configured providers -> compatible enabled provider -> safe built-in fallback`

Important: the current repository includes adapter/config surfaces, but the default pipeline does not bundle verified vendor CLI contracts for these providers. If you only enable a provider and set a command, the built-in path still remains the authoritative fallback.

When a compatible provider contract exists, resolution priority is:

1. Explicit `tokenOptimizer.integrations.<provider>.command`
2. Executable name discovered through `PATH`
3. Safe optional fallback status such as `OPTIONAL_MISSING` or `DISABLED`

Provider-specific notes and examples are in [docs/OPTIONAL_TOOLS.md](docs/OPTIONAL_TOOLS.md).

## Configuration

The extension reads `tokenOptimizer.*` settings from VS Code configuration, then applies optional repository overrides from `.token-optimizer/policy.json`.

Precedence:

1. VS Code `tokenOptimizer` settings are loaded.
2. If present, `.token-optimizer/policy.json` is applied on top.

Current repository policy path:

```text
.token-optimizer/policy.json
```

Current repository policy schema requires:

- `version: 1`
- optional `description`
- optional `config`

Safe VS Code settings example:

```json
{
  "tokenOptimizer.analytics": {
    "enabled": true,
    "collectLocalMetrics": true,
    "retainDays": 14,
    "localStorageEnabled": true,
    "maximumEvents": 500,
    "sourceContentStorage": false
  },
  "tokenOptimizer.integrations": {
    "snip": {
      "enabled": false,
      "timeoutMs": 1000,
      "maxOutputSize": 8192
    },
    "headroom": {
      "enabled": false,
      "timeoutMs": 1000,
      "maxOutputSize": 8192
    },
    "rtk": {
      "enabled": false,
      "timeoutMs": 1000,
      "maxOutputSize": 8192
    },
    "caveman": {
      "enabled": false,
      "timeoutMs": 1000,
      "maxOutputSize": 8192
    },
    "tokenSaver": {
      "enabled": false,
      "timeoutMs": 1000,
      "maxOutputSize": 8192
    }
  }
}
```

Safe repository policy example:

```json
{
  "version": 1,
  "description": "Shareable repository defaults for deterministic-first token optimization.",
  "config": {
    "optimizer": {
      "mode": "recommendation",
      "enforceSupportedCapabilitiesOnly": true
    },
    "mcpOptimization": {
      "maximumRecommendedMCPs": 2
    },
    "analytics": {
      "sourceContentStorage": false
    }
  }
}
```

## Security

- Workspace-bound file access is enforced for deterministic file/script operations.
- Path normalization and validation are used before workspace file access.
- Sensitive directories such as `.git`, `node_modules`, and `dist` are excluded from built-in directory traversal.
- `.env` handling is tested and sensitive values are filtered from deterministic outputs.
- Deterministic execution uses a registered script registry rather than arbitrary shell execution.
- External commands use `execFile` with `shell: false`.
- Output is bounded with max-output limits.
- External commands use timeouts.
- Analytics are metadata-only by default.
- Optional tools are not bundled into the VSIX.

## Privacy

When analytics are enabled, stored events include metadata such as task type, complexity, execution path, model tier, provider names, MCP recommendations, duration, success, and estimated before/after metrics.

By default, the project does not persist source contents, prompt text, terminal output, or terminal stderr in analytics storage.

## Troubleshooting

`code: command not found`

- Install the VS Code shell command from the Command Palette with `Shell Command: Install 'code' command in PATH`.

VSIX incompatible with VS Code

- Check your VS Code version against `engines.vscode: ^1.95.0`.

Token Optimizer not visible in Copilot

- Confirm the extension is installed.
- Confirm VS Code restarted fully.
- Confirm GitHub Copilot sign-in is active.
- Confirm Agent mode is selected.
- Confirm `#tokenOptimizer` is available.
- Check Running Extensions if activation is unclear.

Optional provider disabled

- Run `Token Optimizer: Setup` and `Token Optimizer: Validate Setup`.
- Check `tokenOptimizer.integrations.<provider>.enabled`.

External tool not detected

- Check the provider `command` array.
- The executable must be a single token.
- If you provide an explicit path, that path must exist.
- Validation can still report optional/not configured if no verified CLI contract is wired into the extension.

Context Before equals prompt size

- That usually means repository discovery did not add meaningful file context.
- Confirm a workspace is open.
- Confirm the task text is repository-specific enough to trigger file discovery.
- Try `Token Optimizer: Analyze Current Task` with an active file or selection.

Webview / Copilot UI issue

- Reload the VS Code window.
- Restart VS Code fully.
- Check `Help -> Toggle Developer Tools` for extension activation errors.

## Development

Current layout:

- `src/classifier`: task classification.
- `src/decision`: deterministic-first decisions.
- `src/scripts`: built-in script registry and secure execution.
- `src/context`: context estimation and reduction.
- `src/models`: model routing.
- `src/mcp`: MCP requirement detection and recommendation.
- `src/sessions`: task/session boundary handling.
- `src/instructions`: instruction analysis and cleanup.
- `src/terminal`: terminal output reduction and command-output providers.
- `src/integrations`: context-provider adapters and platform routing.
- `src/analytics`: local metadata analytics.
- `src/lessons`: lessons learned recommendations.
- `src/dashboard`: text dashboard rendering.
- `src/config`: VS Code and repository policy configuration.
- `tests`: Node test suite compiled to `dist/tests`.

## Release Process

1. `npm install`
2. `npm run build`
3. `npm run test`
4. Skip lint unless a lint script is added; none is configured now.
5. `npx vsce package --no-dependencies`
6. Inspect the VSIX size and contents.
7. Install locally with `code --install-extension ./token-optimizer-0.1.0.vsix --force`
8. Smoke test `#tokenOptimizer` in Copilot Chat.
9. Pilot internally.
10. Tag and release through your normal process.

The repository does not publish automatically.

## Team Distribution

Internal distribution options:

- Share the VSIX directly.
- Publish it to an internal artifact repository.
- Use private or enterprise extension distribution if your organization supports it.

## Limitations

- Metrics are estimated context tokens, not billing tokens.
- External tools are optional.
- The extension does not transparently intercept every Copilot request.
- `#tokenOptimizer` is the explicit invocation path with the clearest behavior.
- Automatic tool selection depends on Copilot Agent behavior and public VS Code APIs.
