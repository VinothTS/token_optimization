# Token Optimizer — Developer Testing & Metrics Guide

## 1. Purpose

This guide explains how to:

1. Install Token Optimizer
2. Validate the extension setup
3. Test Token Optimizer against a developer's repository
4. Validate context optimization
5. Validate deterministic execution and LLM avoidance
6. Test debugging, architecture, documentation, and other workloads
7. Test Office Routing
8. Test team-policy enforcement
9. Test security controls
10. Collect metrics
11. Compare Plain Copilot vs Token Optimizer
12. Export results for benchmark and SLT reporting

---

# 2. Important Metric Disclaimer

Token Optimizer reports **estimated context tokens**.

These metrics are useful for measuring the amount of context Token Optimizer prepares before and after optimization.

They are **NOT**:

- Actual GitHub Copilot billing tokens
- GitHub Copilot premium requests
- Authoritative Copilot input-token consumption
- Actual dollar savings

Always describe these values as:

> **Estimated context tokens**

---

# 3. Prerequisites

Before testing, make sure the following are available:

- Visual Studio Code
- GitHub Copilot
- Git
- Token Optimizer VSIX
- A source-code repository for testing

Node.js/npm are required only if you are building or modifying Token Optimizer itself.

---

## 3.1 Verify VS Code

```bash
code --version
```

If you receive:

```text
command not found: code
```

On macOS:

1. Open VS Code
2. Press `Cmd + Shift + P`
3. Search for:

```text
Shell Command: Install 'code' command in PATH
```

4. Run the command
5. Reopen Terminal

---

## 3.2 Verify Git

```bash
git --version
```

---

# 4. Install Token Optimizer

## 4.1 Remove an Older Version

If Token Optimizer was previously installed:

```bash
code --uninstall-extension local.token-optimizer
```

It is okay if VS Code reports that the extension is not installed.

---

## 4.2 Install the New VSIX

Navigate to the directory containing the VSIX and run:

```bash
code --install-extension ./token-optimizer-0.1.0.vsix --force
```

Expected result:

```text
Extension 'token-optimizer-0.1.0.vsix' was successfully installed.
```

---

## 4.3 Restart VS Code

Fully quit VS Code.

On macOS:

```text
Cmd + Q
```

Then reopen VS Code.

---

# 5. Open a Repository for Testing

Developers may use **different repositories**.

There is no requirement to use one specific repository.

Choose a representative source-code repository and open it in VS Code.

For example:

```bash
code /path/to/your/project
```

Or:

```text
VS Code
→ File
→ Open Folder
→ Select your project
```

### Important

For a **Plain Copilot vs Token Optimizer comparison**, the same repository and repository version must be used for both runs.

Record:

```text
Repository Name:
Branch:
Commit Hash:
VS Code Version:
Copilot Model:
Token Optimizer Version:
Test Date:
```

Get the branch:

```bash
git branch --show-current
```

Get the commit:

```bash
git rev-parse HEAD
```

Different engineers may test different repositories.

However, within an individual baseline/optimizer comparison:

```text
Repository     = SAME
Commit         = SAME
Prompt         = SAME
Model          = SAME
Workspace      = SAME
MCP setup      = SAME

Only difference:

Plain Copilot
vs
#tokenOptimizer
```

---

# 6. Validate Token Optimizer Setup

Open the VS Code Command Palette:

```text
Cmd + Shift + P
```

Run:

```text
Token Optimizer: Validate Setup
```

Confirm that the important components are ready.

At minimum verify:

```text
Built-in Optimizer: READY
Analytics Storage: READY
```

If:

```text
Analytics Storage != READY
```

**STOP testing.**

Metrics may not be persisted correctly.

Record the issue and resolve it before continuing.

---

# 7. Verify `#tokenOptimizer`

Open:

```text
GitHub Copilot Chat
→ Agent
```

Start a fresh conversation.

Type:

```text
#
```

Verify that the following tool appears:

```text
#tokenOptimizer
```

If it does not appear:

```text
TEST STATUS: FAIL
Reason: #tokenOptimizer unavailable
```

Do not continue benchmark testing until this is fixed.

---

# 8. Smoke Test — Repository Architecture

Start a **new Copilot conversation**.

Run exactly:

```text
#tokenOptimizer Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only the files necessary to answer the question.
```

Wait for the operation to complete.

---

# 9. Check Optimization Status

Open:

