# Plan 004: Adding a comment or changing a subtask never overwrites a teammate's change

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
- **Depends on**: plans/003-malformed-card-cannot-break-the-board.md (same file; do 003 first to avoid merge conflicts)
- **Category**: bug
- **Planned at**: commit `d15d5ff`, 2026-11-28

## Why this matters

`board.html` is a Kanban board page backed by a shared database; several people can have
the same board open. A card's comments and subtasks are each stored as one array on the
card's document, and every change writes the whole array.

The handlers build that array from the copy that was captured when the card was last
drawn. The page deliberately postpones redrawing while someone is typing in a card (so
their text field is not destroyed under them). Together this loses data: while Ana types
a comment, Ben's comment arrives; the page keeps Ben's comment in memory but does not
redraw; Ana presses Enter and the page writes "the old list plus Ana's comment",
deleting Ben's. The same happens with subtasks.

The image code in the same file already does this correctly: it re-reads the card from
memory at the moment of writing. This plan applies that pattern to comments and subtasks.

## Current state

- `board.html` — the whole board page. Relevant pieces:

  - How remote changes reach memory but not always the screen (lines 1641–1651):

    ```js
    function isEditingCard() {
      var a = document.activeElement;
      if (!a || !a.closest || !a.closest(".card")) return false;
      return a.isContentEditable || (a.tagName === "INPUT" && a.type !== "checkbox" && a.type !== "color") || a.tagName === "TEXTAREA";
    }
    function renderRemote() {
      if (isEditingCard()) { pendingRemote = true; return; }
      pendingRemote = false; render();
    }
    ```

    The database callback always sets `state.items` to the newest data first, then calls
    `renderRemote()`. So `byId(id)` (line 767) returns current data even when the screen
    is stale.

  - Comments, in `makeThread(it)` (lines 737–766). `list` is captured at draw time:

    ```js
    var list = it.comments || [];
    ```
    Remove (line 748):
    ```js
    x.addEventListener("click", function () { patch(it.id, { comments: list.filter(function (_, k) { return k !== i; }) }); });
    ```
    Add (line 760):
    ```js
    patch(it.id, { comments: list.concat([{ by: me.id || null, at: new Date().toISOString(), text: v }]).slice(-COMMENTS_MAX) });
    ```

  - Subtasks. Add, in `makeAddInput(it)` (line 1009):
    ```js
    if (e.key === "Enter") { var v = addIn.value.replace(/\s+/g, " ").trim(); if (v) patch(it.id, { subtasks: (it.subtasks || []).concat([{ text: v, done: false }]) }); }
    ```
    In `makeChecklist(it)`, `var subs = it.subtasks || [];` (line 1014) is captured at
    draw time, then inside `subs.forEach(function (s, i) { … })`:
    toggle (line 1027):
    ```js
    patch(it.id, { subtasks: subs.map(function (ss, idx) { return idx === i ? { text: ss.text, done: !ss.done } : ss; }) });
    ```
    rename (line 1034):
    ```js
    if (v !== s.text) patch(it.id, { subtasks: subs.map(function (ss, idx) { return idx === i ? { text: v, done: ss.done } : ss; }) });
    ```
    remove (line 1037):
    ```js
    x.addEventListener("click", function () { patch(it.id, { subtasks: subs.filter(function (_, idx) { return idx !== i; }) }); });
    ```

  - The pattern to follow, from `addImages` (lines 1405–1406):
    ```js
    var cur = byId(it.id); if (!cur) return;
    patch(it.id, { images: cleanImages(cur.images).concat([{ id: id }]).slice(0, IMG_MAX_PER_CARD) });
    ```

  - `patch(id, data)` (line 836) updates the card in memory, redraws, and writes the
    given fields to the database.

