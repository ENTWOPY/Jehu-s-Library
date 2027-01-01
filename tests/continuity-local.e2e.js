// 2027-01-01. Real mobile-width app: distinct books, exact selected passages,
// cold reload, return to library & reopen, PDF original view per book.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {pdfFixture} from './fixtures.js'
const url=process.env.LIBRARY_URL||'http://127.0.0.1:4203'
const opts=process.env.DISCOVERY_CHROMIUM_EXECUTABLE?{executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{}
test('local reading continuity across PDF, Markdown, TXT and EPUB including cold reload',{skip:process.env.CONTINUITY_LOCAL_E2E!=='1'},async t=>{
 const browser=await chromium.launch(opts);t.after(()=>browser.close())
 const ctx=await browser.newContext({viewport:{width:390,height:844}});let p=await ctx.newPage()
 const pdf=pdfFixture(),md=Buffer.from('# Test Markdown\n\n## First chapter\n\nFirst text.\n\nSecond text.\n\n## Second chapter\n\nThird text.\n\nFourth text.\n\n## Third chapter\n\nFifth text.'),
 txt=Buffer.from('CHAPTER I\n\nA first paragraph.\n\nAnother paragraph.\n\nCHAPTER II\n\nSecond chapter passage.\n\nMore text.\n\nCHAPTER III\n\nLast passage.'),
 epub=await readFile(new URL('../public/approved-pdfs/b6e688812023020349c0ea0810d1932709c56ce8d34a53cc966922da445ddcd1.epub',import.meta.url))
 const files=[{name:'Test PDF.pdf',mimeType:'application/pdf',buffer:pdf},{name:'Test Markdown.md',mimeType:'text/markdown',buffer:md},{name:'Test TXT.txt',mimeType:'text/plain',buffer:txt},{name:'Frankenstein.epub',mimeType:'application/epub+zip',buffer:epub}]
 const ids=files.map(f=>createHash('sha256').update(f.buffer).digest('hex'))
 const card=id=>p.locator('.book[data-id="'+id+'"] .open')
 const open=async id=>{await card(id).click();await p.locator('#reader').waitFor()}
 const back=async()=>{await p.getByRole('button',{name:'Back to library'}).click();await p.locator('#shelf').waitFor()}
 const loc=async()=>p.locator('#location').innerText()
 await p.goto(url);await p.locator('#files').setInputFiles(files)
 for(const id of ids)await card(id).waitFor()
 if(await p.locator('#dialog[open]').isVisible())await p.getByRole('button',{name:'Close',exact:true}).click()
 await open(ids[0]);await p.locator('#next').click();await p.locator('#original').click()
 await p.locator('canvas').waitFor();assert.match(await loc(),/^Page 2\s*\//)
 // Reload while reader is on screen; don't force user back to search.
 await p.reload();await p.locator('#reader').waitFor();assert.match(await loc(),/^Page 2\s*\//);await p.locator('canvas').waitFor();await back()
 for(const [i,steps] of [[1,1],[2,2],[3,3]]){
   await open(ids[i]);for(let n=0;n<steps;n++)await p.locator('#next').click()
   const block=Math.min(1,(await p.locator('#page [data-block]').count())-1)
   await p.locator('#page [data-block="'+block+'"]').click()
   await p.getByRole('button',{name:'Bookmark this passage'}).click()
   const expected=await loc();await back();await open(ids[i])
   assert.equal(await loc(),expected);assert.equal(await p.locator('#mark').getAttribute('aria-pressed'),'true')
   if(block)assert.ok((await p.locator('#page [data-block="'+block+'"]').getAttribute('class')).includes('chosen'))
   await back()
 }
 await p.close();p=await ctx.newPage();await p.goto(url);await p.locator('#resume').click();await p.locator('#reader').waitFor();assert.match(await loc(),/^4\s*\//);await back()
 await open(ids[0]);assert.match(await loc(),/^Page 2\s*\//);await p.locator('canvas').waitFor();await back()
 await open(ids[1]);assert.match(await loc(),/^2\s*\//);await back()
 await open(ids[2]);assert.match(await loc(),/^3\s*\//);await back()
 // A pre-layout TXT backup has positions in the historical, unsplit section.
 const legacyBytes=Buffer.alloc(850000,97),legacyId=createHash('sha256').update(legacyBytes).digest('hex')
 const manifest=Buffer.from(JSON.stringify([{id:legacyId,fileName:'legacy.txt',size:legacyBytes.length,format:'TXT',title:'Legacy TXT bookmark',author:'',addedAt:1,lastRead:2,progress:95,position:{section:0,block:205},bookmarks:[{section:0,block:205,label:'Old passage'}]}]))
 const length=Buffer.alloc(4);length.writeUInt32BE(manifest.length)
 const backup=Buffer.concat([Buffer.from('JEHUBK01'),length,Buffer.from(createHash('sha256').update(manifest).digest('hex')),manifest,legacyBytes])
 await p.getByRole('button',{name:'Backup and restore'}).click()
 const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.getByRole('button',{name:'Restore from backup'}).click()])
 await picker.setFiles({name:'legacy.jehu',mimeType:'application/octet-stream',buffer:backup})
 await card(legacyId).waitFor();await open(legacyId)
 assert.match(await loc(),/^1\s*\/\s*1$/);assert.equal(await p.locator('#mark').getAttribute('aria-pressed'),'true')
 assert.ok((await p.locator('#page [data-block="205"]').getAttribute('class')).includes('chosen'))
 await back()
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
})
