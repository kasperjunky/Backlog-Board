# Plan 001: Backlog file fields survive every read and write, in both programs

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**:
> `git diff --stat d15d5ff..HEAD -- cursor/backlog-mcp.mjs hooks/register.tsx scripts/test-mcp.mjs tests/backlog.test.tsx`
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

Two programs read and write the same private backlog file
(`~/.claude/backlogs/<project>.json`): the Claude Code mod (`hooks/register.tsx`) and the
Cursor MCP server (`cursor/backlog-mcp.mjs`). Each one parses the file into a fixed list
of fields and writes back only that list. The mod gained two fields, `boardTemplate` and
`welcomed`, that the Cursor server does not know, so **every capture made from Cursor
deletes them**. The next Claude Code session then believes the board was published from
an outdated page and asks the person to approve republishing it — after every Cursor
capture. This was reproduced at planning time: a file holding `boardTemplate`, `welcomed`
and an extra field came back from one `backlog_add` with only
`nextId, known, knownNames, inbox, boardUrl, useBoardUrl, cwd`.

The fix is to make both parsers carry through any field they do not know, so the next
new field cannot repeat this.

## Current state

- `cursor/backlog-mcp.mjs` — the Cursor MCP server. Its file parser, lines 96–110:

  ```js
  export function emptyFile() { return { nextId: 1, known: [], knownNames: [], inbox: [], boardUrl: null, useBoardUrl: null, cwd: '' } }
  function normalizeFile(o) {
    const inbox = (Array.isArray(o.inbox) ? o.inbox : []).map(toItem).filter(x => x !== null)
    const known = (Array.isArray(o.known) ? o.known : []).filter(x => typeof x === 'string')
    const knownNames = (Array.isArray(o.knownNames) ? o.knownNames : []).filter(x => typeof x === 'string')
    let floor = known.length + inbox.length + 1
    inbox.forEach(i => { if (i.id + 1 > floor) floor = i.id + 1 })
    const stored = typeof o.nextId === 'number' && o.nextId > 0 ? Math.floor(o.nextId) : 0
    return {
      nextId: stored > floor ? stored : floor, known, knownNames, inbox,
      boardUrl: typeof o.boardUrl === 'string' ? o.boardUrl : null,
      useBoardUrl: boardUrlOf(o.useBoardUrl) || null,
      cwd: typeof o.cwd === 'string' ? o.cwd : '',
    }
  }
  ```

  The write that loses the fields, in `callTool`, lines 371–375:

  ```js
  if (name === 'backlog_add') {
    const out = addToFile(file, args || {})
    if (!out.added) return { text: out.message }
    if (!file.cwd) file.cwd = project
    writeAtomic(path, JSON.stringify(file, null, 2))
  ```

- `hooks/register.tsx` — the mod. Its parser, lines 971–991. It has the same shape and
  ends with a fixed list (line 990):

  ```ts
  function normalizeFile(obj: unknown): BacklogFile {
    const o = (obj && typeof obj === 'object' ? obj : {}) as Record<string, unknown>
    ...
    const boardUrl = typeof o.boardUrl === 'string' ? o.boardUrl : null
    const useBoardUrl = boardUrlOf(o.useBoardUrl) || null
    const cwd = typeof o.cwd === 'string' ? o.cwd : ''
    const boardTemplate = typeof o.boardTemplate === 'string' && /^[0-9a-f]{8}$/.test(o.boardTemplate) ? o.boardTemplate : null
    const welcomed = o.welcomed === true
    return { nextId, known, knownNames, inbox, boardUrl, useBoardUrl, cwd, boardTemplate, welcomed }
  }
  ```

- `types/index.d.ts` — declares `BacklogFile` (the nine fields above). Not changed here.
- `scripts/test-mcp.mjs` — Cursor server tests. Exemplar to copy: the test named
  `'the same project spelled differently finds the same file'` (around line 129), which
  points `process.env.BACKLOG_HOME` at its own throwaway folder and restores it in
  `finally`.
- `tests/backlog.test.tsx` — mod tests. Exemplar to copy: the test named
  `'an item already on the board (in known) is skipped'` (line 93), which seeds the
  backlog file by assigning to `files[backlogPath(files)]`.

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
- `cursor/backlog-mcp.mjs` — `normalizeFile` only
- `hooks/register.tsx` — `normalizeFile` only
- `scripts/test-mcp.mjs` — one new test
- `tests/backlog.test.tsx` — one new test
- `CHANGELOG.md` — one entry

**Out of scope** (do NOT touch, even though they look related):
- `emptyFile()` in either program — a new file does not need the extra fields; the mod
  fills in defaults when it reads.
- `types/index.d.ts` — the declared shape stays as it is.
- The validation of `boardUrl` — that is plan 008.
- Any version number, `README.md`, `board.html`.

## Git workflow

- Branch: `advisor/001-keep-unknown-backlog-file-fields`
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

### Step 1: Carry unknown fields through in the Cursor server

In `cursor/backlog-mcp.mjs`, change the `return` of `normalizeFile` so the parsed object
is the base and the validated fields are laid over it:

```js
  return Object.assign({}, o, {
    nextId: stored > floor ? stored : floor, known, knownNames, inbox,
    boardUrl: typeof o.boardUrl === 'string' ? o.boardUrl : null,
    useBoardUrl: boardUrlOf(o.useBoardUrl) || null,
    cwd: typeof o.cwd === 'string' ? o.cwd : '',
  })
```

