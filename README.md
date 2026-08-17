# Token Optimizer

Token Optimizer is a VS Code extension that provides a context-engineering layer for GitHub Copilot through an explicit Language Model Tool integration. In Copilot Chat, invoke it with:

```text
#tokenOptimizer
```

The core objective is to provide the smallest useful context that preserves task success. Token Optimizer does this with bounded repository discovery, deterministic execution where AI is unnecessary, task-aware context selection, model-tier recommendation, MCP recommendation, terminal/output reduction where applicable, and metadata-only metrics for benchmark evidence.

Important: Token Optimizer does not transparently intercept every GitHub Copilot request. It operates through the contributed `#tokenOptimizer` tool path and the extension commands documented below.

## Architecture

```mermaid
flowchart TD
    A[Developer] --> B[GitHub Copilot Agent]
    B --> C[#tokenOptimizer]
    C --> D[VS Code Language Model Tool]
    D --> E[Active Workspace Resolution]
    E --> F[Task Classification]
    F --> G[Deterministic-First Decision]
    G --> H[Repository Context Discovery]
    H --> I[Raw Context / Context Before]
    I --> J[Built-in Context Optimization]
    J --> K[Optimized Context / Context After]
    K --> L[Model + MCP Routing]
    L --> M[Shared Runtime State]
    M --> N[Metadata-only Analytics]
    N --> O[Copilot]
```

```mermaid
flowchart TD
    A[Task] --> B{Can deterministic capability solve it?}
    B -->|YES| C[Deterministic execution]
    C --> D[LLM invocation avoided]
    B -->|NO| E[Repository/context optimization]
    E --> F[Copilot receives optimized context and metadata]
```

The implementation centers on `DeterministicOptimizationPipeline` in `src/pipeline`, with classifiers in `src/classifier`, deterministic decisions and script execution in `src/decision` and `src/scripts`, context selection in `src/context`, model routing in `src/models`, MCP selection in `src/mcp`, analytics and benchmarks in `src/analytics` and `src/benchmark`, and runtime view state in `src/runtimeState`.

The extension activates on `onStartupFinished` and `onLanguageModelTool:token_optimizer`. The contributed Language Model Tool is named `token_optimizer`, has `toolReferenceName: "tokenOptimizer"`, and can be referenced from Copilot Chat prompts as `#tokenOptimizer`.

## What Gets Optimized

- Repository context reduction: bounded discovery and file/range selection instead of broad whole-repo reads.
- Deterministic execution: repository search, file search/listing, line counts, JSON/YAML checks, git status/diff, log filtering, SQL formatting, known test execution, and symbol reference lookup when supported.
- Task-aware context selection: task classification influences required context, likely files, tools, MCPs, and model tier.
- Model routing: recommendations use `NONE`, `LIGHTWEIGHT`, `AUTO`, `STANDARD`, and `ADVANCED`.
- MCP recommendation: the selector recommends the smallest detected set, currently including built-in Jira and Snowflake definitions.
- Terminal output reduction: large stdout/stderr can be reduced through optional providers or the built-in reducer.
- Metrics: local metadata records describe estimated context reduction, LLM avoidance, routing, latency, quality, productivity, and benchmark evidence.

## Context Metrics

All before/after token values are ESTIMATED CONTEXT TOKENS.

| Metric | Meaning |
| --- | --- |
| `Context Before` | Estimated size of the relevant raw candidate context identified before Token Optimizer reduction. |
| `Context After` | Estimated size of the optimized context retained after context-selection/reduction logic. |
| `Estimated Tokens Avoided` | `Context Before - Context After`. |
| `Estimated Reduction %` | `(Context Before - Context After) / Context Before x 100`. |

These values are not authoritative GitHub Copilot input tokens, GitHub Copilot billing tokens, GitHub Copilot premium requests, guaranteed dollar savings, or proof of realized cost reduction. The built-in token estimator is deterministic and currently uses a character-based estimate (`chars_div_4`).

## Example Smoke-Test Result

SINGLE OBSERVED SMOKE-TEST RESULT:

| Field | Value |
| --- | --- |
| Task Type | `ARCHITECTURE` |
| Complexity | `ADVANCED` |
| Execution Path | `ADVANCED_MODEL` |
| Model Tier | `ADVANCED` |
| Context Before | 1,305,275 estimated tokens |
| Context After | 49,292 estimated tokens |
| Estimated Tokens Avoided | 1,255,983 |
| Estimated Reduction | 96.2% |
| Optimizer Overhead | 392 ms for that individual architecture run |
| Provider | Built-in only |

