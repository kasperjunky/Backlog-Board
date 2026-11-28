# Plan 005: Release tags cannot be moved and `main` cannot be rewritten

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in `plans/README.md` — unless a reviewer dispatched you and told you they
> maintain the index.
>
> **Drift check (run first)**:
> `git diff --stat d15d5ff..HEAD -- README.md cursor/backlog-mcp.mjs`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Category**: security
- **Planned at**: commit `d15d5ff`, 2026-11-28

## Why this matters

This repository (`kasperjunky/Backlog-Board` on GitHub, public) is installed in two ways:

- Claude Code users install the plugin from the repository's default branch.
- Cursor users run its MCP server through a line the project's setup command writes into
  `.cursor/mcp.json`: `npx -y github:kasperjunky/Backlog-Board#backlog--v<version>`. That
  file is committed to their own repositories, so every teammate's editor runs that code.

The README promises: "Cursor runs a pinned release … so a push to `main` can't change
what a teammate's editor starts." A git tag is only a pointer, though. Checked through
the GitHub API at planning time: the repository has **no rulesets and no branch
protection**. Anyone who obtains push access (a leaked token, a compromised machine) can
move `backlog--v0.11.2` to a different commit, or force-push `main`, and that code then
runs on other people's machines with no visible change on their side.

Two repository rulesets close this: release tags become immutable, and `main` cannot be
deleted or force-pushed. This costs nothing in the normal workflow (new tags and normal
pushes to `main` still work).

## Current state

- GitHub settings, read at planning time:
  - `gh api repos/kasperjunky/Backlog-Board/rulesets` → `[]`
  - `gh api repos/kasperjunky/Backlog-Board/branches/main/protection` → HTTP 404
    "Branch not protected"
  - Secret scanning and push protection are already **enabled**; default workflow token
    permission is already **read**. Leave both.
- Release tags are named `backlog--v<semver>`, for example `backlog--v0.11.2`.
- `cursor/backlog-mcp.mjs` lines 22–25 — where the pinned source is defined (read only,
  do not change):

  ```js
  // What `setup` writes into .cursor/mcp.json: this exact release, never a
  // moving branch, so a teammate who opens the repo runs reviewed code and a
  // later push to main cannot change what their editor starts.
  export const NPX_SOURCE = 'github:kasperjunky/Backlog-Board#backlog--v' + VERSION
  ```

- `README.md`, section `## Security`, the bullet to extend (lines 382–384):

  ```
  - **Cursor runs a pinned release.** `setup` writes `github:…#backlog--v<version>` into
    `.cursor/mcp.json`, never a branch, so a push to `main` can't change what a teammate's
    editor starts.
  ```

- The owner releases by pushing commits directly to `main`, then pushing a new tag, then
  creating a GitHub release. There are no pull requests in the normal flow, so the
  rulesets must NOT require pull requests or reviews.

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

Additional commands for this plan (they need the GitHub CLI `gh`, signed in as an
account with admin rights on the repository):

| Purpose | Command | Expected |
|---|---|---|
| Who am I | `gh auth status` | shows a logged-in account |
| My rights | `gh api repos/kasperjunky/Backlog-Board --jq .permissions.admin` | `true` |
| List rulesets | `gh api repos/kasperjunky/Backlog-Board/rulesets --jq '.[].name'` | names, one per line |

## Scope

**In scope**:
- Two GitHub repository rulesets (settings, not files)
- `README.md` — the one Security bullet quoted above
- `CHANGELOG.md` — one entry

**Out of scope** (do NOT touch):
- `cursor/backlog-mcp.mjs` and the way `NPX_SOURCE` is built. Pinning to a commit hash
  instead of a tag cannot be done from inside the commit that the hash names.
- Requiring pull requests, reviews or status checks on `main` — it would block the
  owner's direct-push release flow.
- Existing tags and releases. Do not delete, move or recreate any of them.
- Secret-scanning and Actions settings — already correct.

## Git workflow

- Branch: `advisor/005-protect-release-tags-and-main`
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

### Step 1: Confirm you are allowed to change repository settings

This step changes settings of the owner's GitHub repository. Do it only if the person
who asked you to execute this plan told you to apply the GitHub settings. If they did
not, do steps 4–5 only (the README and CHANGELOG text must then say "recommended", not
"enabled") and report that steps 2–3 are waiting for the owner.

**Verify**: `gh api repos/kasperjunky/Backlog-Board --jq .permissions.admin` → `true`.

### Step 2: Make release tags immutable

Write this JSON to a temporary file outside the repository (for example in your temp
directory) named `tag-ruleset.json`:

```json
{
  "name": "Release tags are immutable",
  "target": "tag",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/tags/backlog--v*"], "exclude": [] } },
  "rules": [ { "type": "update" }, { "type": "deletion" } ]
}
```

Then run:
`gh api -X POST repos/kasperjunky/Backlog-Board/rulesets --input <path to tag-ruleset.json>`

There is deliberately no `creation` rule (new release tags must still be creatable) and
no bypass list (not even the owner can move a release tag; if one ever must be replaced,
the owner disables the ruleset by hand first).

**Verify**: `gh api repos/kasperjunky/Backlog-Board/rulesets --jq '.[].name'` lists
`Release tags are immutable`.

### Step 3: Protect `main` against deletion and force-push

Write `main-ruleset.json` the same way:

```json
{
  "name": "main cannot be rewritten",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "rules": [ { "type": "deletion" }, { "type": "non_fast_forward" } ]
}
```

Then run:
`gh api -X POST repos/kasperjunky/Backlog-Board/rulesets --input <path to main-ruleset.json>`

**Verify**: `gh api repos/kasperjunky/Backlog-Board/rules/branches/main --jq '.[].type'`
prints `deletion` and `non_fast_forward`.

Delete the two temporary JSON files afterwards.

### Step 4: Say so in the README

Extend the Security bullet quoted in "Current state" so it reads:

```
- **Cursor runs a pinned release.** `setup` writes `github:…#backlog--v<version>` into
  `.cursor/mcp.json`, never a branch, so a push to `main` can't change what a teammate's
  editor starts. Release tags in this repository are protected: once pushed, a
  `backlog--v*` tag can't be moved or deleted, and `main` can't be force-pushed. If you
  want a stricter pin, replace the tag in `.cursor/mcp.json` by the full commit hash the
  tag points to (`github:kasperjunky/Backlog-Board#<40-character hash>`).
