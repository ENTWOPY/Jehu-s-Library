// Created 2027-01-01. Exercise generated real catalog, metered loading and missing-title behavior.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const start=process.env.LIBRARY_URL||'http://localhost:4173'
test('real OAPEN search through shelf, no external requests or shell cache',async t=>{
 const browser=await chromium.launch(process.env.DISCOVERY_CHROMIUM_EXECUTABLE?{executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}: {})
 t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:390,height:844}})
 const external=[],catalog=[]
 page.on('request',r=>{
   const url=new URL(r.url())
   if(!/^https?:$/.test(url.protocol))return
   if(url.origin!==new URL(start).origin)external.push(url.href)
   if(url.pathname.startsWith('/catalog/'))catalog.push(url.href)
 })
 await page.goto(start)
 const search=page.locator('#search')
 await search.waitFor()
 assert.equal(catalog.length,0)
 await search.fill('The Essence of Software Engineering')
 assert.equal(catalog.length,0)
 await page.getByRole('button',{name:'Search free sources'}).click()
 const results=page.locator('#oapen-results')
 await results.getByText('The Essence of Software Engineering',{exact:true}).waitFor({timeout:30000})
 assert.ok(await results.getByRole('link',{name:'Open free PDF'}).count())
 assert.equal(external.length,0)
 assert.ok(catalog.length>1)
 assert.ok(catalog.every(u=>!u.includes('Engineering')&&!u.includes('Essence')))
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
 await page.getByRole('button',{name:'Close',exact:true}).click()
 await search.fill('Suzuki Raider J110')
 await page.getByRole('button',{name:'Search free sources'}).click()
 await results.getByText(/No full-book matches/).waitFor({timeout:30000})
 assert.equal(await results.getByRole('link',{name:'Open free PDF'}).count(),0)
 assert.equal(external.length,0)
 const cached=await page.evaluate(async()=>{let urls=[];for(const key of await caches.keys()){const cache=await caches.open(key);urls.push(...(await cache.keys()).map(r=>r.url))}return urls})
 assert.ok(!cached.some(u=>u.includes('/catalog/')))
})