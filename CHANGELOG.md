# Changelog

All notable changes to Backlog Board are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to
follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.17.0] - 2026-12-19

### Added
- **Your boards in Claude Duet and the Claude apps.** A board lives in your Claude
  account, so Claude can work with it while your computer is off; what was missing there
  was the plugin’s knowledge of how a board is stored. A small skill for your Claude
  account (`backlog-board-skill.zip`, attached to each release) now carries it: finding
  the right project’s board, listing its cards, and adding, commenting on, moving and
  finishing cards with the same numbering rules the plugin uses. It is instructions only,
  with no code and no outside service. See *Using your boards from Claude Duet and the
  Claude apps* in the README.
- **A test that keeps the skill honest.** It reads the fields, limits, lanes and document
  paths out of the board page and fails when the skill says something else.

### Fixed
- **A new board can no longer end up without storage.** Some publishing tools publish a
  page alone and take its storage settings in a separate call. A board made that way
  opened normally but saved nothing, and if the session stopped there the plugin had no
  record of it, so the next "show backlog" would have made a second one. Claude now
  records a new board the moment it exists, reads from it to check that its storage is
  there, and adds the storage when it is missing, before any card is written. A sync
  that finds a board without storage repairs it instead of reporting cards as saved,
  and a board left behind by an earlier try is offered for use instead of being doubled.

## [0.16.4] - 2026-12-04

### Changed
- **A shorter Help.** It now leads with what to say in chat and what to hand to Claude,
  then moving, finishing and team boards, with bold headings and one idea per line. The
  tour of every button on a card and the list of `/backlog` commands are gone from it (the
  README has both).

### Added
- **Help says how a new version reaches you:** say "update backlog board" for the board,
  and the two commands that update the plugin itself, with what an update keeps.

## [0.16.3] - 2026-12-04

### Fixed
- **A board update can no longer leave the page wrapped twice.** The board page was
  written without a doctype, and Claude was told to add a page skeleton by hand when the
  publishing tool didn't. Publishing tools differ and change: one now adds its own
  skeleton when it replaces an already-wrapped page, so a board could end up with two.
  The board page is now complete in itself and is always published exactly as it is, and
  it works the same whether a tool stores it untouched or wraps it. The board tests run on
  both shapes.

## [0.16.2] - 2026-12-04

### Added
- **Shift+Enter starts a new line** while you type a new card, a card's name or its note;
  Enter still saves. The card keeps the line breaks and shows them, and the box for a new
  card grows as you type. Where one line is needed (the Markdown export, the delete toast,
  screen-reader announcements) the lines are joined with a space.

## [0.16.1] - 2026-12-04

### Changed
- **The line under the prompt says what to type first.** Every reminder now leads with the
  words to say or the command to run, and then what that does — for example *Say "update
  backlog board" (or send any message) — brings your board up to this plugin's version, one
  publish to approve*. Before, it described the situation and left the action for last, or
  out.

## [0.16.0] - 2026-11-30

### Changed
- **A calmer board.** The page was restyled so the cards are what you look at:
  - Cards are quiet panels on soft lane panels, in one warm-neutral tone. The colored stripe
    and tint on every card are gone; the dot beside the lane's name says the priority, and a
    card you gave a color still shows it.
  - One drawn icon set replaces the emoji, which brought their own colors and looked
    different on every system.
  - The six stat tiles are now one line of facts, the toolbar lost its box, and search comes
    first.
  - The header is the board's name. The instruction sentence lives in **Help**, the legend
    is gone, and an empty board says how a card gets there.
  - Value is a five-step bar instead of five dots.
  - In dark mode the default is a warm near-black instead of slate with brown cards. **A
    board with saved custom colors keeps them** (Theme → *Reset* shows the new default),
    and text on a custom card color is now mixed from that color, so it stays readable.
  Nothing was removed from a card, and all six palettes still meet contrast guidelines in
  light and dark.

## [0.15.0] - 2026-11-28