This is a single observed smoke-test result, not an average, benchmark result, guaranteed reduction, expected result for all repositories, or actual Copilot billing savings. Repeatable benchmark evidence is required before making aggregate performance claims.

## Deterministic Execution Example

A repository-search smoke test was handled deterministically:

```text
#tokenOptimizer Find all files referencing ChatPromptTemplate.
```

Observed aggregate after two smoke-test runs:

| Metric | Value |
| --- | --- |
| Total Tasks | 2 |
| Deterministic | 1 |
| AI Required | 1 |
| LLM Invocations Avoided | 1 |
| Avoidance Rate | 50% |
| Model Routing | `NONE`: 50%, `ADVANCED`: 50% |
| Context-metric Coverage | 50% |

Context coverage is 50% because the deterministic run did not require AI context generation, so `Context Before` and `Context After` were intentionally unavailable for that run. The 50% avoidance rate is only this two-run smoke-test result, not an expected production rate.

## Using It With Copilot

1. Install the VSIX.
2. Restart VS Code.
3. Open the target application repository.
4. Sign into GitHub Copilot.
5. Open Copilot Chat.
6. Use Agent mode where required.
7. Type `#`.
8. Select `#tokenOptimizer`.
9. Provide the task.

Example:

```text
#tokenOptimizer Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only files necessary to answer the question.
```

After a run, inspect the latest result with `Token Optimizer: Show Optimization Status`, `Token Optimizer: Show Metrics Summary`, `Token Optimizer: Show Decision`, or `Token Optimizer: Show Context Analysis`.

## Workspace Behavior

Token Optimizer dynamically resolves the active VS Code workspace. It does not require hardcoded local paths. Repository-aware tasks such as `ARCHITECTURE` use bounded repository discovery against the active target workspace. If no valid workspace is open, repository-context metrics may be unavailable and tool invocation returns an open-workspace error.

Both `Token Optimizer: Analyze Current Task` and `#tokenOptimizer` update the same shared runtime state. That lets status commands inspect the latest successful optimizer run regardless of whether it came from a command or the Copilot tool.

## Task Types

The classifier currently emits:

`DOCUMENTATION`, `FORMATTING`, `REFACTORING`, `SIMPLE_CODE_GENERATION`, `CODE_SEARCH`, `FILE_OPERATION`, `DEBUGGING`, `ARCHITECTURE`, `DATA_ANALYSIS`, `TERMINAL`, `MCP_OPERATION`, `RESEARCH`, `TESTING`, `MOBILE_DEVELOPMENT`, `BUSINESS_WRITING`, and `UNKNOWN`.

Classification influences deterministic eligibility, repository context requirement, context optimization, model-tier recommendation, platform recommendation, and MCP recommendation.

## Model Routing

Model tier values are `NONE`, `LIGHTWEIGHT`, `AUTO`, `STANDARD`, and `ADVANCED`. These are optimizer recommendations/routing decisions, not a guarantee of Copilot billing behavior. Deterministic runs use `NONE`; architecture and mobile-development tasks commonly route to `ADVANCED`; documentation, formatting, business writing, simple generation, refactoring, and testing often route to `LIGHTWEIGHT`; debugging commonly routes to `STANDARD` or `ADVANCED` depending on signals.

## Command Reference

Generated from `package.json` contributed commands:

| Command | Purpose |
| --- | --- |
| `Token Optimizer: Analyze Current Task` | Analyze selected text or prompted task and update shared runtime state. |
| `Token Optimizer: Show Decision` | Show the latest task type, deterministic decision, execution path, model tier, provider, and MCP count. |
| `Token Optimizer: Show Context Analysis` | Show latest context before/after estimates, file counts, provider, MCP, and latency. |
| `Token Optimizer: Show Script Registry` | List registered deterministic scripts/capabilities. |
| `Token Optimizer: Analyze Instructions` | Analyze workspace instruction files and recommendations. |
| `Token Optimizer: Show Lessons Learned` | Show local lessons-learned recommendations when available. |
| `Token Optimizer: Reset Task Context` | Reset pipeline task context and shared runtime state. |
| `Token Optimizer: Show Optimization Status` | Show the latest optimization dashboard text or ready state. |
| `Token Optimizer: Show Metrics Summary` | Read local analytics and render aggregate metrics. |
| `Token Optimizer: Export Metrics` | Export local metrics JSON to extension global storage. |
| `Token Optimizer: Import Benchmark Runs` | Import benchmark run evidence from JSON. |
| `Token Optimizer: Show Baseline Comparison` | Render benchmark summary comparing plain and optimizer runs. |
| `Token Optimizer: Record Benchmark Quality` | Import benchmark quality/productivity evidence from JSON. |
| `Token Optimizer: Show Quality Summary` | Render benchmark quality summary. |
| `Token Optimizer: Show Productivity Summary` | Render benchmark productivity summary. |
| `Token Optimizer: Create Benchmark Experiment` | Create a benchmark experiment with target repetitions. |
| `Token Optimizer: Show Benchmark Progress` | Show completion, missing runs, and benchmark summary for an experiment. |
| `Token Optimizer: Show Scale Projection` | Prompt for projection assumptions and render team-scale projection. |
| `Token Optimizer: Export Benchmark` | Export benchmark evidence JSON. |
| `Token Optimizer: Export Scale Projection` | Export benchmark evidence with scale projection JSON. |
| `Token Optimizer: Export Benchmark Report` | Export benchmark results, summary, runbook, and markdown report. |
| `Token Optimizer: Show SLT Dashboard` | Render leadership dashboard for a benchmark experiment and projection. |
| `Token Optimizer: Export SLT Report` | Export `SLT-REPORT.md`, `slt-summary.json`, and `slt-dashboard.html`. |
| `Token Optimizer: Setup` | Inspect workspace setup and optional components. |
| `Token Optimizer: Validate Setup` | Validate workspace access, policy, analytics storage, and setup health. |

## Setup From A New Laptop

Prerequisites:

- Git.
- Node.js compatible with the dependency tree. Several locked dev dependencies require Node.js 22 or newer.
- npm.
- Visual Studio Code `^1.95.0`.
- GitHub Copilot access and VS Code/Copilot authentication for `#tokenOptimizer`.

Clone, install, build, and test:

```bash
git clone https://github.com/your-org/token_optimization.git
cd token_optimization
npm install
npm run build
npm test
```

Package the VSIX:

```bash
npx vsce package --no-dependencies
```

Install with the VS Code CLI:

```bash
code --install-extension ./token-optimizer-<version>.vsix --force
```

If `code` is unavailable on macOS, open VS Code, run `Shell Command: Install 'code' command in PATH` from the Command Palette, then retry the install command.

GUI install path:

```text
Extensions -> ... -> Install from VSIX...
```

First run:

1. Open a workspace in VS Code.
2. Run `Token Optimizer: Setup`.
3. Run `Token Optimizer: Validate Setup`.
4. Open Copilot Chat in Agent mode.
5. Verify `#tokenOptimizer` is available.

## Development Workflow

Useful npm scripts from `package.json`:

| Script | Command |
| --- | --- |
| `build` | `tsc -p tsconfig.json` |
| `clean` | `rm -rf dist` |
| `test` | `npm run build && node --test dist/tests/*.test.js` |
| `test:all` | `npm run build && node --test dist/tests/*.test.js` |
| `benchmark:validate` | `npm run build && node --test dist/tests/benchmark.test.js` |
| `benchmark:quality` | `npm run build && node --test dist/tests/benchmarkQuality.test.js` |
| `benchmark:productivity` | `npm run build && node --test dist/tests/benchmarkProductivity.test.js` |
| `benchmark:scale` | `npm run build && node --test dist/tests/benchmarkScaleProjection.test.js` |
| `benchmark:report` | `npm run build && node --test dist/tests/benchmarkExperiment.test.js` |
| `benchmark:slt-report` | `npm run build && node --test dist/tests/sltDashboard.test.js` |
| `package:vsix` | `vsce package --no-dependencies` |

Do not commit generated or local-only artifacts such as `node_modules/`, `dist/`, `*.vsix`, `.env`, `.env.*`, `*.log`, `tmp/`, `temp/`, `.cache/`, or coverage output.

Current validation snapshot at this README update: 281 passed / 0 failed. This is a point-in-time snapshot, not a permanent guarantee.

## Metrics Architecture

Analytics is metadata-only. Run-level metrics include task type, complexity, deterministic candidate, LLM required, execution path, model tier, platform recommendation, context before/after, estimated tokens avoided, estimated reduction, candidate/inspected/selected/skipped file counts, provider used, MCP availability/recommendation/selection counts, optimizer latency, workspace identity hash, and quality labels.

