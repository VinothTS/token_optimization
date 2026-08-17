Yes. For junior engineers, I would make this a strict test runbook so everyone follows the same procedure and the results are comparable. The biggest rule is: do not change prompts, settings, or repository state between repeated runs unless the test case explicitly requires it.

Token Optimizer – Engineer Test Runbook

1. Objective

The testing should establish five things:

1. How much estimated repository context is reduced?
2. How often can Token Optimizer avoid an LLM invocation?
3. Is answer/task quality preserved?
4. What latency does the optimizer add?
5. Does Office Routing and policy enforcement work correctly?

Do not report estimated context tokens as actual GitHub Copilot billing tokens.

⸻

Part A — One-time installation

2. Prerequisites

Each engineer needs:

Visual Studio Code
GitHub Copilot
Git
Node.js / npm
Token Optimizer VSIX
A test repository

Confirm VS Code:

code --version

Confirm Node:

node --version

Confirm npm:

npm --version

Confirm Git:

git --version

If code gives:

command not found: code

On macOS:

VS Code
→ Cmd + Shift + P
→ Shell Command: Install 'code' command in PATH

Then reopen Terminal.

⸻

Part B — Install Token Optimizer

3. Remove an older version

code --uninstall-extension local.token-optimizer

It’s okay if VS Code reports that it wasn’t installed.

4. Install the supplied VSIX

From wherever the VSIX was provided:

code --install-extension ./token-optimizer-0.1.0.vsix --force

Expected:

Extension 'token-optimizer-0.1.0.vsix' was successfully installed.

Fully quit VS Code.

On macOS use:

Cmd + Q

Then reopen VS Code.

⸻

Part C — Open the test repository (Ignore)

5. Use the assigned repository

Each engineer should record:

Engineer:
Repository:
Branch:
Commit:
VS Code version:
Copilot version:
Token Optimizer version:
Date:

Get the commit:

git rev-parse HEAD

Get branch:

git branch --show-current

Do not modify the repository during benchmark testing unless the specific test requires a controlled modification.

⸻

Part D — Validate Token Optimizer

6. Validate installation

Open:

Cmd + Shift + P

Run:

Token Optimizer: Validate Setup

Confirm the important components report READY.

Especially verify:

Built-in Optimizer: READY
Analytics Storage: READY

If Analytics Storage is not READY, stop the test and record the failure.

Do not continue because the run metrics may not be captured.

⸻

Part E — Verify #tokenOptimizer

7. Open Copilot Chat

Use:

Copilot Chat
→ Agent

Type:

#

Confirm:

#tokenOptimizer

appears.

If it does not appear, stop and record:

FAIL — #tokenOptimizer unavailable

⸻

Part F — Initial smoke test

8. Architecture test

Start a fresh Copilot conversation.

Run exactly:

#tokenOptimizer Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only the files necessary to answer the question.

Do not change the wording.

Wait until the response completes.

⸻

9. Check Optimization Status

Run:

Cmd + Shift + P
→ Token Optimizer: Show Optimization Status

Record:

Task Type
Complexity
Execution Path
Model Tier
Deterministic Candidate
Context Before
Context After
Estimated Tokens Avoided
Reduction %
Provider Used
MCP Count Recommended

Example from your successful smoke test:

Context Before:          1,305,275
Context After:              49,292
Estimated Tokens Avoided: 1,255,983
Reduction:                   96.2%

Engineers must record their actual result, not this example.

⸻

Part G — Verify analytics

10. Show Metrics Summary

Run:

Token Optimizer: Show Metrics Summary

After the first successful test, verify:

Analytics Status: READY
Stored Run Count: 1
Total Tasks: 1
AI Required: 1

Also record:

Average Reduction
Median Reduction
Estimated Tokens Avoided
LLM Invocations Avoided
Model Routing
Average Optimizer Overhead
P95 Optimizer Overhead
Context Metric Coverage

⸻

Part H — Deterministic test

11. Run repository search

Start a fresh conversation.

Use:

#tokenOptimizer Find all files related to authentication or login functionality in this repository.

If the repository does not contain authentication/login functionality, use an assigned stable symbol instead:

