# Tasks

## 1. GitHub Pages Deployment Workflow

- [x] 1.1 Remove `.github/workflows/deploy-pitch.yml` and verify no remaining workflow deploys `pitch/` to GitHub Pages.
- [x] 1.2 Create `.github/workflows/deploy-pages.yml` implementing the 2-job GitHub Pages pipeline: triggers on `push` to `main` (unfiltered) and `workflow_dispatch`; workflow concurrency group `pages` with `cancel-in-progress: false`; `build` job with `contents: read` running Node 22, `npm ci`, `npm run copy-wasm`, `npx tsc -b`, `npx vite build --base=/signy/` in `frontend/`, `actions/configure-pages@v5`, and `actions/upload-pages-artifact@v3` for `frontend/dist`; `deploy` job with `needs: build`, `permissions: { pages: write, id-token: write }`, `environment: github-pages`, and `actions/deploy-pages@v4`. Verify YAML syntax parses cleanly and job permissions, triggers, and `needs` dependencies match `specs/ci-quality-gate/spec.md`.
- [x] 1.3 Update `README.md` to link to the live HTTPS GitHub Pages web app (`https://2628-45bhif-syp.github.io/signy/`) and confirm via grep that no stale references to `deploy-pitch.yml` or a pitch Pages URL remain in repository documentation.

## 2. Subpath Smoke Verification Support

- [x] 2.1 Extend `frontend/scripts/smoke-test.mjs` to accept an optional `--base <path>` / `--base=<path>` CLI flag defaulting to `/`, normalize leading and trailing slashes, forward `--base` to `vite preview` when non-root, and target `${origin}${basePath}` for readiness polling and Playwright navigation. Verify `cd frontend && npm run build && npm run test:smoke` still passes at `/` with zero errors.
- [x] 2.2 Run the GitHub Pages subpath build (`cd frontend && npm run copy-wasm && npx tsc -b && npx vite build --base=/signy/`) and verify `node scripts/smoke-test.mjs --base /signy/` passes in headless Chromium with HTTP 200 on `/signy/`, mounted Translator view, loaded Sign Library (`.library-badge`), and zero page/console errors or HTTP 4xx/5xx local asset requests.

## 3. End-to-End Gate Verification

- [x] 3.1 Confirm `frontend/vite.config.ts` is untouched and run the full `Frontend Quality Gate` sequence locally (`cd frontend && npm run lint && npm run build && npm test && npm run test:smoke`), verifying all checks pass cleanly.