- `tests/board/board.spec.js` — board tests in headless Chrome against
  `tests/board/mock-db.js`. Helpers at the top of the spec: `tick(ms)`, `eq`, `ok`,
  `$(sel, root)`, `$$(sel, root)`, `card(id)`, `key(el, "Enter")`.
  `window.__remote(path, data)` merges `data` into a document as if another person
  wrote it; `window.__writes` lists every write the page made as `[op, path, data]`;
  `window.__people` has `me`, `ana`, `ben` ids. Exemplar to copy:
  `"a comment thread: post, see who wrote what, remove"` (about line 480).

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
- `board.html` — two new helper functions and the six handlers quoted above
- `tests/board/board.spec.js` — two new tests
- `CHANGELOG.md` — one entry

**Out of scope** (do NOT touch, even though they look related):
- `isEditingCard` / `renderRemote` — postponing the redraw while typing is intended.
- Moving comments into separate documents — a larger redesign, covered by plan 007.
- The image handlers — already correct.
- `tests/board/mock-db.js`, `hooks/register.tsx`, any version number.

## Git workflow

- Branch: `advisor/004-comments-and-subtasks-keep-teammates-changes`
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

### Step 1: Add two helpers

Directly above `function byId(id)` (about line 767; if plan 003 landed, next to its
`cardSel` helper), add:

```js
  // A card's array field (comments, subtasks) as the database last delivered it.
  // Handlers build their write from this, not from the copy captured when the
  // card was drawn: redraws wait while a field has focus, so that copy can be
  // missing what a teammate just added.
  function freshList(id, key) { var cur = byId(id); var l = cur && cur[key]; return Array.isArray(l) ? l : []; }
  // Where subtask `s` (drawn at index `i`) sits in `list` now: the same index
  // when the text still matches, else the first row with that text; -1 if gone.
  function subIndex(list, s, i) {
    if (list[i] && list[i].text === s.text) return i;
    for (var k = 0; k < list.length; k++) if (list[k].text === s.text) return k;
    return -1;
  }
```

**Verify**: `node scripts/test-board.mjs` → ` 0 fail`.

### Step 2: Comments

In `makeThread(it)`:

- Add (line 760): replace `list.concat(` with `freshList(it.id, "comments").concat(`.
  Change nothing else on the line.
- Remove (line 748): replace the handler with one that finds the comment in the current
  list by its content instead of by its drawn position:

  ```js
        x.addEventListener("click", function () {
          var cur = freshList(it.id, "comments"), hit = -1;
          for (var k = 0; k < cur.length; k++) if (cur[k].by === c.by && cur[k].at === c.at && cur[k].text === c.text) { hit = k; break; }
          if (hit < 0) { render(); return; }
          patch(it.id, { comments: cur.filter(function (_, k2) { return k2 !== hit; }) });
        });
  ```

**Verify**: `node scripts/test-board.mjs` → ` 0 fail`.

### Step 3: Subtasks

- Add (line 1009): replace `(it.subtasks || []).concat(` with
  `freshList(it.id, "subtasks").concat(`.
- Toggle (line 1027): replace the body of the `change` handler with:

  ```js
          var cur = freshList(it.id, "subtasks"), at = subIndex(cur, s, i);
          if (at < 0) { render(); return; }
          patch(it.id, { subtasks: cur.map(function (ss, idx) { return idx === at ? { text: ss.text, done: cb.checked } : ss; }) });
  ```

- Rename (line 1034): replace the `if (v !== s.text) patch(…)` statement with:

  ```js
          if (v !== s.text) {
            var cur = freshList(it.id, "subtasks"), at = subIndex(cur, s, i);
            if (at < 0) { render(); return; }
            patch(it.id, { subtasks: cur.map(function (ss, idx) { return idx === at ? { text: v, done: ss.done } : ss; }) });
          }
  ```

- Remove (line 1037): replace the handler with:

  ```js
        x.addEventListener("click", function () {
          var cur = freshList(it.id, "subtasks"), at = subIndex(cur, s, i);
          if (at < 0) { render(); return; }
          patch(it.id, { subtasks: cur.filter(function (_, idx) { return idx !== at; }) });
        });
  ```

**Verify**: `node scripts/test-board.mjs` → ` 0 fail`, and
`grep -c "subs.map\|subs.filter(function (_, idx)\|list.concat\|list.filter(function (_, k)" board.html` → `0`.

### Step 4: Add two tests