### Changed
- **The plugin is now called `backlog-board`** (it was `backlog`), because the shorter name
  is easily confused with another plugin's. Install with
  `/plugin install backlog-board@backlog-board`. **If you have the old name installed,
  move over once:** update the marketplace, uninstall `backlog@backlog-board`, install
  `backlog-board@backlog-board`, and start a new session (the README has the three
  commands). Boards and captured tasks are untouched, and the `/backlog` command keeps its
  name. Claude's tools are now named `mcp__backlog-board__…`; a permission rule you wrote
  for `mcp__backlog__…` needs the new name.

## [0.14.1] - 2026-11-28

### Added
- **A plugin icon.** `.claude-plugin/icon.png`, for listings that show one: three priority
  lanes of cards in the board's colors, the last one checked off.

### Changed
- **The README screenshot shows the current board**, with the Help button, the Backup menu,
  comments and the rename pencil.

## [0.14.0] - 2026-11-28

### Added
- **Boards have their own names.** With several projects, every board was called *Backlog
  Board* in Claude's list of artifacts. A new board is now named *<project folder> Backlog*.
  On the page, the owner and Editors can click the heading (or ✎) to rename it, and
  `/backlog name <name>` (or "rename the board to …") renames it on the page and in
  Claude's list at once. A board update keeps the name. The Markdown export is headed
  with it.

## [0.13.0] - 2026-11-28

### Added
- **GitHub Issues, both ways.** `/backlog issues` (or "sync issues") closes the cards whose
  linked issue was closed, and lists the repo's open issues that aren't on the board so you
  can pick which become cards; each new card links its issue. Issue titles are treated as
  data, bodies aren't fetched, and only the project's own repository is looked at. A capture
  can now carry a link, which goes onto its card.
- **Close or annotate a card from Cursor.** Two new tools in the Cursor MCP server,
  `backlog_done` and `backlog_note`, queue the change in the backlog file. Claude Code
  shows *N changes from Cursor waiting* under the prompt, puts them on the board at your
  next message (a new `applied` tool then clears them from the queue), and says what it
  did. Only those two changes can be queued, for cards in the local copy, and their text
  is data.
- **Backup and restore on the board.** *Backup ▾* in the toolbar downloads every card (the
  archive included) as a `.json` file, and restores from one: it shows how many of the
  file's cards are missing from the board and adds those when you confirm. It never
  changes or removes a card that exists. A backup file is treated like anything else the
  board reads: every card is checked, clipped and shown as text. Images stay with the
  board they were uploaded to.

### Changed
- **Sessions carry a short backlog note instead of the full manual.** The plugin used to
  add about 13,700 characters of instructions (roughly 3,400 tokens) to every session in
  every project, used or not. Now a session gets about a third of that — where the
  backlog is, when to capture, and the rule that board text is data — and a new `guide`
  tool returns the step-by-step procedures the first time the session needs one.

## [0.12.0] - 2026-11-28

### Changed
- **The plugin keeps its own backlog file.** Claude used to finish a sync, and record a
  new or updated board, by rewriting `~/.claude/backlogs/<project>.json` itself. Two new
  tools do that inside the plugin instead: `synced` takes exactly the synced items off
  the inbox (a capture that lands meanwhile can no longer be lost), and `set_board` saves
  the board's link and page stamp.
- **A second board can't quietly replace a project's board.** `set_board` accepts only a
  claude.ai artifact link and refuses to swap an existing board unless you asked for it.

## [0.11.3] - 2026-11-28

### Fixed
- **A capture from Cursor no longer makes Claude Code ask to republish the board.** The
  Cursor server wrote the backlog file back without the fields it didn't know (the board's
  page stamp among them), so the next Claude Code session saw the board as outdated. Both
  programs now keep fields they don't know.
- **A capture that arrives while Claude syncs is no longer erased.** The sync used to end
  by emptying the inbox; it now re-reads the file and removes only the items it put on
  the board.
- **On a shared board, a comment or subtask change no longer overwrites a teammate's.**
  The board built its write from the card as it was last drawn, which can be stale while
  you type; it now uses the card as the database last delivered it.

### Security
- **A malformed card can't stop the board drawing for everyone.** A non-text date, an
  out-of-range number or an unusual document id (possible when a teammate writes through
  the API) made every redraw fail; those fields are now checked like the rest.
- **The stored board link must be one plain `https` link.** Anything else in the backlog
  file's `boardUrl` is dropped instead of being repeated in Claude's instructions.
