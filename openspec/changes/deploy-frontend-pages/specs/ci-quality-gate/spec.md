## ADDED Requirements

### Requirement: Automated Frontend GitHub Pages Deployment
The system SHALL automatically build and deploy the `frontend/` production web application to GitHub Pages (`https://2628-45bhif-syp.github.io/signy/`) using a two-stage (`build` then `deploy`) workflow triggered on pushes to `main` and manual `workflow_dispatch`, isolating Pages write and OIDC identity token permissions strictly to the `deploy` job and replacing the legacy single-job pitch deck deployment workflow.

#### Scenario: Verified release pushed to `main` deploys the frontend to GitHub Pages
- **WHEN** a verified release is merged and pushed to `main`
- **THEN** the `build` job installs dependencies cleanly from the lockfile, copies local MediaPipe WASM assets, type-checks and compiles the frontend bundle for the `/signy/` base path, uploads the complete `frontend/dist` artifact (entrypoint, bundles, Web Workers, MediaPipe WASM binaries, `.task` models, and `signs/` reference assets), and only after `build` succeeds does the `deploy` job publish that artifact to the `github-pages` environment

#### Scenario: Manual workflow dispatch publishes the frontend on demand
- **WHEN** a repository maintainer manually triggers the deployment workflow on `main` via `workflow_dispatch`
- **THEN** the two-stage `build` → `deploy` pipeline executes and publishes the built frontend application to GitHub Pages

#### Scenario: Pull requests and pushes to non-`main` branches do not deploy to GitHub Pages
- **WHEN** commits are pushed to `dev` or a feature branch, or a pull request is opened against `dev` or `main`
- **THEN** the GitHub Pages deployment workflow does not run

#### Scenario: Build job executes with least-privilege permissions before deploy begins
- **WHEN** the deployment workflow runs
- **THEN** the `build` job runs with read-only repository contents permission (without Pages write or OIDC token permissions) and completes artifact upload before the `deploy` job starts with `pages: write` and `id-token: write` scoped to the `github-pages` environment

#### Scenario: Default local development and CI builds remain rooted at `/`
- **WHEN** a developer or CI job runs standard frontend development, unit tests, performance benchmarks, or root production builds without specifying a subpath base
- **THEN** the application and its local asset URLs remain rooted at `/`

### Requirement: Subpath Production Build Smoke Verification
The system SHALL support running headless-browser smoke verification against a production bundle built for a non-root base path (such as `/signy/`), verifying HTTP 200 on the configured base URL, mounted application UI, Sign Library navigation, zero uncaught page errors, zero console errors, and zero failed local asset requests while preserving `/` as the default behavior.

#### Scenario: Subpath `/signy/` production build boots cleanly in headless browser
- **WHEN** the frontend is built with `--base=/signy/` and smoke verification is executed against the `/signy/` base path
- **THEN** the server responds with HTTP 200 on `/signy/`, the application shell renders visible content, switching to the Sign Library view loads the sign manifest under `/signy/`, and zero uncaught page errors, console errors, or HTTP 4xx/5xx local asset responses occur

#### Scenario: Broken or mis-prefixed subpath asset fails subpath smoke verification
- **WHEN** a bundle built for `/signy/` omits a required local asset or requests a local asset at an invalid path returning HTTP 4xx or 5xx
- **THEN** the subpath smoke verification exits with a non-zero status

#### Scenario: Default smoke verification continues to validate root `/` builds
- **WHEN** smoke verification is invoked without a base path override
- **THEN** it serves and validates the production bundle at `/` with no breaking change to existing CI or local workflows