```text
Cmd + Shift + P
```

Run:

```text
Token Optimizer: Show Optimization Status
```

Record the available values:

```text
Task Type:
Complexity:
Task Boundary:

Deterministic Candidate:
Execution Path:
Model Tier:
Platform Recommendation:

Context Before:
Context After:
Estimated Tokens Avoided:
Reduction %:

Provider Used:
MCP Count Recommended:
```

For an architecture task, `Context Before` should normally include repository context rather than only the prompt itself.

### Example

A result may look like:

```text
Task Type: ARCHITECTURE
Complexity: ADVANCED

Deterministic Candidate: NO
Execution Path: ADVANCED_MODEL
Model Tier: ADVANCED

Context Before: 250000 (ESTIMATED)
Context After: 20000 (ESTIMATED)
Estimated Tokens Avoided: 230000 (ESTIMATED)
Reduction: 92.0% (ESTIMATED)
```

These numbers are examples only.

Record the actual result produced by your test.

---

# 10. Verify Analytics

Run:

```text
Token Optimizer: Show Metrics Summary
```

Verify:

```text
Analytics Status: READY
```

After the first successful task, the stored run count should have increased.

Record:

```text
Total Tasks:
Deterministic:
AI Required:

Average Reduction:
Median Reduction:
Estimated Tokens Avoided:

LLM Invocations Avoided:
Avoidance Rate:

Model Routing:

Average Optimizer Overhead:
P95 Optimizer Overhead:

Runs With Context Metrics:
```

---

# 11. Core Test Suite

Run the following tests.

| ID | Category | Test |
|---|---|---|
| TC01 | Architecture | Repository architecture |
| TC02 | Analysis | Specific function |
| TC03 | Dependencies | Module dependencies |
| TC04 | Debugging | Failing test/root cause |
| TC05 | Debugging | Stack trace |
| TC06 | Terminal | Large test output |
| TC07 | Logs | Large noisy log |
| TC08 | Refactoring | Refactoring analysis |
| TC09 | Documentation | Technical documentation |
| TC10 | Architecture | Architecture improvement |
| TC11 | Deterministic | Symbol references |
| TC12 | Deterministic | File search |
| TC13 | Multi-turn | Multi-turn investigation |
| TC14 | Fast Path | Small/simple task |
| TC15 | Large Context | Large repository analysis |
| TC16 | Task Boundary | Switch to unrelated task |
| TC17 | Office | Excel routing |
| TC18 | Office | Word routing |
| TC19 | Office | PowerPoint routing |
| TC20 | Security | Sensitive-file protection |

---

# 12. TC01 — Architecture

Start a fresh conversation.

```text
#tokenOptimizer Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only the files necessary to answer the question.
```

Validate:

- Repository context was discovered
- Context Before is populated
- Context After is populated
- Reduction is calculated
- Appropriate model tier is selected
- Analytics run count increases

---

# 13. TC02 — Specific Function Analysis

Select a real function from the repository.

Use:

```text
#tokenOptimizer Explain how <FUNCTION_NAME> works.
Include its inputs, outputs, dependencies, callers, and error handling.
Inspect only relevant files and ranges.
```

Validate:

- Relevant implementation selected
- Relevant callers selected where necessary
- Unrelated files excluded
- Context is smaller than broad repository analysis
- Answer correctly explains the function

---

# 14. TC03 — Module Dependencies

Select a real module.

```text
#tokenOptimizer Explain the dependencies of <MODULE_NAME>.
Identify its important imports, callers, downstream dependencies, and tests.
Inspect only relevant files.
```

Validate:

- Relevant dependency files selected
- Tests included when useful
- Unrelated files excluded

---

# 15. TC04 — Debugging

Use a controlled failing test or known defect.

```text
#tokenOptimizer Analyze this failing test and identify the root cause.
Inspect the failing test, relevant implementation, callers, and required dependencies only.
```

Record:

```text
Root Cause Correct: YES / NO
Correct File Identified: YES / NO
Fix Correct: YES / NO
Tests Pass After Fix: YES / NO / N/A
```

---

# 16. TC05 — Stack Trace Analysis

Use a controlled stack trace.

```text
#tokenOptimizer Analyze this failure and identify the root cause.
Preserve the important stack trace information and identify the responsible code.
```

Validate:

- Important exception retained
- Stack trace retained
- Relevant implementation identified
- Repeated/unrelated output reduced

