// Created 2026-12-26 UTC. Run with node --test tests/storage.test.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const { chromium, firefox } = createRequire(import.meta.url)('playwright')

for (const engine of [chromium, firefox]) {
  test('Library storage in ' + engine.name(), async t => {
    const source = await readFile(new URL('../src/storage.js', import.meta.url))
    const server = createServer((req, res) => {
      const js = req.url === '/storage.js'
      res.writeHead(200, { 'Content-Type': js ? 'application/javascript' : 'text/html' })
      res.end(js ? source : '<!doctype html><title>Local library test</title>')
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(() => server.close())
    const browser = await engine.launch()
    t.after(() => browser.close())
    t.diagnostic(engine.name() + ' ' + browser.version())
    const page = await browser.newPage()
    const url = 'http://127.0.0.1:' + server.address().port
    await page.goto(url)

    await t.test('Racing imports with renamed files create one copy and preserve original bytes', async () => {
      const results = await page.evaluate(async () => {
        const db = await import('/storage.js')
        const input = { title: 'One', author: 'Ada', format: 'MD', sections: [
          { title: 'First', blocks: [{ type: 'p', text: 'abc' }] },
          { title: 'Second', blocks: [{ type: 'p', text: 'def' }] }
        ] }
        const a = await Promise.all(['one.md','renamed.md'].map(n =>
          db.addBook(new File(['abc'], n, { type: 'text/html' }), input)))
        const rows = await db.listBooks()
        const book = await db.getBook(rows[0].id)
        return { duplicates: a.filter(r => r.duplicate).length, count: rows.length,
          id: rows[0].id, source: await book.blob.text(), mime: book.blob.type,
          inList: 'blob' in rows[0] || 'sections' in rows[0] }
      })
      assert.deepEqual(results, {
        duplicates: 1, count: 1, id: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        source: 'abc', mime: 'text/markdown', inList: false
      })
    })

    await t.test('New originals use WebKit-compatible bytes and older saved files remain readable', async () => {
      const result = await page.evaluate(async () => {
        const db = await import('/storage.js')
        const [book] = await db.listBooks()
        const original = await db.getBook(book.id)
        const compatible = await new Promise((resolve, reject) => {
          const open = indexedDB.open('jehu-library')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const tx = open.result.transaction('contents', 'readwrite')
            const store = tx.objectStore('contents')
            const lookup = store.get(book.id)
            lookup.onsuccess = () => store.put({ id: book.id, sections: original.sections, blob: original.blob })
            tx.oncomplete = () => {
              open.result.close()
              resolve(lookup.result.bytes instanceof ArrayBuffer && !lookup.result.blob)
            }
            tx.onabort = () => reject(tx.error)
          }
        })
        const legacy = await db.getBook(book.id)
        return { compatible, source: await legacy.blob.text(), format: legacy.blob.type }
      })
      assert.deepEqual(result, { compatible: true, source: 'abc', format: 'text/markdown' })
    })

    await t.test('Progress and bookmarks survive concurrent updates, duplicate import and reload', async () => {
      await page.evaluate(async () => {
        const db = await import('/storage.js')
        const [book] = await db.listBooks()
        await Promise.all([
          db.updateBook(book.id, { position: { section: 1, block: 0 }, progress: 55, lastRead: 5 }),
          db.updateBook(book.id, { title: 'Renamed', bookmarks: [{ section: 1, block: 0, label: 'note' }] })
        ])
        const parsed = await db.getBook(book.id)
        await db.addBook(new File(['abc'], 'x.md'), parsed, { title: 'duplicate', progress: 0 })
      })
      await page.reload()
      const rows = await page.evaluate(async () => (await import('/storage.js')).listBooks())
      assert.equal(rows.length, 1)
      assert.equal(rows[0].title, 'Renamed')
      assert.equal(rows[0].progress, 55)
      assert.equal(rows[0].lastRead, 5)
      assert.deepEqual(rows[0].position, { section: 1, block: 0 })
      assert.deepEqual(rows[0].bookmarks, [{ section: 1, block: 0, label: 'note' }])
    })

    await t.test('Restored metadata cannot overwrite identity, content, MIME, or source size', async () => {
      const out = await page.evaluate(async () => {
        const db = await import('/storage.js')
        const [one] = await db.listBooks()
        const parsed = await db.getBook(one.id)
        const a = await db.addBook(new File(['xyz'], 'second.md'), parsed, {
          addedAt: 123, position: { section: 100, block: -1 }, bookmarks: [null, { section: 1, block: 2, label: 'ok' }],
          title: 'Restored', progress: 999, fileName: '../bad.md', size: -1, id: 'bogus'
        })
        const m = await db.updateBook(a.book.id, {
          sections: [], id: 'bogus', format: 'PDF', addedAt: 400, progress: NaN, blob: 'evil', malicious: true
        })
        return { ...m, source: await (await db.getBook(m.id)).blob.text() }
      })
      assert.equal(out.addedAt, 123)
      assert.equal(out.size, 3)
      assert.equal(out.title, 'Restored')
      assert.equal(out.source, 'xyz')
      assert.equal(out.format, 'MD')
      assert.equal(out.fileName, 'second.md')
      assert.equal(out.progress, 100)
      assert.equal(out.malicious, undefined)
      assert.deepEqual(out.position, { section: 1, block: 0 })
      assert.deepEqual(out.bookmarks, [{ section: 1, block: 0, label: 'ok' }])
    })

    await t.test('Unstorable payload aborts both writes and leaves shelf intact', async () => {
      const out = await page.evaluate(async () => {
        const db = await import('/storage.js')
        const file = new File(['failure'], 'broken.md')
        let failed = false
        try {
          await db.addBook(file, { format: 'MD', title: 'broken', sections: [{ blocks: [() => {}] }] })
        } catch { failed = true }
        return [failed, (await db.listBooks()).length, await db.getBook(await db.hashFile(file))]
      })
      assert.deepEqual(out, [true, 2, null])
    })

    await t.test('Deletion survives reload and stale progress writes cannot resurrect a book', async () => {
      const id = await page.evaluate(async () => {
        const db = await import('/storage.js')
        const [book] = await db.listBooks()
        await db.deleteBook(book.id)
        await db.deleteBook(book.id)
        return book.id
      })
      await page.reload()
      const out = await page.evaluate(async id => {
        const db = await import('/storage.js')
        let rejected = false
        try { await db.updateBook(id, { progress: 42 }) } catch { rejected = true }
        return [rejected, (await db.listBooks()).length, await db.getBook(id)]
      }, id)
      assert.deepEqual(out, [true, 1, null])
    })

    await t.test('A separate browser profile sees an empty library', async () => {
      const other = await browser.newPage()
      await other.goto(url)
      assert.deepEqual(await other.evaluate(async () => (await import('/storage.js')).listBooks()), [])
    })

    // Chromium's developer protocol can enforce a real quota on this test origin.
    if (engine === chromium) await t.test('Insufficient space reports a useful error and preserves existing books', async () => {
      const limited = await browser.newPage()
      await limited.goto(url)
      const session = await limited.context().newCDPSession(limited)
      await session.send('Storage.overrideQuotaForOrigin', { origin: url, quotaSize: 500000 })
      const result = await limited.evaluate(async () => {
        const db = await import('/storage.js')
        const parsed = { format: 'MD', sections: [{ blocks: [{ type: 'p', text: 'sample' }] }] }
        await db.addBook(new File(['sample'], 'small.md'), parsed)
        const before = await db.listBooks()
        // Chromium can compress repeated zero bytes below the imposed quota.
        const bytes = new Uint8Array(2000000)
        for (let i = 0; i < bytes.length; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536))
        const file = new File([bytes], 'large.md')
        let message
        try {
          await db.addBook(file, parsed)
        } catch (error) { message = error.message }
        return { before, after: await db.listBooks(), message }
      })
      assert.match(result.message, /storage is full/i)
      assert.deepEqual(result.before, result.after)
    })
  })
}
