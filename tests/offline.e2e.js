// Created 2026-12-26. Exercise the production build, including workers, with the network disconnected.
import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium, firefox} from 'playwright'
import {pdfFixture} from './fixtures.js'

const url=process.env.LIBRARY_URL || 'http://localhost:4173'
for(const engine of [chromium,firefox]){
  test(engine.name()+' origin policies, offline reload, private imports, navigation and settings',async t=>{
    const browser=await engine.launch()
    t.after(()=>browser.close())
    t.diagnostic(engine.name()+' '+browser.version()+' at '+url)
    const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true})
    const page=await ctx.newPage()
    page.setDefaultTimeout(20000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const response=await page.goto(url)
    assert.equal(response.status(),200)
    const headers=response.headers()
    assert.equal(headers['x-content-type-options'],'nosniff')
    assert.equal(headers['x-frame-options'],'DENY')
    assert.equal(headers['referrer-policy'],'no-referrer')
    const csp=headers['content-security-policy']
    for(const policy of ["connect-src 'self'","script-src 'self'","object-src 'none'","frame-ancestors 'none'","form-action 'none'"]){
      assert.ok(csp.split(';').map(v=>v.trim()).includes(policy),policy)
    }
    t.diagnostic('App response disallows external connections, inline scripts, framing and form submission')
    const $=s=>page.locator(s)
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null)
    await $('#offline').filter({hasText:'Ready'}).waitFor()
    await $('.book').first().locator('.title').click()
    await $('#next').click()
    await $('#back').click()
    await $('#resume').waitFor()
    await ctx.setOffline(true)
    const reload=await page.reload()
    assert.ok(reload.fromServiceWorker())
    await $('#resume').click()
    await $('#page').filter({hasText:'Three points of light'}).waitFor()
    await $('#appearance').click()
    await $('#larger').click()
    await $('[data-paper=dark]').click()
    await $('#close').click()
    await $('#contents').click()
    await $('#find').fill('crane')
    await $('#results .option').first().click()
    await $('#page .chosen').filter({hasText:'crane'}).waitFor()
    await $('#back').click()
    await $('#search').waitFor()
    await $('#files').setInputFiles([
      {name:'offline.pdf',mimeType:'application/pdf',buffer:pdfFixture()},
      {name:'notes.md',mimeType:'text/markdown',buffer:Buffer.from('# Offline notes\n\nA private paragraph.')},
    ])
    await $('.title').filter({hasText:'Two pages'}).click()
    assert.equal(await $('#page').evaluate(e=>e.style.fontSize),'22px')
    assert.equal(await $('body').getAttribute('data-theme'),'dark')
    await $('#page').filter({hasText:'First page'}).waitFor()
    await $('#original').click()
    await page.waitForFunction(()=>document.querySelector('canvas')?.width>300)
    await $('#back').click()
    await $('#list').click()
    await $('#shelf.list').waitFor()
    await $('.title').filter({hasText:'Offline notes'}).click()
    await $('#page').filter({hasText:'A private paragraph.'}).waitFor()
    const cache=await page.evaluate(async()=>{
      const paths=[]
      for (const name of await caches.keys()){
        const entries=await (await caches.open(name)).keys()
        paths.push(...entries.map(r=>new URL(r.url).pathname))
      }
      return paths
    })
    assert.ok(cache.some(s=>s.includes('pdf.worker')))
    assert.ok(cache.every(s=>!s.match(/\.(md|pdf|jehu)$/i)))
    assert.deepEqual(errors,[])
    t.diagnostic('Reloaded from cache offline, resumed section 2, searched a passage, retained text size and theme, imported and read PDF and Markdown offline')
    t.diagnostic(cache.length+' shell assets in cache. No book file or backup URLs cached.')
  })
}
