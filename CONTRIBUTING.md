# Contributing

## How work flows

```text
spec PR → issues → one branch + PR per issue → rebase-merge into main
```

1. **Spec first.** A feature starts as `specs/NNN-name/` (`spec.md`, `plan.md`, `tasks.md`) in its own PR. The owner approves it before any code. See [`specs/README.md`](specs/README.md).
2. **Issues.** After approval, each task in `tasks.md` becomes a GitHub Issue.
3. **One PR per issue.** Branch from `main`, keep the PR to that task, and put `Closes #N` in the description.
4. **Specs follow reality.** If implementation shows the spec is wrong, stop and fix the spec in its own PR before continuing.

Anything a spec does not say and that is not obvious is a question for the owner, not a decision to make alone.

## Branches

`<type>/<spec>-<short-name>`, for example `feat/001-salon-accounts`, `fix/001-login-redirect`, `spec/002-whatsapp`.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.

- Types: `feat fix docs style refactor perf test build ci chore revert`.
- Scope is optional, lowercase, kebab-case: `api`, `web`, `db`, `specs`, `nix`.
- Subject starts lowercase, has no trailing period, header ≤ 72 characters.
- The body explains why. Reference the issue with `Refs #N`.

The `commit-msg` hook rejects anything else, and CI checks every commit in a PR. `fixup!` commits are fine locally; squash them (`git rebase -i --autosquash main`) before merge.

Each commit should pass `bun run check` on its own, because PRs are rebase-merged and every commit lands on `main`.

## Pull requests

- Use the template: **Summary** (the smallest diagram, tree, or diff sketch that explains the change), **Evidence** (before/after, test output, screenshots), **Merge Danger** (one-way or two-way door, blast radius).
- Merge with **Rebase and merge** only, and only when every CI check is green. `main` has no branch protection on the current GitHub plan, so nothing else enforces this.
- Branches are deleted automatically after merge.

## Checks

| Where | What |
|-------|------|
| `pre-commit` hook | Biome on staged files (auto-fixes and re-stages); gitleaks if your global hooks run it |
| `commit-msg` hook | Conventional Commit format |
| CI: Lint, types, tests | tool version match, `biome ci`, `tsc -b`, migrations, `bun test`, web build |
| CI: Conventional Commits | every commit in the PR |
| CI: Docker image | build, migrate, container healthy, `/`, a deep link, `/api/*` |

Hooks install on `bun install` inside `nix develop`. Commits made outside it skip the project hooks; CI still catches them.
