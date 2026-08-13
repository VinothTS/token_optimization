# Setup

## New Laptop

```bash
git clone <your-repo-url>
cd <cloned-repo-dir>
npm install
npm run build
npm run test
npx vsce package --no-dependencies
ls -lh ./token-optimizer-0.1.0.vsix
code --install-extension ./token-optimizer-0.1.0.vsix --force
```

If `code` is unavailable on macOS, run `Shell Command: Install 'code' command in PATH` from the VS Code Command Palette.

## First Run

1. Open a workspace in VS Code.
2. Run `Token Optimizer: Setup`.
3. Run `Token Optimizer: Validate Setup`.
4. Open Copilot Chat in Agent mode.
5. Verify `#tokenOptimizer` is available.

## Notes

- `npm run build` compiles both `src/` and `tests/` into `dist/`.
- `npm run test` is the full test suite.
- This repository does not currently define a lint script.
- VSIX output is generated at the repository root as `token-optimizer-0.1.0.vsix`.
