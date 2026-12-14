# Proposal

## Why

The current `.github/workflows/deploy-pitch.yml` workflow deploys only the static Reveal.js `pitch/` slides in a single GitHub Actions job, which hits an artifact propagation race (`actions/upload-pages-artifact@v3` finalized artifact `14912305585` only 353 ms before `actions/deploy-pages@v4` queried the Artifacts API and failed with `Found 0 artifact(s)` on the `v0.2.0` release). Replacing it with a 2-job GitHub Pages workflow that builds and deploys the actual `frontend/` React/MediaPipe web application fixes the deployment race and publishes the live Signy app over HTTPS (`https://2628-45bhif-syp.github.io/signy/`), enabling real desktop and mobile WebRTC camera testing on verified `main` releases.

## What Changes

- **Remove** `.github/workflows/deploy-pitch.yml` (the broken single-job pitch deck deployment).
- **Add** `.github/workflows/deploy-pages.yml` using GitHub's official 2-job Pages deployment pattern (`build` → `deploy` with `needs: build`), restricting `pages: write` and `id-token: write` permissions to the `deploy` job only.
- **Trigger** deployments on `push` to `main` (unfiltered so every verified release merged to `main` publishes the latest frontend) and `workflow_dispatch`, matching the existing `github-pages` environment branch policy (`main`).
- **Build** `frontend/` for the GitHub Pages project subpath by passing `--base=/signy/` at build time (`npm ci`, `npm run copy-wasm`, `npx tsc -b`, `npx vite build --base=/signy/`) without hardcoding `/signy/` in `frontend/vite.config.ts`, keeping local dev, unit tests, smoke tests, and perf benchmarks at `/`.
- **Upload & Deploy** `frontend/dist` (including `index.html`, MediaPipe WASM binaries, `.task` models, and `signs/` reference media) via `actions/upload-pages-artifact` and `actions/deploy-pages`.
- **Extend** `frontend/scripts/smoke-test.mjs` with an optional `--base` flag (defaulting to `/`) so the `/signy/` production build can be smoke-tested in headless Chromium (verifying subpath asset URLs, WASM/model files, and zero 4xx/5xx responses) without changing default `/` test behavior.
- **Update** `README.md` to reference the live HTTPS GitHub Pages web app URL (`https://2628-45bhif-syp.github.io/signy/`).

## Capabilities

### New Capabilities

_(None — extends the existing CI/release automation capability.)_

### Modified Capabilities

- `ci-quality-gate`: Add automated GitHub Pages deployment requirements for verified `main` releases (2-job `build` → `deploy` pipeline, subpath `/signy/` build artifact, least-privilege job permissions, and subpath browser smoke verification).

## Impact

- **Workflows**: Deletes `.github/workflows/deploy-pitch.yml`; adds `.github/workflows/deploy-pages.yml`. `.github/workflows/ci.yml` (`Frontend Quality Gate`) remains unchanged in name and behavior.
- **Frontend tooling**: `frontend/scripts/smoke-test.mjs` gains an optional `--base` CLI option (default `/`); `frontend/vite.config.ts` and all runtime source files remain unchanged because `frontend/src/` already resolves local assets through `import.meta.env.BASE_URL`.
- **GitHub Pages site**: `https://2628-45bhif-syp.github.io/signy/` transitions from the static Reveal.js pitch deck to the full offline-capable Signy frontend PWA (~70 MB `frontend/dist` artifact, well within GitHub Pages' 1 GB artifact limit).
- **Documentation**: `README.md` links to the live HTTPS deployment.
