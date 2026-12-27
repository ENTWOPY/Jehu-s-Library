// Created 2026-12-26 UTC. Updated 2026-12-28. Local synthetic fixtures, no user documents.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { build } from 'vite'
import { pdfFixture } from './fixtures.js'
const { chromium, firefox } = createRequire(import.meta.url)('playwright')

const { output } = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: { write: false, rolldownOptions: {
    input: 'src/books.js', preserveEntrySignatures: 'strict', output: { entryFileNames: 'books.js' }
  } }
})

for (const engine of [chromium, firefox]) {
  test('Book imports in ' + engine.name(), async t => {
    const server = createServer((req, res) => {
      const asset = output.find(f => '/' + f.fileName === req.url)
      res.writeHead(200, {
        'Content-Type': asset ? 'application/javascript' : 'text/html',
        'Content-Security-Policy': "default-src 'self'; font-src 'self' blob: data:; img-src 'self' blob: data:"
      })
      res.end(asset?.code ?? asset?.source ?? '<!doctype html><title>Book import test</title>')
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())
    const browser = await engine.launch()
    t.after(() => browser.close())
    t.diagnostic(engine.name() + ' ' + browser.version())
    const page = await browser.newPage()
    const origin = 'http://127.0.0.1:' + server.address().port
    const external = []
    page.on('request', request => {
      if (/^https?:/.test(request.url()) && !request.url().startsWith(origin + '/')) external.push(request.url())
    })
    await page.goto(origin)
    await page.evaluate(async () => { window.books = await import('/books.js') })

    await t.test('Markdown structure, punctuation, lists, quotes and code survive without active links or HTML', async () => {
      const source = [
        '---', 'author: Writer', '---', '# Chapters', '## One', 'Hello **world** &amp; friends!',
        '', '> words', '', '- list', '', '~~~js', 'a < b && c', '~~~', '', '## Two',
        '[label](https://example.invalid) ![caption](https://example.invalid/pic)',
        '', '<script>window.injected=true</script>', '', '<img src="https://example.invalid/second">'
      ].join('\n')
      const result = await page.evaluate(async content => {
        const book = await window.books.parseBook(new File([content], 'example.MD'))
        return { book, injected: Boolean(window.injected) }
      }, source)
      assert.deepEqual(result, { injected: false, book: {
        title: 'Chapters', author: 'Writer', format: 'MD', layout: 2, sections: [
          { title: 'One', blocks: [
            { type: 'p', text: 'Hello world & friends!' }, { type: 'quote', text: 'words' },
            { type: 'li', text: 'list' }, { type: 'code', text: 'a < b && c' }
          ] },
          { title: 'Two', blocks: [{ type: 'p', text: 'label caption' }] }
        ]
      } })
      assert.deepEqual(external, [])
    })

    await t.test('PDF metadata, text, page order, image-only page, progress and canvas rendering', async () => {
      const result = await page.evaluate(async content => {
        const file = new File([content], 'two.pdf')
        const progress = []
        const book = await window.books.parseBook(file, value => progress.push(value))
        const original = await window.books.openPdf(file)
        try {
          const canvas = document.createElement('canvas')
          await original.render(2, canvas, 500)
          const pixel = canvas.getContext('2d').getImageData(45, 650, 1, 1).data
          return { progress, book, pixel: Array.from(pixel), width: canvas.width }
        } finally {
          await original.destroy()
        }
      }, pdfFixture({ mixed: true }).toString())
      assert.deepEqual(result.progress, [0, 0.5, 1])
      assert.equal(result.book.title, 'Two pages')
      assert.equal(result.book.author, 'Writer')
      assert.deepEqual(result.book.sections, [
        { title: 'Page 1', blocks: [{ type: 'p', text: 'First paragraph.' }, { type: 'p', text: '2 + 2 = 4' }] },
        { title: 'Page 2', blocks: [] }
      ])
      assert.match(result.book.warning, /Some pages/)
      assert.equal(result.width, 500)
      assert.deepEqual(result.pixel, [0, 0, 0, 255])
      assert.deepEqual(external, [])
    })

    await t.test('No selectable text keeps both original pages with a warning', async () => {
      const book = await page.evaluate(content => window.books.parseBook(new File([content], 'scan.pdf')), pdfFixture({ scan: true }).toString())
      assert.equal(book.sections.length, 2)
      assert.match(book.warning, /No selectable text/)
    })

    await t.test('Rapid original-page changes and closing cancel obsolete renders', async () => {
      const result = await page.evaluate(async content => {
        const original = await window.books.openPdf(new Blob([content]))
        const canvas = document.createElement('canvas')
        await Promise.all([original.render(1, canvas, 300), original.render(2, canvas, 450)])
        const width = canvas.width
        await Promise.all([original.render(1, canvas, 250), original.destroy()])
        await original.destroy()
        return width
      }, pdfFixture().toString())
      assert.equal(result, 450)
    })

    await t.test('Page mapping, ordered columns, line wraps and footnote', async () => {
      const read = options => page.evaluate(content =>
        window.books.parseBook(new File([content], 'two.pdf')), pdfFixture(options).toString())
      const simple = await read()
      assert.deepEqual(simple.sections.map(s => s.blocks[0].text), ['First page', 'Second page'])
      const complex = await read({ columns: true })
      assert.equal(complex.warning, undefined)
      assert.deepEqual(complex.sections[0].blocks.map(b => b.text),
        ['Left column. One more line.', 'Right column. Second line.', '1. Footnote.'])
    })

    await t.test('Large Markdown remains navigable, with table and nested list labels preserved', async () => {
      const book = await page.evaluate(() => {
        const text = '# Notes\n\n- List\n  - Nested\n\n| Item | Total |\n|---|---|\n| A | 3 |\n\n' + 'Long paragraph.\n\n'.repeat(540)
        return window.books.parseBook(new File([text], 'long.markdown'))
      })
      assert.equal(book.sections.length, 2)
      assert.deepEqual(book.sections[0].blocks.slice(0, 4).map(b => b.text), ['List', 'Nested', 'Item | Total', 'A | 3'])
      assert.equal(book.sections.flatMap(s => s.blocks).length, 544)
    })

    await t.test('Sparse export artifacts are cleaned only in readable UTF-8 text', async () => {
      const results = await page.evaluate(async () => {
        const body = 'The light on the water. '.repeat(150)
        const files = ['One\x01two\x03three\x1afour. ' + body, 'a\x03b', body + '\x00',
          body + '\x02', '\x03%PDF-' + body, new Uint8Array([0xff, 0xfe, 65])]
        return Promise.all(files.map(source => window.books.parseBook(new File([source], 'book.md'))
          .then(book => book.sections[0].blocks[0].text.startsWith('One two three four.'), () => false)))
      })
      assert.deepEqual(results, [true, false, false, false, false, false])
    })

    await t.test('Stacked headings and long prose keep their reading order, code stays intact', async () => {
      const prose = 'A short sentence. '.repeat(1000).trim()
      const code = 'print("example")\n'.repeat(150).trim()
      const source = '# Journal\n## Coast\n## Harbor\n' + prose + '\n\n~~~\n' + code + '\n~~~\n## Ending'
      const book = await page.evaluate(s => window.books.parseBook(new File([s], 'book.md')), source)
      assert.equal(book.sections[0].title, 'Coast')
      const blocks = book.sections.flatMap(s => s.blocks)
      assert.deepEqual(blocks.shift(), { type: 'h2', text: 'Harbor' })
      assert.deepEqual(blocks.pop(), { type: 'h2', text: 'Ending' })
      assert.deepEqual(blocks.pop(), { type: 'code', text: code })
      assert.ok(blocks.every(b => b.type === 'p' && b.text.length <= 900))
      assert.equal(blocks.map(b => b.text).join(' '), prose)
    })

    await t.test('Empty, renamed, binary, oversized and malformed books are rejected', async () => {
      const rejections = await page.evaluate(async () => {
        const inputs = [
          new File([], 'empty.md'), new File(['test'], 'bad.exe'), new File(['test'], 'bad.pdf'),
          new File(['%PDF-1.4\nbad'], 'bad.pdf'), new File(['a\u0000b'], 'bad.md'),
          { name: 'large.md', size: 6 * 1024 * 1024 }, { name: 'large.pdf', size: 51 * 1024 * 1024 }
        ]
        return Promise.all(inputs.map(file => window.books.parseBook(file).then(() => false, () => true)))
      })
      assert.deepEqual(rejections, Array(7).fill(true))
    })
  })
}
