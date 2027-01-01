// Created 2027-01-01. Real network transfers; no intercepted downloads or substituted PDF bytes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { directEdition, approvedFilePath, formatMime } from '../src/direct-download.js'
const start=process.env.LIBRARY_URL||'http://localhost:4173'
const opts=process.env.DISCOVERY_CHROMIUM_EXECUTABLE?{executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{}
for(const [id,query] of [['think-java-2','Think Java'],['engineering-math','Engineering Math'],['plos-0330217','10.1371/journal.pone.0330217'],['pg84-epub','Frankenstein'],['pg84-txt','Frankenstein']]){
 test('direct official file import and offline reopen: '+id,async t=>{
   const book=directEdition(id)
   const browser=await chromium.launch(opts);t.after(()=>browser.close())
   const context=await browser.newContext({viewport:{width:390,height:844}})
   const page=await context.newPage()
   const outside=[],optional=[],popups=[],chooser=[]
   context.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(start).origin)outside.push(r);if(r.url().includes('/approved-pdfs/'))optional.push(r.url())})
   page.on('popup',p=>popups.push(p));page.on('filechooser',c=>chooser.push(c))
   await page.goto(start)
   await page.getByText('Ready for offline reading').waitFor({timeout:30000})
   assert.equal(optional.length,0)
   await page.locator('#search').fill(query)
   await page.getByRole('button',{name:'Search free sources'}).click()
   assert.equal(outside.length,0)
   const [response]=await Promise.all([
     page.waitForResponse(r=>r.url()===new URL(approvedFilePath(book),start).href,{timeout:60000}),
     page.locator('[data-edition="'+id+'"]').click()
   ])
   assert.equal(response.status(),200)
   assert.equal(optional.filter(u=>u.endsWith('.'+book.format.toLowerCase())).length,1)
   assert.equal(response.headers()['content-type'].split(';')[0],formatMime[book.format])
   await page.locator('#reader').waitFor({timeout:120000})
   assert.ok((await page.title()).startsWith(book.title))
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
   assert.equal(outside.length,0)
   if(book.format==='EPUB'||book.format==='TXT'){
     assert.ok((await page.locator('#page [data-block]').count())>0)
     assert.match(await page.locator('#page').innerText(),/Project Gutenberg/)
   }
   assert.equal(response.request().headers().cookie,undefined)
   assert.equal(popups.length,0);assert.equal(chooser.length,0)
   await context.setOffline(true)
   await page.getByRole('button',{name:'Back to library'}).click()
   await page.locator('#search').waitFor()
   await page.reload()
   const card=page.locator('.book').filter({hasText:book.title})
   await card.getByRole('button',{name:'Options for '+book.title}).click()
   const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download original'}).click()])
   const original=await readFile(await download.path())
   assert.equal(original.length,book.bytes)
   assert.equal(createHash('sha256').update(original).digest('hex'),book.digest)
   if(await page.locator('#dialog[open]').isVisible())await page.getByRole('button',{name:'Close',exact:true}).click()
   await card.getByRole('button',{name:'Open '+book.title}).click()
   await page.locator('#reader').waitFor()
   assert.ok((await page.title()).startsWith(book.title))
   assert.equal(outside.length,0)
   const cached=await page.evaluate(async()=>{let urls=[];for(const key of await caches.keys()){const cache=await caches.open(key);urls.push(...(await cache.keys()).map(r=>r.url))}return urls})
   assert.ok(!cached.some(u=>u.includes('/approved-pdfs/')))
 })
}

test('cancel a pending approved download without saving partial data',async t=>{
 const book=directEdition('think-java-2')
 const browser=await chromium.launch(opts);t.after(()=>browser.close())
 const page=await browser.newPage()
 let release
 const gate=new Promise(resolve=>{release=resolve})
 const url=new URL(approvedFilePath(book),start).href
 await page.route(url,async route=>{await gate;await route.abort().catch(()=>{})})
 await page.goto(start)
 await page.locator('#search').fill('Think Java')
 await page.getByRole('button',{name:'Search free sources'}).click()
 const [request]=await Promise.all([page.waitForRequest(url),page.locator('#direct-results').getByRole('button',{name:'Add & read'}).click()])
 assert.equal(request.url(),url)
 await page.getByRole('button',{name:'Cancel',exact:true}).click()
 release()
 await page.getByText('Download cancelled. No partial book was saved.').waitFor()
 assert.equal(await page.locator('#reader').count(),0)
 await page.reload()
 assert.equal(await page.locator('.book').filter({hasText:book.title}).count(),0)
})
