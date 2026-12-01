# Design

## Context

See `proposal.md` for motivation. Key observed constraints:
- Repository `2628-45bhif-syp/signy` is `public` → free GitHub Actions minutes and GitHub Repository Rulesets are available.
- Only `.github/workflows/deploy-pitch.yml` exists today (pitch-only); `frontend/` has no CI workflow and no linter.
- `frontend/package.json` already provides `npm run build` (`prebuild` `copy-wasm` → `tsc -b && vite build`), `npm test` (13 Vitest suites), and `playwright: ^1.65.1` in `devDependencies`.
- All 7 team members/instructors hold `admin` role on GitHub; `delete_branch_on_merge` is already `false`.

## Goals / Non-Goals

**Goals:**
- Provide a fast, reliable, zero-flake CI gate (`ci.yml`) covering install, lint, strict typecheck + prod build + `dist/` asset check, existing Vitest suite, and Playwright built-app boot smoke test.
- Enforce server-side protection on `dev` and `main` via GitHub Rulesets with empty admin bypass so the executable invariant cannot be broken by direct pushes.
- Require `@adirnberger-htl` Code Owner review specifically for merges into `main`.
- Keep workflow friction low on `dev` (0 approvals, 1-click merge once green) and preserve branch retention (`delete_branch_on_merge: false`).

**Non-Goals:**
- Writing new deep feature unit tests (existing 13 Vitest suites are run as-is).
- Running the heavy 60-frame MediaPipe performance benchmark (`npm run test:perf`) in the PR gate (headless CI runners have no hardware GPU and would hit SwiftShader latency).
- Installing client-side git hooks (`pre-push`/Husky) — explicitly deferred in favor of Option A (server-side enforcement).

## Decisions

### 1. ESLint Flat Config (`frontend/eslint.config.js`)
- **Choice:** ESLint v9 flat config with `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, and `globals` targeting `src/**/*.{ts,tsx}`.
- **Rationale:** Zero legacy `.eslintrc` debt, catches React hook dependency/rules bugs that `tsc -b` misses, runs in ~2–5s.
- **Alternative considered:** Biome (single tool) — skipped to stay aligned with standard React + TypeScript ESLint hooks rules already familiar to the team.

### 2. Built-App Asset Verification + Playwright Smoke Script (`frontend/scripts/smoke-test.mjs`)
- **Choice:** Single Node script invoked by `npm run test:smoke` (after `npm run build`):
  1. Verifies required files exist in `frontend/dist/`: `index.html`, `mediapipe/wasm/vision_wasm_internal.wasm`, `mediapipe/wasm/vision_wasm_module_internal.wasm`, `models/holistic_landmarker.task`, `models/hand_landmarker.task`, `models/face_landmarker.task`, `models/pose_landmarker_lite.task`, `signs/signs.json`.
  2. Spawns `npx vite preview --host 127.0.0.1 --port <port> --strictPort`, waits until HTTP 200, opens Chromium via `playwright` (using already-installed `playwright` devDep).
  3. Attaches listeners for `pageerror`, `console` (`error`), and `response` (`status >= 400` on local origin).
  4. Navigates to `/`, waits for `#root` to render non-empty text (and clicks the Library tab to verify both views mount cleanly without crashing), then cleanly shuts down browser and preview server in `finally`.
- **Rationale:** Tests the actual compiled production bundle (including worker chunk & Vite asset paths) in a real browser without needing a physical webcam. Note: camera permission fails cleanly in headless Chromium and renders the camera error card rather than throwing an uncaught exception; if `getUserMedia` logs a benign console error or MediaPipe worker fails in headless mode without webcam, we grant/mock a dummy stream or verify `LiveCamera` handles denied camera cleanly with zero `console.error`!
- **Alternative considered:** Vitest browser mode — heavier setup and doesn't serve the actual `vite build` production bundle from `dist/`.

### 3. Single Required CI Status Check (`.github/workflows/ci.yml`)
- **Choice:** One workflow (`CI`) with a single required job `frontend-gate` (name: `Frontend Quality Gate`) triggered on `pull_request` (branches: `[dev, main]`) and `push` (branches: `[dev, main]`), with **no workflow-level `paths:` filter**.
- **Steps in `frontend-gate`:**
  1. `actions/checkout@v4`
  2. `actions/setup-node@v4` (Node 22 LTS or 24 matching dev env, `cache: 'npm'`, `cache-dependency-path: frontend/package-lock.json`)
  3. `npm ci` (in `frontend/`)
  4. `npm run lint`
  5. `npm run build` (automatically runs `prebuild` → `copy-wasm` + `tsc -b && vite build`)
  6. `npm test`
  7. Install Playwright Chromium (`npx playwright install --with-deps chromium`, with browser cache keyed on `package-lock.json`)
  8. `npm run test:smoke`
