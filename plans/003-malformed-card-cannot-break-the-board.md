# Plan 003: One malformed card can no longer stop the board drawing for everyone

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**:
> `git diff --stat d15d5ff..HEAD -- board.html tests/board/board.spec.js`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: security
- **Planned at**: commit `d15d5ff`, 2026-11-28

## Why this matters

`board.html` is a Kanban board page that reads its cards from a shared database. On a
team board, every person the board is shared with as a Contributor can write card
documents directly through the database API, so the page treats every field it reads as
untrusted: names are clipped, colors and links are validated, and so on.

Three things were missed:

1. `addedAt` and `finishedAt` are taken as they come. The page later calls
   `.localeCompare` on them. If either is a number, that call throws inside `render()`,
   and it throws again on every later redraw: the archive, the statistics and card
   numbering stop updating for **every viewer** until someone repairs the document by
   hand. A single wrong write is enough — malicious or just a script that stored a
   timestamp as a number.
2. `value` and `order` are accepted as any number, including `Infinity` and `NaN`.
3. A card's document id is placed unescaped inside CSS selectors at six places, two of
   them inside `render()`. An id containing a double quote makes `querySelector` throw.

After this plan, a malformed document renders as a normal card with safe defaults.

## Current state

- `board.html` — the whole board (markup, CSS and one inline script). Cards are read in
  the `db.collection("items").onSnapshot` callback, lines 2346–2373. The relevant lines
  of the object it builds for each document:

  ```js
            value: typeof data.value === "number" ? data.value : 3,
  ```
  ```js
            order: typeof data.order === "number" ? data.order : 0,
            addedAt: data.addedAt || "",
            finishedAt: data.finishedAt || null
  ```

  Every other field in that object is already validated (for example
  `due: safeDate(data.due)`, `color: safeColor(data.color)`).

- Where the unvalidated dates are used:
  - line 974 (numbering cards that have no number):
    `.sort(function (a, b) { return (a.addedAt || "").localeCompare(b.addedAt || "") || (a.id < b.id ? -1 : 1); });`
  - line 1692 (inside `render()`, the archive):
    `.sort(function (a, b) { return (b.finishedAt || "").localeCompare(a.finishedAt || ""); });`
  - line 1942 (Markdown export): the same sort as line 1692.

- The six selector sites (line numbers at planning time):
  - 761: `document.querySelector('.card[data-id="' + it.id + '"] .thread input')`
  - 1138: `document.querySelector('.card[data-id="' + it.id + '"]')`
  - 1211: `document.querySelector('.card[data-id="' + it.id + '"] .assignbox input')`
  - 1611: `document.querySelector('.card[data-id="' + dragId + '"]')`
  - 1739: `boardEl.querySelector('.card[data-id="' + refocus.id + '"]')`
  - 1746: `boardEl.querySelector('.card[data-id="' + keep.id + '"]')`

- A value of 0 is legitimate: clicking the first value dot of a card whose value is 1
  sets it to 0 (line 1104). The valid range is therefore 0 to 5.

- `tests/board/board.spec.js` — board tests, run in headless Chrome against
  `tests/board/mock-db.js`. Each test starts from the mock's seed documents (ids `1` to
  `6`; `3` and `6` have `status: "done"`). Helpers defined at the top of the spec:
  `tick(ms)`, `eq(actual, expected, what)`, `ok(cond, what)`, `$(sel, root)`,
  `$$(sel, root)`, `card(id)`. `window.__remote(path, data)` merges `data` into a
  document as if another person wrote it; `window.__doc(path)` reads a stored document.
  Exemplar to copy: the test
  `"oversized card text written through the API renders clipped"` (about line 46).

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
- `board.html` — the four field lines in the snapshot callback, one new helper function,
  and the six selector sites
- `tests/board/board.spec.js` — one new test
- `CHANGELOG.md` — one entry

**Out of scope** (do NOT touch, even though they look related):
- `tests/board/mock-db.js` — it already supports everything the new test needs.
- Skipping or deleting documents with unusual ids. Cards must keep rendering; only the
  selectors change.
- The comment and subtask handlers in `board.html` — that is plan 004.
- `hooks/register.tsx`, `cursor/backlog-mcp.mjs`, any version number.

## Git workflow

- Branch: `advisor/003-malformed-card-cannot-break-the-board`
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

### Step 1: Validate the four fields on the way in

In the `db.collection("items").onSnapshot` callback in `board.html`, replace the four
lines quoted in "Current state" with:

```js
            value: typeof data.value === "number" && isFinite(data.value) ? Math.min(5, Math.max(0, Math.round(data.value))) : 3,
```
```js
            order: typeof data.order === "number" && isFinite(data.order) ? data.order : 0,
            addedAt: typeof data.addedAt === "string" ? data.addedAt.slice(0, 40) : "",
            finishedAt: typeof data.finishedAt === "string" && data.finishedAt ? data.finishedAt.slice(0, 40) : null
```

Leave every other line of that object as it is.

**Verify**: `node scripts/test-board.mjs` → ` 65 pass`, ` 0 fail`.

### Step 2: Add a selector helper

Directly above `function byId(id)` (about line 767), add:

```js
  // The selector for a card by its doc id. Ids are written by other people too,
  // so the id is escaped rather than trusted inside the selector.
  function cardSel(id) {
    var s = String(id);
    s = window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/["\\]/g, "\\$&");
    return '.card[data-id="' + s + '"]';
  }
```

**Verify**: `node scripts/test-board.mjs` → ` 65 pass`, ` 0 fail`.

### Step 3: Use the helper at the six sites

Replace each string concatenation listed in "Current state" by a call:

- 761: `document.querySelector(cardSel(it.id) + " .thread input")`
- 1138: `document.querySelector(cardSel(it.id))`
- 1211: `document.querySelector(cardSel(it.id) + " .assignbox input")`
- 1611: `document.querySelector(cardSel(dragId))`
- 1739: `boardEl.querySelector(cardSel(refocus.id))`
- 1746: `boardEl.querySelector(cardSel(keep.id))`

Change nothing else on those lines.

**Verify**: `grep -c "data-id=\"' +" board.html` → `1` (only the helper itself), and
`node scripts/test-board.mjs` → ` 65 pass`, ` 0 fail`.

### Step 4: Add the test

In `tests/board/board.spec.js`, directly after the test
`"oversized card text written through the API renders clipped"`, add:

```js
  await test("a card with malformed dates, numbers or an odd id does not stop the board drawing", async function () {
    var errs = [], onErr = function (e) { errs.push(String(e && e.message)); };
    window.addEventListener("error", onErr);
    try {
      window.__remote("items/3", { name: "Gamma renamed", finishedAt: 20261103, addedAt: 7 });
      window.__remote("items/xa", { name: "No number A", priority: "nice", status: "todo", order: 8, addedAt: 7 });
      window.__remote("items/xb", { name: "No number B", priority: "nice", status: "todo", order: 9, addedAt: 8, value: 1e9 });
      await tick(250);
      ok($$(".arc-item .nm").some(function (n) { return n.textContent === "Gamma renamed"; }), "the archive redrew");
      ok(window.__doc("items/xa").num > 0 && window.__doc("items/xb").num > 0, "both new cards were numbered");
      ok($('[aria-label="Value 5 of 5"]', card("xb")), "an out-of-range value is clamped to 5");
      window.__remote('items/we"ird', { name: "Odd id", priority: "nice", status: "todo", order: 10, addedAt: "2026-11-06" });
      await tick(250);
      var odd = $$(".card").filter(function (c) { return c.dataset.id === 'we"ird'; })[0];
      ok(odd, "the odd-id card renders");
      $(".cmtbtn", odd).click(); await tick();
      eq(errs, [], "uncaught errors");
    } finally { window.removeEventListener("error", onErr); }
  });
```

**Verify**: `node scripts/test-board.mjs` → ` 66 pass`, ` 0 fail`. To confirm the test
guards the bug, run `git stash push board.html`, run the board tests again and see this
one test fail, then `git stash pop`.

### Step 5: Changelog

Under `## [Unreleased]` in `CHANGELOG.md`, add a `### Security` entry: a card document
with a non-text date, an out-of-range number or an unusual id (possible when a teammate
writes through the API) no longer stops the board from drawing for everyone; those
fields are now validated like the rest.

**Verify**: `sh scripts/leak-scan.sh` → `leak-scan: clean (N files)`.

## Test plan

- New: one board test (step 4) covering a numeric `finishedAt`/`addedAt` with two
  archived cards present, two unnumbered cards with numeric `addedAt`, an out-of-range
  `value`, and a document id that contains a double quote.
- Pattern: `"oversized card text written through the API renders clipped"`.
- Verification: `node scripts/test-board.mjs` → 66 pass.

## Done criteria

- [ ] `node scripts/test-board.mjs` exits 0 with ` 66 pass`
- [ ] `grep -c "data-id=\"' +" board.html` prints `1`
- [ ] `grep -c 'addedAt: data.addedAt || ""' board.html` prints `0`
- [ ] `node scripts/test-mcp.mjs` exits 0 and `claude plugin test .` exits 0 (unchanged)
- [ ] `sh scripts/leak-scan.sh` prints `leak-scan: clean`
- [ ] `git status --short` lists only the three in-scope files (plus `plans/`)
- [ ] `plans/README.md` status row updated

## STOP conditions

Stop and report back (do not improvise) if:

- The four field lines or any of the six selector lines do not match "Current state"
  (line numbers may have shifted by a few; the text must match).
- The new test fails after steps 1–3 for a reason other than those three bugs — for
  example the mock database rejects an id containing a double quote. Report the error
  text.
- An existing board test starts failing.

## Maintenance notes

- Any new field read from a card document must be validated in that same snapshot
  callback; nothing downstream re-checks it.
- Any new code that looks a card up by id must use `cardSel(id)`.
- **This changes `board.html`, so the plugin's page fingerprint changes.** After the
  next release, each person's own board is flagged as outdated and Claude republishes it
  at their next conversation (one approval). Land this together with plan 004 in one
  release so that happens once.
- The owner's local development copy of the plugin is separate from this repository;
  syncing it is the owner's step, not the executor's.