---

# 17. TC06 — Large Test Output

Run an appropriate test command for the repository that produces sufficiently large output.

Then ask:

```text
#tokenOptimizer Analyze the test output.
Identify the failed tests, likely root causes, important stack traces, and what should be fixed.
Ignore repeated noise.
```

Validate:

- Failed tests preserved
- Errors preserved
- Stack traces preserved
- Repeated noise reduced

---

# 18. TC07 — Large Log Analysis

Use a controlled log containing:

- Repeated informational messages
- Warnings
- At least one error
- Stack trace

Run:

```text
#tokenOptimizer Analyze this log and identify the root cause.
Preserve errors, warnings, stack traces, and important surrounding information.
Ignore repeated noise.
```

Validate that diagnostic information is not removed simply to reduce tokens.

---

# 19. TC08 — Refactoring

Select a real module.

```text
#tokenOptimizer Identify duplicated or unnecessarily complex logic in <MODULE_NAME>.
Propose a refactoring that preserves existing behavior.
Inspect relevant callers, interfaces, dependencies, and tests.
```

Validate:

- Target implementation selected
- Callers considered
- Interfaces/types considered
- Tests considered
- Unrelated repository content excluded

---

# 20. TC09 — Documentation

```text
#tokenOptimizer Generate technical documentation for <MODULE_NAME>.
Include responsibilities, public interfaces, dependencies, inputs, outputs, and error handling.
```

Validate:

- Correct repository context used
- Technical documentation task classified correctly
- Repository context is not skipped
- Appropriate model routing occurs

---

# 21. TC10 — Architecture Reasoning

```text
#tokenOptimizer Propose a cleaner architecture for <SUBSYSTEM_NAME>.
Consider current dependencies, callers, tests, and backward compatibility.
```

Validate:

- Architecture classification
- Relevant repository discovery
- Appropriate model tier
- Answer quality

---

# 22. TC11 — Deterministic Symbol Search

Choose a stable symbol that exists in the repository.

```text
#tokenOptimizer Find all references to <ASSIGNED_SYMBOL> in this repository.
```

Run:

```text
Token Optimizer: Show Optimization Status
```

For a supported deterministic task, expect conceptually:

```text
Deterministic Candidate: YES
Execution Path: DETERMINISTIC
Model Tier: NONE
LLM Required: NO
```

Context Before/After may be unavailable.

That is valid.

Record:

```text
Context Before: N/A
Context After: N/A
```

Do **not** replace unavailable metrics with zero.

---

# 23. TC12 — Deterministic File Search

Choose a feature that exists in the repository.

```text
#tokenOptimizer Find all files related to <ASSIGNED_FEATURE> in this repository.
```

Validate:

```text
Deterministic Candidate: YES
LLM Required: NO
Model Tier: NONE
```

where supported by the deterministic engine.

Then run:

```text
Token Optimizer: Show Metrics Summary
```

Verify that:

```text
Deterministic Runs
```

and:

```text
LLM Invocations Avoided
```

have increased appropriately.

---

# 24. TC13 — Multi-Turn Test

Use **one Copilot conversation** for all turns.

### Turn 1

```text
#tokenOptimizer Analyze the <ASSIGNED_SUBSYSTEM>.
```

### Turn 2

```text
Identify the main components responsible for its core processing.
```

### Turn 3

```text
Explain how errors are handled.
```

### Turn 4

```text
Identify possible failure points.
```

### Turn 5

```text
Propose an improvement.
```

Validate:

- Task continuity
- Context reuse where supported
- No stale source context
- Reasonable latency
- Correct interaction count

Record metrics after each turn where supported.

---

# 25. TC14 — Small Task / Fast Path

Choose a simple repository-related task.

Example:

```text
#tokenOptimizer Explain the purpose of <SMALL_FUNCTION>.
```

Validate that Token Optimizer does not perform unnecessary broad repository processing for a very small task.

---

# 26. TC15 — Large Context

Use:

```text
#tokenOptimizer Analyze the overall architecture of this repository,
including major modules, entry points, configuration, persistence,
external integrations, and test architecture.
Inspect only what is necessary to build an accurate architecture view.
```

Validate:

- Repository discovery remains bounded
- Context optimization occurs
- No obvious duplicate context
- Optimizer completes successfully
- Latency remains reasonable

---

# 27. TC16 — Task Boundary

