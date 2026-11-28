# Design: tamper-proof comment and card authorship on team boards

Status: design only, 2026-11-28. Nothing here is built. Outcome of plan 007 (board card #36).

## The problem

On a board shared with teammates as Contributors, the page shows who added a card
("by Ana") and who wrote each comment. Both are ordinary fields of the card document
(`createdBy`, and `by` on each entry of `comments`), and every Contributor may write
every field of every card. So a Contributor can write a comment under someone else's
id, change the text of someone else's comment, or delete it. The page hides the delete
button from non-authors, but that is only the page.

`assignee` is out of scope: assigning a card to someone else is the feature.

## Facts

Sources: the artifact platform's type definitions for the `db` and `user` capabilities
(runtime contract 0.2.96), and the experiment below.

1. **A `{self}` rule covers the documents below it.** A rule "applies to its path and
   everything below"; with `votes/{self}`, each viewer writes "`votes/<their id>` (or
   documents below it)". *Confirmed in the type definitions and by experiment.*
2. **Limits.** One document: 256 KiB serialized, 32 levels deep. One artifact database:
   25,000 documents. One view: 64 live subscriptions. A query returns at most 1,000
   documents and scans without indexes ("hundreds to low thousands" per collection).
   *Confirmed in the type definitions.*
3. **One subscription can deliver every person's document.** With the prefix rule
   `read: "view"`, a listener on the collection receives all the documents in it, and
   each document's id is its writer's user id. There is no query across the
   subcollections of several documents, so data stored one level deeper needs one
   subscription per person. *First part confirmed by experiment (a view-level read listed
   every document); second part follows from the API, which has no such query.*
4. **Moderation.** With `write: "owner"` on the prefix, only the artifact's own owner can
   change or delete another person's document. An Editor cannot; `write: "admin"` would
   let every Editor, and anyone granted Owner in the share menu, do so. With
   `write: "self"` nobody can, the owner included. *Confirmed in the type definitions and
   by experiment.*
5. **Republishing keeps the data.** Documents survive republishes. The rules in force are
   those of the version being served, from the next call after it goes live. Comments
   already stored on cards stay where they are. *Confirmed in the type definitions.*
6. **A refused write.** The page's call rejects with code `invalid_argument`; a refused
   read looks like a document that does not exist. There is no "permission denied" code.
   *Confirmed in the type definitions and by experiment.*
7. **Not everyone has an id.** A signed-out visitor has none, and an Editor invited from
   outside the organization "writes and may have none". A person without an id has no
   `{self}` area. *Confirmed in the type definitions.*
8. **The rules are access control, not encryption.** The owner or any Editor can publish
   different rules or a different page later, then rewrite what is stored, and nobody is
   told. *Confirmed in the type definitions.*

## Experiment

Status: run on 2026-11-28, with one account.

A throwaway private artifact was published with the rule pair

```
{ path: "authored", read: "view", write: "owner" },
{ path: "authored/{self}", write: "interact" }
```

and written to through the database tool, which can act at a lowered access level while
keeping the caller's identity. The server confirmed the level on each call.

| Write | Acting as | Result |
|---|---|---|
| `authored/<own id>` | Contributor | accepted |
| `authored/<own id>/cards/c1` | Contributor | accepted |
| `authored/<another id>` | Contributor | refused (`invalid_argument`) |
| `authored/<another id>/cards/c1` | Contributor | refused |
| `authored/<another id>` (create) | Editor | refused |
| `authored/<another id>` (create) | owner | accepted |
| delete the owner-written `authored/<another id>` | Contributor | refused |
| update it | Editor | refused |
| delete it | owner | accepted |
| list `authored` | Viewer | returned every document |

Limit of this experiment: it used one real account at lowered levels, not a second
person. It shows that the rule tells a person's own id from any other id and enforces the
levels; it does not show a second real person being refused in a browser. That last
check needs a teammate and is listed under open questions.

## Options

### Option A: one document per person

`authored/<userId>` = `{ comments: { "<cardId>": [{ at, text }] }, cards: ["<cardId>", …] }`

- **Rules added:** the pair above, with the prefix at `write: "owner"`.
- **Forging and deleting.** A Contributor can no longer write, change or delete another
  person's comment, or claim to have created someone else's card. They can still backdate
  their own comments (`at` is their own clock), and still edit any card's name and notes.
- **Reading.** One subscription to `authored` beside the one to `items`. The page builds
  each card's thread by collecting that card's entries from every document, the document
  id being the author, and sorting by `at`.
- **Caps.** 1,000 characters per comment as now. The 100-per-card cap becomes 100 per
  person per card on write, and the newest 100 on display. New: a per-person total, since
  the whole document must stay under 256 KiB. At a typical 100 characters that is about
  2,000 comments per person; the page refuses a new comment near the limit and says so.
- **Deleted cards.** Their comments stay in people's documents. A person's page drops its
  own entries for cards that no longer exist the next time it writes, and only after a
  definitive (not cached) card list.
- **Existing comments.** They stay on the cards and are shown below a divider as "earlier
  comments, author not verified". They are not moved: only the author's own page could
  move one, and it would be trusting the very `by` field that may be forged.
- **Card authorship.** "by Ana" is shown as verified when Ana's document lists the card.
  This proves Ana created a card with that number. It proves nothing about the card's
  current text, which every Contributor may edit.
- **Moderation.** The owner can remove a comment by rewriting that person's document.
  Editors cannot.
- **No id.** A person without an id cannot comment (today their comment is saved with no
  author).

### Option B: one document per person per card

`authored/<userId>` = `{}` (a marker), `authored/<userId>/cards/<cardId>` = `{ comments: [{ at, text }], created: true }`

Same guarantees as A. Differences:

- No per-person size limit worth mentioning: each document holds one card's comments.
- The page needs one subscription per person who has ever commented, found through the
  markers. The cap of 64 subscriptions per view limits a board to about 60 commenters.
- Claude and the Cursor copy need one read per person per card instead of one list.
- More documents (people × cards commented), still far below 25,000 for a backlog.
- Two-level rules and paths are harder to model in the test stand-in.

### Option C: comments stay on the card, each person keeps a receipt

`receipts/<userId>` = `{ comments: ["<cardId>:<at>:<hash of text>", …], cards: ["<cardId>", …] }`

The page marks a comment as verified when its author's receipt lists it, and everything
else as unverified.

- **Forging.** A forged or altered comment shows as unverified. It is not prevented.
- **Deleting.** Still possible for every Contributor, silently.
- **Smallest change:** cards, the Markdown export, Claude's instructions and the Cursor
  copy keep their shape. Existing comments simply show as unverified.
- Adds a second write per comment that can fail on its own, leaving a real comment
  marked unverified.

### Comparison

| | A | B | C |
|---|---|---|---|
| Forged comment | prevented | prevented | shown as unverified |
| Altered comment text | prevented | prevented | shown as unverified |
| Deleting another's comment | owner only | owner only | any Contributor |
| Verified "added by" | yes | yes | yes |
| Subscriptions | 2 | 1 + one per commenter | 2 |
| New limit | about 2,000 comments per person | about 60 commenters | none |
| Size of the build | medium | large | small |

## Impact

What a build of option A would touch.

- **`BOARD_CAPABILITIES` in `hooks/register.tsx`:** two more rules. Every existing board
  has to be republished to get them. The mod already has each board republished when the
  page it ships changes, and that publish passes the capabilities, so no new mechanism is
  needed. The rules and the page must go out together.
- **`board.html`:** a second subscription and a per-person store; `makeThread` reads the
  merged thread and writes only the viewer's own document; the remove button follows the
  rule (author, or owner); the "earlier comments" divider; the verified mark beside "by";
  the size guard; pruning entries of deleted cards. The Markdown export and the Backup
  file (which today carries comments inside each card) gain the per-person comments.
  Restore cannot put them back under their authors, so restored comments come back as
  unverified ones on the card. A viewer without an id sees threads read-only.
- **Instructions to Claude (the guide in `hooks/register.tsx`):** WORK ON A PICK reads a
  card's comments by listing `authored` and taking that card's entries; it can say "added
  by Ana (verified)" or "the card says Ana added it"; the Cursor copy procedure merges
  both sources into the same `comments: [{ by, at, text }]` shape.
- **`cursor/backlog-mcp.mjs`:** no change. It reads the local copy, whose shape stays.
- **`tests/board/mock-db.js`:** it has no notion of rules today. It needs the viewer's id
  and the one rule pair, refusing a write to another id with `invalid_argument`, so tests
  can show a forged write failing and the page handling it.
- **New board tests (about ten):** merged thread order; add and remove write only the own
  document; another person's remove button absent for a Contributor and present for the
  owner; refused write handled; earlier comments shown as unverified; verified and
  unverified "by"; size guard; pruning waits for a definitive list; no-id viewer is
  read-only; export includes both kinds.
- **Migration and rollback.** Nothing is migrated. Rolling back to an older page hides the
  per-person comments (the data stays) and shows the earlier ones again. A board that has
  not been republished keeps working exactly as now.

Rough size: about 250 lines in `board.html`, 40 in the mod, 60 in the test stand-in, ten
board tests and two or three mod tests. One release, with a board republish for everyone.

## Recommendation

Do not build this now. Protecting comments creates one tamper-proof corner on a board
where every Contributor can still rewrite or delete every card, and the text Claude acts
on is the card's, not its comments. The README already tells people to share a board only
with those they would trust with edit access, and Claude already words authorship as a
claim. If a team starts relying on comments as a record of who said what, build option A:
it prevents forging and silent deletion with one extra subscription, and the experiment
shows the platform enforces it. Option C is not worth building, since it leaves deletion
open; option B only pays off for a team larger than this tool is aimed at.

## Open questions

1. Is any board shared with people today? If none is, there is nobody to protect yet.
2. A two-person check in a browser (a teammate tries to write under the owner's id) has
   not been run.
3. Under option A, should Editors be able to moderate (`write: "admin"` on the prefix), or
   only the owner? The design assumes only the owner.
4. Should a card's name and notes get any protection? That would mean per-card ownership
   and is a different, larger design; this document assumes not.
