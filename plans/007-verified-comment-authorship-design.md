# Plan 007: Decide how comment and card authorship can be made tamper-proof on team boards

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**: this plan was written against the working tree
> that holds the 2026-11-28 fixes on top of commit `d15d5ff` (the commit whose
> CHANGELOG adds "A capture from Cursor no longer makes Claude Code ask to
> republish the board"). Find that commit with
> `git log --oneline -S"A capture from Cursor no longer" -- CHANGELOG.md`, then run
> `git diff --stat <that commit>..HEAD -- board.html hooks/register.tsx cursor/backlog-mcp.mjs tests/board/mock-db.js`.
> If any in-scope file changed since, compare the "Current state" excerpts
> against the live code before proceeding; on a mismatch, treat it as a STOP
> condition.

## Status

- **Priority**: P3
- **Effort**: L for the eventual build; this plan is the design step only (M)
- **Risk**: MED (it changes where shared data lives and what every board is published with)
- **Depends on**: none
- **Category**: security (design / spike — this plan produces a design document, not a feature)
- **Planned at**: working tree of 2026-11-28 on top of commit `d15d5ff`

## Why this matters

Backlog Board is a Kanban board published as a claude.ai Artifact with a small shared
database. A board can be shared with teammates as Contributors. On such a board the page
shows who added each card ("by Ana"), who it is assigned to, and who wrote each comment,
and Claude tells the person who added a card before starting work on it.

All of that is self-declared. Cards live in `items/<id>` documents that every Contributor
may write in full, and the author fields (`createdBy`, `assignee`, and `by` on each
comment) are ordinary fields of those documents. A Contributor can therefore write a
card or comment under someone else's id, or delete someone else's comment (the page hides
the delete button, but that is only the page). The README now states this limit and
Claude now words it as "who the card says added it". The limit itself remains.

The artifact database can enforce "each person writes only their own area" through
per-person rules. This plan is to work out, on paper and with one small experiment,
whether and how comments (and card authorship) can move into such areas, and what that
costs — so the owner can decide whether to build it.

**Deliverable: one design document, `docs/design/comment-authorship.md`. No change to
the board, the mod or the Cursor server.**

## Current state

- `hooks/register.tsx` lines 33–38 — the capabilities every board is published with:

  ```ts
  const BOARD_CAPABILITIES =
    '{db:{rules:[{path:"items",read:"view",write:"interact"},' +
    '{path:"counters",read:"view",write:"interact"},' +
    '{path:"handoff",read:"view",write:"interact"},' +
    '{path:"meta",read:"view",write:"admin"}]}, user:{scopes:["profile"]}, ' +
    'assets:{upload:"interact"}, downloads:true}'
  ```

  `write:"interact"` on `items` means: every Contributor may create, change and delete
  any card document, every field.

- `board.html` — the board page:
  - `cleanComments(list)` (line 722) reads `comments: [{ by, at, text }]` from a card
    document; `makeThread(it)` (line 737) draws them and writes the whole array back on
    every add or remove.
  - The delete button is shown only to the author or the owner (line 746) — a check in
    the page, not in the database:
    `if (state.canWrite && ((c.by && c.by === me.id) || me.isOwner)) {`
  - A new card stores `createdBy: me.id || null` (line 1023); the page reads it back
    with `createdBy: validUserId(data.createdBy)` (line 2397).
  - `boardToMarkdown()` (line 1958) lists comments in the Markdown export.
  - Each person's private data already lives under `data/users/<their id>/…` (their
    pick and a `whoami` document), which the platform keeps private to that person.

