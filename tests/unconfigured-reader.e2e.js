// 2027-01-01. Regression: default deployment without Supabase still opens sample reader.
import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium,webkit} from 'playwright'
const url=process.env.LIBRARY_URL||'http://127.0.0.1:4211'
const engine=process.env.UNCONFIGURED_WEBKIT==='1'?webkit:chromium
const opts=engine===chromium&&process.env.DISCOVERY_CHROMIUM_EXECUTABLE?{executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:engine===webkit&&process.env.DISCOVERY_WEBKIT_EXECUTABLE?{executablePath:process.env.DISCOVERY_WEBKIT_EXECUTABLE}:{}
test('unconfigured cloud deployment can open built-in sample and turn pages', {skip:process.env.UNCONFIGURED_READER_E2E!=='1'},async t=>{
 const browser=await engine.launch(opts);t.after(()=>browser.close())
 const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 const page=await ctx.newPage();await page.goto(url)
 await page.locator('#cloud-status').waitFor()
 assert.equal(await page.getByRole('button',{name:'Add books'}).first().isDisabled(),true)
 await page.locator('.book .open').first().click()
 const error=page.getByText('Cloud library not configured. Set the Supabase URL and publishable key before adding books.',{exact:true})
 await Promise.race([page.locator('#reader').waitFor({timeout:12000}),error.waitFor({timeout:12000})])
 assert.equal(await error.isVisible(),false,'Observed reported Supabase error instead of reader')
 await page.locator('#reader').waitFor();assert.ok(await page.locator('#page [data-block]').count())
 await page.locator('#next').click();assert.match(await page.locator('#location').innerText(),/^2\s*\//)
 await page.getByRole('button',{name:'Bookmark this passage'}).click()
 await page.reload();await page.locator('#reader').waitFor()
 assert.match(await page.locator('#location').innerText(),/^2\s*\//)
 assert.equal(await page.locator('#mark').getAttribute('aria-pressed'),'true')
 const bookCount=await page.evaluate(()=>new Promise((resolve,reject)=>{
  const r=indexedDB.open('jehu-library');r.onsuccess=()=>{const db=r.result,tx=db.transaction('contents');const count=tx.objectStore('contents').count();count.onsuccess=()=>{resolve(count.result);db.close()};count.onerror=()=>reject(count.error)};r.onerror=()=>reject(r.error)
 }))
 assert.equal(bookCount,0,'sample preview never writes original bytes to local storage')
 await page.getByRole('button',{name:'Back to library'}).click()
 await page.locator('#shelf').waitFor()
})
test('without cloud configuration a reviewed PDF can be previewed without saving bytes',{skip:process.env.UNCONFIGURED_READER_E2E!=='1'},async t=>{
 const browser=await engine.launch(opts);t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 await page.goto(url);await page.locator('#search').fill('Think Java')
 await page.getByRole('button',{name:'Search free sources'}).click()
 const card=page.locator('#direct-results .source-edition').filter({hasText:'Think Java'})
 await card.waitFor();await card.getByRole('button',{name:'Read sample',exact:true}).waitFor({timeout:5000})
 await card.getByRole('button',{name:'Read sample',exact:true}).click()
 await page.locator('#reader').waitFor({timeout:120000})
 assert.match(await page.locator('#location').innerText(),/^Page 1\s*\//)
 await page.locator('#original').click();await page.locator('canvas').waitFor()
 assert.ok(await page.getByText('Sample reader · Progress stays in this tab.',{exact:false}).isVisible())
 await page.getByRole('button',{name:'Back to library'}).click();await page.locator('#shelf').waitFor()
 assert.equal(await page.locator('.book').filter({hasText:'Think Java'}).count(),0,'preview is not added to device or cloud library')
})
test('existing local book remains readable and bookmarkable without cloud setup',{skip:process.env.UNCONFIGURED_READER_E2E!=='1'},async t=>{
 const browser=await engine.launch(opts);t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 await page.goto(url);await page.locator('#shelf').waitFor()
 // Fixture represents a pre-existing local original from the earlier reader.
 const id=await page.evaluate(async()=>{
  const bytes=new TextEncoder().encode('# Old device book\n\nFirst passage.\n\n## Second chapter\n\nSecond passage.').buffer
  const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  const sections=[{title:'Old device book',blocks:[{type:'p',text:'First passage.'}]},{title:'Second chapter',blocks:[{type:'p',text:'Second passage.'}]}]
  await new Promise((resolve,reject)=>{const req=indexedDB.open('jehu-library');req.onsuccess=()=>{const db=req.result,tx=db.transaction(['books','contents'],'readwrite');tx.objectStore('books').put({id,title:'Old device book',author:'Fixture',format:'MD',layout:2,fileName:'Old device book.md',size:bytes.byteLength,addedAt:1,lastRead:0,progress:0,bookmarks:[],position:{section:0,block:0},warning:'',sectionCount:2,blockCounts:[1,1]});tx.objectStore('contents').put({id,bytes,sections});tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)};req.onerror=()=>reject(req.error)})
  return id
 })
 await page.reload();await page.locator('.book[data-id="'+id+'"] .open').click();await page.locator('#reader').waitFor()
 await page.locator('#next').click();await page.getByRole('button',{name:'Bookmark this passage'}).click()
 await page.reload();await page.locator('#reader').waitFor()
 assert.equal(await page.locator('#mark').getAttribute('aria-pressed'),'true')
 assert.match(await page.locator('#location').innerText(),/^2\s*\//)
 await page.getByRole('button',{name:'Back to library'}).click()
 await page.locator('.book[data-id="'+id+'"]').waitFor()
})