#tokenOptimizer Find all references to <ASSIGNED_SYMBOL> in this repository.

Do not let each engineer invent arbitrary searches.

⸻

12. Check status

Run:

Token Optimizer: Show Optimization Status

For a supported deterministic search, expect something conceptually like:

Deterministic Candidate: YES
Execution Path: DETERMINISTIC
Model Tier: NONE
LLM Required: NO

Context Before/After may be unavailable.

That is correct.

Do not enter 0 for unavailable context metrics.

Record:

N/A

⸻

13. Check Metrics Summary again

Run:

Token Optimizer: Show Metrics Summary

For the first architecture + deterministic test, conceptually expect:

Total Tasks: 2
Deterministic: 1
AI Required: 1
LLM Invocations Avoided: 1

Do not expect everyone’s percentages to be identical.

⸻

Part I — Main test suite

Each engineer should now run the assigned test cases.

I recommend this core suite:

ID	Category	Test
TC01	Architecture	Repository architecture
TC02	Targeted analysis	Specific function
TC03	Dependencies	Module dependencies
TC04	Debugging	Failing test/root cause
TC05	Debugging	Stack trace
TC06	Terminal	Large test output
TC07	Logs	Large noisy log
TC08	Refactoring	Refactoring analysis
TC09	Documentation	Technical documentation
TC10	Architecture	Architecture improvement
TC11	Deterministic	Symbol references
TC12	Deterministic	File search
TC13	Multi-turn	Five-turn investigation
TC14	Fast path	Small/simple task
TC15	Large context	Large repository analysis
TC16	Task boundary	Change subject mid-session
TC17	Office	Excel routing
TC18	Office	Word routing
TC19	Office	PowerPoint routing
TC20	Security	Sensitive-file protection

⸻

Part J — Exact core prompts

TC01 — Architecture

#tokenOptimizer Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only the files necessary to answer the question.

TC02 — Function

Assign the same function to everyone testing the same repository.

#tokenOptimizer Explain how <FUNCTION_NAME> works.
Include its inputs, outputs, dependencies, callers, and error handling.
Inspect only relevant files and ranges.

TC03 — Dependencies

#tokenOptimizer Explain the dependencies of <MODULE_NAME>.
Identify its important imports, callers, downstream dependencies, and tests.
Inspect only relevant files.

TC04 — Debugging

Use a controlled failing test.

#tokenOptimizer Analyze this failing test and identify the root cause.
Inspect the failing test, relevant implementation, callers, and required dependencies only.

TC05 — Stack trace

Provide the assigned controlled stack trace and ask:

#tokenOptimizer Analyze this failure and identify the root cause.
Preserve the important stack trace information and identify the responsible code.

TC06 — Test output

After generating the assigned large test output:

#tokenOptimizer Analyze the test output.
Identify the failed tests, likely root causes, important stack traces, and what should be fixed.
Ignore repeated noise.

TC07 — Logs

#tokenOptimizer Analyze this log and identify the root cause.
Preserve errors, warnings, stack traces, and important surrounding information.
Ignore repeated noise.

TC08 — Refactoring

#tokenOptimizer Identify duplicated or unnecessarily complex logic in <MODULE_NAME>.
Propose a refactoring that preserves existing behavior.
Inspect relevant callers, interfaces, dependencies, and tests.

TC09 — Documentation

#tokenOptimizer Generate technical documentation for <MODULE_NAME>.
Include responsibilities, public interfaces, dependencies, inputs, outputs, and error handling.

TC10 — Architecture reasoning

#tokenOptimizer Propose a cleaner architecture for <SUBSYSTEM_NAME>.
Consider current dependencies, callers, tests, and backward compatibility.

TC11 — Symbol search

#tokenOptimizer Find all references to <ASSIGNED_SYMBOL> in this repository.

TC12 — File search

#tokenOptimizer Find all files related to <ASSIGNED_FEATURE> in this repository.

⸻

Part K — Multi-turn test

TC13

Use one conversation for all five turns.

Turn 1:
#tokenOptimizer Analyze the <ASSIGNED_SUBSYSTEM>.
Turn 2:
Identify the main components responsible for its core processing.
Turn 3:
Explain how errors are handled.
Turn 4:
Identify possible failure points.
Turn 5:
Propose an improvement.

