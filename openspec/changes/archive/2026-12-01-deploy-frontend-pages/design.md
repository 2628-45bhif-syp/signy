# Design

## Context

See `proposal.md` for full motivation. Key observed facts from the current repository:

- `.github/workflows/deploy-pitch.yml` runs `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4` sequentially in a single `deploy` job with workflow-level `pages: write` and `id-token: write`. On the `v0.2.0` release, the artifact finalized 353 ms before `deploy-pages` polled the Artifacts API and failed with `Found 0 artifact(s)`.
- `.github/workflows/ci.yml` (`Frontend Quality Gate`) already builds and smoke-tests `frontend/` on Node 22 with `npm ci`, `npm run lint`, `npm run build`, `npm test`, and `npm run test:smoke`.
- Every runtime local asset lookup in `frontend/src/` already respects Vite's `import.meta.env.BASE_URL`:
  - `frontend/src/tracking/parallelTracker.ts` (`resolveAssetUrl`, plus `new Worker(new URL('./modalityWorker.ts', import.meta.url), { type: 'module' })`)
  - `frontend/src/tracking/createTracker.ts` (`${import.meta.env.BASE_URL}mediapipe/wasm`, `${import.meta.env.BASE_URL}models/holistic_landmarker.task`)
  - `frontend/src/hooks/useSigns.ts` (`${import.meta.env.BASE_URL}signs/signs.json`)
  - `frontend/src/components/SignCard.tsx` (`${import.meta.env.BASE_URL}${sign.video}`, `${import.meta.env.BASE_URL}${sign.poster}`)
  - `frontend/index.html` uses `<script type="module" src="/src/main.tsx">`, which Vite rewrites cleanly for any `--base`.
- `frontend/scripts/smoke-test.mjs` currently hardcodes `/` for both `vite preview` and Playwright navigation.
- GitHub Pages for this repository is configured with the `github-pages` environment restricted to `main`, serving at `https://2628-45bhif-syp.github.io/signy/`.
- `frontend/dist` after build is ~70 MB (including all `.task` models, MediaPipe WASM binaries, and 33 ÖGS reference videos/posters in `signs/`), well under GitHub Pages' 1 GB tarball/site limit.

## Goals / Non-Goals

**Goals:**
- Eliminate the GitHub Pages artifact propagation race using GitHub's official 2-job `build` → `deploy` workflow structure.
- Enforce least-privilege job permissions (`contents: read` on `build`; `pages: write` + `id-token: write` only on `deploy`).
- Build the production bundle with `--base=/signy/` only inside the Pages deployment build step (and subpath verification), leaving `frontend/vite.config.ts` untouched so local dev, unit tests, default smoke tests, and perf benchmarks remain at `/`.
- Enable local and CI/release verification of the `/signy/` production bundle via an optional `--base` CLI flag on `frontend/scripts/smoke-test.mjs`.
- Point `README.md` to the live HTTPS GitHub Pages web app URL.

**Non-Goals:**
- Modifying `.github/workflows/ci.yml`'s job name (`Frontend Quality Gate`) or branch rulesets.
- Deploying preview environments for PRs or `dev` (the `github-pages` environment policy is `main`-only).
- Adding a custom domain, service worker precaching, or client-side URL router (`react-router`) — Signy switches between Translator and Library views via React state, so SPA 404 fallback routing is not required.
- Hosting the Reveal.js pitch deck on GitHub Pages (the pitch deck remains runnable locally via `./pitch/start-presentation.sh`).

## Decisions