- **Rationale:** One required check name (`Frontend Quality Gate`) keeps GitHub Ruleset configuration simple, atomic, and immune to docs-only PR deadlocks.

### 4. GitHub Rulesets + `.github/CODEOWNERS` (Option A)
- **Choice:** Create `.github/CODEOWNERS` with `* @adirnberger-htl` and configure two Repository Rulesets via GitHub REST API (`/repos/2628-45bhif-syp/signy/rulesets`):
  - **Ruleset 1 (`Protect dev`):** Target `refs/heads/dev`, enforcement `active`, `bypass_actors: []` (no admin bypass), rules:
    - `deletion` (block branch deletion)
    - `non_fast_forward` (block force-push)
    - `pull_request` (`required_approving_review_count: 0`, `dismiss_stale_reviews_on_push: false`, `require_code_owner_review: false`)
    - `required_status_checks` (`strict_required_status_checks_policy: false`, check context: `Frontend Quality Gate`)
  - **Ruleset 2 (`Protect main`):** Target `refs/heads/main`, enforcement `active`, `bypass_actors: []` (no admin bypass), rules:
    - `deletion`
    - `non_fast_forward`
    - `pull_request` (`required_approving_review_count: 1`, `dismiss_stale_reviews_on_push: true`, `require_code_owner_review: true`)
    - `required_status_checks` (`strict_required_status_checks_policy: true`, check context: `Frontend Quality Gate`)
- **Rationale:** Rulesets enforce all 7 `admin` accounts equally when `bypass_actors` is empty, while `CODEOWNERS` enforces `@adirnberger-htl` approval specifically on `main`. Because rulesets target `refs/heads/dev` and `refs/heads/main`, pushing release tags (`refs/tags/vX.Y.Z`) continues working seamlessly.

## Risks / Trade-offs

- **[Risk] Self-PR approval quirk on `main`:** GitHub forbids a PR author from approving their own PR. If `@adirnberger-htl` opens a `dev -> main` PR personally, GitHub blocks self-approval → **Mitigation:** Document in `docs/branching-strat.md` that a teammate opens the `dev -> main` sprint release PR so `@adirnberger-htl` reviews, approves, and merges it (and `@adirnberger-htl` retains full repo admin ability to adjust rulesets if ever blocked in an emergency).
- **[Risk] Headless Chromium console errors from missing webcam / WebRTC or MediaPipe telemetry:** `useCamera` calls `navigator.mediaDevices.getUserMedia(...)`, which fails in headless Chromium without a fake media device; `smoke-test.mjs` could falsely fail on expected `console.error` → **Mitigation:** Launch Chromium in `smoke-test.mjs` with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` (built-in Chromium synthetic video stream!), which also exercises the real `<video>` mount and tracker startup without hardware, AND explicitly verify no unexpected `console.error` / `pageerror` occurs!
- **[Risk] Bootstrap chicken-and-egg when enabling Rulesets before `ci.yml` is on `dev` / `main`:** Enabling rulesets *before* `ci.yml` and `.github/CODEOWNERS` land on `dev` & `main` would block the bootstrap PR itself → **Mitigation:** Follow strict rollout order: (1) implement & merge CI + lint + smoke + `CODEOWNERS` + docs via feature branch into `dev` (and sync to `main` or test first PR run so GitHub registers the `Frontend Quality Gate` check name), (2) activate `Protect dev` and `Protect main` rulesets immediately after the first green CI run confirms the exact check context name.

## Migration Plan

1. Implement ESLint, smoke test, `ci.yml`, `CODEOWNERS`, and updated docs on branch `ci/branch-protection-gate` off `dev`.
2. Run `npm run lint`, `npm run build`, `npm test`, and `npm run test:smoke` locally to verify zero errors.
3. Push branch and open a PR to `dev` to trigger `.github/workflows/ci.yml` and confirm `Frontend Quality Gate` passes on GitHub Actions.
4. Merge PR into `dev` (keeping branch per retention policy).
5. Create and activate the `Protect dev` and `Protect main` Repository Rulesets via `gh api` (and note `CODEOWNERS` takes effect on `main` once `dev` is merged into `main`).
6. Verify rulesets via `gh api repos/2628-45bhif-syp/signy/rulesets`.
7. **Rollback:** Disable or delete either ruleset via GitHub UI or `gh api -X DELETE repos/2628-45bhif-syp/signy/rulesets/<id>`.
