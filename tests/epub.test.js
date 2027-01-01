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

test('TXT layout 3 bounds very large and dense sections; legacy layouts retain exact coordinates', async () => {
  const enormous = new File(['x'.repeat(TXT_LIMIT)], 'Huge.txt')
  const modern = await parseText(enormous)
  const legacy = await parseText(enormous, undefined, 1)
  const legacyAlias = await parseText(enormous, undefined, 2)
  assert.equal(modern.layout, 3)
  assert.equal(legacy.layout, 1)
  assert.equal(legacyAlias.layout, 2)
  assert.deepEqual(legacyAlias.sections, legacy.sections)
  assert.equal(legacy.sections.length, 1)
  assert.equal(legacy.sections[0].blocks.length, 1311)
  assert.ok(modern.sections.length > 1)
  assert.match(modern.sections[1].title, /continued 2/)
  assert.deepEqual(modern.sections.flatMap(s => s.blocks), legacy.sections[0].blocks)
  for (const section of modern.sections) {
    assert.ok(section.blocks.length <= 200)
    assert.ok(section.blocks.reduce((n, b) => n + b.text.length, 0) <= 80000)
  }
  const dense = new File([Array.from({length:401}, (_,i) => 'Passage ' + i).join('\n\n')], 'Dense.txt')
  assert.deepEqual((await parseText(dense)).sections.map(s => s.blocks.length), [200,200,1])
  assert.deepEqual((await parseText(dense, undefined, 1)).sections.map(s => s.blocks.length), [401])
})

test('TXT layout 3 never splits a Unicode surrogate pair; layout 1/2 remain historical', async () => {
  const input = 'x'.repeat(3999) + '😀tail'
  const file = new File([input], 'Unicode.txt')
  const current = (await parseText(file)).sections[0].blocks.map(b => b.text)
  assert.deepEqual(current, ['x'.repeat(3999), '😀tail'])
  assert.ok(current.every(s => s.isWellFormed()))
  for (const layout of [1,2]) {
    const old = (await parseText(file, undefined, layout)).sections[0].blocks.map(b => b.text)
    assert.equal(old[0].length,4000)
    assert.equal(old[0].charCodeAt(3999),0xd83d)
    assert.equal(old[1].charCodeAt(0),0xde00)
    assert.equal(old.join(''),input)
  }
  await assert.rejects(parseText(file,undefined,99), /Unsupported/)
})
