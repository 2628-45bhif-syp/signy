# ci-quality-gate Specification

## Purpose

Ensures that the `dev` and `main` branches remain continuously clean, buildable, tested, and bootable by running an automated quality gate on every pull request and enforcing branch rulesets (including Code Owner approval on `main`).

## Requirements

### Requirement: Automated Frontend Hygiene, Build, and Test Gate
The system SHALL run an automated CI verification pipeline on every pull request targeting `dev` or `main` (and on pushes to `dev` and `main`) that installs dependencies cleanly from the lockfile, runs static lint hygiene checks, performs strict TypeScript compilation and a production bundle build, validates required offline runtime assets in the build output, and executes the existing automated test suite.

#### Scenario: Clean pull request passes all build, lint, and test checks
- **WHEN** a pull request targeting `dev` or `main` has valid TypeScript types, zero lint errors, a clean production build containing the app entrypoint and local tracking assets, and all automated tests passing
- **THEN** the CI gate reports a passing status check on the pull request

#### Scenario: Pull request with type, lint, asset, or test failure fails the gate
- **WHEN** a pull request introduces a TypeScript compilation error, a lint violation, a broken production bundle or missing required build asset, or a failing automated test
- **THEN** the CI gate exits with a non-zero status and reports a failing status check that blocks merging

#### Scenario: Documentation-only pull request still completes the required status check
- **WHEN** a pull request targeting `dev` or `main` modifies only documentation or non-frontend files
- **THEN** the CI workflow still runs and reports a passing required status check so the pull request is not stuck waiting indefinitely

### Requirement: Built Application Browser Smoke Verification
The system SHALL verify that the compiled production web application boots cleanly in a real headless browser without requiring a physical camera, asserting HTTP 200 on the root route, non-empty application shell rendering, zero uncaught page exceptions, zero console errors, and zero failed local asset requests.

#### Scenario: Built application renders cleanly in headless browser
- **WHEN** the production build output is served locally and loaded in a headless browser
- **THEN** the root document returns HTTP 200, the application root container mounts visible UI content, no uncaught page errors or console errors occur, and no local asset requests return HTTP 4xx or 5xx responses

#### Scenario: Runtime boot crash or missing local asset fails smoke verification
- **WHEN** the built application throws an uncaught runtime exception during startup, logs a console error, fails to mount content in the root container, or requests a missing local asset (HTTP 404/500)
- **THEN** the smoke verification exits with a non-zero status and fails the CI gate

### Requirement: Enforced Branch Protection Rulesets on `dev` and `main`
The repository SHALL enforce server-side branch rulesets on both `dev` and `main` with no admin bypass, blocking direct pushes, force-pushes, and branch deletions, requiring pull requests with the passing CI quality gate before merge, requiring zero review approvals on `dev`, and requiring at least one Code Owner approval from `@adirnberger-htl` on `main`, while preserving merged branch retention and semantic version tag pushes on `main`.

#### Scenario: Direct push to `dev` or `main` is rejected even for repository admins
- **WHEN** any contributor (including a repository admin) attempts to push commits directly to `dev` or `main`, force-push, or delete either branch
- **THEN** GitHub rejects the operation

#### Scenario: Pull request to `dev` merges once CI gate passes
- **WHEN** a pull request targeting `dev` passes the required CI quality gate status check
- **THEN** the pull request can be merged without requiring manual review approvals, and the source branch is retained after merge

#### Scenario: Pull request to `main` requires CI gate and Code Owner approval
- **WHEN** a pull request targeting `main` passes the CI quality gate but has not been approved by `@adirnberger-htl`
- **THEN** merging into `main` remains blocked until `@adirnberger-htl` submits an approving review

#### Scenario: Sprint release tag push on `main` succeeds
- **WHEN** a semantic version tag (`vX.Y.Z`) is pushed for a merged release commit on `main`
- **THEN** the tag push succeeds without being blocked by the branch rulesets

### Requirement: Synchronized Branching Strategy Documentation
The project's branching documentation and agent rules SHALL accurately describe the PR-gated workflow for merging into `dev` and `main`, the required CI quality gate, and the Code Owner approval requirement on `main`.

#### Scenario: Contributor checks branching rules
- **WHEN** a developer or agent consults `docs/branching-strat.md` or `AGENTS.md`
- **THEN** both documents specify PR-based merges into `dev` (CI-gated) and `main` (CI-gated + `@adirnberger-htl` Code Owner approval), while retaining merged branches and semantic version tagging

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
