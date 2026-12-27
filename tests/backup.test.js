// Created 2026-12-26 UTC. Updated 2026-12-28. Exercise the production backup modules on synthetic files.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { chromium, firefox } from 'playwright'
import { build } from 'vite'
import { pdfFixture } from './fixtures.js'

const { output } = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: { write: false, rolldownOptions: {
    input: ['src/books.js', 'src/storage.js', 'src/backup.js'],
    preserveEntrySignatures: 'strict', output: { entryFileNames: '[name].js' }
  } }
})

for (const engine of [chromium, firefox]) {
  test('Local backups in ' + engine.name(), async t => {
    const server = createServer((req, res) => {
      const asset = output.find(f => '/' + f.fileName === req.url)
      res.writeHead(200, { 'Content-Type': asset ? 'application/javascript' : 'text/html' })
      res.end(asset?.code ?? asset?.source ?? '<!doctype html><title>Backup test</title>')
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())
    const browser = await engine.launch()
    t.after(() => browser.close())
    const page = await browser.newPage()
    await page.goto('http://127.0.0.1:' + server.address().port)
    await page.evaluate(async () => {
      window.db = await import('/storage.js')
      window.books = await import('/books.js')
      window.backup = await import('/backup.js')
    })

    await t.test('PDF and Markdown restore exact originals, titles, progress and bookmarks', async () => {
      const out = await page.evaluate(async pdf => {
        const md = '# First\n\nPage.\n\n## Next\n\nCafé.'
        for (const file of [new File([pdf], 'scan.pdf'), new File([md], 'notes.md')]) {
          await db.addBook(file, await books.parseBook(file), {
            title: 'My ' + file.name, progress: 57.5, lastRead: file.size,
            position: { section: 1, block: 0 }, bookmarks: [{ section: 0, block: 0, label: 'Here' }]
          })
        }
        const before = await db.listBooks()
        window.archive = new File([await backup.createBackup()], 'test.jehu')
        for (const row of before) await db.deleteBook(row.id)
        const messages = []
        const summary = await backup.restoreBackup(archive, message => messages.push(message))
        const after = await db.listBooks()
        const files = await Promise.all(after.map(async ({ id }) => (await db.getBook(id)).blob.text()))
        return { before, after, summary, messages, originals: files.includes(pdf) && files.includes(md) }
      }, pdfFixture().toString('utf8'))
      assert.deepEqual(out.summary, { added: 2, duplicates: 0 })
      assert.deepEqual(out.after, out.before)
      assert.ok(out.originals)
      assert.equal(out.messages.length, 4)
    })

    await t.test('Repeating a restore cannot overwrite recent reading data', async () => {
      const result = await page.evaluate(async () => {
        const [first] = await db.listBooks()
        await db.updateBook(first.id, { progress: 99 })
        const summary = await backup.restoreBackup(archive)
        return [summary, (await db.getBook(first.id)).progress]
      })
      assert.deepEqual(result, [{ added: 0, duplicates: 2 }, 99])
    })

    await t.test('Truncation, trailing bytes, excessive length, altered metadata or a corrupt last book leave no partial import', async () => {
      const out = await page.evaluate(async () => {
        for (const row of await db.listBooks()) await db.deleteBook(row.id)
        const tamper = async index => {
          const bytes = new Uint8Array(await archive.arrayBuffer())
          bytes[index] ^= 255
          return new Blob([bytes])
        }
        const results = []
        for (const file of [archive.slice(0, -1), new Blob([archive, 'extra']), await tamper(8),
          await tamper(78), await tamper(archive.size - 1)]) {
          let rejected = false
          try { await backup.restoreBackup(file) } catch { rejected = true }
          results.push(rejected && (await db.listBooks()).length === 0)
        }
        return results
      })
      assert.deepEqual(out, [true, true, true, true, true])
    })

    await t.test('Pre-layout backups keep old positions alongside new split passages', async () => {
      const result = await page.evaluate(async () => {
        for (const row of await db.listBooks()) await db.deleteBook(row.id)
        for (const layout of [1, 2]) {
          const file = new File(['# Book ' + layout + '\n\n' + 'A long sentence. '.repeat(200) + '\n\nTarget.'], 'a.md')
          const parsed = await books.parseBook(file, undefined, layout)
          const pos = { section: 0, block: parsed.sections[0].blocks.length - 1 }
          await db.addBook(file, parsed, { position: pos, bookmarks: [{ ...pos, label: 'Saved' }] })
        }
        // Reproduce a shelf row saved before the layout field existed.
        const database = await new Promise(resolve => {
          indexedDB.open('jehu-library').onsuccess = e => resolve(e.target.result)
        })
        await new Promise((resolve, reject) => {
          const tx = database.transaction('books', 'readwrite')
          const store = tx.objectStore('books')
          store.getAll().onsuccess = event => {
            const old = event.target.result.find(row => row.layout === 1)
            delete old.layout
            store.put(old)
          }
          tx.oncomplete = resolve
          tx.onabort = reject
        })
        database.close()
        const backupFile = await backup.createBackup()
        for (const row of await db.listBooks()) await db.deleteBook(row.id)
        await backup.restoreBackup(backupFile)
        const restored = []
        for (const row of await db.listBooks()) {
          const { sections, position, bookmarks } = await db.getBook(row.id)
          restored.push([row.layout, position.block, bookmarks[0].block, sections[0].blocks[position.block].text])
          await db.deleteBook(row.id)
        }
        return restored.sort()
      })
      assert.deepEqual(result[0], [1, 1, 1, 'Target.'])
      assert.ok(result[1][1] > 1)
      assert.deepEqual(result[1], [2, result[1][1], result[1][1], 'Target.'])
    })

    await t.test('Even a valid hash cannot bypass normal book validation', async () => {
      const out = await page.evaluate(async () => {
        const first = new File(['Readable text.'], 'first.md')
        const parsed = await books.parseBook(first)
        await db.addBook(first, parsed, { addedAt: 200 })
        await db.addBook(new File(['bad\u0000text'], 'second.md'), parsed, { addedAt: 100 })
        const invalid = await backup.createBackup()
        for (const row of await db.listBooks()) await db.deleteBook(row.id)
        let rejected = false
        try { await backup.restoreBackup(invalid) } catch { rejected = true }
        return [rejected, await db.listBooks()]
      })
      assert.deepEqual(out, [true, []])
    })
  })
}
