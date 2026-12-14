# Proposal

## Why

Both `dev` and `main` carry a strict executable invariant in `docs/branching-strat.md` and `AGENTS.md`, yet the repository has zero automated CI checks for `frontend/` and no GitHub branch protections or rulesets enforcing them. With all five team members (plus two instructors) holding `admin` privileges and active multi-developer feature work starting on issue #26, unverified direct pushes can silently break builds, types, assets, or runtime boot on `dev` and `main`.

## What Changes

- Add a frontend ESLint hygiene configuration (`npm run lint`) using ESLint flat config, `typescript-eslint`, and `eslint-plugin-react-hooks`, and resolve any existing lint findings so `dev` starts green.
- Add a built-app verification script checking `dist/` asset integrity (`index.html`, MediaPipe WASM, `.task` models) and a Playwright headless Chromium smoke test (`npm run test:smoke`) that serves `dist/` via `vite preview` and asserts clean app boot with zero uncaught page errors, zero console errors, and zero failed local asset requests.
- Add a GitHub Actions CI workflow (`.github/workflows/ci.yml`) running on every PR targeting `dev` or `main` (without a workflow-level `paths:` filter so docs-only PRs never deadlock) that executes `npm ci`, `copy-wasm`, `npm run lint`, `npm run build` + `dist/` check, `npm test`, and `npm run test:smoke`.
- Add `.github/CODEOWNERS` assigning `* @adirnberger-htl` so merges to `main` require explicit Code Owner approval.
- Configure GitHub Repository Rulesets on `dev` and `main` (empty admin bypass list) blocking direct pushes, force-pushes, and branch deletions, requiring PRs with the passing CI gate on both branches, 0 approvals on `dev`, and 1 Code Owner approval (`@adirnberger-htl`) on `main`.
- **BREAKING (workflow):** Update `docs/branching-strat.md` and `AGENTS.md` to transition merges into `dev` and `main` from direct local pushes to PR-gated merges (while preserving branch retention and direct `vX.Y.Z` tag pushes).

## Capabilities

### New Capabilities
- `ci-quality-gate`: Automated frontend build, lint, test, and built-app smoke verification enforced as required status checks and branch rulesets on `dev` and `main`, with Code Owner approval required on `main`.

### Modified Capabilities
<!-- None — existing landmark-tracking and sign-translation runtime requirements are unchanged. -->

## Impact

- **CI / GitHub:** `.github/workflows/ci.yml`, `.github/CODEOWNERS`, GitHub Repository Rulesets for `dev` and `main`.
- **Frontend Tooling:** `frontend/package.json`, `frontend/package-lock.json`, `frontend/eslint.config.js`, `frontend/scripts/smoke-test.mjs` (or equivalent smoke/asset verification scripts), and minimal lint cleanups in `frontend/src/` if ESLint flags existing issues.
- **Documentation & Agent Rules:** `docs/branching-strat.md`, `AGENTS.md`.