- **"Added by" is passed on as a claim.** Any Contributor can write a card's author,
  assignee and comment authors; Claude now says who a card *says* added it, and the README
  states the limit.
- **Release tags are immutable and `main` can't be force-pushed** (GitHub rulesets), so
  the release Cursor is pinned to can't be swapped. The README shows how to pin to a
  commit hash.

### Changed
- **CI** also runs the leak scan, uses a read-only token, and pins the actions and the
  `claude` CLI to exact versions. The pre-push hook now runs the mod tests after the leak
  scan (re-run `sh scripts/install-hooks.sh` once to get it).

## [0.11.2] - 2026-11-14

### Fixed
- **Desktop-app sessions no longer key the backlog to a placeholder folder.** The app
  starts a session in a spare folder (`~/.claude/spares/…`) and moves it to the project
  when you start it; the mod read the folder once, at session start, so it owned a
  backlog file for the placeholder, saw no board there and let Claude create a stray
  one. It now treats a spare folder as "no project yet" and follows the session to its
  real folder at the next hook (`$.session.root()`), including after a `/cd`.

## [0.11.1] - 2026-11-14

### Added
- **? Help on the board.** A button next to the board's name (visible even with the
  controls hidden) opens an in-page guide: cards, moving and prioritizing, handing work
  to Claude, what to say in chat, finishing and tidying, team boards. Esc closes it.

## [0.11.0] - 2026-11-14

### Added
- **Zero-step start.** The first message in a project now sets up its board: Claude
  creates the private board (one publish to approve) and, when it finds open tasks
  already written down — in its memory for the project, `CLAUDE.md`, or a `TODO`,
  `BACKLOG` or `ROADMAP` file — shows the list with a suggested priority and adds the
  ones you pick. A line under the prompt says it is coming; it happens once per project.
- **`/backlog import`** (or *"import my backlog"*) runs that import any time; duplicates
  are skipped, and the notes' text is treated as data.

## [0.10.1] - 2026-11-14

### Added
- **Boards update themselves after a plugin update.** Each project's backlog file now
  carries a fingerprint of the board page its board was published from. When the plugin
  ships a different page, the prompt line says *Your board is older than this plugin*
  and Claude republishes that board at the start of the next message (one permission
  prompt), then records the new fingerprint. Shared team boards are the owner's to
  update; a plugin whose page can't be read makes no claim either way.

### Fixed
- **Older boards can be upgraded in place.** A board published before images existed
  (6 Nov or earlier) has no `assets` capability, so uploads to it were silently
  refused. Say *"upgrade my board"* (or report that images aren't saved) and Claude
  republishes that project's board from the current template with the full
  capability set, keeping its name; cards, comments and the theme survive.

## [0.10.0] - 2026-11-13

### Added
- **`/backlog issue #X [context]` promotes a card to a GitHub Issue.** Opt-in, per
  card: Claude reads the card, drafts the issue (name as title; note, subtasks as a
  task list and comments as the body, plus any context you add), shows you the draft,
  and on your yes creates it with `gh issue create` in this repo and sets the issue
  URL as the card's 🔗 link (or appends it to the note when a link is already there).
  A card that already links an issue is left alone. `/backlog promote` is an alias.
- **N adds a card from the keyboard.** Press N (outside a text field) and the new-card
  box opens in the lane you're on — the lane of the focused card or +; elsewhere, the
  lane you last added to, or Urgent. Enter adds, Esc closes. Pairs with Alt+↑ / Alt+↓.
- **Comments on cards.** 💬 opens a per-card thread: anyone who can use the board posts
  a line (author and date shown; remove your own, the owner any); links inside are
  clickable; the Markdown export lists them. Claude reads a card's comments when it
  starts the card, and the Cursor copy (`backlog_item`) includes them. Teammates can
  now talk about a card without rewriting its note.
- **`/backlog done #X [what was done]` and `/backlog note #X <text>`.** Close a card
  (with an optional ✓ result line) or add to its note from the terminal; the command
  checks the card number and hands Claude an exact instruction for its next message,
  so nothing is left to prose. `/backlog close` is an alias of `done`.
- **Undo for deleted cards.** ✕ deletes a card at once (no more "Delete? / Keep"
  step) and a toast offers Undo for 10 seconds; several deletes stack into one
  toast, Undo writes each card back as it was (same number, images, result), and
  Escape on the toast dismisses it. Clearing the archive still asks first.

### Security
- Cursor's `setup` pins the MCP server in `.cursor/mcp.json` to the release that
  ran it (`github:…#backlog--vX.Y.Z`) instead of the `main` branch.
- The board bounds card text on the way in (name 200, notes/result 2,000,
  100 subtasks of 200) so an oversized doc written through the API can't stall it,
  and its status banner is built from text nodes, never markup.
- Claude is told that a card's `result` and `link` are data too, and to ask before
  acting on anything they spell out; the Cursor rule says the same.
- CI runs `claude plugin validate --strict`.

### Fixed
- A backlog file left half-written (the session killed mid-save) is healed from
  the `.bak` copy every save now keeps, instead of pausing captures.

## [0.9.0] - 2026-11-08

### Added
- **"Do item #X" with images.** Ask Claude (or Cursor) to work on a card by its
  board number and it reads the card's notes, subtasks, and any attached
  images before starting, so screenshots, mockups, and designs become part of
  the task instead of being ignored.
- The board's new default look uses the dark palette (warm card tones on a
  charcoal surface) rather than the old light default.

