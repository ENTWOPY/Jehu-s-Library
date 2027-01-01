// Created 2026-12-26 UTC. Updated 2026-12-28. Test only synthetic books, in a fresh browser profile per run.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, firefox } from 'playwright'
import { pdfFixture } from './fixtures.js'

const url = process.env.LIBRARY_URL || 'http://localhost:4173'
const origin = new URL(url).origin
const markdown = Buffer.from(`---
title: Seawall Journal
author: Lena <b data-from-file="author">Cole</b>
---
# At dusk

Private passage SEAWALL742. [A plain label](https://library-check.invalid/link).

![Illustration](https://library-check.invalid/private.png)

<img data-from-file="raw" src="https://library-check.invalid/raw.png">

## At dawn

Morning mist
lifted from the shore.

Boats returned.
`)
const files = [
  { name: 'seawall.md', mimeType: 'text/markdown', buffer: markdown },
  { name: 'two.pdf', mimeType: 'application/pdf', buffer: pdfFixture() },
  { name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdfFixture({ scan: true }) }
]

for (const engine of [chromium, firefox]) {
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
    test(engine.name() + ' library at ' + viewport.width + 'px', async t => {
      const browser = await engine.launch()
      t.after(() => browser.close())
      const page = await browser.newPage({ viewport, hasTouch: viewport.width < 600 })
      page.setDefaultTimeout(12000)
      const external = [], uploads = [], errors = []
      page.on('pageerror', error => errors.push(error.message))
      page.context().on('request', request => {
        const target = new URL(request.url())
        if (!/^https?:$/.test(target.protocol)) return
        if (target.origin !== origin) external.push(target.href)
        if (!['GET', 'HEAD'].includes(request.method()) || /SEAWALL742/i.test(target.href)) {
          uploads.push(request.method() + ' ' + target.href)
        }
      })
      await page.context().route('https://library-check.invalid/**', route => route.abort())
      const $ = selector => page.locator(selector)
      const card = title => $('.book').filter({ hasText: title })
      const open = async title => {
        await card(title).locator('.title').click()
        await $('#reader').waitFor()
      }
      const back = async () => {
        await $('#back').click()
        await $('#search').waitFor()
      }
      const pageText = text => $('#page').filter({ hasText: text }).waitFor()
      const fits = async screen => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        assert.ok(overflow <= 1, screen + ' overflows horizontally by ' + overflow + 'px')
      }
      const closeIfOpen = async () => {
        if (await $('#dialog[open]').isVisible()) await $('#close').click()
      }
      const download = async selector => {
        const [file] = await Promise.all([page.waitForEvent('download'), $(selector).click()])
        assert.equal(await file.failure(), null)
        const data = { name: file.suggestedFilename(), buffer: await readFile(await file.path()) }
        await closeIfOpen()
        return data
      }
      await page.goto(url)
      await $('#search').waitFor()
      await $('#files').setInputFiles({ name: 'bad.mobi', mimeType: 'application/octet-stream', buffer: Buffer.from('unsupported') })
      await $('#dialog[open] #close').waitFor()
      assert.match(await $('#dialog').innerText(), /PDF|Markdown|unsupported/i)
      await $('#close').click()
      await $('#files').setInputFiles(files)
      for (const title of ['Seawall Journal', 'Two pages', 'Scanned pages']) await card(title).waitFor()
      await closeIfOpen()
      await fits('Shelf')
      await $('#search').fill('seawall')
      await card('Two pages').waitFor({ state: 'hidden' })
      assert.equal(await $('.book:visible').count(), 1)
      assert.equal(await $('[data-from-file]').count(), 0)
      await $('#search').fill('')
      await card('Two pages').waitFor()
      t.diagnostic('Rejected unsupported file, imported Markdown, PDF and scan, filtered shelf')

      await open('Seawall Journal')
      await pageText('SEAWALL742')
      await pageText('A plain label')
      await $('#contents').click()
      await $('#find').fill('shore. Boats')
      await $('#results button').waitFor()
      await $('#find').fill('mist lifted')
      await $('#results button').click()
      await pageText('Morning mist')
      await $('#prev').click()
      await pageText('SEAWALL742')
      assert.equal(await $('#page img, #page a[href], [data-from-file]').count(), 0)
      await fits('Markdown reader')
      await $('#next').click()
      await pageText('Morning mist')
      await $('#mark').click()
      await $('#mark[aria-pressed="true"]').waitFor()
      await back()
      await page.reload()
      await open('Seawall Journal')
      await pageText('Morning mist')
      await $('#mark[aria-pressed="true"]').waitFor()
      await $('#prev').click()
      await pageText('SEAWALL742')
      await back()
      t.diagnostic('Read safe plain text, moved between chapters, resumed with bookmark after reload')

      await open('Two pages')
      await pageText('First page')
      await $('#next').click()
      await pageText('Second page')
      await $('#original').click()
      await $('#reader canvas:visible').waitFor()
      await back()
      await open('Scanned pages')
      await $('#reader canvas:visible').waitFor()
      await page.waitForFunction(() => {
        const canvas = document.querySelector('#reader canvas')
        if (!canvas?.width || !canvas.height) return false
        const pixel = canvas.getContext('2d').getImageData(canvas.width * 45 / 500, canvas.height * 650 / 700, 1, 1).data
        return pixel[0] < 40 && pixel[3] > 200
      })
      await fits('Scanned page')
      await back()
      await card('Two pages').locator('.more').click()
      const original = await download('#download')
      assert.equal(original.name, 'two.pdf')
      assert.deepEqual(original.buffer, files[1].buffer)
      t.diagnostic('Read both PDF pages, checked scan pixels and verified original file bytes')

      await $('#backup').click()
      const archive = await download('#export')
      assert.match(archive.name, /\.jehu$/i)
      assert.ok(archive.buffer.length > markdown.length)
      await card('Seawall Journal').locator('.more').click()
      await $('#delete').click()
      await $('#confirm').waitFor()
      await $('#close').click()
      await card('Seawall Journal').waitFor()
      await card('Seawall Journal').locator('.more').click()
      await $('#delete').click()
      await $('#confirm').click()
      await card('Seawall Journal').waitFor({ state: 'hidden' })
      await page.reload()
      await card('Two pages').waitFor()
      assert.equal(await card('Seawall Journal').count(), 0)
      await $('#restore').setInputFiles({ ...archive, mimeType: 'application/octet-stream' })
      await card('Seawall Journal').waitFor()
      await closeIfOpen()
      assert.equal(await card('Two pages').count(), 1)
      await $('#bookmarks').click()
      await $('.saved').first().click()
      await pageText('Morning mist')
      await $('#mark[aria-pressed="true"]').waitFor()
      await $('#mark').click()
      await $('#mark[aria-pressed="false"]').waitFor()
      t.diagnostic('Cancelled deletion, confirmed deletion, reloaded, restored backup and reopened saved passage')
      assert.deepEqual(external, [], 'Unexpected out-of-site requests')
      assert.deepEqual(uploads, [], 'Unexpected network submission')
      assert.deepEqual(errors, [], 'Uncaught page errors')
      t.diagnostic('No external requests, uploads, uncaught page errors or horizontal overflow')
    })
  }
}