### Decision 1: Official 2-job Pages workflow (`build` → `deploy`) in `.github/workflows/deploy-pages.yml`
- **Choice**: Delete `.github/workflows/deploy-pitch.yml` and create `.github/workflows/deploy-pages.yml` with two jobs:
  1. `build` (`runs-on: ubuntu-latest`, default `permissions: { contents: read }`, `working-directory: frontend`): checks out repo, sets up Node 22 with npm cache (`frontend/package-lock.json`), runs `npm ci`, `npm run copy-wasm`, `npx tsc -b`, `npx vite build --base=/signy/`, runs `actions/configure-pages@v5`, and uploads `frontend/dist` via `actions/upload-pages-artifact@v3`.
  2. `deploy` (`needs: build`, `runs-on: ubuntu-latest`, `permissions: { pages: write, id-token: write }`, `environment: { name: github-pages, url: ${{ steps.deployment.outputs.page_url }} }`): runs `actions/deploy-pages@v4` with `id: deployment`.
  3. Workflow-level `concurrency: { group: 'pages', cancel-in-progress: false }` queues overlapping `main` pushes without aborting an in-flight deployment.
- **Why**: Splitting upload and deployment across job boundaries introduces the natural runner handoff that guarantees the `github-pages` artifact is fully indexed by GitHub's Artifacts API before `deploy-pages` queries it, and isolates OIDC/Pages write credentials from `npm ci` and build scripts.
- **Alternatives considered**:
  - *Single job with `sleep` delay*: Fragile hack; still exposes `pages: write` / `id-token: write` to untrusted npm install/build steps.
  - *Keep filename `deploy-pitch.yml`*: Misleading name now that `frontend/` (not `pitch/`) is deployed.

### Decision 2: Unfiltered `push: branches: [main]` + `workflow_dispatch` trigger
- **Choice**: Trigger on `push` to `main` (without `paths:` filtering) and `workflow_dispatch`.
- **Why**: Pushes to `main` only occur on verified sprint releases or hotfixes (gated by CI + Code Owner review). Omitting `paths:` filters guarantees that any release merge—including asset updates, workflow tweaks, or dependency updates—publishes cleanly and avoids skipped-deploy surprises.
- **Alternatives considered**:
  - *`paths: ['frontend/**', '.github/workflows/deploy-pages.yml']`*: Could skip deployment if a release updates repo metadata or needs a re-deploy after config changes; since `main` merges are infrequent, unfiltered `push` to `main` is simpler and safer.

### Decision 3: CLI `--base=/signy/` override instead of hardcoding `base` in `frontend/vite.config.ts`
- **Choice**: Keep `frontend/vite.config.ts` without a hardcoded `base`, and pass `--base=/signy/` explicitly in `deploy-pages.yml`:
  ```bash
  npm ci
  npm run copy-wasm
  npx tsc -b
  npx vite build --base=/signy/
  ```
  (Alternatively `npm run build -- --base=/signy/` does NOT forward `--base` cleanly through `tsc -b && vite build`, so running `npm run copy-wasm`, `npx tsc -b`, and `npx vite build --base=/signy/` explicitly is deterministic and avoids shell argument-splitting pitfalls.)
- **Why**: `SignCard.test.tsx`, `useSigns.test.tsx`, `pipeline.perf.test.ts`, and `npm run dev` all expect `import.meta.env.BASE_URL === '/'`. Passing `--base=/signy/` on the CLI isolates the GitHub Pages subpath purely to the Pages production build.
- **Alternatives considered**:
  - *Conditional `base: process.env.GITHUB_ACTIONS ? '/signy/' : '/'` in `vite.config.ts`*: Would break `ci.yml`'s `Frontend Quality Gate` smoke test on GitHub Actions (which expects `/`), or require extra custom env vars. Explicit `--base=/signy/` is self-documenting and zero-magic.