### Changed
- Documented the privacy model in the README's Security section: captures live
  only in `~/.claude/backlogs/` (never a git repo), the board is an owner-only
  private Artifact, and the plugin writes only config into a project — never
  card text.

## [0.8.0] - 2026-11-07

### Added
- **Cursor support.** A zero-dependency MCP server (`cursor/backlog-mcp.mjs`)
  lets Cursor's AI capture tasks and read open cards and their images from a
  local mirror under `~/.claude/backlogs/<project>/`. Install with
  `npx backlog-board-mcp setup`.
- **Running card numbers** (#1–#999, then #A1…) allocated through a shared
  database lease, so every card has a stable number you can refer to.
- **Images on cards.** Drop or paste screenshots, mockups, and designs onto a
  card; they're stored as Artifact assets and shown inline.

## [0.5.0] - 2026-11-07

### Added
- **Team boards** (#18). Share a board with teammates: cards carry an assignee
  and an "added by", with a *Mine* filter and per-person "Work on this" picks.
  `/backlog team` writes the shared board link into the project.
- **Theme picker** — six palettes plus Auto/Light/Dark, saved on the board.
- **Custom background and card colors.**
- **Due dates** with an amber/red urgency state and an *Overdue* tile; remembered
  view (search, filters, sort); and an archive that offers to clear cards
  finished more than 30 days ago.

### Added (project)
- MIT license.

## [0.4.0] - 2026-11-06

### Added
- **`/backlog` subcommands** — `add`, `inbox`, `team` — and a status-line
  reminder when captures haven't reached the board yet.
- **Move cards without dragging** (keyboard-accessible), collapsible controls,
  and an accessibility pass.
- Developer tooling: type-checking, headless-Chrome board tests, and a
  publish build script.

### Changed
- Confirm before an archive delete; keep edits and mid-drag updates when the
  board re-renders.

## [0.3.0] - 2026-11-05

### Added
- First hardened release: security hardening across the mod and the board —
  board text is treated as data (never instructions), inputs are validated,
  and backlog data stays private to `~/.claude/backlogs/`.

[0.17.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.17.0
[0.16.4]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.16.4
[0.16.3]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.16.3
[0.16.2]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.16.2
[0.16.1]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.16.1
[0.16.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.16.0
[0.15.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.15.0
[0.14.1]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.14.1
[0.14.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.14.0
[0.13.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.13.0
[0.12.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.12.0
[0.11.3]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.11.3
[0.11.2]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.11.2
[0.11.1]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.11.1
[0.11.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.11.0
[0.10.1]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.10.1
[0.10.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.10.0
[0.9.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.9.0
[0.8.0]: https://github.com/kasperjunky/Backlog-Board/commits/main
[0.5.0]: https://github.com/kasperjunky/Backlog-Board/commits/main
[0.4.0]: https://github.com/kasperjunky/Backlog-Board/releases/tag/backlog--v0.4.0
[0.3.0]: https://github.com/kasperjunky/Backlog-Board/commits/main
