// Created 2027-01-01 UTC. Exercise the actual shelf and explicit source navigation.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium, firefox } from 'playwright'
import { pdfFixture } from './fixtures.js'

const start = process.env.LIBRARY_URL || 'http://localhost:4173'
const engines = process.env.DISCOVERY_CHROMIUM_EXECUTABLE ? [chromium] : [chromium, firefox]
for (const engine of engines) {
  test(engine.name() + ' Many Copies shelf-first discovery', async t => {
    const browser = await engine.launch(process.env.DISCOVERY_CHROMIUM_EXECUTABLE ? {executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']} : {})
    t.after(() => browser.close())
    const context = await browser.newContext({viewport: {width:390,height:844}})
    const external = []
    context.on('request', request => {
      if (request.url().startsWith('http') && new URL(request.url()).origin !== new URL(start).origin)
        external.push({url:request.url(), referrer:request.headers().referer})
    })
    await context.route('https://manycopies.org/**', route => route.fulfill({body:'External navigation intercepted for privacy test.'}))
    const page = await context.newPage()
    await page.goto(start)
    const search = page.locator('#search')
    await search.waitFor()
    await search.fill('Frankenstein')
    await page.getByRole('button',{name:'Search free sources'}).click()
    assert.equal(await page.locator('#dialog > .source-edition').count(),3)
    assert.match(await page.locator('#dialog').innerText(), /EPUB text can be imported manually/)
    assert.match(await page.locator('#dialog').innerText(), /CC BY/)
    assert.equal(external.length,0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false)
    await page.getByRole('button',{name:'Close',exact:true}).click()
    await search.fill('<script>alert(1)</script>&source=all')
    await page.getByRole('button',{name:'Search free sources'}).click()
    assert.match(await page.locator('#dialog').innerText(), /No reviewed editions/)
    assert.equal(await page.locator('#dialog script').count(),0)
    const link=page.getByRole('link',{name:'Search Many Copies (Project Gutenberg)'})
    const target = new URL(await link.getAttribute('href'))
    assert.equal(target.searchParams.get('q'),'<script>alert(1)</script>&source=all')
    assert.equal(target.searchParams.get('source'),'gutenberg')
    assert.equal(external.length,0)
    const [popup]=await Promise.all([context.waitForEvent('page'),link.click()])
    await popup.waitForLoadState()
    assert.equal(external.length,1)
    assert.equal(external[0].referrer,undefined)
    assert.equal(external[0].url,target.href)
    assert.equal(await popup.evaluate(()=>window.opener),null)
    await popup.close()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button',{name:'Add downloaded file'}).click()])
    const verifiedPdf = process.env.DISCOVERY_VERIFIED_PDF
    const {readFile}=await import('node:fs/promises')
    await chooser.setFiles({name:'download.pdf',mimeType:'application/pdf',buffer:verifiedPdf?await readFile(verifiedPdf):pdfFixture()})
    const title=verifiedPdf?'Frankenstein, thematic analysis':'Two pages'
    await page.getByRole('button',{name:new RegExp('Open '+title)}).waitFor()
    await search.fill(title)
    assert.equal(await page.locator('#free-sources').count(),0)
    await page.getByRole('button',{name:'Bookmarks',exact:true}).click()
    await search.fill('Frankenstein')
    assert.equal(await page.locator('#free-sources').count(),0)
  })
}
