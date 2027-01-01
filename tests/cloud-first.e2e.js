// 2027-01-01. Production UI + real Supabase SDK against a deliberately local HTTP protocol test double.
// No real Supabase project, production data, real passwords or service role key.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
const start=process.env.LIBRARY_URL||'http://127.0.0.1:4201'
const endpoint='http://127.0.0.1:4202'
const key='sb_publishable_local_test_only'
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222'
const digest='2b97b7f8aad508649481d8dd4f6b54f9b965ddb3ba634e9151c815f537b49e42'
const token=(id)=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,role:'authenticated',exp:Math.floor(Date.now()/1000)+7200,session_id:id})).toString('base64url'),'local-test-signature'].join('.')
const tokens=new Map([[token(owner),owner],[token(other),other]])
const user=(id,email)=>({id,aud:'authenticated',role:'authenticated',email,app_metadata:{provider:'email',providers:['email']},user_metadata:{},created_at:new Date().toISOString(),is_anonymous:false})
function serverFixture(){
 const rows=new Map(),objects=new Map(),counts={upload:0,download:0,source:0},fail={upload:false,metadata:false}
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,endpoint),path=url.pathname,method=req.method
  res.setHeader('access-control-allow-origin','*')
  res.setHeader('access-control-allow-headers',req.headers['access-control-request-headers']||'authorization,apikey,content-type')
  res.setHeader('access-control-allow-methods','GET,POST,PATCH,DELETE,OPTIONS')
  res.setHeader('access-control-expose-headers','content-range')
  res.setHeader('cache-control','no-store')
  const out=(status,value)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(value))}
  if(method==='OPTIONS'){res.writeHead(204);res.end();return}
  const chunks=[];for await(const chunk of req)chunks.push(chunk)
  const body=Buffer.concat(chunks)
  if(path==='/auth/v1/token'){
   const credentials=JSON.parse(body.toString()),id=credentials.email==='owner@example.invalid'?owner:other
   if(credentials.password!=='test-password'){out(400,{message:'Invalid credentials'});return}
   const jwt=[...tokens].find(([,v])=>v===id)[0]
   out(200,{access_token:jwt,token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,refresh_token:'test-refresh-'+id,user:user(id,credentials.email)});return
  }
  const uid=tokens.get((req.headers.authorization||'').replace('Bearer ',''))
  if(!uid){out(401,{message:'Unauthenticated'});return}
  if(path==='/auth/v1/logout'){res.writeHead(204);res.end();return}
  if(path==='/rest/v1/library_books'){
   const target=url.searchParams.get('user_id')?.replace('eq.',''),id=url.searchParams.get('id')?.replace('eq.','')
   if(target&&target!==uid){out(200,[]);return}
   const itemKey=uid+'/'+id
   if(method==='GET'){
    const values=[...rows.values()].filter(r=>r.user_id===uid&&(!id||r.id===id));out(200,values);return
   }
   if(method==='POST'){
    if(fail.metadata){out(503,{message:'Injected metadata outage'});return}
    const row=JSON.parse(body.toString()),k=uid+'/'+row.id
    if(row.user_id!==uid){out(403,{message:'Owner mismatch'});return}
    if(rows.has(k)){out(409,{code:'23505',message:'Duplicate'});return}
    rows.set(k,row);out(201,[row]);return
   }
   if(method==='PATCH'){
    const row=rows.get(itemKey)
    if(!row){out(200,[]);return}
    Object.assign(row,JSON.parse(body.toString()));out(200,[row]);return
   }
  }
  const m=path.match(/^\/storage\/v1\/object\/(?:authenticated\/)?jehu-books\/([^/]+)\/([a-f0-9]{64})$/)
  if(m){
   if(m[1]!==uid){out(403,{message:'Not your object'});return}
   const k=m[1]+'/'+m[2]
   if(method==='POST'){
    if(fail.upload){out(413,{message:'Injected quota'});return}
    if(objects.has(k)){out(409,{message:'Already exists',statusCode:'409'});return}
    let bytes=body
    if(req.headers['content-type']?.includes('multipart/form-data')){
     const form=await new Response(body,{headers:{'content-type':req.headers['content-type']}}).formData()
     const f=[...form.values()].find(v=>v instanceof Blob)
     if(!f){out(400,{message:'Missing file'});return}
     bytes=Buffer.from(await f.arrayBuffer())
    }
    if(createHash('sha256').update(bytes).digest('hex')!==m[2]){out(400,{message:'Wrong digest'});return}
    objects.set(k,bytes);counts.upload++;out(200,{Key:'jehu-books/'+k,Id:k});return
   }
   if(method==='GET'){
    const bytes=objects.get(k);if(!bytes){out(404,{message:'Missing file'});return}
    counts.download++;res.writeHead(200,{'content-type':'application/octet-stream','content-length':bytes.length});res.end(bytes);return
   }
  }
  console.log('Unmatched mock endpoint',method,path);out(404,{message:'Not implemented in local mock'})
 })
 return {server,rows,objects,counts,fail}
}
const opts=process.env.DISCOVERY_CHROMIUM_EXECUTABLE?{executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{}
test('cloud-first UI: sign in, save once, second device reads, explicit offline pin/unpin, owner isolation',{skip:process.env.CLOUD_FIRST_E2E!=='1'},async t=>{
 const f=serverFixture();await new Promise(resolve=>f.server.listen(4202,'127.0.0.1',resolve));t.after(()=>f.server.close())
 const browser=await chromium.launch(opts);t.after(()=>browser.close())
 async function device(email){
  const ctx=await browser.newContext({viewport:{width:390,height:844}})
  const page=await ctx.newPage();page.setDefaultTimeout(20000)
  page.on('request',r=>{if(r.url().includes('/approved-pdfs/')&&r.url().endsWith('.txt'))f.counts.source++})
  await page.goto(start)
  await page.getByRole('button',{name:'Cloud account'}).click()
  await page.locator('#email').fill(email);await page.locator('#password').fill('test-password')
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  await page.getByText('Cloud library connected.',{exact:false}).waitFor()
  return {ctx,page}
 }
 const one=await device('owner@example.invalid'), p=one.page
 const select=async(page)=>{
  await page.locator('#search').fill('Frankenstein')
  const other=page.locator('#other-editions')
  if(await other.count())await other.click();else await page.locator('#free-sources').click()
  return page.locator('[data-edition="pg84-txt"]')
 }
 const assertNoDeviceBook=async page=>{
  const counts=await page.evaluate(async()=>{
   let result={}
   for(const {name} of await indexedDB.databases()){
    result[name]=await new Promise((resolve,reject)=>{const req=indexedDB.open(name);req.onsuccess=()=>{const db=req.result;if(!db.objectStoreNames.length){resolve({});db.close();return}
     const tx=db.transaction([...db.objectStoreNames]),res={};for(const store of db.objectStoreNames){const r=tx.objectStore(store).count();r.onsuccess=()=>res[store]=r.result}tx.oncomplete=()=>{db.close();resolve(res)}};req.onerror=()=>reject(req.error)})
   }return result
  })
  assert.equal(counts['jehu-library']?.contents||0,0);assert.equal(counts['jehu-offline-pins-v1']?.pins||0,0)
 }
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
 // Failure injection: a rejected upload cannot create a shelf row or device book.
 f.fail.upload=true
 await (await select(p)).click()
 await p.getByText('Couldn’t complete this action',{exact:true}).waitFor()
 assert.match(await p.locator('#dialog').innerText(),/Unable to upload/)
 await assertNoDeviceBook(p);assert.equal(f.rows.size,0);assert.equal(f.objects.size,0)
 await p.getByRole('button',{name:'Close',exact:true}).click();f.fail.upload=false
 const beforeSource=f.counts.source
 await (await select(p)).click()
 await p.locator('#reader').waitFor()
 assert.equal(f.counts.source,beforeSource+1);assert.equal(f.counts.upload,1);assert.equal(f.counts.download,0)
 assert.equal(f.rows.size,1);assert.equal(f.objects.size,1);await assertNoDeviceBook(p)
 await p.getByRole('button',{name:'Back to library'}).click()
 const saved=await select(p);assert.equal(await saved.innerText(),'Read saved copy');await saved.click()
 await p.locator('#reader').waitFor();assert.equal(f.counts.source,beforeSource+1);assert.equal(f.counts.upload,1)
 await p.getByRole('button',{name:'Back to library'}).click()
 const two=await device('owner@example.invalid'),p2=two.page
 const card=p2.locator('.book[data-id="'+digest+'"]')
 await card.locator('.open').click();await p2.locator('#reader').waitFor()
 await assertNoDeviceBook(p2);await p2.getByRole('button',{name:'Back to library'}).click()
 await p2.evaluate(()=>{window.originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){if(this.name==='pins')throw new DOMException('Injected offline quota','QuotaExceededError');return window.originalPut.apply(this,args)}})
 await card.locator('.more').click();await p2.getByRole('button',{name:'Save for offline'}).click()
 await p2.getByText('Couldn’t complete this action',{exact:true}).waitFor();await assertNoDeviceBook(p2);assert.equal(f.rows.size,1)
 await p2.getByRole('button',{name:'Close',exact:true}).click();await p2.evaluate(()=>IDBObjectStore.prototype.put=window.originalPut)
 await card.locator('.more').click();await p2.getByRole('button',{name:'Save for offline'}).click()
 await p2.getByText('Saved for offline on this device.').waitFor()
 await p2.getByText('Reader shell ready offline').waitFor()
 await two.ctx.setOffline(true);await p2.reload();await card.locator('.open').click()
 await p2.locator('#reader').waitFor();await p2.getByRole('button',{name:'Back to library'}).click()
 await card.locator('.more').click();await p2.getByRole('button',{name:'Remove offline copy'}).click()
 await p2.getByText('Offline copy removed; cloud book kept.').waitFor();await assertNoDeviceBook(p2)
 assert.equal(f.rows.size,1);assert.equal(f.objects.size,1)
 await two.ctx.setOffline(false);await p2.reload();await card.waitFor()
 // Existing browser-only data is not silently uploaded; explicitly migrate and verify before cleanup.
 const legacy=await p2.evaluate(async()=>{
  const bytes=new TextEncoder().encode('A synthetic user-owned legacy book.').buffer
  const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
  const row={id,title:'Legacy QA book',author:'QA',format:'TXT',fileName:'Legacy QA book.txt',size:bytes.byteLength,addedAt:1,lastRead:0,position:{section:0,block:0},progress:0,bookmarks:[],warning:'',sectionCount:1,blockCounts:[1]}
  await new Promise((resolve,reject)=>{const r=indexedDB.open('jehu-library',1);r.onsuccess=()=>{const db=r.result,tx=db.transaction(['books','contents'],'readwrite');tx.objectStore('books').put(row);tx.objectStore('contents').put({id,bytes,sections:[{title:'Legacy QA book',blocks:[{type:'p',text:'A synthetic user-owned legacy book.'}]}]});tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)}})
  return id
 })
 await p2.reload();const old=p2.locator('.book[data-id="'+legacy+'"]');await old.waitFor()
 assert.equal(f.rows.size,1)
 await old.locator('.more').click();await p2.getByRole('button',{name:'Copy to cloud library'}).click()
 await p2.getByText('Copied to cloud library; legacy copy preserved.').waitFor()
 assert.equal(f.rows.size,2)
 await old.locator('.more').click();await p2.getByRole('button',{name:'Remove old local copy'}).click()
 await p2.getByRole('button',{name:'Verify cloud and remove local'}).click();await p2.getByText('Old device copy removed.').waitFor()
 await assertNoDeviceBook(p2);assert.equal(f.rows.size,2);assert.equal(f.objects.size,2)
 const three=await device('other@example.invalid');assert.equal(await three.page.locator('.book[data-id="'+digest+'"]').count(),0)
 const denied=await fetch(endpoint+'/storage/v1/object/authenticated/jehu-books/'+owner+'/'+digest,{headers:{apikey:key,authorization:'Bearer '+[...tokens].find(([,v])=>v===other)[0]}})
 assert.equal(denied.status,403)
})