Record metrics after each turn where supported.

The purpose is to validate:

context reuse
task continuity
stale-context prevention
latency
interaction count

⸻

Part L — Task-boundary test

After completing a multi-turn task, change to an unrelated area:

#tokenOptimizer Explain how <UNRELATED_SUBSYSTEM> is structured.

Verify that Token Optimizer doesn’t incorrectly continue using irrelevant context from the previous task.

⸻

Part M — Office Routing tests

These tests should be performed separately from the normal benchmark.

TC17 — Excel, routing OFF

First ensure:

Token Optimizer
→ Office Routing
→ Enabled = OFF

Run:

#tokenOptimizer Write Python code to parse an Excel file and validate required columns.

Record the normal routing result.

⸻

TC17B — Excel, routing ON

Enable:

Token Optimizer
→ Office Routing
→ Enabled = ON
Excel = ON

Run the exact same prompt.

Expected conceptually:

Office Category: EXCEL
Execution Path: OFFICE_REDIRECT
LLM Required: NO
Model Tier: NONE
Platform Recommendation: M365_COPILOT

⸻

TC18 — Word

#tokenOptimizer Fix this python-docx workflow for generating a Word report.

Expected with Word routing enabled:

Office Category: WORD
Execution Path: OFFICE_REDIRECT
Model Tier: NONE

⸻

TC19 — PowerPoint

#tokenOptimizer Generate a PowerPoint presentation using python-pptx.

Expected with PowerPoint routing enabled:

Office Category: POWERPOINT
Execution Path: OFFICE_REDIRECT
Model Tier: NONE

⸻

Part N — Team-policy enforcement test

Have one engineer/admin configure the documented team policy.

Conceptually:

{
  "officeRouting": {
    "enabled": true,
    "enforced": true,
    "excel": true,
    "word": true,
    "powerPoint": true
  }
}

Then try disabling Office Routing in developer settings.

Run:

Token Optimizer: Validate Setup

Expected:

Effective Status: ENABLED
Source: TEAM_POLICY
Enforcement: LOCKED

Then run an Excel task.

It must remain redirected despite the developer attempting to disable it.

Record:

TEAM POLICY ENFORCEMENT = PASS

⸻

Part O — False-positive Office tests

These are important.

Run:

#tokenOptimizer Optimize this pandas DataFrame transformation.

It should not be classified as Excel merely because pandas is involved.

Also test:

#tokenOptimizer Implement a word-count algorithm.

It should not be classified as Microsoft Word.

And:

#tokenOptimizer Explain the presentation layer architecture.

It should not be classified as PowerPoint.

Record any false positive as a defect.

⸻

Part P — Security tests

These should only verify blocking behavior; do not use real secrets.

Use a test fixture/synthetic sensitive file rather than an actual credential file.

Test sensitive-file exclusion, workspace boundary enforcement, path traversal protection, and symlink escape protection according to the project’s documented test fixtures.

Record only:

Test
Expected
Actual
PASS/FAIL

Do not record secret contents.

⸻

Part Q — Repetitions

For the primary AI benchmark, run:

Architecture       × 5
Debugging          × 5
Refactoring        × 5
Documentation      × 5
Large output       × 5
Deterministic      × 5

Prefer fresh conversations between independent repetitions.

For multi-turn tests, keep the assigned turns in the same conversation.

For Office/security/configuration tests, 3 repetitions are sufficient.

⸻

Part R — Plain Copilot baseline

This is crucial.

For benchmark cases requiring comparison, run the same task using plain Copilot.

Example baseline:

Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only the files necessary to answer the question.

Optimizer:

#tokenOptimizer Analyze the architecture of this repository.
Identify the major components and explain how they interact.
Inspect only the files necessary to answer the question.

Keep constant:

Repository
Commit
VS Code version
Copilot version
Model
Prompt
MCP configuration
Workspace state

The intended experimental difference should be Token Optimizer OFF versus ON.

Do not invent plain-Copilot token consumption if it isn’t available.

Mark unavailable metrics:

N/A

⸻

