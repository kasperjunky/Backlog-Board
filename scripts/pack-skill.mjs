#!/usr/bin/env node
// Packs account-skill/backlog-board/ as the ZIP a Claude account takes for a
// custom skill: the skill folder at the ZIP's root, forward slashes in names.
// Written by hand (no dependencies) because the usual Windows tools write
// backslashes into ZIP names, which other unzippers read as one odd file name.
//   node scripts/pack-skill.mjs            → dist/backlog-board-skill.zip
//   node scripts/pack-skill.mjs <out.zip>
import { deflateRawSync } from 'node:zlib'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ROOT } from './page.mjs'

export const SKILL_NAME = 'backlog-board'
export const SKILL_DIR = join(ROOT, 'account-skill', SKILL_NAME)

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// A text file with Unix line endings, whatever the checkout gave it: Git on
// Windows may hand out CRLF, and the ZIP must not depend on where it was built.
// A file with a NUL byte is taken as binary and left as it is.
export function unixText(buf) {
  return buf.includes(0) ? buf : Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1')
}

// Every file under the skill folder, as [name inside the ZIP, contents], sorted.
export function skillFiles(dir = SKILL_DIR, prefix = SKILL_NAME) {
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...skillFiles(full, prefix + '/' + name))
    else out.push([prefix + '/' + name, unixText(readFileSync(full))])
  }
  return out
}

// A ZIP of those files. The date is fixed, so the same files give the same bytes.
export function zip(files) {
  const DOS_TIME = 0, DOS_DATE = 0x21 // 1980-01-01 00:00
  const local = [], central = []
  let offset = 0
  for (const [name, data] of files) {
    const nameBuf = Buffer.from(name, 'utf8')
    const packed = deflateRawSync(data, { level: 9 })
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8)
    head.writeUInt16LE(DOS_TIME, 10); head.writeUInt16LE(DOS_DATE, 12); head.writeUInt32LE(crc32(data), 14)
    head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nameBuf.length, 26)
    local.push(head, nameBuf, packed)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x0800, 8); entry.writeUInt16LE(8, 10)
    entry.writeUInt16LE(DOS_TIME, 12); entry.writeUInt16LE(DOS_DATE, 14); entry.writeUInt32LE(crc32(data), 16)
    entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(nameBuf.length, 28)
    entry.writeUInt32LE(offset, 42)
    central.push(entry, nameBuf)
    offset += head.length + nameBuf.length + packed.length
  }
  const dir = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, dir, end])
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] || join(ROOT, 'dist', SKILL_NAME + '-skill.zip'))
  const files = skillFiles()
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, zip(files))
  console.log('Packed ' + files.length + ' file' + (files.length === 1 ? '' : 's') + ' into ' + out)
}
