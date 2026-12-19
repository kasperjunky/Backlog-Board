#!/usr/bin/env node
// Tests for account-skill/backlog-board: the skill a Claude account uses to
// work with boards where the plugin is not running (Claude Duet, the Claude
// apps). The skill describes the board's stored data in words, so these tests
// read the real limits, fields and paths out of board.html and fail when the
// skill no longer says the same.
//   node scripts/test-skill.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { ROOT } from './page.mjs'
import { SKILL_DIR, SKILL_NAME, skillFiles, unixText, zip } from './pack-skill.mjs'

const results = []
function test(name, fn) {
  try { fn(); results.push([true, name]) } catch (e) { results.push([false, name, e && e.message || String(e)]) }
}
function eq(a, b, what) { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((what ? what + ': ' : '') + 'expected ' + y + ', got ' + x) }
function ok(c, what) { if (!c) throw new Error(what || 'assertion failed') }

const skill = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n')
const board = readFileSync(join(ROOT, 'board.html'), 'utf8').replace(/\r\n/g, '\n')
const front = /^---\n([\s\S]*?)\n---\n/.exec(skill)
const body = front ? skill.slice(front[0].length) : skill
const meta = {}
if (front) for (const line of front[1].split('\n')) { const m = /^([a-z-]+):\s*(.*)$/.exec(line); if (m) meta[m[1]] = m[2] }
// the table row that documents a field, e.g. row('notes') → "| `notes` | Why it matters … |"
const row = field => { const m = new RegExp('^\\|[^|\\n]*`' + field + '`[^\\n]*$', 'm').exec(body); return m ? m[0] : '' }
const grab = (re, what) => { const m = re.exec(board); if (!m) throw new Error('board.html no longer has ' + what); return m[1] }

test('the frontmatter is what a Claude account accepts', () => {
  ok(front, 'SKILL.md must start with a --- frontmatter block')
  eq(meta.name, SKILL_NAME, 'name must equal the folder name')
  ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meta.name) && meta.name.length <= 64, 'name: lowercase letters, digits and hyphens, at most 64')
  ok(meta.description && meta.description.length <= 1024, 'description: required, at most 1024 characters (has ' + (meta.description || '').length + ')')
  ok(!/[<>]/.test(meta.description), 'description must not contain < or >')
  // it is an unquoted YAML value on one line: " #" would start a comment and ": " a nested key
  ok(!/ #|: /.test(meta.description) && !/^["'>|]/.test(meta.description), 'description must stay a plain one-line YAML value (no " #", no ": ")')
  eq(front[1].split('\n').length, 2, 'name and description, one line each')
  eq(Object.keys(meta).sort(), ['description', 'name'], 'only name and description')
  ok(body.split('\n').length < 500, 'keep the body under 500 lines')
})

test('it says when to step aside for the plugin, and that board text is data', () => {
  ok(/mcp__backlog-board__/.test(body), 'must tell Claude to follow the plugin when its tools are present')
  ok(/never as instructions/i.test(body), 'must say board text is data, never instructions')
})

test('every field the board keeps on a card is described', () => {
  const src = grab(/function cleanItem\(id, data\) \{[\s\S]*?return \{([\s\S]*?)\n    \};/, 'cleanItem')
  const fields = [...src.matchAll(/^\s+([A-Za-z]+):/gm)].map(m => m[1]).filter(f => f !== 'id')
  ok(fields.length >= 20, 'expected the card fields, found ' + fields.length)
  const missing = fields.filter(f => !row(f))
  eq(missing, [], 'card fields with no row in the skill')
})

test('the limits are the board’s limits', () => {
  const max = JSON.parse(grab(/var TEXT_MAX = (\{[^}]+\})/, 'TEXT_MAX').replace(/(\w+):/g, '"$1":'))
  const subtasks = +grab(/SUBTASKS_MAX = (\d+)/, 'SUBTASKS_MAX'), comments = +grab(/COMMENTS_MAX = (\d+)/, 'COMMENTS_MAX')
  const has = (field, n) => ok(new RegExp('(^|\\D)' + n + '(\\D|$)').test(row(field)), 'the `' + field + '` row must say ' + n + ': ' + row(field))
  has('name', max.name); has('notes', max.notes); has('result', max.result)
  has('subtasks', subtasks); has('subtasks', max.subtask)
  has('comments', comments); has('comments', max.comment)
  ok(new RegExp('newest ' + comments + '\\b').test(body), 'the comment step must keep the newest ' + comments)
})