Aggregates include total runs, deterministic runs, AI-required runs, runs with context metrics, total estimated context before/after, total estimated tokens avoided, average and median estimated reduction, LLM invocation avoidance count/rate, model routing distribution, execution path distribution, MCP reduction, optimizer latency average/median/P95, and metric coverage.

Metric quality labels used by the implementation include `AUTHORITATIVE`, `MEASURED`, `ESTIMATED`, `DERIVED`, `MANUAL`, `IMPORTED`, `PROJECTED`, and `UNAVAILABLE`, depending on whether a value came from runtime state, imported/manual benchmark evidence, deterministic derivation, projection math, or missing evidence.

Analytics defaults:

- `analytics.enabled`: `true`
- `analytics.collectLocalMetrics`: `true`
- `analytics.localStorageEnabled`: `true`
- `analytics.sourceContentStorage`: `false`
- `analytics.retainDays`: `14`
- `analytics.maximumEvents`: `500`

Explicit user, workspace, or team policy can disable analytics or local persistence. Analytics must not persist source code, prompt contents, terminal contents, credentials, secrets, environment variables, or personal filesystem paths. Tests verify source text, prompt text, and terminal contents are not stored, and workspace identity is hashed.

Configuration is loaded from VS Code `tokenOptimizer.*` settings, then repository policy from `.token-optimizer/policy.json` is applied when present. The current repository policy sets recommendation mode, enforces supported capabilities, caps recommended MCPs at 2, and keeps source-content analytics storage disabled.

## Benchmarking

The benchmark system compares:

| Configuration | Meaning |
| --- | --- |
| `PLAIN_COPILOT` | GitHub Copilot without Token Optimizer evidence for the paired case. |
| `TOKEN_OPTIMIZER` | GitHub Copilot using the `#tokenOptimizer` path. |

Controlled variables should include the same repository, same commit, same prompt, same Copilot model, same VS Code version, same Copilot version, same MCP configuration, and same starting state. Only Token Optimizer OFF/ON should differ.

Benchmark concepts implemented in source include benchmark experiments, 10 benchmark test cases (`TC01` through `TC10`), repetitions, run slots, run pairing, valid pairs, partial pairs, invalid pairs, evidence coverage, validation notes, variance/outlier reporting, confidence classification, hypothesis status, benchmark runbook generation, benchmark exports, and quality guardrails.

Plain Copilot baseline evidence may need to be recorded manually or imported, depending on available APIs. Missing evidence stays `UNAVAILABLE`, `N/A`, or `INSUFFICIENT_DATA`.

Recommended evaluation workflow:

| Stage | Runs |
| --- | --- |
| Smoke test | Architecture: Plain x 2, Optimizer x 2; Debugging: Plain x 2, Optimizer x 2; Deterministic search: Plain x 2, Optimizer x 2; 12 runs total. |
| Full benchmark | 10 test cases x 2 configurations x 5 repetitions = 100 target runs. |

This is a recommended methodology, not a hard requirement unless enforced by the benchmark experiment settings.

## Quality And Productivity

Context reduction alone is not sufficient. A useful optimized result must preserve task quality and success.

Quality evidence supports task success (`SUCCESS`, `PARTIAL`, `FAILURE`, `UNAVAILABLE`), quality dimension outcomes (`PASS`, `PARTIAL`, `FAIL`, `UNAVAILABLE`), quality score, quality delta, task-success delta, retrieval precision/recall, required-file identification, root-cause correctness, fix correctness, and quality preservation status (`QUALITY_PRESERVED`, `QUALITY_DEGRADED`, `INSUFFICIENT_DATA`).

Implemented quality dimensions include correctness, completeness, relevance, unnecessary information, root-cause correctness, failing component identification, fix correctness, required files identified, expected references found, false positives, missed references, responsibilities/interfaces/dependencies/error handling covered, architecture components and relationships, behavior preservation, proposed change validity, tests considered, failing tests, failure reason, relevant stack trace, and LLM invocation avoidance.

Productivity evidence includes first-attempt success, interaction count, retry count, retries avoided, time to successful result, deterministic completion, repository exploration, files avoided, inspection efficiency, and productivity comparison status (`PRODUCTIVITY_IMPROVED`, `PRODUCTIVITY_NEUTRAL`, `PRODUCTIVITY_DEGRADED`, `INSUFFICIENT_DATA`).

Developer-hours savings must not be claimed unless benchmark evidence and explicit assumptions support that projection.

## Scale Projections