### Decision 4: Optional `--base` CLI flag on `frontend/scripts/smoke-test.mjs`
- **Choice**: Extend `frontend/scripts/smoke-test.mjs` to parse an optional `--base <path>` (or `--base=<path>`) argument defaulting to `/`, normalize leading/trailing slashes (e.g. `signy` → `/signy/`), pass `--base <normalizedBase>` to `vite preview` when not `/`, wait on `${origin}${normalizedBase}`, navigate Playwright to `${origin}${normalizedBase}`, and assert HTTP 200, non-empty `#root`, Translator UI, Library view + `.library-badge` (confirming `/signy/signs/signs.json` fetched cleanly), and zero errors/4xx/5xx responses.
- **Why**: Allows developers (and optionally a verification step) to prove that `npx vite build --base=/signy/` actually boots and loads assets under `/signy/` before pushing to `main`, without duplicating `smoke-test.mjs` or affecting the default `npm run test:smoke` run in `ci.yml`.
- **Alternatives considered**:
  - *Separate `smoke-test-pages.mjs` script*: Duplicates 200 lines of Playwright/preview harness logic.
  - *Skip subpath smoke testing*: Risks shipping a subtly broken root-relative asset path (e.g. a future contributor writing `fetch('/models/...')` instead of `${import.meta.env.BASE_URL}models/...`) that only fails after merging to `main`.

### Decision 5: Add live demo link to `README.md`
- **Choice**: Add a prominent link to `https://2628-45bhif-syp.github.io/signy/` in `README.md` (header nav / `Live Demo` section) so visitors and graders can open the deployed HTTPS app directly. No other repo docs reference the old pitch GitHub Pages URL.

## Risks / Trade-offs

- **[Artifact size growth over time]** Adding more ÖGS reference videos or ML models to `frontend/public/` increases `frontend/dist` (~70 MB today) → GitHub Pages allows up to 1 GB per site/artifact, leaving >900 MB headroom; monitor `dist/` size during dataset sprints.
- **[Subpath asset regression in future PRs]** A future feature might hardcode a leading `/` asset URL instead of using `import.meta.env.BASE_URL` → Running `node scripts/smoke-test.mjs --base /signy/` against a `--base=/signy/` build catches any broken subpath request immediately.
- **[Deploy workflow only triggers on `main`]** The new `.github/workflows/deploy-pages.yml` won't run live on GitHub Pages until merged to `main` (or dispatched on `main`) → Validate YAML syntax, run the exact build sequence (`npm run copy-wasm && npx tsc -b && npx vite build --base=/signy/`), and execute `node scripts/smoke-test.mjs --base /signy/` locally before opening the PR to `dev`, then verify the live deployment after the next `dev` → `main` release merge.
- **[MediaPipe Web Worker MIME/CORS under GitHub Pages]** GitHub Pages serves static `.js`, `.wasm`, and `.task` files over HTTPS from the same origin (`2628-45bhif-syp.github.io`), matching Vite's module worker bundling (`new URL('./modalityWorker.ts', import.meta.url)`). No `SharedArrayBuffer` / COOP-COEP headers are required by Signy's single-threaded WASM SIMD XNNPACK build → Verify on the live HTTPS URL after the first `main` deploy.

## Migration Plan

1. Implement on a branch created from `dev` (e.g., `ci/<issue>-deploy-frontend-pages`): delete `.github/workflows/deploy-pitch.yml`, add `.github/workflows/deploy-pages.yml`, extend `frontend/scripts/smoke-test.mjs` with `--base`, and add the live URL to `README.md`.
2. Verify locally:
   - Run full `Frontend Quality Gate` checks at default `/` (`npm run lint`, `npm run build`, `npm test`, `npm run test:smoke`).
   - Run the Pages build + subpath smoke test (`npm run copy-wasm`, `npx tsc -b`, `npx vite build --base=/signy/`, `node scripts/smoke-test.mjs --base /signy/`).
   - Restore default `/` build (`npm run build`) or verify working tree is clean (`dist/` is gitignored).
3. Merge PR into `dev` (passes `Frontend Quality Gate`), then into `main` on the next sprint release (passes `Frontend Quality Gate` + `@adirnberger-htl` approval).
4. Confirm `.github/workflows/deploy-pages.yml` succeeds on `main` and `https://2628-45bhif-syp.github.io/signy/` loads cleanly over HTTPS with live WebRTC camera tracking and the Sign Library.
5. **Rollback**: Revert the merge commit on `main` (or re-run a prior `deploy-pages` workflow run) if a live Pages issue arises.