Add a one-line comment above it saying that fields this program does not know are kept,
because the Claude Code mod stores more fields in the same file.

**Verify**: `node scripts/test-mcp.mjs` → ` 19 pass`, ` 0 fail`.

### Step 2: Carry unknown fields through in the mod

In `hooks/register.tsx`, change line 990 to spread the raw object first:

```ts
  return { ...o, nextId, known, knownNames, inbox, boardUrl, useBoardUrl, cwd, boardTemplate, welcomed }
```

If the compiler rejects the return type, add ` as BacklogFile` after the closing brace of
that object literal. Add the same kind of one-line comment as in step 1.

**Verify**: `claude plugin test .` → ` 39 pass`, ` 0 fail`.

### Step 3: Add the Cursor server test

In `scripts/test-mcp.mjs`, directly after the test
`'the same project spelled differently finds the same file'`, add:

```js
  await test('fields this server does not know survive a capture', async () => {
    const h3 = join(work, 'home3'), dir3 = join(h3, '.claude', 'backlogs'); mkdirSync(dir3, { recursive: true })
    const proj3 = join(work, 'proj3'); mkdirSync(proj3, { recursive: true })
    process.env.BACKLOG_HOME = h3
    try {
      const p = mod.backlogFileFor(proj3)
      writeFileSync(p, JSON.stringify({ nextId: 5, known: [], knownNames: [], inbox: [], boardUrl: 'https://claude.ai/artifact/OwnBoard123', useBoardUrl: null, cwd: proj3, boardTemplate: '25b4f427', welcomed: true, futureField: { a: 1 } }))
      ok(/^Added #5 /.test(mod.callTool('backlog_add', { name: 'Keep my fields' }, proj3).text), 'added')
      const f = JSON.parse(readFileSync(p, 'utf8'))
      eq([f.boardTemplate, f.welcomed, f.futureField, f.inbox.length, f.nextId], ['25b4f427', true, { a: 1 }, 1, 6])
    } finally { process.env.BACKLOG_HOME = home }
  })
```

**Verify**: `node scripts/test-mcp.mjs` → ` 20 pass`, ` 0 fail`. To confirm the test
really guards the bug, temporarily undo step 1 (`git stash push cursor/backlog-mcp.mjs`),
run again and see this one test fail, then `git stash pop`.

### Step 4: Add the mod test

In `tests/backlog.test.tsx`, directly after the test
`'the id counter never falls behind ids already used'` (it ends near line 266), add:

```ts
test('fields this version does not know survive a save', async ($: any, on: any) => {
  const files = wire(on)
  await $.session.start({ cwd: '/proj70', surface: 'desktop', isInteractive: true })
  const path = backlogPath(files)
  files[path] = JSON.stringify(Object.assign(readFile(files), { futureField: { a: 1 }, boardTemplate: '25b4f427', welcomed: true }))
  const r = await $.tool.call({ tool: 'mcp__backlog__add', name: 'Keep my fields' })
  expect((r as any).result).toMatch(/Added #\d+ "Keep my fields"/)
  const f = readFile(files)
  expect(f.futureField).toEqual({ a: 1 })
  expect(f.boardTemplate).toBe('25b4f427')
  expect(f.welcomed).toBe(true)
  expect(f.inbox.length).toBe(1)
})
```

**Verify**: `claude plugin test .` → ` 40 pass`, ` 0 fail`.

### Step 5: Changelog

Under `## [Unreleased]` in `CHANGELOG.md`, add a `### Fixed` entry: captures made from
Cursor no longer strip the board's page stamp from the backlog file (which made Claude
Code ask to republish the board after every Cursor capture); both programs now keep
fields they do not know.

**Verify**: `sh scripts/leak-scan.sh` → `leak-scan: clean (N files)`.

## Test plan

- New: one test in `scripts/test-mcp.mjs` (step 3) and one in `tests/backlog.test.tsx`
  (step 4). Together they cover: fields only the mod knows survive a Cursor capture, and
  a field neither program knows survives a save by either.
- Verification: `node scripts/test-mcp.mjs` → 20 pass; `claude plugin test .` → 40 pass.

## Done criteria

- [ ] `node scripts/test-mcp.mjs` exits 0 with ` 20 pass`
- [ ] `claude plugin test .` exits 0 with ` 40 pass`
- [ ] `node scripts/test-board.mjs` exits 0 (unchanged, 65 pass)
- [ ] `claude plugin validate . --strict` ends with `✔ Validation passed`
- [ ] `sh scripts/leak-scan.sh` prints `leak-scan: clean`
- [ ] `git status --short` lists only the five in-scope files (plus `plans/`)
- [ ] `plans/README.md` status row updated

## STOP conditions

Stop and report back (do not improvise) if:

- `normalizeFile` in either file does not match the excerpts above.
- After step 2 an existing mod test fails. The likely cause is a test that expects an
  exact set of keys in the file; report which test, do not weaken it.
- `claude plugin test` prints `unknown command 'test'`.
- A fix seems to need a change to `types/index.d.ts` or `emptyFile()`.

## Maintenance notes

- Whenever a field is added to the backlog file, only the program that uses it needs to
  validate it; the other one now passes it through untouched.
- Reviewer: check that validated fields are laid *over* the raw object (raw first), so a
  malformed `inbox` or `nextId` in the file can never win over the cleaned value.
- The two programs still keep duplicate copies of these helpers by design (the Cursor
  server must stay dependency-free and standalone).
