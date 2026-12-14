# Tasks

## 1. Branch & Frontend ESLint Hygiene

- [x] 1.1 Create feature branch `ci/branch-protection-gate` off `dev` and verify `git branch --show-current` outputs `ci/branch-protection-gate`
- [x] 1.2 Install ESLint flat-config dependencies (`eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `globals`) in `frontend/`, create `frontend/eslint.config.js` covering `src/**/*.{ts,tsx}`, add `"lint": "eslint src"` to `frontend/package.json`, and verify `npm run lint` executes cleanly
- [x] 1.3 Resolve any existing lint violations in `frontend/src/` without altering runtime behavior and verify `npm run lint` and `npm test` both exit 0

## 2. Built-App Asset Check & Playwright Smoke Test

- [x] 2.1 Create `frontend/scripts/smoke-test.mjs` verifying required files in `frontend/dist/` (`index.html`, MediaPipe WASM binaries, `.task` models, `signs/signs.json`), launching `vite preview` + headless Chromium (`--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`), asserting HTTP 200 on `/`, non-empty `#root` mount, switching to the Library view, zero `pageerror` / `console.error`, and zero `4xx`/`5xx` local asset responses
- [x] 2.2 Add `"test:smoke": "node scripts/smoke-test.mjs"` to `frontend/package.json` and verify `npm run build && npm run test:smoke` passes locally with exit code 0

## 3. GitHub Actions CI Workflow & CODEOWNERS

- [x] 3.1 Create `.github/workflows/ci.yml` with a single job named `Frontend Quality Gate` running on `pull_request` and `push` for `dev` and `main` (without workflow-level `paths:` filtering) that executes `npm ci`, `npm run lint`, `npm run build`, `npm test`, Playwright Chromium setup, and `npm run test:smoke`, and verify valid YAML syntax
- [x] 3.2 Create `.github/CODEOWNERS` assigning `* @adirnberger-htl` and verify GitHub CODEOWNERS format (`* @adirnberger-htl`)

## 4. Branching Documentation & Agent Rules Sync

- [x] 4.1 Update `docs/branching-strat.md` to document PR-gated merges into `dev` (CI gate required, 0 approvals) and `main` (CI gate + `@adirnberger-htl` Code Owner approval, including the note that a teammate opens `dev -> main` PRs due to GitHub's no-self-approval rule) while preserving branch retention and `vX.Y.Z` tag pushes, and verify `git diff docs/branching-strat.md` is clear and accurate
- [x] 4.2 Update `AGENTS.md` Git Branching Strategy section to match `docs/branching-strat.md` (PR-gated merges into `dev` and `main`, required CI gate, Code Owner approval on `main`) and verify both documents are consistent

## 5. CI Verification & GitHub Ruleset Activation

- [x] 5.1 Run full local quality gate (`cd frontend && npm ci && npm run lint && npm run build && npm test && npm run test:smoke`), commit and push `ci/branch-protection-gate`, open a PR to `dev`, and verify `Frontend Quality Gate` passes on GitHub Actions
- [x] 5.2 Merge the green PR into `dev` (retaining branch `ci/branch-protection-gate`) and verify `dev` shows a green `Frontend Quality Gate` run on GitHub
- [x] 5.3 Create and activate GitHub Repository Rulesets `Protect dev` (PR required, `Frontend Quality Gate` required, 0 approvals, no force-push/delete, empty bypass list) and `Protect main` (PR required, `Frontend Quality Gate` required, 1 Code Owner approval, dismiss stale reviews, no force-push/delete, empty bypass list) via `gh api`, and verify both rulesets are active via `gh api repos/2628-45bhif-syp/signy/rulesets`