Scale projection scenarios are `SMALL_TEAM`, `MEDIUM_TEAM`, `LARGE_TEAM`, `ENTERPRISE`, and `CUSTOM`. If no scenario is supplied, the code infers by developer count: 50, 100, 500, and 1000 map to the named scenarios; other values use `CUSTOM`.

Scale projections combine measured benchmark rates with explicit adoption/usage assumptions:

- `developerCount`
- `tasksPerDeveloperPerDay`
- `workingDaysPerMonth`
- `adoptionRatePercent`
- `optimizerUsageRatePercent`
- optional `averageInputPricePerMillionTokens`
- optional `averageOutputPricePerMillionTokens`
- optional `averageMinutesPerRetry`
- optional `averageMinutesPerExtraInteraction`

They project task volume, estimated context reduction, LLM invocation avoidance, model routing, productivity, sensitivity scenarios, team-size comparisons, and hypothetical cost scenarios. Treat measured benchmark evidence, projected organizational impact, and hypothetical cost scenarios as separate categories. Actual GitHub Copilot billing savings remain `UNAVAILABLE` unless authoritative usage data is separately available.

## SLT Dashboard And Reporting

Leadership-facing commands:

- `Token Optimizer: Show SLT Dashboard`
- `Token Optimizer: Export SLT Report`

The SLT dashboard/report summarizes context efficiency, LLM avoidance, model routing, quality preservation, productivity, optional Office Routing redirects, optimizer overhead, scale projections, cost-scenario disclaimers, evidence coverage, variance/outliers, and confidence. Exported artifacts are `SLT-REPORT.md`, `slt-summary.json`, and `slt-dashboard.html`.

Missing evidence must remain `UNAVAILABLE`, `N/A`, or `INSUFFICIENT_DATA`; it should not be converted to zero.

## Performance

Optimizer latency is tracked at run and aggregate levels. The current smoke-test example recorded architecture optimizer overhead of 392 ms. After the second deterministic run, the two-run aggregate showed average latency of 845 ms and P95 latency of 1297 ms.

Those numbers came from only two smoke-test runs and are not statistically meaningful production performance claims.

## Optional Providers

The built-in optimizer is the default product path and works without external providers. Optional providers are not bundled in the VSIX and are not required.

| Provider | Supported surface | Configuration key | Discovery / enablement | Expected executable | Fallback |
| --- | --- | --- | --- | --- | --- |
| Snip | Targeted context extraction adapter | `tokenOptimizer.integrations.snip` | Enable with `enabled: true`; explicit `command` is checked before PATH/probe behavior. | First element of `command`, or provider executable if discoverable through PATH. | Built-in context optimizer. |
| Headroom | Context compression adapter | `tokenOptimizer.integrations.headroom` | Enable with `enabled: true`; explicit `command` is checked before PATH/probe behavior. | First element of `command`, or provider executable if discoverable through PATH. | Built-in context optimizer. |
| RTK | Command/log/diff/structured/test-output reduction adapter | `tokenOptimizer.integrations.rtk` | Enable with `enabled: true`; terminal provider priority may select it. | First element of `command`, or `rtk` on PATH. | Built-in terminal output reducer. |
| Caveman | Command/log/source-read output reduction adapter | `tokenOptimizer.integrations.caveman` | Enable with `enabled: true`; terminal provider priority may select it. | First element of `command`, or `caveman` on PATH. | Built-in terminal output reducer. |
| Token Saver | Command/diff/test-output reduction adapter | `tokenOptimizer.integrations.tokenSaver` | Enable with `enabled: true`; terminal provider priority may select it. | First element of `command`, or `token-saver` on PATH. | Built-in terminal output reducer. |

The current default pipeline creates these adapters, but it does not bundle verified vendor CLI contracts. Install each provider separately according to that provider's official documentation.

## Optional Office Routing

Office Routing is OFF by default. When enabled, Token Optimizer deterministically detects Excel, Word, and PowerPoint artifact tasks and redirects matching enabled categories away from Token Optimizer's GitHub Copilot LLM path. The result is:

- Platform Recommendation: `M365_COPILOT`
- Model Tier: `NONE`
- LLM Required: `NO`
- Execution Path: `OFFICE_REDIRECT`

This enforcement applies only inside the Token Optimizer workflow. It does not globally disable GitHub Copilot, and it does not prevent a developer from bypassing `#tokenOptimizer` and using plain Copilot Chat directly. M365 Copilot is a platform recommendation; Token Optimizer does not automatically invoke M365.

Developer settings from `package.json`:

| Setting | Default | Meaning |
| --- | --- | --- |
| `tokenOptimizer.officeRouting.enabled` | `false` | Enables Office Routing inside Token Optimizer. |
| `tokenOptimizer.officeRouting.excel` | `true` | Applies routing to Excel, `.xls`, `.xlsx`, `openpyxl`, `xlsxwriter`, and clear Excel export tasks. |
| `tokenOptimizer.officeRouting.word` | `true` | Applies routing to Word, `.doc`, `.docx`, and `python-docx` tasks. |
| `tokenOptimizer.officeRouting.powerPoint` | `true` | Applies routing to PowerPoint, `.ppt`, `.pptx`, deck, and `python-pptx` tasks. |

In VS Code, open Settings and search for `Token Optimizer` or `Office Routing`.

Policy example:

```json
{
  "version": 1,
  "config": {
    "officeRouting": {
      "enabled": true,
      "enforced": true,
      "excel": true,
      "word": true,
      "powerPoint": false
    }
  }
}
```

Effective precedence:

```text
Enforced Team Policy
Repository Policy
Developer Setting
Default
```

This repository uses the existing `.token-optimizer/policy.json` mechanism. An Office policy with `enabled: true` and `enforced: true` is treated as `TEAM_POLICY` and `LOCKED`; developer settings cannot disable it or override category values. Non-enforced policy is treated as a repository-level default according to the existing policy precedence. The current extension reads configuration during activation; reload the VS Code window if Office Routing settings or policy change during a session.

Office detection is local and deterministic. It does not call an LLM, persist prompt text, inspect Office document contents solely for classification, or send data to M365 automatically. Office redirect metrics report Token Optimizer workflow redirects only; they are not Copilot billing savings.

## Security And Privacy

Implemented and tested controls include workspace path validation, path traversal rejection, symlink escape rejection, sensitive file exclusion, `.env` protection, bounded deterministic script output, script timeouts, explicit built-in script registry, `execFile`-based approved process execution for known commands, terminal output bounding, provider timeout/output limits, metadata-only analytics, no source-code persistence, no prompt persistence, and no terminal-content persistence.

Workspace scripts are disabled by default (`scripts.allowWorkspaceScripts: false`). Deterministic execution applies only when a supported registered capability exists.

## Project Structure

```text
.token-optimizer/
  policy.json
docs/
  setup, architecture, benchmark, optional-tool, and readiness notes
src/
  analytics/      local metrics, benchmark evidence, exports, projections
  benchmark/      benchmark manifest and quality contracts
  classifier/     task classification
  config/         defaults, VS Code settings loading, repository policy
  context/        token estimation and context selection/reduction
  dashboard/      text, HTML, and SLT dashboard renderers
  decision/       deterministic-first decision engine
  integrations/   Snip, Headroom, and platform recommendation adapters
  lessons/        lessons-learned recommendations
  mcp/            MCP requirement detection and selection
  models/         model-tier recommendation
  officeRouting/  Office artifact detection and effective routing decisions
  pipeline/       end-to-end optimization orchestration
  scripts/        deterministic script registry and executor
  sessions/       task/session boundary metadata
  terminal/       terminal-output reduction and optional providers
  utils/          shared utilities
tests/
  node:test coverage for the modules above
```

More architecture detail is in [docs/architecture.md](docs/architecture.md). Setup notes are in [docs/SETUP.md](docs/SETUP.md), benchmark notes in [docs/benchmark.md](docs/benchmark.md), optional-provider notes in [docs/OPTIONAL_TOOLS.md](docs/OPTIONAL_TOOLS.md), and readiness notes in [docs/production-readiness.md](docs/production-readiness.md).

## Limitations

1. Estimated context tokens are not actual Copilot billing tokens.
2. Token Optimizer does not transparently intercept all Copilot requests.
3. Plain Copilot baseline evidence may require manual/imported recording depending on available APIs.
4. Actual Copilot cost savings cannot be claimed from context estimates.
5. Smoke-test results are not benchmark averages.
6. Scale projections depend on assumptions.
7. Optional external providers are not bundled.
8. Repository/context quality depends on task classification and discovery quality.
9. Deterministic execution applies only when a supported capability exists.
10. Model tiers are recommendations; unsupported Copilot controls are reported as recommendations or diagnostics.
11. Office Routing is off by default and applies only inside Token Optimizer.
12. Office detection is deterministic and may need future refinement for edge cases.
13. Office redirect metrics are not equivalent to Copilot billing savings.