- `hooks/register.tsx` — instructions to Claude mention comments in the paragraph that
  starts `'WORK ON A PICK:` (line 237: "`comments`: [{ by, at, text }], a thread
  teammates write on the card") and in the `'MIRROR` paragraph (line 273), which copies
  cards with their comments to a local file for Cursor.

- `cursor/backlog-mcp.mjs` line 256 — reads `comments` from that local copy.

- `tests/board/mock-db.js` — the in-memory stand-in for the database used by the board
  tests. It has no notion of rules: every write succeeds.

- What is known about per-person rules (from the artifact platform's own description of
  the `db` capability; treat it as the starting point and verify it):
  - Paths with an even number of segments are documents, odd are collections.
  - Rules give per-path minimum levels: `view` < `interact` (Contributor) < `admin`
    (Editor) < `owner`.
  - "Everyone reads, each person writes only their own" is declared as a pair:
    `{path:"votes",read:"view",write:"owner"},{path:"votes/{self}",write:"interact"}` —
    a prefix rule that must set both levels, plus a `{self}` rule. `{self}` stands for
    the viewer's own user id.
  - `await user.id()` gives that id in the page.
  - The rules are access control, not encryption: an Editor or the owner can publish
    different rules later.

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

## Suggested executor toolkit

- If your environment has a skill named `artifact-capabilities`, load it and read its
  `db.d.ts` and `user.d.ts` type definitions before step 1. They are the authority on
  rule syntax, `{self}`, document limits and error codes.

## Scope

**In scope** (the only file you should create or modify):
- `docs/design/comment-authorship.md` (create)

**Out of scope** (do NOT touch):
- `board.html`, `hooks/register.tsx`, `cursor/backlog-mcp.mjs`, `tests/**`, `README.md`,
  `CHANGELOG.md` — no behaviour changes in this plan.
- Publishing or republishing any real board. The one experiment in step 3 uses a new
  throwaway artifact and only if the person who asked you to run this plan agrees.

## Git workflow

- Branch: `advisor/007-verified-comment-authorship-design`
- One commit per logical unit. Message style in this repo is a sentence-case imperative
  summary with no prefix, for example
  `Follow the session to its real project folder (desktop-app spare start)`.
- Add a CHANGELOG entry under the existing `## [Unreleased]` heading in `CHANGELOG.md`.
  Put it under a `### Fixed`, `### Changed`, `### Security` or `### Added` sub-heading
  (create the sub-heading if it is not there). An entry is a bold one-sentence lead
  followed by plain explanation, wrapped at about 90 columns, like the entries below it.
- Do NOT bump any version number, create a tag, push, or publish a release. The owner
  cuts releases by hand.

For this plan no CHANGELOG entry is needed (nothing user-visible changes).

## Steps

### Step 1: Write down the facts

Read the type definitions named under "Suggested executor toolkit" (or, without them,
the facts listed in "Current state") and start `docs/design/comment-authorship.md` with
a "Facts" section answering, each with its source:

1. Does a rule on `comments/{self}` also cover documents below it
   (`comments/<id>/threads/<card>`), or only the document `comments/<id>` itself?
2. What are the size and count limits of one document and of a collection snapshot?
3. Can the page subscribe to a whole collection (`db.collection("comments")`) and
   receive every person's document, with the document id telling who wrote it?
4. With prefix rule `write:"owner"`, can the board's owner delete another person's
   comment document (needed for moderation)? Can an Editor?
5. What happens to documents written under the old rules when a board is republished
   with new rules?

Mark every answer as "confirmed in the type definitions", "confirmed by experiment"
(step 3) or "unknown".

**Verify**: `test -f docs/design/comment-authorship.md && grep -c "^## Facts" docs/design/comment-authorship.md` → `1`.

### Step 2: Describe two or three candidate layouts

Add an "Options" section. At minimum compare:

- **A. One document per person**: `comments/<userId>` = `{ byCard: { "<cardId>": [{ at, text }] } }`.
  Author is the document id, enforced by the `{self}` rule. One subscription.
- **B. One document per person per card** (only if step 1 shows the rule covers deeper
  paths): `comments/<userId>/cards/<cardId>` = `{ list: [{ at, text }] }`.
- **C. Keep comments on the card, add a per-person receipt**: `receipts/<userId>` =
  `{ comments: ["<cardId>:<at>", …], cards: ["<cardId>", …] }`. The page marks a comment
  or a card's "by" as verified only when the named author's own receipt lists it;
  everything else shows as unverified. Smallest change; deleting others' comments stays
  possible.

For each option state: what a Contributor can still forge or delete; how the page
merges and orders comments from several documents; how the 100-comments-per-card cap
and the 1,000-character cap are kept; how existing comments stored on cards are shown
(they cannot be attributed — say how they are labelled); what the owner can moderate.

Cover card authorship (`createdBy`) the same way: which option also makes "by Ana"
trustworthy. State plainly that `assignee` is an assignment made by others by design and
is not in scope.

**Verify**: `grep -c "^### Option" docs/design/comment-authorship.md` → `3` (or `2` if B
is ruled out by step 1; then say why in the document).

### Step 3: One experiment, only with permission

The one fact that cannot be settled by reading is whether a second person is really
refused when writing into someone else's `{self}` area, and what error the page gets.
Describe the experiment in the document (a throwaway artifact with the pair of rules,
two accounts, three writes). **Run it only if the person who asked you to execute this
plan says so and can provide the second account.** Otherwise leave the section as
"not run" and list it under open questions.

**Verify**: the document has an "Experiment" section whose first line is either
`Status: run on <date>` or `Status: not run`.

### Step 4: List everything a build would touch

Add an "Impact" section naming each place that would change and how, using the
locations in "Current state":

- `BOARD_CAPABILITIES` (new rule pair) — and the consequence: every existing board must
  be republished to get the new rules. Explain that the mod already republishes a board
  when the page it ships changes, and that the same step passes the capabilities.
- `board.html`: reading, drawing, adding, removing comments; the Markdown export; what
  a viewer without an identity sees.
- The instructions to Claude in `hooks/register.tsx` (reading a card's comments when
  starting work; the local copy for Cursor).
- `cursor/backlog-mcp.mjs` (shape of the local copy — say whether it can stay as is).
- `tests/board/mock-db.js` (it would need to model the rule so tests can prove a
  forged write is refused) and the list of new board tests.
- Migration and rollback: what happens on a board that is still on the old page.

**Verify**: `grep -c "^## Impact" docs/design/comment-authorship.md` → `1`.

### Step 5: Recommend, and list open questions

End the document with a "Recommendation" (one option, or "do not build", with the
reason in at most five sentences), a rough size for the build (files, tests), and an
"Open questions" list for the owner.

**Verify**: `sh scripts/leak-scan.sh` → `leak-scan: clean (N files)`, and
`git status --short` shows only `docs/design/comment-authorship.md` (plus `plans/`).

## Test plan

No code changes, so no new tests. The existing suites must be untouched and still pass:
`node scripts/test-mcp.mjs`, `node scripts/test-board.mjs`, `claude plugin test .`.

## Done criteria

- [ ] `docs/design/comment-authorship.md` exists with the sections Facts, Options,
      Experiment, Impact, Recommendation, Open questions
- [ ] Every fact is marked confirmed (with its source) or unknown
- [ ] `git status --short` lists no file other than that document (plus `plans/`)
- [ ] `sh scripts/leak-scan.sh` prints `leak-scan: clean`
- [ ] `plans/README.md` status row updated

## STOP conditions

Stop and report back (do not improvise) if:

- You cannot find any authoritative description of the `db` rules (no skill, no type
  definitions): write the Facts section as "unknown" and stop after step 2.
- You are about to change any file other than the design document.
- The experiment would need publishing an artifact and nobody told you to.

## Maintenance notes

- The decision belongs to the owner. A reasonable outcome is "document the limit and do
  not build" — the README already tells people to share a board only with those they
  would trust with edit access.
- If option A or B is built later, plan 004's remaining collision (two people writing
  the same card's comment array at once) disappears for comments, since each person
  writes only their own document.
- Any build must keep the rule that card and comment text is shown as text, never as
  HTML, and that Claude treats it as data.