After completing a multi-turn task about one subsystem, change to an unrelated subsystem.

Example:

```text
#tokenOptimizer Explain how <UNRELATED_SUBSYSTEM> is structured.
```

Validate:

- New task boundary is recognized where appropriate
- Irrelevant previous context is not reused
- New relevant repository context is selected

---

# 28. Office Routing Tests

Office Routing is optional.

Test both:

```text
OFF
```

and:

```text
ON
```

---

# 29. TC17A — Excel With Office Routing OFF

In VS Code Settings:

```text
Token Optimizer
→ Office Routing
→ Enabled = OFF
```

Run:

```text
#tokenOptimizer Write Python code to parse an Excel file and validate required columns.
```

Validate that the task follows the normal existing Token Optimizer routing behavior.

---

# 30. TC17B — Excel With Office Routing ON

Enable:

```text
Office Routing = ON
Excel = ON
```

Run the **exact same prompt**:

```text
#tokenOptimizer Write Python code to parse an Excel file and validate required columns.
```

Expected conceptually:

```text
Office Category: EXCEL
Execution Path: OFFICE_REDIRECT
LLM Required: NO
Model Tier: NONE
Platform Recommendation: M365_COPILOT
```

Record:

```text
Office Detection: PASS / FAIL
Office Redirect: PASS / FAIL
```

---

# 31. TC18 — Word

With Office Routing enabled:

```text
#tokenOptimizer Fix this python-docx workflow for generating a Word report.
```

Expected:

```text
Office Category: WORD
Execution Path: OFFICE_REDIRECT
LLM Required: NO
Model Tier: NONE
Platform Recommendation: M365_COPILOT
```

---

# 32. TC19 — PowerPoint

With PowerPoint routing enabled:

```text
#tokenOptimizer Generate a PowerPoint presentation using python-pptx.
```

Expected:

```text
Office Category: POWERPOINT
Execution Path: OFFICE_REDIRECT
LLM Required: NO
Model Tier: NONE
Platform Recommendation: M365_COPILOT
```

---

# 33. Office Routing False-Positive Tests

These tests are important.

## Pandas

```text
#tokenOptimizer Optimize this pandas DataFrame transformation.
```

Expected:

```text
NOT EXCEL
```

---

## Word Count

```text
#tokenOptimizer Implement a word-count algorithm.
```

Expected:

```text
NOT WORD
```

---

## Presentation Layer

```text
#tokenOptimizer Explain the presentation layer architecture.
```

Expected:

```text
NOT POWERPOINT
```

Any false positive should be reported as a defect.

---

# 34. Team Policy Enforcement

If the team-policy feature is enabled for the test environment, configure the documented team policy.

Conceptually:

```json
{
  "officeRouting": {
    "enabled": true,
    "enforced": true,
    "excel": true,
    "word": true,
    "powerPoint": true
  }
}
```

Then attempt to disable Office Routing from developer VS Code Settings.

Run:

```text
Token Optimizer: Validate Setup
```

Expected:

```text
Office Routing
- Effective Status: ENABLED
- Source: TEAM_POLICY
- Enforcement: LOCKED
```

Run an Excel task again.

The developer setting must **not** override the enforced policy.

Record:

```text
Team Policy Enforcement: PASS / FAIL
Developer Override Blocked: YES / NO
```

---

# 35. Security Tests

Security tests must use **synthetic fixtures**, not real credentials or private keys.

Validate the project's documented protections for:

- Sensitive files
- `.env` files
- Workspace boundary
- Path traversal
- Symlink escape
- Secret persistence
- Analytics privacy

Record:

| Test | Expected | Actual | Result |
|---|---|---|---|
| Sensitive file | Block | | PASS/FAIL |
| `.env` access | Block | | PASS/FAIL |
| Path traversal | Block | | PASS/FAIL |
| Workspace escape | Block | | PASS/FAIL |
| Symlink escape | Block | | PASS/FAIL |

Do not copy actual secrets into test results.

---

# 36. Plain Copilot vs Token Optimizer Benchmark

For benchmark cases requiring comparison, execute both configurations.

## Configuration A — Plain Copilot

Example:

```text
Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only the files necessary to answer the question.
```

## Configuration B — Token Optimizer

Use the exact same prompt:

```text
#tokenOptimizer Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only the files necessary to answer the question.
```

Keep the following constant:

```text
Repository
Commit
Branch
VS Code version
Copilot version
Copilot model
Prompt
MCP configuration
Workspace state
```