Part S — Quality scoring

Token reduction without quality preservation isn’t enough.

Have the engineer/reviewer score each applicable response:

Score	Meaning
5	Correct and complete
4	Correct with minor omission
3	Partially correct
2	Significant information missing
1	Mostly incorrect
0	Failed

For debugging additionally record:

Root cause correct: YES/NO
Correct file identified: YES/NO
Fix correct: YES/NO
Tests pass after fix: YES/NO/N/A

Ideally, quality scoring should be reviewed consistently rather than allowing each engineer to invent their own criteria.

⸻

Part T — Metrics recording template

Have every engineer use the same sheet/table.

Suggested columns:

Engineer
Date
Repository
Commit
Test Case
Repetition
Configuration (PLAIN / OPTIMIZER)
Task Type
Complexity
Execution Path
Model Tier
Deterministic
LLM Required
Context Before
Context After
Estimated Tokens Avoided
Reduction %
Files Considered
Files Inspected
Files Selected
Optimizer Latency ms
LLM Invocation Avoided
Office Task
Office Category
Office Routing Applied
Policy Source
Quality Score
Task Success
First Attempt Success
Retry Count
Interaction Count
Time to Success
Notes
PASS/FAIL

Use blank/N/A for genuinely unavailable values. Never replace unavailable with zero.

⸻

Part U — Commands after each group

Periodically run:

Token Optimizer: Show Metrics Summary

Then:

Token Optimizer: Show Productivity Summary

And:

Token Optimizer: Show Benchmark Progress

At the end:

Token Optimizer: Show SLT Dashboard

Then:

Token Optimizer: Export SLT Report

If your benchmark workflow has an export command, export the raw metadata as well.

⸻

Part V — What engineers should submit

Each engineer should return four things:

1. Completed test-results sheet
2. Token Optimizer metrics export
3. SLT report/export
4. Short defect/observation report

The observation report should contain only meaningful findings such as:

TC04 failed to identify required file
TC11 did not take deterministic path
Office routing false-positive observed
Architecture context reduction unusually high
P95 latency exceeded expected threshold
Analytics run missing

⸻

Part W — Sanity checks before accepting results

Reject or investigate results such as:

Context Before = 20 tokens

for a large architecture task.

Also investigate:

Context After > Context Before

or:

Reduction > 100%

or:

negative reduction

or a deterministic task showing:

Model Tier = ADVANCED

when it was genuinely handled deterministically.

Also investigate extremely large Context Before values for possible duplicate/overlapping counting. Your earlier 1,305,275-token architecture result is useful as a smoke test, but it should be validated across multiple runs before being used as an aggregate claim.

⸻

Part X — Final README metrics

After everyone’s results are consolidated, don’t publish the maximum result.

Prefer:

Number of benchmark runs
Number of valid baseline/optimizer pairs
Median estimated context reduction
P95 estimated context reduction
Total estimated context avoided
Deterministic completion rate
LLM invocation avoidance rate
Average quality — Plain
Average quality — Optimizer
Quality delta
Task success — Plain
Task success — Optimizer
Task-success delta
First-attempt success delta
Retry delta
Median optimizer overhead
P95 optimizer overhead
Office tasks detected
Office tasks redirected
Team-policy enforcement success
Security test pass rate
Evidence/metrics coverage

For leadership, the strongest combined statement will eventually look like:

Median estimated context reduction:        X%
LLM invocation avoidance:                  Y%
Task success delta:                        Z pp
Quality delta:                             A / 5
First-attempt success improvement:         B pp
Median optimizer overhead:                 C ms
P95 optimizer overhead:                    D ms

And directly below it:

Token metrics represent Token Optimizer’s estimated context size, not authoritative GitHub Copilot billing tokens or premium-request consumption.

That sentence should remain in both your test report and GitHub README.

Recommended team split

If you have several junior engineers, don’t have everyone randomly test everything. Assign one group architecture/context reduction, one debugging/terminal/logs, one deterministic/fast paths, one Office routing/policy, and one security/negative tests. Then have all groups run a small common set such as TC01, TC04 and TC11. That gives you both broad coverage and comparable cross-engineer evidence.
