# CLAUDE.md

Go implementations of 383 trump card game algorithms (blackjack, poker, hearts, klondike, baccarat, ...). Run `go run ./cmd/trumpcards games --short` for the canonical list. Clean Architecture with CLI and Web GUI (React + Go REST API).

## Requirements

| Tool | Version |
|------|---------|
| [Go](https://go.dev/) | 1.27.x (`go.mod` declares `go 1.27.0`; Workers build with Go 1.27 and `GOEXPERIMENT=nojsonv2` (ADR-0043); `toolchain go1.27.5`) |
| [Node.js](https://nodejs.org/) | 26.x |
| [Bun](https://bun.sh/) | 1.4.4 |
| [jq](https://jqlang.github.io/jq/) | any (required by the `.claude/settings.json` commit-gate hooks — they silently no-op without it) |
| [Python](https://www.python.org/) | 3.x (required by the `.claude/settings.json` command guards — they silently no-op without it, except `git-restore-guard`, which then denies restore/checkout) |

## Package Manager Rule

**Always use `bun` instead of `npm`/`node`, and `bunx` instead of `npx`.** This project uses Bun as the sole JavaScript runtime, package manager, and script runner. Never invoke `node ./node_modules/...` directly — use `bun` or `bunx` instead.

## Commands

```sh
# Run games
go run ./cmd/trumpcards                    # Interactive mode (switch games with 'switch <game>')
go run ./cmd/trumpcards --start poker      # Interactive mode starting at poker (#1604)
go run ./cmd/trumpcards --lang en          # Interactive mode in English
go run ./cmd/trumpcards <game>             # Run a specific game (e.g., blackjack, poker, holdem)
go run ./cmd/trumpcards --lang en <game>   # Run in English
# Run `go run ./cmd/trumpcards games --short` for the canonical list of game names
# (the SSoT lives in `internal/infrastructure/games/registry.go`).
go run ./cmd/trumpcards games      # List all available games
go run ./cmd/trumpcards games --short  # List game names only (for scripting)
go run ./cmd/trumpcards games --search solitaire --short  # Search names, aliases, and descriptions
go run ./cmd/trumpcards games --category casino  # Filter by Cloudflare Worker binary-size bucket
go run ./cmd/trumpcards update     # Self-update to the latest version
go run ./cmd/trumpcards version    # Show version information (equivalent to --version)
go run ./cmd/trumpcards version --short  # Print version number only (machine-readable)
go run ./cmd/trumpcards help       # Show top-level help
go run ./cmd/trumpcards help blackjack  # Show help text for a specific game
go run ./cmd/trumpcards web        # Start REST API + web GUI server (via CLI)
go run ./cmd/trumpcards web --port 3000  # Start web server on custom port
go run ./cmd/trumpcards web --host 127.0.0.1  # Bind to localhost only
go run ./cmd/trumpcards web --open         # Start server and open browser (#1607)
go run ./cmd/trumpcards completion bash  # Generate shell completion script (bash/zsh/fish)
go run ./cmd/server                # Start REST API + web GUI server (direct)

# Test
go test -tags test ./...                                              # Run all Go tests
go test -tags test -coverprofile=coverage.out -covermode=set ./...    # Coverage report
for t in .claude/hooks/*.test.sh .agents/hooks/*.test.sh; do bash "$t" || echo "FAIL $t"; done  # Hook/guard self-tests (CI-gating; run after editing hooks)

# Format
goimports -w .               # Format and organize imports (use goimports, not gofmt; `./...` is a go tool pattern goimports does not accept)

# Lint
golangci-lint run --build-tags test ./...   # Run Go linter as CI does (must pass before commit)

# Frontend
cd frontend && bun install   # Install dependencies
cd frontend && bun run build # Build React app
cd frontend && bun run check # Biome lint + format check
cd frontend && bun run typecheck # TypeScript 7 type check (never bare `tsc` -- that is 5.9; see frontend/CLAUDE.md)
cd frontend && bun run test  # Run Vitest unit tests
cd frontend && bun run e2e   # Run Playwright E2E tests
cd frontend && bun run docs:generate  # Generate TypeDoc documentation

# Docker
docker build -t go_trumpcards .
docker run --rm -d -p 8080:8080 go_trumpcards
```

## Architecture

Clean Architecture: `infrastructure` -> `adapter` -> `usecase` -> `domain`. See [`docs/architecture.md`](docs/architecture.md) for full details.

## Testing

**Unit tests are mandatory. Every implementation must ship with tests in the same commit.**

**All code changes must follow the TDD cycle (Red-Green-Refactor).** See [`internal/CLAUDE.md`](internal/CLAUDE.md) and [`frontend/CLAUDE.md`](frontend/CLAUDE.md) for layer-specific TDD details.

### Coverage standard

**Branch coverage (C1) must be 80% or higher** for all packages except `cmd/` and `internal/infrastructure/` (Go) and for `frontend/src/{api,components,pages,utils}` (TypeScript). Focus testing effort on business logic and critical paths rather than exhaustively covering every conditional branch.

### Self-review checklist

Before marking any task complete:

1. All Go tests pass: `go test -tags test ./...`
2. Go lint passes: `golangci-lint run --build-tags test ./...`
3. Go files formatted: `goimports -w` on modified files
4. Frontend checks pass (if applicable): `cd frontend && bun run build && bun run check && bun run test`
5. Branch coverage is 80%+ for modified packages
6. GoDoc/TSDoc comments present on all new/modified exported symbols

### Detailed rules by layer

- [`internal/CLAUDE.md`](internal/CLAUDE.md) -- Go backend: test locations, mock pattern, deterministic test techniques, lint
- [`frontend/CLAUDE.md`](frontend/CLAUDE.md) -- Frontend: test locations, mock pattern, E2E testing, i18n

## Documentation Maintenance

When making code changes, update the relevant documentation **in the same commit**. The full change-type → docs-to-update mapping (games, CLI commands, Web API, ADRs, UML diagrams, GoDoc/TSDoc, etc.) lives in [`docs/documentation-maintenance.md`](docs/documentation-maintenance.md). Use commit type `docs` (or fold doc updates into the code commit). Never commit intermediate design docs — post them to the GitHub issue instead (ADRs are the exception; those belong in `docs/adr/`).

## Cloudflare Workers (WASM)

Games ship to fourteen Cloudflare Workers (`casino`, `classic`, `solo`, `extra`, `extra2`, `extra3`, `extra4`, `extra5`, `extra6`, `extra7`, `extra8`, `extra9`, `extra10`, `extra11`) as TinyGo WASM binaries. The compressed-size limit was removed on 2026-09-04; the current limit is 64 MiB uncompressed Total Upload for every plan, checked in CI by `bun scripts/check-worker-size.ts workers/<worker>`. Gzip is a reference value. The fourteen-worker split was made for the former 1 MB gzip limit and remains in place for now; see ADR-0049 for the rationale and measurements. The `Category` in the registry is a binary-size bucket, **not** a user-facing taxonomy: **put a new game in whichever worker has the smallest measured Total Upload.** `.claude/skills/rebucket-game/scripts/measure.sh` reports it for every worker, and a recent CI run's `tinygo-build` logs give the same figures without a local TinyGo. Size-based rebucketing is now very unlikely to be needed. Before paying for a TinyGo build, type-check the bucket boundary in seconds with `GOOS=js GOARCH=wasm go build -tags <worker> -o /dev/null ./cmd/workers/<worker>` — plain `go build ./...` cannot fail on a stranded symbol because every file is `!js || !wasm`. Adding/modifying a game touches 6 registration points (registry, `games_server.go`, the category sub-package, the `gameRegistry` CLI wiring in `internal/infrastructure/ui/GameManager.go`, the `games` array in `gameApi.ts`, and the `workerUrl` map in `gameExec.ts`) plus the per-category count assertions in `registry_test.go`. Skipping the doc updates now fails CI rather than only review: the README game table, `docs/games.md` and `api/openapi.yaml`'s root `tags:` block are each asserted against the registry. Full per-worker game list, the build-tag split rationale, and build commands: [`docs/cloudflare-workers.md`](docs/cloudflare-workers.md).

## New Game Addition Checklist

See [`docs/new-game-checklist.md`](docs/new-game-checklist.md) for the full checklist (backend, frontend, docs, verification).

## Git Workflow

- **`develop`**: Default branch; target for all PRs. `golangci-lint` and the CI suite run on push/PR. PRs run only the tests the diff can affect; pushes to `develop` run everything, so a red `develop` is fixed before the next merge — see [ADR-0050](docs/adr/0050-diff-based-pr-tests.md). CodeQL runs on push to `develop` (i.e. after the merge) and weekly — see [ADR-0034](docs/adr/0034-codeql-post-merge.md).
- **`master`**: Triggers automatic version bump, git tag, and GitHub Release.
- **Render**: The production service (`go_trumpcards`) deploys `master`, and only when a changed file matches its build filters. [`.github/render-build-filters.txt`](.github/render-build-filters.txt) records them. When the Docker build needs a new path, add it there **and** in Render: `render services update <service id> --confirm --build-filter-path <path> ... --build-filter-ignored-path <path>`, always with the whole list. CI compares the file with the `COPY` lines of the `Dockerfile`, but cannot see the setting in Render.
- **Required checks**: The `develop&master` ruleset requires the 12 jobs of `ci.yml` by name. When you rename a job or change a shard count, change the ruleset too; a name that no longer runs blocks every PR.
- **PR Summary**: When creating a PR, if there is an associated issue, the PR description must explicitly close the issue (e.g., `Closes #123`).

## Autonomous Merge Policy

`land-pr`, `improve-issue` and `new-game` are model-invocable, which means Claude can
run branch → PR → squash-merge without a slash command. That is deliberate, and this is
the authorisation it rests on — stated here rather than assumed, so it is discoverable
by any session and any contributor.

Claude may squash-merge a PR itself, without asking again, only when **all** of these hold:

1. the work was started by an explicit human invocation (`/improve-batch`, `/improve-issue`,
   `/new-game`, or a loop the user authorised in that session), **and**
2. `land-pr`'s gate passes in full — head-SHA match, zero pending, zero failing, and the
   check count above the floor (an empty check array satisfies every "all green" test), **and**
3. every review finding has been read and either fixed or answered in the PR.

Anything outside that needs a fresh go-ahead: a PR Claude did not open, a gate that is red
or still pending, an unaddressed review finding, or a merge into `master` (which triggers the
version bump, tag and release).

## Commit Message Format

All commit messages must follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>[optional scope]: <description>
```

**Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`

**Rules:**
- Lowercase description, no trailing period
- Imperative mood (e.g., "add feature" not "added feature")
- Breaking changes: `BREAKING CHANGE:` in footer or `!` after type/scope

## Workflow & Principles

### ADR-Driven Decision Making

- **Before starting any architectural change**, review relevant ADRs in [`docs/adr/`](docs/adr/) to understand past decisions and their rationale
- When a change contradicts or supersedes an existing ADR, update the ADR's status to `Superseded` and create a new ADR documenting the new decision
- ADR format: Status, Date, Context, Decision, Consequences (see [`docs/adr/README.md`](docs/adr/README.md))

#### ADR Litmus Test

Create an ADR only when **all three** of the following are true:

1. **Were alternatives seriously considered?** — If there was only one option, there is no "decision" to record
2. **Would reversing this decision require changes across multiple files/layers?** — If the impact is small, a commit message is sufficient
3. **Would a new team member 6 months from now ask "why is it done this way?"** — If the answer is obvious from the code, no record needed

Where to document design decisions that don't warrant an ADR:

| Case | Where to write |
|------|---------------|
| Design decisions for a new game | GitHub Issue comment or PR description |
| Reason for refactoring | Commit message body |
| UI design direction | GitHub Issue or PR description |

### Planning

- Get the user's approval on a plan before an architectural change (anything ADR-worthy).

### Core Principles

- Find the root cause; don't ship temporary fixes.
- Change only what the task needs, as simply as it allows.
- **Dead Code Cleanup**: When modifying code, always remove any dead code or dead files you encounter. Use `golang.org/x/tools/cmd/deadcode` for Go and `cd frontend && bun run deadcode` (knip) for TypeScript to identify unused code. Verify findings manually before deleting -- static analysis tools can produce false positives (e.g., interface implementations called via reflection, mock methods). Delete confirmed dead code in the same commit as your feature or fix.

## Design System

Always read [`DESIGN.md`](DESIGN.md) before making any visual or UI decisions. All font choices, colors, spacing, and aesthetic direction are defined there. Do not deviate without explicit user approval. In QA mode, flag any code that doesn't match DESIGN.md.

## Detailed Context

| Topic | File |
|-------|------|
| Architecture & key patterns | [`docs/architecture.md`](docs/architecture.md) |
| Shared safety hook distribution | Fix shared hooks in [repo-standards](https://github.com/yuta-yoshinaga/repo-standards), then import with `bash scripts/shared-hooks.sh sync <SHA>` (a commit on its `main`) |
| Architecture Decision Records | [`docs/adr/`](docs/adr/) |
| Documentation maintenance map (change type → docs to update) | [`docs/documentation-maintenance.md`](docs/documentation-maintenance.md) |
| Cloudflare Workers (per-worker game list, build) | [`docs/cloudflare-workers.md`](docs/cloudflare-workers.md) |
| Game descriptions & entities | [`docs/games.md`](docs/games.md) |
| Backend UML design (class, sequence, state machine) | [`docs/design/backend.md`](docs/design/backend.md) |
| Frontend UML design (class, sequence, state machine) | [`docs/design/frontend.md`](docs/design/frontend.md) |
| Design system (fonts, colors, spacing, motion) | [`DESIGN.md`](DESIGN.md) |
| Go backend rules | [`internal/CLAUDE.md`](internal/CLAUDE.md) |
| Frontend rules | [`frontend/CLAUDE.md`](frontend/CLAUDE.md) |

## Skill routing

When the user's request matches an available skill, ALWAYS invoke it using the Skill
tool as your FIRST action. Do NOT answer directly, do NOT use other tools first.
The skill has specialized workflows that produce better results than ad-hoc answers.

Two of these are **explicit-invocation only** and Claude cannot start them itself:
`improve-batch` (the batch entry point) and the `make-issue*` trio (they file GitHub
issues in bulk). Everything else is model-invocable on purpose: gating a *step*
(`new-game`, `improve-issue`, `land-pr`) does not prevent its commits, PRs or merges —
the human already started the batch or the standing loop — it only removes the
checklist and merge gate that keep them correct, and leaves the orchestrator unable to
do the one thing it exists for. The read-only helpers (`coverage-gate`, `flake-ledger`,
`doc-drift-check`) have to fire unprompted to be any use at all: nobody types
`/flake-ledger` at the moment a re-run looks tempting.

Key routing rules:
- Product ideas, "is this worth building", brainstorming → invoke office-hours
- Bugs, errors, "why is this broken", 500 errors → invoke investigate
- Push a change and open its PR → follow improve-issue step 5 (or commit-commands:commit-push-pr). Not gstack `ship`: it bumps VERSION/CHANGELOG, which this repo does not have — versions are bumped by the master release workflow
- QA, test the site, find bugs → invoke qa
- Code review, check my diff → invoke review
- Update docs after shipping → invoke document-release
- Weekly retro → invoke retro
- Design system, brand → invoke design-consultation
- Visual audit, design polish → invoke design-review
- Architecture review → invoke plan-eng-review
- Save progress, checkpoint, resume → invoke context-save / context-restore
- Code quality, health check → invoke health
- Per-game improvement proposals → GitHub issues ("各ゲームの改善提案", "全ゲームのissueを作って") → invoke game-improve
- New-game candidates → GitHub issues ("追加した方が良いゲームを提案", "新規ゲーム候補をissueに") → invoke propose-games
- Add a new game end-to-end ("ゲームを追加", "add a new game", "implement <game>") → invoke new-game (`/new-game <name> <category>`) — it drives the New Game Addition Checklist so no registration point or hardcoded count is missed
- Merge a PR ("マージして", "land it", "merge #NNNN") → invoke land-pr (`/land-pr <#>`) — a green tick alone is not the gate; it also checks the head SHA still matches and that the checks actually ran
- Docs out of sync with the code ("ドキュメントの乖離", "docs are stale") → invoke doc-drift-check (`/doc-drift-check [--fix]`)
- Coverage of only this branch's changes, before pushing → invoke coverage-gate
- Unify terminology across a game's CUI, Web, manual, and CLI formatter → invoke term-unify
- Untaken branches on changed frontend lines (what codecov/patch counts as misses), before pushing or when codecov/patch fails → invoke patch-branch-gaps
- Prove a test fails when the code it guards is broken, before claiming "verified by mutation" → invoke mutation-proof
- A test failed and you suspect a flake → invoke flake-ledger
- Move a game between worker size buckets → invoke rebucket-game
- DRY/KISS/YAGNI 観点のソース解析を issue 化 → invoke make-issue; CUI 側だけなら invoke make-issue-cli, Web GUI 側だけなら invoke make-issue-web
- Implement a single GitHub issue end-to-end ("issueに着手して", "#NNNN を対応して", "implement issue #N") → invoke improve-issue (`/improve-issue <#>`)
- Clear a whole batch of improvement issues, lowest-effort first ("issueバッチを片付けて", "#NNNN〜#MMMM を全部対応", "残りの改善issueを全部やって") → invoke improve-batch (explicit `/improve-batch <range>`)
- Running batch issues concurrently in worktree lanes (setup, delegate, gate, ship, drain) → use the batch-lanes scripts (`.claude/skills/batch-lanes/`), not ad-hoc copies