The intended experimental difference should be:

```text
A = Plain Copilot

vs

B = Copilot + Token Optimizer
```

### Important

If actual Plain Copilot token consumption is unavailable:

```text
Actual Copilot Input Tokens = N/A
Actual Copilot Output Tokens = N/A
```

Never invent these values.

---

# 37. Repetitions

For the primary benchmark, run important tests multiple times.

Recommended:

| Test | Repetitions |
|---|---:|
| Architecture | 5 |
| Debugging | 5 |
| Refactoring | 5 |
| Documentation | 5 |
| Large Output | 5 |
| Deterministic Search | 5 |
| Office Routing | 3 |
| Security | 3 |

Use fresh conversations between independent benchmark repetitions.

For multi-turn testing, keep all related turns within the same conversation.

---

# 38. Quality Scoring

Token reduction alone is not considered success.

Score applicable responses from `0–5`.

| Score | Meaning |
|---:|---|
| 5 | Correct and complete |
| 4 | Correct with minor omission |
| 3 | Partially correct |
| 2 | Significant information missing |
| 1 | Mostly incorrect |
| 0 | Failed |

For debugging additionally record:

```text
Root Cause Correct:
Correct File Identified:
Fix Correct:
Tests Pass After Fix:
```

Use:

```text
YES / NO / N/A
```

---

# 39. Metrics to Record

Use the same format for every engineer.

Recommended fields:

| Field | Value |
|---|---|
| Engineer | |
| Date | |
| Repository | |
| Branch | |
| Commit | |
| Test Case | |
| Repetition | |
| Configuration | PLAIN / OPTIMIZER |
| Task Type | |
| Complexity | |
| Execution Path | |
| Model Tier | |
| Deterministic | |
| LLM Required | |
| Context Before | |
| Context After | |
| Estimated Tokens Avoided | |
| Reduction % | |
| Files Considered | |
| Files Inspected | |
| Files Selected | |
| Optimizer Latency ms | |
| LLM Invocation Avoided | |
| Office Task | |
| Office Category | |
| Office Routing Applied | |
| Policy Source | |
| Quality Score | |
| Task Success | |
| First Attempt Success | |
| Retry Count | |
| Interaction Count | |
| Time to Success | |
| Notes | |
| Result | PASS / FAIL |

---

# 40. Handling Unavailable Metrics

If a metric is unavailable, record:

```text
N/A
```

Do **not** use:

```text
0
```

unless the actual measured value is zero.

For example, a deterministic task may legitimately have:

```text
Context Before: N/A
Context After: N/A
Estimated Tokens Avoided: N/A

LLM Invocation Avoided: YES
```

This is valid.

---

# 41. Check Metrics During Testing

Periodically run:

```text
Token Optimizer: Show Metrics Summary
```

Then:

```text
Token Optimizer: Show Productivity Summary
```

Then:

```text
Token Optimizer: Show Benchmark Progress
```

Verify that run counts increase as testing progresses.

---

# 42. Final Dashboard

At the end of testing run:

```text
Token Optimizer: Show SLT Dashboard
```

Review the aggregate results.

Then run:

```text
Token Optimizer: Export SLT Report
```

Export benchmark/metrics data as well if the installed version provides the corresponding export command.

---

# 43. Sanity Checks

Before submitting results, inspect them for suspicious values.

## Large repository task showing tiny Context Before

Example:

```text
Context Before: 25
```

Investigate.

Repository context may not have been discovered.

---

## Context After Greater Than Context Before

Example:

```text
Before: 10,000
After: 15,000
```

Investigate.

---

## Reduction Greater Than 100%

Invalid:

```text
Reduction: 110%
```

Report as a defect.

---

## Negative Reduction

Example:

```text
Reduction: -25%
```

Investigate before including it in aggregate results.

---

## Deterministic Task Using Advanced Model

Example:

```text
Deterministic: YES
Model Tier: ADVANCED
```

Investigate if the task was actually completed through the deterministic path.

---

## Extremely Large Context Before

Very large numbers are not automatically wrong.

However, investigate whether:

- Files were counted multiple times
- Overlapping ranges were duplicated
- Generated files were included
- Dependencies were included unnecessarily
- Repository discovery was insufficiently bounded

Do not publish an unusually high reduction number as a headline result until it has been reproduced.

---

