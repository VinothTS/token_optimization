# Benchmark Procedure

This repository's benchmark suite is designed to compare:

- `PLAIN_COPILOT`
- `COPILOT + TOKEN OPTIMIZER`

without invoking unsupported Copilot automation or fabricating unavailable evidence.

## Reproducible Workflow

1. Check out the exact repository commit to benchmark.
2. Record the intended model, MCP configuration, and cache-state methodology.
3. Create a benchmark experiment and confirm the target repetition count.
4. Execute the Plain Copilot benchmark case.
5. Record or import Plain Copilot evidence.
6. Execute the matching `#tokenOptimizer` benchmark case.
7. Associate the optimizer run with the same experiment, test case, and repetition.
8. Record quality, task-success, retry, interaction, and timing evidence.
9. Repeat until all expected slots are complete.
10. Review validation, controls, evidence coverage, variance, and outliers.
11. Export the engineering evidence report artifacts.
12. Export the SLT dashboard and executive report artifacts when leadership reporting is needed.

## Methodology Notes

- Use a fresh Copilot chat/session for independent single-turn tests where practical.
- Preserve the defined multi-turn conversation only for `TC10`.
- Do not silently mix `COLD` and `WARM` cache evidence.
- Estimated optimizer context tokens are not GitHub Copilot billing tokens.
- LLM invocation avoidance is not the same as premium-request savings.
- Hypothetical cost scenarios are not realized financial savings.

## Metric Labels

- `AUTHORITATIVE`
- `ESTIMATED`
- `DERIVED`
- `PROJECTED`
- `MANUAL`
- `IMPORTED`
- `UNAVAILABLE`

## Final Reporting Artifacts

Phase 7 reuses the same benchmark evidence for leadership-facing outputs.

Commands:

- `Token Optimizer: Show SLT Dashboard`
- `Token Optimizer: Export SLT Report`

Artifacts:

- `SLT-REPORT.md`
- `slt-summary.json`
- `slt-dashboard.html`

These artifacts preserve evidence labels, benchmark hypothesis status, and projection disclaimers instead of inventing new analytics.
