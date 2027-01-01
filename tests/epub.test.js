import test from 'node:test'
import assert from 'node:assert/strict'
import { openEpubArchive, parseText, EPUB_LIMIT, TXT_LIMIT } from '../src/epub.js'

import { fixtureZip } from './epub-fixtures.js'

test('EPUB ZIP stored and deflated UTF-8 entries', async () => {
  const archive = await openEpubArchive(fixtureZip([['OPS/chapter.xhtml', 'A readable passage.', 8]]))
  assert.equal(await archive.read('OPS/chapter.xhtml'), 'A readable passage.')
})
test('reject ZIP traversal, duplicate keys, flags, size, corruption and encryption', async () => {
  for (const file of [
    fixtureZip([['../outside', 'no']]),
    fixtureZip([['/outside', 'no']]),
    fixtureZip([['https://example.invalid/file', 'no']]),
    fixtureZip([['book', 'one'], ['book', 'two']]),
    fixtureZip([['book', 'no']], { book: ({ local, record }) => { local.writeUInt16LE(1, 6); record.writeUInt16LE(1, 8) } }),
    fixtureZip([['book', 'no', 8]], { book: ({ local, record }) => { local.writeUInt32LE(0xffffffff, 22); record.writeUInt32LE(0xffffffff, 24) } }),
    fixtureZip([['META-INF/encryption.xml', '<e/>']]),
    new File([new Uint8Array(EPUB_LIMIT + 1)], 'huge.epub'),
    new File(['not ZIP'], 'not.epub')
  ]) await assert.rejects(openEpubArchive(file))
  const invalid = await openEpubArchive(fixtureZip([['book','abc']], { book: ({ packed }) => packed.fill(0) }))
  await assert.rejects(invalid.read('book'))
})
test('reject underestimated or capped expansion rather than accumulating output', async () => {
  const file = fixtureZip([['book', 'x'.repeat(1000000), 8]], { book: ({ local, record }) => {
    local.writeUInt32LE(500, 22); record.writeUInt32LE(500, 24)
  } })
  const archive = await openEpubArchive(file)
  await assert.rejects(archive.read('book'))
  const safe = await openEpubArchive(fixtureZip([['book', 'x'.repeat(1000), 8]]))
  await assert.rejects(safe.read('book', 500))
})
test('TXT plain text only, UTF-8 and file size checks', async () => {
  const parsed = await parseText(new File(['One line\ncontinues.\n\nCHAPTER II\n\n<script>literal text</script>'], 'Public_domain.txt'))
  assert.equal(parsed.title, 'Public domain')
  assert.equal(parsed.format, 'TXT')
  assert.equal(parsed.sections.length, 2)
  assert.equal(parsed.sections[0].blocks[0].text, 'One line continues.')
  assert.equal(parsed.sections[1].blocks[1].text, '<script>literal text</script>')
  for (const source of [new Uint8Array([0xff, 0xfe]), '\x00binary', '%PDF-1.0', '  ', new Uint8Array(TXT_LIMIT + 1)]) {
    await assert.rejects(parseText(new File([source], 'bad.txt')))
  }
})