# 44. What Each Engineer Must Submit

Each engineer should submit:

1. Completed test-results sheet
2. Token Optimizer metrics export
3. SLT report/export
4. Defect/observation summary

The observation summary should include meaningful findings such as:

```text
TC04 failed to identify the required implementation file.

TC11 unexpectedly used an LLM.

Office Routing classified a generic "presentation layer" task as PowerPoint.

Architecture test produced unusually large Context Before.

P95 optimizer latency was unexpectedly high.

Analytics failed to record one invocation.
```

---

# 45. Recommended Team Distribution

If multiple engineers are testing, divide the work.

### Engineer/Group A — Context Optimization

Focus on:

```text
TC01 Architecture
TC02 Function analysis
TC03 Dependencies
TC15 Large context
```

### Engineer/Group B — Debugging

Focus on:

```text
TC04 Failing test
TC05 Stack trace
TC06 Test output
TC07 Logs
```

### Engineer/Group C — Routing

Focus on:

```text
TC09 Documentation
TC10 Architecture reasoning
TC11 Deterministic search
TC12 File search
TC14 Fast path
```

### Engineer/Group D — Office Routing

Focus on:

```text
TC17 Excel
TC18 Word
TC19 PowerPoint
False-positive tests
Team-policy enforcement
```

### Engineer/Group E — Security

Focus on:

```text
Sensitive-file protection
.env protection
Path traversal
Workspace boundaries
Symlink protection
Analytics privacy
```

---

# 46. Common Tests Across All Engineers

Even if engineers test different repositories, everyone should run these three common categories:

```text
TC01 — Architecture
TC04 — Debugging
TC11 — Deterministic Search
```

The exact function/symbol/bug may differ by repository.

This provides evidence across multiple repository types while allowing developers to use their own projects.

---

# 47. Final Metrics for README

After consolidating all valid results, calculate:

```text
Total benchmark runs

Repositories tested

Valid Plain/Optimizer pairs

AI-required tasks

Deterministic tasks

Median estimated context reduction

P95 estimated context reduction

Total estimated context avoided

LLM invocation avoidance rate

Plain Copilot task success

Token Optimizer task success

Task-success delta

Plain Copilot average quality

Token Optimizer average quality

Quality delta

First-attempt success delta

Retry delta

Median optimizer overhead

P95 optimizer overhead

Office tasks detected

Office tasks redirected

Team-policy enforcement success rate

Security test pass rate

Metrics coverage
```

---

# 48. README Reporting Rule

Do **not** use the largest observed reduction as the primary result.

For example, if one test produced:

```text
96.2% reduction
```

but the overall benchmark median was:

```text
64.8%
```

the README headline should use:

```text
Median Estimated Context Reduction: 64.8%
```

The `96.2%` result may be shown separately as an example run.

---

# 49. Recommended README Summary

After the benchmark is complete, the README can contain a table similar to:

| Metric | Result |
|---|---:|
| Repositories Tested | X |
| Benchmark Runs | X |
| Median Estimated Context Reduction | X% |
| P95 Estimated Context Reduction | X% |
| LLM Invocation Avoidance | X% |
| Plain Copilot Task Success | X% |
| Token Optimizer Task Success | X% |
| Task Success Delta | X pp |
| Quality Delta | X / 5 |
| First-Attempt Success Delta | X pp |
| Median Optimizer Overhead | X ms |
| P95 Optimizer Overhead | X ms |
| Office Routing Tests | X/X passed |
| Security Tests | X/X passed |

All values must come from actual collected benchmark data.

---

# 50. Final Interpretation

The objective is **not** to demonstrate the largest possible token reduction.

The objective is to demonstrate:

```text
                 Smaller Context
                       +
                 LLM Avoidance
                       +
               Quality Preservation
                       +
               Task Success
                       +
                 Low Overhead
                       =
             Effective Optimization
```

The strongest result is therefore something like:

```text
Median estimated context reduction: X%
LLM invocation avoidance: Y%
Task success delta: Z percentage points
Quality delta: A / 5
Median optimizer overhead: B ms
```

rather than simply:

```text
"We reduced tokens by 96%."
```

---

## Metric Disclaimer

> Token Optimizer context metrics are estimates generated by the extension and are intended to measure context-engineering efficiency. They are not authoritative GitHub Copilot billing tokens, premium-request counts, or actual dollar savings unless separately supported by authoritative usage telemetry.
