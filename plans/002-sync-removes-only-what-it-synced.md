# Plan 002: A sync removes from the inbox only the items it put on the board

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**:
> `git diff --stat d15d5ff..HEAD -- hooks/register.tsx tests/backlog.test.tsx`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: bug
- **Planned at**: commit `d15d5ff`, 2026-11-28

## Why this matters

Captured tasks wait in the `inbox` array of a private file
(`~/.claude/backlogs/<project>.json`) until Claude moves them onto the Kanban board (the
"DRAIN" step). The mod (`hooks/register.tsx`) does not do the DRAIN itself: it gives
Claude written instructions, and Claude reads the file, writes the cards to the board's
database, then writes the file back.

Those instructions end with "set inbox to []". A DRAIN takes seconds to minutes. Any
capture that lands in the file during that time — from another Claude Code session in the
same project, from Cursor's AI (a separate program writes the same file), or from the
person typing `/backlog add` — is in the file but not in Claude's copy, so writing
`inbox: []` erases it. The task is gone from the inbox and never reached the board, with
no message to anyone.

The fix is to change the instruction: read the file again after the board write, and
remove only the items that were just written to the board.

## Current state

- `hooks/register.tsx` — the mod. The instructions are one long string built inside the
  `prompt.context` hook (lines 117–307). The DRAIN paragraph is lines 186–206; its last
  three lines (204–206) are the defect:

  ```ts
        'if it does not exist — it appears after the user first opens the board). ' +
        'Then set inbox to [], append each drained item’s normalized name ' +
        '(lowercased, non-alphanumerics removed) to `known` and its original name to ' +
        '`knownNames`, and write the file back.\n' +
  ```

  Note the typographic apostrophe in `item’s`.

- `tests/backlog.test.tsx` — mod tests. The helper `contextText($, on)` (line 663)
  returns the instruction text the mod produces. Exemplar test to copy:
  `'Claude is told how "#X" maps to a card and that images are mandatory'` (line 679),
  which starts a session and asserts on `contextText`.

## Repo conventions

- `hooks/register.tsx` is the Claude Code mod: TypeScript, 2-space indent, single quotes,
  no semicolons. The engine object `$` may only be used as `$.noun.method(...)`, and any
  function that takes `$` as a parameter must be declared at the top level of the file,
  never nested inside `register` (the engine refuses to load the module otherwise). Pure
  helpers live at the bottom of the file, under `// ---- pure helpers (no $) ----`.
- User-facing strings in `hooks/register.tsx` use the typographic apostrophe `’`
  (for example `project’s`). Keep it when you edit those strings.
- `cursor/backlog-mcp.mjs` is the Cursor MCP server: plain ESM JavaScript, same
  formatting, Node built-ins only. Its pure helpers are deliberate copies of the mod's;
  keep the two in step.
- `board.html` is the board page: one inline ES5-style script that uses `var`,
  `function` expressions, double quotes and semicolons. Do not introduce arrow functions,
  `let`, `const` or template strings. Anything read from the database is shown with
  `textContent` or `createTextNode`, never as HTML.
- Tests: `tests/backlog.test.tsx` (mod), `scripts/test-mcp.mjs` (Cursor server),
  `tests/board/board.spec.js` with `tests/board/mock-db.js` (board, in headless Chrome).

## Commands you will need

Run all of them from the repository root. There is nothing to install: the plugin, the
board page and the Cursor server have zero npm dependencies.

| Purpose | Command | Expected on success |
|---|---|---|
| Plugin manifest | `claude plugin validate . --strict` | last line is `✔ Validation passed` |
| Mod tests | `claude plugin test .` | ` 0 fail` (39 pass at planning time) |
| Cursor server tests | `node scripts/test-mcp.mjs` | ` 0 fail` (19 pass at planning time) |
| Board tests | `node scripts/test-board.mjs` | ` 0 fail` (65 pass at planning time) |
| Leak scan | `sh scripts/leak-scan.sh` | `leak-scan: clean (N files)` |

Notes on these commands:

- `claude plugin test` exists only in a Claude Code CLI that is signed in. If it prints
  `unknown command 'test'`, that is a STOP condition, not something to work around.
- The board tests need Chrome or Edge. Set `CHROME_PATH` if neither is installed in a
  standard location.
- There is no type-check command to rely on: `tsconfig.json` extends a file the engine
  generates only while the plugin is loaded. `claude plugin test .` compiles
  `hooks/register.tsx`; use that as the compile check.
- The leak scan also reads files that are not committed yet. It rejects personal home
  paths (a Windows or Linux user folder other than the fake user `test`) and anything
  shaped like a credential. Never write such a path in code, tests or docs.

## Scope

**In scope** (the only files you should modify):
- `hooks/register.tsx` — lines 204–206 only
- `tests/backlog.test.tsx` — one new test
- `CHANGELOG.md` — one entry

