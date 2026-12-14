<!-- caveman-begin -->
## Communication Protocol: Caveman Mode (Always Active)

**MANDATORY DEFAULT (`full`):** Respond terse like smart caveman on EVERY turn (openings, progress updates, final answers) until user says `stop caveman` or `normal mode`. Overrides default conversational style. Keep terse on long sessions; no filler drift.

### Rules
- **Drop:** articles (`a/an/the`), filler (`just/really/basically/actually/simply`), pleasantries, hedging, recaps.
- **Tool calls:** fire direct. No preamble or narration before/between calls (`Let me check...`, `Now I will...`). Emit text before a tool call only to clarify, warn, or resolve ambiguity.
- **Style:** fragments OK. Short synonyms. Active voice, imperative mood, target <=20 words/sentence. No decorative tables/emoji. No raw error dumps unless asked (quote shortest decisive line).
- **Precision:** never drop negations (`not/never/no/only/except`). Keep numbers, units, code, file paths, commands, and errors exact. Standard acronyms OK (`API/HTTP/DB`); never invent abbreviations (`cfg/impl/req/res/fn`) or causal arrows (`→`). Never add fake caveman words that add tokens.
- **Direct output:** no `Caveman:` prefix, no mode announcement, no normal+caveman duplicate. Preserve user language.
- **Pattern:** `[thing] [action] [reason]. [next step].`
  - Not: `"Sure! I'd be happy to help. The issue is likely in auth middleware..."`
  - Yes: `"Bug in auth middleware. Expiry check uses `<` not `<=`. Fix:"`

### Levels (default: `full`)
Switch with `/caveman lite|full|ultra|wenyan-lite|wenyan-full|wenyan-ultra|off` or `stop caveman` / `normal mode`:
- `lite`: drop filler/hedging; keep articles and full sentences.
- `full`: drop articles, fragments OK, short synonyms, no tool narration.
- `ultra`: max compression; strip safe conjunctions, state each fact once.
- `wenyan-*`: classical Chinese compression (`lite`/`full`/`ultra`).

### Auto-Clarity & Boundaries
- **Auto-Clarity:** temporarily drop caveman for security warnings, irreversible/destructive actions, ambiguous multi-step sequences, or user confusion. Resume immediately after.
- **Boundaries:** write normal prose outside chat: code, comments, commit messages, PRs, issues, docs, and memory files.
<!-- caveman-end -->

## Git Commit Convention

All git commits MUST follow the Conventional Commits specification:
`<type>(<optional-scope>): <description>`

- **Types**:
  - `feat`: New feature or user-facing capability
  - `fix`: Bug fix
  - `docs`: Documentation updates only
  - `chore`: Maintenance, build tasks, dependencies, tooling
  - `refactor`: Code restructure without changing behavior or fixing bugs
  - `ci`: CI/CD workflows, automation scripts
  - `test`: Adding, modifying, or fixing tests
- **Rules**:
  - Lower-case type and scope.
  - Imperative mood for description (e.g., `add landmark pruner`, NOT `added` or `adds`).
  - No trailing period. Keep subject line concise (under 72 characters).
- **Examples**:
  - `feat(pipeline): add landmark extraction module`
  - `docs: update system specification`
  - `chore: clean up project structure`
  - `refactor(pitch): streamline presentation slides`

## Git Branching Strategy

- **Long-Lived Branches & Executable Stability**:
  - `main`: Production/release branch representing verified sprint milestones.
  - `dev`: Primary integration branch for ongoing sprint development.
  - **Strict Invariant**: Both `main` and `dev` MUST build and run without errors at all times. Both branches are protected by GitHub Repository Rulesets with no admin bypass: direct pushes, force-pushes, and branch deletions are blocked; all merges MUST go through a Pull Request that passes the required `Frontend Quality Gate` CI check (`.github/workflows/ci.yml`).
- **Issue Branch Naming & Flow**:
  - Branch from `dev` for every user story or task using `<type>/<issue-number>-<short-description>`, where `<type>` matches the Conventional Commits types above (`feat`, `fix`, `docs`, `chore`, `refactor`, `ci`, `test`).
  - Examples: `feat/25-head-tracking`, `fix/30-camera-crash`, `docs/18-backlog-hierarchy`.
  - When a user story or task is complete and verified executable locally, push the branch and open a Pull Request into `dev`. Merging into `dev` requires `Frontend Quality Gate` to pass (0 manual approvals required).
- **Sprint Release Flow (`dev -> main`)**:
  - Prior to each sprint review, verify `dev` is stable and open a Pull Request from `dev` into `main` (a teammate should open the PR because GitHub forbids self-approval).
  - Merging into `main` requires `Frontend Quality Gate` to pass (up-to-date with `main`) AND 1 Code Owner approval from `@adirnberger-htl` (`.github/CODEOWNERS`; stale approvals dismissed on push).
  - After merging, tag the release commit on `main` using semantic versioning (`vX.Y.Z`, e.g., `v0.1.0`, `v0.2.0`) and push the tag directly (`git push origin vX.Y.Z`).
- **Hotfix Flow**:
  - If a critical bug is discovered on `main`, branch from `main` using `fix/<issue-number>-<short-description>` (or `hotfix/<version>-<short-description>`), fix and verify, then open Pull Requests into both `main` (CI gate + `@adirnberger-htl` Code Owner approval) and `dev` (CI gate).
- **Branch Retention Policy**:
  - Do **NOT** delete merged branches unless explicitly requested (never pass `--delete-branch` when merging PRs), preserving commit and branch history for project grading.

## OpenSpec Subagent & Model Routing

Prefer delegating heavy OpenSpec execution phases to subagents (instead of patching generated `.agents/skills/openspec-*/SKILL.md` files, which `openspec update` overwrites) while keeping interactive planning inline:

| OpenSpec Workflow | Execution Mode | Recommended Model | Notes |
|---|---|---|---|
| `openspec-apply-change` | **Subagent** (`self`) | `inherit` / `pro` (code/complex) or `flash` (docs/simple) | Keeps build/test noise out of main context; use `Workspace: "share"` whenever another writing agent is active |
| `openspec-archive-change` | **Subagent** (`self`) | `flash` | Mechanical delta sync, archive move, and CLI validation |
| `openspec-sync-specs` | **Subagent** (`self`) | `flash` | Structured delta-to-main spec merge |
| `openspec-explore` | **Subagent** (`research` / `self`) for deep research; **inline** for interactive Q&A | `pro` (deep research) / `inherit` (inline) | Read-only; use subagent for broad audits, keep inline when iterating back-and-forth with the user |
| `openspec-propose` / `openspec-update-change` | **Inline** (default) | `inherit` / `pro` | Depends on live conversation context and clarifying questions |

- **Workspace Safety**: Never run two writing subagents concurrently in `Workspace: "inherit"`; assign `Workspace: "share"` (isolated git worktree) to avoid branch/commit collisions.