```

**Verify**: `grep -c "can't be moved or deleted" README.md` → `1`.

### Step 5: Changelog

Under `## [Unreleased]` in `CHANGELOG.md`, add a `### Security` entry: release tags are
now immutable and `main` is protected against force-push and deletion on GitHub; the
README explains how to pin Cursor to a commit hash.

**Verify**: `sh scripts/leak-scan.sh` → `leak-scan: clean (N files)`.

## Test plan

- No code changes, so no new automated tests.
- The settings are verified by reading them back (steps 2 and 3). Do NOT test them by
  trying to move a tag or force-push.
- `node scripts/test-mcp.mjs` must still pass (it contains a test that the setup command
  pins to a tag; nothing here changes that).

## Done criteria

- [ ] `gh api repos/kasperjunky/Backlog-Board/rulesets --jq 'length'` prints `2`
- [ ] `gh api repos/kasperjunky/Backlog-Board/rules/branches/main --jq '.[].type'` prints
      `deletion` and `non_fast_forward`
- [ ] `grep -c "can't be moved or deleted" README.md` prints `1`
- [ ] `node scripts/test-mcp.mjs` exits 0
- [ ] `sh scripts/leak-scan.sh` prints `leak-scan: clean`
- [ ] `git status --short` lists only `README.md` and `CHANGELOG.md` (plus `plans/`)
- [ ] `plans/README.md` status row updated

## STOP conditions

Stop and report back (do not improvise) if:

- `gh` is not installed, not signed in, or `.permissions.admin` is not `true`.
- The rulesets list is not empty when you start (someone already configured rules):
  report what is there instead of adding duplicates.
- A `POST` returns an error (for example HTTP 422 naming an unknown rule type). Report
  the response body; do not try the older branch-protection or tag-protection APIs.
- You were not explicitly told to apply GitHub settings (see step 1).

## Maintenance notes

- Releasing is unchanged: commit to `main`, push, create and push a new
  `backlog--v<version>` tag. A tag pushed by mistake can no longer be fixed by moving
  it; release the next patch version instead.
- If the release tag naming ever changes, update the ruleset's `include` pattern.
- Reviewer: the README wording must match what was really applied. If steps 2–3 were
  skipped, the README must not claim the protection exists.
- Not covered here and worth the owner's attention separately: two-factor authentication
  on the GitHub account, and reviewing which tokens have push access.
