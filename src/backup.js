// Created 2026-12-26 UTC. Updated 2026-12-28. Unencrypted, uncompressed .jehu v1 format:
// 8 ASCII magic bytes, big-endian uint32 manifest length, 64 ASCII hex
// SHA-256 of the UTF-8 JSON manifest, manifest, then originals in order.
import { parseBook, validateFile } from './books.js'
import { addBook, getBook, hashFile, listBooks } from './library-store.js'

const magic = 'JEHUBK01'
const headerSize = 8 + 4 + 64
const MiB = 1024 * 1024
const maxManifest = 4 * MiB
const maxFiles = 512 * MiB
const maxBooks = 500

function check(valid) {
  if (!valid) throw new Error('This backup is invalid or damaged. Choose an intact .jehu backup.')
}

function limits(rows, metadataSize) {
  if (metadataSize > maxManifest || rows.length > maxBooks || rows.reduce((n, row) => n + row.size, 0) > maxFiles) {
    throw new Error('Backup limit exceeded. Use up to 500 books, 512 MB of files and 4 MB of reading data.')
  }
}

// Only the original bytes and user-managed fields travel between browsers.
// The recipient reconstructs the text and PDF warnings using the current parser.
export async function createBackup() {
  const books = await listBooks()
  if (!books.length) throw new Error('Add a book before creating a backup.')
  const rows = books.map(({ id, fileName, size, format, layout, title, author, addedAt, lastRead, progress, position, bookmarks }) =>
    ({ id, fileName, size, format, layout, title, author, addedAt, lastRead, progress, position, bookmarks }))
  limits(rows, 0)
  const manifest = new Blob([JSON.stringify(rows)])
  limits(rows, manifest.size)
  const size = new Uint8Array(4)
  new DataView(size.buffer).setUint32(0, manifest.size)
  const parts = [magic, size, await hashFile(manifest), manifest]
  for (const row of rows) {
    const book = await getBook(row.id)
    if (!book || book.blob.size !== row.size || await hashFile(book.blob) !== row.id) {
      throw new Error('A book changed or could not be read. Check the library and try again.')
    }
    parts.push(book.blob)
  }
  return new Blob(parts, { type: 'application/octet-stream' })
}

const validText = value => typeof value === 'string' && value.length <= 512
const validNumber = value => Number.isSafeInteger(value) && value >= 0
const validPosition = value => validNumber(value?.section) && validNumber(value?.block)

async function unpack(backup) {
  check(backup.size >= headerSize && backup.size <= headerSize + maxManifest + maxFiles)
  const header = await backup.slice(0, headerSize).arrayBuffer()
  const decoder = new TextDecoder()
  check(decoder.decode(header.slice(0, 8)) === magic)
  const length = new DataView(header).getUint32(8)
  let offset = headerSize + length
  check(length > 0 && length <= maxManifest && offset <= backup.size)
  const manifest = backup.slice(headerSize, offset)
  check(await hashFile(manifest) === decoder.decode(header.slice(12)))
  let rows
  try {
    rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await manifest.arrayBuffer()))
  } catch {
    throw new Error('Cannot read this backup. Choose an intact .jehu backup.')
  }
  check(Array.isArray(rows) && rows.length > 0 && rows.length <= maxBooks)
  const ids = new Set()
  for (const row of rows) {
    check(typeof row?.id === 'string' && /^[0-9a-f]{64}$/.test(row.id) && !ids.has(row.id))
    ids.add(row.id)
    check(validNumber(row.size) && row.size > 0 && offset + row.size <= backup.size)
    check(validText(row.fileName) && !/[\/\\\x00-\x1f]/.test(row.fileName))
    check(validText(row.title) && validText(row.author) && validNumber(row.lastRead) && validNumber(row.addedAt))
    check(Number.isFinite(row.progress) && row.progress >= 0 && row.progress <= 100 && validPosition(row.position))
    check(Array.isArray(row.bookmarks) && row.bookmarks.every(mark => validPosition(mark) && validText(mark.label)))
    const file = new File([backup.slice(offset, offset + row.size)], row.fileName)
    check(validateFile(file) === row.format)
    // Positions use section and block numbers. Older exports lack a layout
    // field and must be parsed with the same boundaries that created them.
    check(row.layout === undefined || row.layout === 1 || row.layout === 2 || (row.layout === 3 && ['EPUB','TXT'].includes(row.format)))
    row.layout ??= 1
    offset += row.size
    // Never accept untrusted pre-parsed sections or serialized files.
    row.file = file
    row.parsed = null
  }
  check(offset === backup.size)
  limits(rows, length)
  return rows
}

export async function restoreBackup(file, onProgress = () => {}) {
  const rows = await unpack(file)
  const existing = new Set((await listBooks()).map(book => book.id))
  const missing = []
  // Check all bytes and parse all missing books before writing anything.
  // Keep a bounded cache for small restores. Larger books are parsed again
  // during save rather than keeping an entire library of text in memory.
  let budget = 16 * MiB
  for (const [index, row] of rows.entries()) {
    onProgress('Checking book ' + (index + 1) + ' of ' + rows.length)
    check(await hashFile(row.file) === row.id)
    if (existing.has(row.id)) continue
    const parsed = await parseBook(row.file, undefined, row.layout)
    let cost = 0
    for (const section of parsed.sections) {
      cost += 256 + 2 * section.title.length
      for (const block of section.blocks) cost += 128 + 2 * block.text.length
    }
    if (cost <= budget) {
      budget -= cost
      row.parsed = parsed
    }
    missing.push(row)
  }
  let added = 0
  try {
    for (const [index, row] of missing.entries()) {
      onProgress('Saving book ' + (index + 1) + ' of ' + missing.length)
      const parsed = row.parsed || await parseBook(row.file, undefined, row.layout)
      const result = await addBook(row.file, parsed, row)
      if (!result.duplicate) added++
      row.parsed = null
    }
  } catch (cause) {
    throw new Error('Restored ' + added + ' before stopping. ' + cause.message + ' You can retry safely.', { cause })
  }
  return { added, duplicates: rows.length - added }
}
