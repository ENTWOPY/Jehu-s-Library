import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { fixtureZip } from './epub-fixtures.js'
const moduleSource = await readFile(new URL('../src/epub.js', import.meta.url), 'utf8')
const container = '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
const opf = href => '<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Fixture</dc:title><dc:creator>Test</dc:creator></metadata><manifest><item id="chapter" href="'+href+'" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>'
const xml = body => '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter</title><link rel="stylesheet" href="https://example.invalid/style.css"/></head><body>'+body+'</body></html>'
async function encoded(file) { return Buffer.from(await file.arrayBuffer()).toString('base64') }
async function parse(page, base64) {
  return page.evaluate(async ({ moduleSource, base64 }) => {
    const url = URL.createObjectURL(new Blob([moduleSource], {type:'text/javascript'}))
    try {
      const { parseEpub } = await import(url)
      return await parseEpub(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'fixture.epub'))
    } finally { URL.revokeObjectURL(url) }
  }, { moduleSource, base64 })
}
function book(chapter, href='chapter.xhtml') {
  return fixtureZip([['META-INF/container.xml', container], ['OPS/book.opf', opf(href)], ['OPS/chapter.xhtml', chapter, 8]])
}

test('browser EPUB parser extracts only inert readable text and never loads external resources', async () => {
  const browser = await chromium.launch({ executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE || undefined })
  try {
    const page = await browser.newPage({ viewport:{width:390,height:844} })
    const requests = []
    await page.route('http**/*', route => { requests.push(route.request().url()); return route.abort() })
    const chapter = xml('<h1>Heading</h1><p>Read <em>this</em> <a href="https://example.invalid/">text</a>.</p><img src="https://example.invalid/image.png"/><script>globalThis.executed=true</script><style>body{background:url(https://example.invalid/style)}</style><iframe src="https://example.invalid/frame">secret</iframe><div hidden="">hidden</div><p>&lt;img src=x onerror=alert(1)&gt;</p>')
    const result = await parse(page, await encoded(book(chapter)))
    assert.equal(result.format, 'EPUB')
    assert.equal(result.title, 'Fixture')
    assert.equal(result.sections[0].title, 'Heading')
    assert.deepEqual(result.sections[0].blocks.map(b=>b.text), ['Heading','Read this text.','<img src=x onerror=alert(1)>'])
    assert.deepEqual(requests, [])
    assert.equal(await page.evaluate(()=>globalThis.executed), undefined)
    for (const bad of [
      book('<!DOCTYPE html [<!ENTITY x SYSTEM "https://example.invalid/secret">]>'+xml('<p>&x;</p>')),
      book('<?xml-stylesheet href="https://example.invalid/style"?>'+xml('<p>Hello</p>')),
      book(chapter,'https://example.invalid/chapter.xhtml'),
      book(chapter,'../../chapter.xhtml')
    ]) await assert.rejects(parse(page, await encoded(bad)))
    assert.deepEqual(requests, [])
  } finally { await browser.close() }
})

test('actual authorized Gutenberg EPUB parses with public-domain title and chapters', {skip:!process.env.AUDIT_GUTENBERG_EPUB}, async () => {
  const browser = await chromium.launch({ executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE || undefined })
  try {
    const page = await browser.newPage({ viewport:{width:390,height:844} })
    const result = await parse(page, (await readFile(process.env.AUDIT_GUTENBERG_EPUB)).toString('base64'))
    assert.match(result.title,/Frankenstein/i)
    assert.match(result.author,/Shelley/)
    assert.ok(result.sections.length>=15)
    const text = result.sections.flatMap(s=>s.blocks).map(b=>b.text).join(' ')
    assert.match(text,/You will rejoice to hear/)
    console.log('Authorized Gutenberg EPUB: '+result.sections.length+' sections; '+text.length+' text characters')
  } finally { await browser.close() }
})