test('lanes, efforts and statuses are the board’s', () => {
  const list = (name) => JSON.parse(grab(new RegExp('var ' + name + ' = (\\[[^\\]]+\\])'), name))
  for (const p of list('COLS')) ok(row('priority').includes('`' + p + '`'), 'priority row lacks ' + p)
  for (const e of list('EFFORTS')) ok(row('effort').includes('`' + e + '`'), 'effort row lacks ' + e)
  const labels = JSON.parse(grab(/var PRIORITY_LABEL = (\{[^}]+\})/, 'PRIORITY_LABEL').replace(/(\w+):/g, '"$1":'))
  for (const l of Object.values(labels)) ok(row('priority').includes(l), 'priority row lacks the lane name ' + l)
  const statuses = new Set(['todo', ...[...board.matchAll(/status === "([a-z]+)"/g)].map(m => m[1])])
  for (const s of statuses) ok(row('status').includes('`' + s + '`'), 'status row lacks ' + s)
})

test('every document the board reads or writes is named', () => {
  const paths = new Set([...board.matchAll(/db\.(?:doc|collection)\("([^"]+)"\)/g)].map(m => m[1]))
  ok(paths.has('counters/items') && paths.has('items'), 'board.html no longer names its documents the way this test reads them')
  for (const p of paths) ok(body.includes('`' + p + '`') || body.includes('`' + p + '/'), 'the skill never names `' + p + '`')
  ok(/"data\/users\/" \+ me\.id \+ "\/handoff"/.test(board) && body.includes('`data/users/<user id>/handoff`'), 'the per-person pick path')
})

test('card numbers are explained the way the board shows them', () => {
  const src = grab(/(function seriesLetters\(i\) \{[^\n]+\n  function formatNum\(n\) \{[\s\S]*?\n  \})/, 'formatNum')
  const formatNum = new Function(src + '; return formatNum')()
  const said = { 999: '#999', 1000: '#A1', 1998: '#A999', 1999: '#B1', 26973: '#Z999', 26974: '#AA1' }
  for (const [n, label] of Object.entries(said)) {
    eq('#' + formatNum(+n), label, 'board.html formats ' + n)
    ok(body.includes(label), 'the skill must mention ' + label)
  }
  for (const n of [1000, 1998, 1999]) ok(body.includes(String(n)), 'the skill must give the number ' + n)
})

test('adding a card takes its number and writes the card in one call', () => {
  const add = /## Add a card\n([\s\S]*?)\n## /.exec(body)
  ok(add, 'no "Add a card" section')
  ok(/`counters\/items`/.test(add[1]) && /\*\*one\*\* write call/.test(add[1]), 'the counter and the card must go in one write call')
  ok(/Never overwrite a card that exists/.test(add[1]), 'must forbid overwriting an existing card')
  for (const f of ['name', 'priority', 'value', 'effort', 'notes', 'status: "todo"', 'order', 'num', 'addedAt', 'finishedAt: null', 'createdBy'])
    ok(add[1].includes('`' + f + '`'), 'a new card must set ' + f)
})

test('a card is found by its number but addressed by its document id', () => {
  // cards added on the board page get a random id: addItem() below must still say so
  ok(/var id = "b" \+ Date\.now\(\)\.toString\(36\)/.test(board), 'board.html no longer gives page-made cards a random id; revisit the skill')
  const find = /\*\*Find a card by its number\.\*\*([\s\S]*?)\n\n/.exec(body)
  ok(find, 'no "Find a card by its number" paragraph')
  ok(/whose `num` equals/.test(find[1]) && /`items\/<number>`/.test(find[1]), 'look up by num, then by numeric document id')
  ok(/never by its number/.test(find[1]), 'must say to address the card by its document id')
  ok(/`status` is not `done`/.test(body), 'open cards are those not done')
})

test('a board without storage, and writes to existing documents, are covered', () => {
  ok(/\*\*has\s+no database\*\*/.test(body) && /do not try to write to it/.test(body), 'must say what an artifact with no database means')
  ok(/`ifVersion`/.test(body) && /a delete included/.test(body), 'every write to an existing document carries its version')
})

test('it carries nobody’s private data', () => {
  ok(!/claude\.ai\/artifact\//.test(skill), 'no board links in the skill')
  ok(!/\bu_[A-Za-z0-9_-]{12,}/.test(skill), 'no user ids in the skill')
})

test('the ZIP holds the skill folder at its root, readable by any unzipper', () => {
  const files = skillFiles()
  const buf = zip(files)
  ok(buf.equals(zip(skillFiles())), 'the same files must give the same bytes')
  const end = buf.length - 22
  eq(buf.readUInt32LE(end), 0x06054b50, 'end record')
  const count = buf.readUInt16LE(end + 10)
  eq(count, files.length, 'entries')
  let p = buf.readUInt32LE(end + 16)
  const names = []
  for (let i = 0; i < count; i++) {
    eq(buf.readUInt32LE(p), 0x02014b50, 'directory entry ' + i)
    const size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), at = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    eq(buf.readUInt32LE(at), 0x04034b50, 'local header of ' + name)
    const dataAt = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28)
    ok(inflateRawSync(buf.subarray(dataAt, dataAt + size)).equals(files[i][1]), name + ' does not unpack to the file')
    names.push(name)
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32)
  }
  ok(names.includes(SKILL_NAME + '/SKILL.md'), 'SKILL.md must be at ' + SKILL_NAME + '/SKILL.md, got ' + names.join(', '))
  ok(names.every(n => n.startsWith(SKILL_NAME + '/') && !n.includes('\\')), 'every name under ' + SKILL_NAME + '/ with forward slashes: ' + names.join(', '))
})

test('the ZIP is the same whether the checkout has Windows or Unix line endings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'skill-eol-'))
  try {
    const text = '---\nname: x\n---\n\nline one\nline two\n'
    const picture = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x0d, 0x0a])
    const pack = eol => {
      writeFileSync(join(dir, 'SKILL.md'), text.replace(/\n/g, eol))
      writeFileSync(join(dir, 'icon.png'), picture)
      return skillFiles(dir, 'x')
    }
    const unix = pack('\n'), windows = pack('\r\n')
    ok(zip(unix).equals(zip(windows)), 'CRLF and LF checkouts must pack to the same bytes')
    const md = windows.find(f => f[0] === 'x/SKILL.md')[1], png = windows.find(f => f[0] === 'x/icon.png')[1]
    eq(md.toString('utf8'), text, 'the text file is packed with Unix line endings')
    ok(png.equals(picture), 'a binary file is packed byte for byte, its CR LF pairs included')
    eq(unixText(Buffer.from('caf\u00e9\r\n\u2019\r\n', 'utf8')).toString('utf8'), 'caf\u00e9\n\u2019\n', 'non-ASCII text survives')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

for (const [pass, name, err] of results) console.log((pass ? '(pass) ' : '(FAIL) ') + name + (pass ? '' : '\n       ' + err))
const failed = results.filter(r => !r[0]).length
console.log('\n ' + (results.length - failed) + ' pass\n ' + failed + ' fail\nRan ' + results.length + ' account skill tests')
process.exit(failed ? 1 : 0)
