# token_optimizer Architecture

## Purpose

`token_optimizer` is a VS Code extension designed to reduce GitHub Copilot token and context consumption while preserving correctness.

The system follows this execution order:

1. Deterministic tool or script
2. Cached or local processing
3. Lightweight model
4. Standard model
5. Advanced model

The cheapest reliable path should always be preferred.

## Design Constraints

- Keep TypeScript strict and dependencies minimal.
- Do not assume undocumented GitHub Copilot APIs exist.
- When Copilot behavior cannot be controlled through supported APIs, provide recommendations, diagnostics, or configuration help instead of pretending to enforce behavior.
- Keep external tools behind explicit adapters and allow each to be independently enabled or disabled.
- Optimize repository development with the same token-efficiency principles the product promotes.

## Two-Layer System

### Layer 1: Copilot Native

- `AGENTS.md`
- Copilot instructions
- Path-specific instructions
- Skills or custom agents
- Model-selection guidance
- MCP/tool minimization
- Progressive context disclosure
- Plan to implementation workflow

### Layer 2: VS Code Extension

- Task Classifier
- Deterministic-First Decision Engine
- Secure Script Registry
- Context Optimizer
- Model Router
- MCP Selector
- Session/Task Boundary Manager
- Snip adapter
- Headroom adapter
- RTK adapter
- Caveman adapter
- Token Saver adapter
- Skill/Instruction Cleaner
- Lessons Learned Engine
- Usage Analytics
- M365 Copilot recommendation
- Minimal Optimization Dashboard

## Target Modules

- `src/classifier`: task classification contracts.
- `src/decision`: deterministic-first decision contracts.
- `src/scripts`: approved script registry contracts.
- `src/context`: context shaping and disclosure contracts.
- `src/models`: model routing contracts.
- `src/mcp`: MCP selection contracts.
- `src/sessions`: task and session boundary contracts.
- `src/instructions`: instruction assembly and cleaning contracts.
- `src/terminal`: safe terminal mediation contracts.
- `src/integrations`: external adapter contracts.
- `src/lessons`: lessons learned contracts.
- `src/analytics`: usage analysis contracts.
- `src/dashboard`: dashboard view-model contracts.
- `src/config`: configuration contracts.
- `src/security`: policy and execution guard contracts.
- `src/utils`: shared utility types.

## Extension Boundaries

- The extension entrypoint should remain thin and orchestrate services through interfaces.
- Business logic should live behind module contracts, keeping future phases testable in isolation.
- External integrations should be accessed only through adapters so unsupported systems can degrade gracefully.
- Analytics, recommendations, and UI should consume normalized internal results rather than vendor-specific responses.

## Planned 12 Phases

1. Architecture + project bootstrap
2. Configuration + Task Classifier
3. Deterministic-First Decision Engine
4. Secure Script Registry
5. Model Router + Session Manager
6. Context Optimization Engine
7. Snip + Headroom integration
8. RTK + Caveman + Token Saver integration
9. MCP Selector + Skill/Instruction Cleaner
10. Lessons Learned + Analytics + M365 routing
11. Full Pipeline Integration + VS Code UI
12. Security Review + Testing + Dogfooding + Final Optimization

## Phase 1 Deliverables

- Project scaffold
- Permanent repository rules
- Copilot guidance
- Module boundaries with placeholder interfaces
- Build and smoke-test validation

Phase 1 intentionally excludes optimization business logic.