In `tests/board/board.spec.js`, directly after the test
`"a comment thread: post, see who wrote what, remove"`, add:

```js
  await test("a comment posted while a teammate's comment arrives keeps both", async function () {
    var P3 = window.__people;
    $(".cmtbtn", card("1")).click(); await tick();
    var inp = $(".thread input", card("1")); inp.focus(); inp.value = "Mine";
    window.__remote("items/1", { comments: [{ by: P3.ana, at: "2026-11-12T09:00:00.000Z", text: "Ana was first" }] }); await tick(80);
    eq($$(".cm", card("1")).length, 0, "the redraw waits while the input has focus");
    key(inp, "Enter"); await tick();
    var w = window.__writes.filter(function (x) { return x[1] === "items/1" && x[2] && x[2].comments; }).pop();
    eq(w[2].comments.map(function (c) { return c.text; }), ["Ana was first", "Mine"], "both kept");
    if (document.activeElement) document.activeElement.blur();
    $(".cmtbtn", card("1")).click(); await tick();
  });
  await test("a subtask change made on a stale card applies to the card as it is now", async function () {
    window.__remote("items/2", { subtasks: [{ text: "one", done: false }, { text: "two", done: false }] }); await tick(80);
    var add = $(".ck-add input", card("2")); ok(add, "the add-subtask input is there"); add.focus();
    window.__remote("items/2", { subtasks: [{ text: "two", done: false }, { text: "three", done: false }] }); await tick(80);
    eq($$(".ck-row .ck-t", card("2")).map(function (n) { return n.textContent; }), ["one", "two"], "the redraw waits while the input has focus");
    $$(".ck-row input[type=checkbox]", card("2"))[1].click(); await tick();
    var w = window.__writes.filter(function (x) { return x[1] === "items/2" && x[2] && x[2].subtasks; }).pop();
    eq(w[2].subtasks, [{ text: "two", done: true }, { text: "three", done: false }], "applied to the current list");
    if (document.activeElement) document.activeElement.blur();
  });
```

**Verify**: `node scripts/test-board.mjs` → two more passing tests than before this
plan, ` 0 fail`. To confirm they guard the bug, run `git stash push board.html`, run the
board tests and see both new tests fail, then `git stash pop`.

### Step 5: Changelog

Under `## [Unreleased]` in `CHANGELOG.md`, add a `### Fixed` entry: on a shared board,
posting a comment or changing a subtask while a teammate's change arrives no longer
overwrites theirs.

**Verify**: `sh scripts/leak-scan.sh` → `leak-scan: clean (N files)`.

## Test plan

- New: two board tests (step 4): a comment added on a stale thread keeps the teammate's
  comment; a subtask toggled on a stale checklist is applied to the current list.
- Existing test `"a comment thread: post, see who wrote what, remove"` must keep passing
  unchanged; it covers the normal add and remove paths.
- Verification: `node scripts/test-board.mjs` → all pass.

## Done criteria

- [ ] `node scripts/test-board.mjs` exits 0, with two more passing tests than before
- [ ] The `grep -c` in step 3 prints `0`
- [ ] `node scripts/test-mcp.mjs` exits 0 and `claude plugin test .` exits 0 (unchanged)
- [ ] `sh scripts/leak-scan.sh` prints `leak-scan: clean`
- [ ] `git status --short` lists only the three in-scope files (plus `plans/`)
- [ ] `plans/README.md` status row updated

## STOP conditions

Stop and report back (do not improvise) if:

- Any of the six handler lines does not match "Current state".
- In the new tests the assertion "the redraw waits while the input has focus" fails
  *before* your change is involved — that means focus does not behave in this headless
  browser as the plan assumes. Report it rather than deleting the assertion.
- An existing board test starts failing.

## Maintenance notes

- Two people editing the *same* subtask text, or writing in the same few milliseconds,
  can still collide: the database write replaces the whole array. Removing that entirely
  needs one document per comment or subtask (see plan 007 for comments).
- Any future array field on a card must use `freshList` at write time.
- This changes `board.html`, so the page fingerprint changes and each person's board is
  republished once after the next release. Ship together with plan 003.
