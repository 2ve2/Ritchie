# Specs

Ritchie is built spec-first. No feature code is written until its spec is approved.

## Workflow

```text
spec.md   ──review PR──▶ approved
   │
plan.md   how we build it (stack choices, structure, risks)
   │
tasks.md  PR-sized tasks, in dependency order
   │
GitHub Issues   one issue per task
   │
Branch + PR     one PR per issue, "Closes #N", rebase-merged into main
```

1. **Spec PR.** Create `specs/NNN-short-name/` with `spec.md`, `plan.md`, and `tasks.md` from [`_template/`](_template/). Open a PR from `spec/NNN-short-name`. The owner reviews and approves it.
2. **Issues.** After the spec merges, open one GitHub Issue per task. Write each issue number back into `tasks.md`.
3. **Implementation.** For each task, branch `<type>/NNN-short-task-name` from `main`, make small commits, and open a PR that says `Closes #N`.
4. **Changes to the plan.** If implementation shows the spec is wrong, stop, update the spec in its own PR, then continue. Specs describe what was built, not what was guessed.

## Rules

- Anything not stated in a spec and not obvious is a question for the owner, not a decision for the implementer.
- Each spec lists **Non-goals** so scope does not creep.
- Each acceptance criterion must be checkable by running something or looking at something.
- Specs, issues, PRs, code, and commits are written in English.

## Index

| # | Spec | Status |
|---|------|--------|
| 000 | [Foundation](000-foundation/spec.md) | Done |
| 001 | [Salon accounts and login](001-salon-accounts/spec.md) | Done |
| 002 | [WhatsApp connection](002-whatsapp/spec.md) | Done |
| 003 | [Assistant replies](003-assistant/spec.md) | Approved, in progress |
| 004 | [Handoff and conversations](004-handoff/spec.md) | Approved, in progress |
| 005 | [Booking](005-booking/spec.md) | Approved, in progress |
| 006 | [Reminders](006-reminders/spec.md) | Approved, in progress |
