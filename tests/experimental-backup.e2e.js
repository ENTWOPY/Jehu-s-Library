// Verify user-facing backup/import on a different browser profile, preserving original EPUB/TXT bytes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { directEdition } from '../src/direct-download.js'
const url=process.env.LIBRARY_URL||'http://localhost:4173'
const opts=process.env.DISCOVERY_CHROMIUM_EXECUTABLE?{executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{}
test('EPUB and TXT originals, bookmark and backup roundtrip in fresh browser profile',async t=>{
  const browser=await chromium.launch(opts);t.after(()=>browser.close())
  const ctx=await browser.newContext({viewport:{width:390,height:844}})
  const page=await ctx.newPage()
  const external=[]
  ctx.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(url).origin)external.push(r.url())})
  await page.goto(url)
  const editions=['pg84-epub','pg84-txt'].map(directEdition)
  for(const [i,book] of editions.entries()){
    // The two formats are separate originals. Explicit edition search is available even after a shelf hit.
    await page.locator('#search').fill('Frankenstein')
    await page.getByRole('button',{name:i?'Find other free editions':'Search free sources'}).click()
    await page.locator('[data-edition="'+book.id+'"]').click()
    await page.locator('#reader').waitFor()
    assert.ok((await page.locator('#page [data-block]').count())>0)
    await page.locator('#next').click()
    await page.getByRole('button',{name:'Bookmark this passage'}).click()
    await page.getByRole('button',{name:'Back to library'}).click()
  }
  await page.getByRole('button',{name:'Backup and restore'}).click()
  const [backup]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Export backup'}).click()])
  const saved=await readFile(await backup.path())
  assert.equal(saved.subarray(0,8).toString(),'JEHUBK01')
  const ctx2=await browser.newContext({viewport:{width:390,height:844}})
  ctx2.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(url).origin)external.push(r.url())})
  const page2=await ctx2.newPage()
  await page2.goto(url)
  await page2.getByText('Ready for offline reading').waitFor({timeout:30000})
  await ctx2.setOffline(true)
  await page2.getByRole('button',{name:'Backup and restore'}).click()
  const [chooser]=await Promise.all([page2.waitForEvent('filechooser'),page2.getByRole('button',{name:'Restore from backup'}).click()])
  await chooser.setFiles({name:'export.jehu',mimeType:'application/octet-stream',buffer:saved})
  await page2.getByText('2 books added',{exact:true}).waitFor()
  await page2.reload()
  for(const book of editions){
    const card=page2.locator('.book[data-id="'+book.digest+'"]')
    await card.locator('.more').click()
    const [original]=await Promise.all([page2.waitForEvent('download'),page2.getByRole('button',{name:'Download original'}).click()])
    const bytes=await readFile(await original.path())
    assert.equal(original.suggestedFilename().split('.').at(-1),book.format.toLowerCase())
    assert.equal(createHash('sha256').update(bytes).digest('hex'),book.digest)
    await page2.getByRole('button',{name:'Close',exact:true}).click()
    await card.locator('.open').click()
    await page2.locator('#reader').waitFor()
    assert.match(await page2.locator('#location').innerText(),/^2\s*\//)
    assert.equal(await page2.getByRole('button',{name:'Remove bookmark'}).getAttribute('aria-pressed'),'true')
    await page2.getByRole('button',{name:'Back to library'}).click()
  }
  assert.deepEqual(external,[])
})
