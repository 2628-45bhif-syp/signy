# Branching Strategy

Make sure to use the branching strategy correctly as stated here (@adirnberger-htl) and enforced in `AGENTS.md`:

## Git-Flow Reference Diagram
Look at [5.1.2. Branching-Strategies](https://2526-3bhif-syp.github.io/2526-3bhif-syp-lecture-notes/#:~:text=5%2E1%2E2%2E%20Branching%2DStrategies) for general Git-Flow background.

![alt text](https://2526-3bhif-syp.github.io/2526-3bhif-syp-lecture-notes/images/gitflow_diagram_gfg.png)

## Unified Workflow Rules

### 1. Long-Lived Branches (`main` and `dev`)
- `dev` is the primary integration branch we work from and merge completed work into.
- `main` is the production/release branch presented at sprint reviews.
- **Executable Invariant:** Both `main` and `dev` **must build and run at all times**. Both branches are protected by GitHub Repository Rulesets with no admin bypass: direct pushes, force-pushes, and branch deletions are blocked, and every merge must go through a Pull Request that passes the required `Frontend Quality Gate` CI check (`.github/workflows/ci.yml`: `npm ci`, lint, typecheck + production build + `dist/` asset verification, automated tests, and headless browser smoke test).

### 2. Issue Branches (`<type>/<issue-number>-<short-description>`)
- Whenever we begin work on a user story or task, create a new branch off `dev`.
- Use the naming convention `<type>/<issue-number>-<short-description>`, where `<type>` matches our Conventional Commit types (`feat`, `fix`, `docs`, `chore`, `refactor`, `ci`, `test`).
  - Examples: `feat/15-mediapipe-tracking`, `feat/25-head-tracking`, `fix/30-camera-crash`, `docs/18-backlog-hierarchy`.
- Once the task or user story is finished and verified executable locally, push the branch and open a Pull Request targeting `dev`.
- **Merging into `dev`:** Requires the `Frontend Quality Gate` CI check to pass (0 manual review approvals required). Once green, merge the PR without deleting the source branch.

### 3. Sprint Releases (`dev -> main`)
- Prior to each sprint review, once all agreed sprint features on `dev` are complete and verified, open a Pull Request from `dev` into `main`.
- **Merging into `main`:** Requires the `Frontend Quality Gate` CI check to pass (with branch up-to-date against `main`) **and** at least 1 approving review from the Code Owner (`@adirnberger-htl`, configured in `.github/CODEOWNERS`). Stale approvals are dismissed on new pushes.
  - **Self-approval note:** Because GitHub forbids a PR author from approving their own Pull Request, a teammate should open the `dev -> main` sprint release PR so `@adirnberger-htl` can review, approve, and merge it.
- After the PR is merged into `main`, tag the release commit on `main` with a semantic version tag (`vX.Y.Z`, e.g., `v0.1.0`, `v0.2.0`) and push the tag directly (`git push origin vX.Y.Z` — tag pushes are not blocked by the branch rulesets).

### 4. Hotfixes
- In case a critical bug is found on `main`, create a hotfix branch off `main` (`fix/<issue-number>-<short-description>` or `hotfix/<version>-<short-description>`).
- As soon as the bug is fixed and verified, open Pull Requests to merge the hotfix branch into both `main` (passing `Frontend Quality Gate` + `@adirnberger-htl` Code Owner approval) and `dev` (passing `Frontend Quality Gate`).

### 5. Branch Retention Policy
- Make sure **not to delete** merged branches unless explicitly needed (keep GitHub's auto-delete-on-merge disabled and never pass `--delete-branch`), so full contribution and branch history remains visible for project grading.