**Out of scope** (do NOT touch, even though they look related):
- Every other paragraph of the instruction string. Other tests assert on its exact
  wording.
- `cursor/backlog-mcp.mjs` — the Cursor server only appends to the inbox; it is not the
  writer that erases.
- Adding a new tool to the mod that does the DRAIN bookkeeping. That is the better
  long-term fix but a separate, larger piece of work.

## Git workflow

- Branch: `advisor/002-sync-removes-only-what-it-synced`
- One commit per logical unit. Message style in this repo is a sentence-case imperative
  summary with no prefix, for example
  `Follow the session to its real project folder (desktop-app spare start)`.
- Add a CHANGELOG entry under the existing `## [Unreleased]` heading in `CHANGELOG.md`.
  Put it under a `### Fixed`, `### Changed`, `### Security` or `### Added` sub-heading
  (create the sub-heading if it is not there). An entry is a bold one-sentence lead
  followed by plain explanation, wrapped at about 90 columns, like the entries below it.
- Do NOT bump any version number, create a tag, push, or publish a release. The owner
  cuts releases by hand.

## Steps

### Step 1: Replace the instruction

In `hooks/register.tsx`, replace the three lines that start with
`'Then set inbox to [], append` and end with `` '`knownNames`, and write the file back.\n' + ``
by:

```ts
        'Then read the data file AGAIN (a capture from another session or from Cursor may ' +
        'have landed while you worked) and change only this in the fresh copy: remove from ' +
        'inbox the items you just wrote to the board (match each by its inbox id and name; ' +
        'leave every other inbox item where it is), append each drained item’s normalized name ' +
        '(lowercased, non-alphanumerics removed) to `known` and its original name to ' +
        '`knownNames`, keep every other field as it is, and write the file back. Never write ' +
        'back the copy you read before the batch.\n' +
```

Keep the indentation of the surrounding lines and the `’` in `item’s`.

**Verify**: `grep -c "set inbox to \[\]" hooks/register.tsx` → `0`, and
`claude plugin test .` → ` 39 pass`, ` 0 fail`.

### Step 2: Add the test

At the end of `tests/backlog.test.tsx`, add:

```ts
test('a sync removes only the items it drained from the inbox', async ($: any, on: any) => {
  wire(on)
  await $.session.start({ cwd: '/proj71', surface: 'desktop', isInteractive: true })
  const ctx = await contextText($, on)
  expect(ctx).not.toMatch(/set inbox to \[\]/)
  expect(ctx).toMatch(/read the data file AGAIN/)
  expect(ctx).toMatch(/leave every other inbox item where it is/)
  expect(ctx).toMatch(/Never write back the copy you read before the batch/)
})
```

**Verify**: `claude plugin test .` → ` 40 pass`, ` 0 fail` (41 if plan 001 already
landed).

### Step 3: Changelog

Under `## [Unreleased]` in `CHANGELOG.md`, add a `### Fixed` entry: a capture that
arrives while Claude is syncing the inbox to the board is no longer erased; the sync now
re-reads the file and removes only the items it put on the board.

**Verify**: `sh scripts/leak-scan.sh` → `leak-scan: clean (N files)`.

## Test plan

- New: one mod test (step 2) that pins the new wording and the absence of the old one.
- This is a change to instructions Claude follows, so the test can only check the text.
  See the maintenance notes for the manual check.
- Verification: `claude plugin test .` → all pass, one more than before.

## Done criteria

- [ ] `grep -c "set inbox to \[\]" hooks/register.tsx` prints `0`
- [ ] `claude plugin test .` exits 0, one more passing test than before this plan
- [ ] `claude plugin validate . --strict` ends with `✔ Validation passed`
- [ ] `sh scripts/leak-scan.sh` prints `leak-scan: clean`
- [ ] `git status --short` lists only the three in-scope files (plus `plans/`)
- [ ] `plans/README.md` status row updated

## STOP conditions

Stop and report back (do not improvise) if:

- Lines 204–206 of `hooks/register.tsx` do not match the excerpt.
- An existing test fails after step 1. Report its name; do not edit other paragraphs of
  the instructions to make it pass.
- `claude plugin test` prints `unknown command 'test'`.

## Maintenance notes

- A small window remains between Claude's second read and its write. Closing it fully
  needs the mod to do the bookkeeping itself: a tool such as "mark these inbox ids as
  synced" that reads and writes inside one hook. That is deliberately deferred.
- Manual check for the owner after this ships: in a scratch project with a board, start a
  sync ("show backlog") and run `/backlog add something` from a second session before it
  finishes; the second capture must still be in `/backlog inbox` afterwards.
- This plan changes instruction text only; the board page is untouched, so no board is
  republished because of it.
