// Created 2027-01-01. In-memory SDK contract stub; never touches a remote Supabase instance.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCloudStore } from '../src/cloud-storage.js'
import { hashFile } from '../src/storage.js'

const alice='11111111-1111-4111-8111-111111111111'
const bob='22222222-2222-4222-8222-222222222222'
const file=new File(['Cloud book example.'],'book.txt',{type:'text/plain'})
const parsed={format:'TXT',title:'A book',author:'Writer',sections:[{blocks:[{text:'Cloud book example.'},{text:'Second passage.'},{text:'Third passage.'}]}]}
const expected=await hashFile(file)
const fail=(message,extra={})=>({error:{message,...extra},data:null})
const shared=()=>({rows:new Map(),files:new Map(),uploads:0,downloads:0,updates:0,parseCalls:0,failUpload:false,failInsert:false,failDownload:false,failUpdate:false,forceForeign:false,failDelete:false})
const zero='00000000-0000-0000-0000-000000000000'
const op=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
function initClocks(row){
  row.reading_action_at=row.last_read
  row.reading_action_id=row.title_action_id=row.author_action_id=zero
  row.title_action_at=row.author_action_at=row.added_at
  row.bookmark_state=Object.fromEntries(row.bookmarks.map(mark=>[`${mark.section}/${mark.block}`,{at:row.last_read,id:zero,label:mark.label,remove:false}]))
  row.updated_at=new Date().toISOString()
  return row
}
function applyAction(row,{p_patch:patch,p_action_at:at,p_action_id:id}){
  const newer=(oldAt,oldId)=>at>oldAt||(at===oldAt&&id>oldId)
  let changed=false
  for(const field of ['title','author'])if(Object.hasOwn(patch,field)&&newer(row[field+'_action_at'],row[field+'_action_id'])){
    row[field]=patch[field];row[field+'_action_at']=at;row[field+'_action_id']=id;changed=true
  }
  if(Object.hasOwn(patch,'last_read')&&newer(row.reading_action_at,row.reading_action_id)){
    for(const field of ['last_read','position','progress'])if(Object.hasOwn(patch,field))row[field]=patch[field]
    row.reading_action_at=at;row.reading_action_id=id;changed=true
  }
  let marksChanged=false
  for(const mark of patch.bookmark_changes||[]){
    const key=`${mark.section}/${mark.block}`,prior=row.bookmark_state[key]
    if(!prior||newer(prior.at,prior.id)){row.bookmark_state[key]={at,id,label:mark.label,remove:mark.remove};marksChanged=true}
  }
  if(marksChanged){
    row.bookmarks=Object.entries(row.bookmark_state).filter(([,m])=>!m.remove).sort((a,b)=>b[1].at-a[1].at||b[1].id.localeCompare(a[1].id)||a[0].localeCompare(b[0])).map(([key,m])=>{const [section,block]=key.split('/').map(Number);return{section,block,label:m.label}})
    changed=true
  }
  if(changed)row.updated_at=new Date(Date.parse(row.updated_at)+1).toISOString()
  return row
}
function stub(state,uid=alice) {
  let user=uid,callback
  const session=()=>user?{user:{id:user,email:'test@example.invalid'}}:null
  const client={
    auth:{getSession:async()=>({data:{session:session()}}),signInWithPassword:async()=>{user=uid;callback?.('SIGNED_IN',session());return {data:{session:session()}}},signOut:async()=>{user=null;callback?.('SIGNED_OUT',null);return {}},onAuthStateChange:fn=>{callback=fn;return{data:{subscription:{unsubscribe(){callback=null}}}}}},
    storage:{from(bucket){assert.equal(bucket,'jehu-books');return {
      async upload(path,body,options){assert.equal(options.upsert,false);assert.equal(options.cacheControl,'0');assert.ok(path.startsWith(`${user}/`));state.uploads++;if(state.failUpload)return fail('Quota exceeded',{statusCode:'413'});if(state.files.has(path))return fail('Already exists',{statusCode:'409'});state.files.set(path,new Blob([body]));return {data:{path}}},
      async download(path){assert.ok(path.startsWith(`${user}/`));state.downloads++;if(state.failDownload)return fail('Offline');const data=state.files.get(path);return data?{data}:fail('Missing')},
      async remove(paths){if(state.failDelete)return fail('Offline');for(const path of paths){assert.ok(path.startsWith(`${user}/`));state.files.delete(path)}return {data:[]}}
    }}},
    rpc(name,args){assert.equal(name,'jehu_library_update_book');return{async maybeSingle(){
      if(!user || args.p_user_id!==user)return fail('Not authenticated')
      if(state.failUpdate)return fail('Offline')
      const row=state.rows.get(`${user}/${args.p_id}`);if(!row)return {data:null}
      state.updates++;return {data:structuredClone(applyAction(row,args))}
    }}},
    from(table){assert.equal(table,'library_books');let method='select',payload,filters={},range;const q={
      select(){return q},eq(key,value){filters[key]=value;return q},order(){return q},range(a,b){range=[a,b];return q},insert(value){method='insert';payload=value;return q},update(value){method='update';payload=value;return q},delete(){method='delete';return q},maybeSingle(){return execute(true)},then(ok,bad){return execute(false).then(ok,bad)}
    };async function execute(single){
      if(!user)return fail('Not authenticated')
      if(method==='insert'){
        if(state.failInsert)return fail('Offline')
        assert.equal(payload.user_id,user);const k=`${user}/${payload.id}`
        if(state.rows.has(k))return fail('Duplicate',{code:'23505'})
        const saved=initClocks(structuredClone(payload));state.rows.set(k,saved);return {data:structuredClone(saved)}
      }
      assert.equal(filters.user_id,user)
      const list=[...state.rows.values()].filter(r=>(state.forceForeign||r.user_id===user)&&(!filters.id||r.id===filters.id))
      if(method==='update'){
        if(state.failUpdate)return fail('Offline');state.updates++
        for(const row of list)Object.assign(row,structuredClone(payload))
      }
      if(method==='delete')for(const row of list)state.rows.delete(`${row.user_id}/${row.id}`)
      const result=range?list.slice(range[0],range[1]+1):list
      return {data:structuredClone(single?result[0]??null:result)}
    }return q}
  }
  return {client, switchAccount(next){user=next;callback?.('SIGNED_IN',session())}}
}
function adapter(state,uid){const auth=stub(state,uid);return {...auth,store:createCloudStore({client:auth.client,parseBook:async()=>{state.parseCalls++;return parsed}})}}

test('cloud add, second-device shelf/read exact bytes, repeat dedupe without upload or retrieval',async()=>{
  const state=shared(),a=adapter(state,alice).store,b=adapter(state,alice).store
  let result=await a.addBook(file,parsed)
  assert.equal(result.book.id,expected);assert.equal(result.duplicate,false);assert.equal(state.uploads,1);assert.equal(state.downloads,0)
  assert.equal((await b.listBooks())[0].id,expected)
  assert.equal((await b.getMetadata(expected)).title,'A book')
  const reopened=await b.getBook(expected);assert.equal(await hashFile(reopened.blob),expected);assert.equal(reopened.sections.length,1)
  const duplicate=await b.addBook(file,parsed);assert.equal(duplicate.duplicate,true);assert.equal(state.uploads,1);assert.equal(state.downloads,1)
})
test('separate users see only their own books; client rejects wrong-owner responses',async()=>{
  const state=shared(),a=adapter(state,alice).store,b=adapter(state,bob).store
  await a.addBook(file,parsed);assert.deepEqual(await b.listBooks(),[]);assert.equal(await b.getBook(expected),null)
  state.forceForeign=true;await assert.rejects(b.getMetadata(expected),/invalid/)
  state.forceForeign=false;assert.equal((await b.addBook(file,parsed)).duplicate,false);assert.equal(state.rows.size,2);assert.equal(state.files.size,2)
})
test('RPC owner binding fails closed if auth changes after action launch',async()=>{
  const state=shared(),auth=stub(state,alice),a=createCloudStore({client:auth.client,parseBook:async()=>parsed})
  const b=adapter(state,bob).store
  await a.addBook(file,parsed);await b.addBook(file,parsed)
  const real=auth.client.rpc.bind(auth.client)
  auth.client.rpc=(name,args)=>{auth.switchAccount(bob);return real(name,args)}
  await assert.rejects(a.updateBook(expected,{title:'Wrong owner'}),/Unable to save/)
  assert.equal((await b.getMetadata(expected)).title,'A book')
})
test('failed upload leaves no shelf; failed metadata insert can recover immutable verified orphan',async()=>{
  const state=shared(),a=adapter(state).store
  state.failUpload=true;await assert.rejects(a.addBook(file,parsed),/Unable to upload/);assert.equal(state.rows.size,0);assert.equal(state.files.size,0)
  state.failUpload=false;state.failInsert=true;await assert.rejects(a.addBook(file,parsed),/not confirmed/);assert.equal(state.rows.size,0);assert.equal(state.files.size,1)
  state.failInsert=false;const saved=await a.addBook(file,parsed);assert.equal(saved.book.id,expected);assert.equal(state.rows.size,1);assert.equal(state.files.size,1);assert.equal(state.downloads,1)
})
test('retrieval failure or corrupted same-size bytes never reach parser',async()=>{
  const state=shared(),a=adapter(state).store
  await a.addBook(file,parsed);state.failDownload=true;await assert.rejects(a.getBook(expected),/Unable to retrieve/);state.failDownload=false
  state.files.set(`${alice}/${expected}`,new Blob(['X'.repeat(file.size)]));await assert.rejects(a.getBook(expected),/fingerprint/);assert.equal(state.parseCalls,0)
})
test('queued metadata-only updates clamp positions and preserve original identity',async()=>{
  const state=shared(),a=adapter(state).store;await a.addBook(file,parsed)
  await Promise.all([a.updateBook(expected,{title:'Changed'}),a.updateBook(expected,{id:'malicious',progress:500,position:{section:20,block:10},bookmarkChanges:[{section:0,block:2,label:'Mark',remove:false}]})])
  const m=await a.getMetadata(expected);assert.equal(m.title,'Changed');assert.equal(m.id,expected);assert.equal(m.progress,100);assert.deepEqual(m.position,{section:0,block:2});assert.equal(m.bookmarks[0].label,'Mark');assert.equal(state.updates,2);assert.equal(state.downloads,0)
  state.failUpdate=true;await assert.rejects(a.updateBook(expected,{title:'failed'}),/Unable to save/);assert.equal((await a.getMetadata(expected)).title,'Changed')
})
test('configuration, sign-out, and invalid id guard',async()=>{
  const missing=createCloudStore();assert.equal(missing.configured,false);assert.equal(await missing.getSession(),null);await assert.rejects(missing.listBooks(),/not configured/)
  assert.throws(()=>createCloudStore({url:'http://example.invalid',key:'sb_publishable_test'}),/valid HTTPS/)
  assert.throws(()=>createCloudStore({url:'https://example.invalid',key:'sb_secret_bad'}),/publishable/)
  const state=shared(),a=adapter(state).store;await assert.rejects(a.getMetadata('../other'),/identifier/)
  await a.signOut();assert.equal(await a.getSession(),null);await assert.rejects(a.listBooks(),/Sign in/);assert.equal((await a.signIn('test@example.invalid','test')).user.id,alice)
})
test('cloud deletion stays fail-closed without coordinated metadata/object cleanup',async()=>{
  const state=shared(),a=adapter(state).store;await a.addBook(file,parsed)
  await assert.rejects(a.deleteBook(expected),/not available/);assert.equal(state.rows.size,1);assert.equal(state.files.size,1)
})
test('late and duplicate action envelopes return actual winner; backward progress and independent metadata are retained',async()=>{
  const state=shared(),a=adapter(state).store,b=adapter(state).store
  await a.addBook(file,parsed)
  const base=Date.now()+100
  const stamp=(dt,n)=>({actionAt:base+dt,actionId:op(n)})
  await a.updateBook(expected,{progress:80,position:{section:0,block:2}},stamp(1,1))
  const backwards=await b.updateBook(expected,{progress:20,position:{section:0,block:0}},stamp(3,2))
  assert.equal(backwards.progress,20);assert.equal(backwards.lastRead,base+3)
  const late=await a.updateBook(expected,{progress:90,position:{section:0,block:2}},stamp(2,3))
  assert.equal(late.progress,20);assert.equal(late.updatedAt,backwards.updatedAt)
  await a.updateBook(expected,{title:'New title'},stamp(5,4))
  const combined=await b.updateBook(expected,{title:'Old title',author:'New author',progress:90,position:{section:0,block:2}},stamp(4,5))
  assert.equal(combined.title,'New title');assert.equal(combined.author,'New author');assert.equal(combined.progress,90)
  const sameTime=await a.updateBook(expected,{progress:5,position:{section:0,block:0}},stamp(4,6))
  assert.equal(sameTime.progress,5)
  const retry=await b.updateBook(expected,{progress:99,position:{section:0,block:2}},stamp(4,6));assert.equal(retry.progress,5);assert.equal(retry.updatedAt,sameTime.updatedAt)
  await assert.rejects(a.updateBook(expected,{progress:50},{actionAt:Date.now()+600000,actionId:op(7)}),/Invalid action timestamp/)
  await assert.rejects(a.updateBook(expected,{progress:50},stamp(6,8)),/complete position/)
})
test('bookmark keys merge independently, tombstones reject stale resurrection, full snapshot cannot overwrite cloud',async()=>{
  const state=shared(),a=adapter(state).store,b=adapter(state).store
  await a.addBook(file,parsed)
  const at=Date.now()+100, stamp=(dt,n)=>({actionAt:at+dt,actionId:op(n)}), mark=(block,label,remove=false)=>({section:0,block,label,remove})
  await a.updateBook(expected,{bookmarkChanges:[mark(0,'A')]},stamp(5,1))
  const merged=await b.updateBook(expected,{bookmarkChanges:[mark(1,'B')]},stamp(1,2))
  assert.equal(merged.bookmarks.length,2)
  await b.updateBook(expected,{bookmarkChanges:[mark(0,'',true)]},stamp(8,3))
  const stale=await a.updateBook(expected,{bookmarkChanges:[mark(0,'Resurrection')]},stamp(7,4))
  assert.deepEqual(stale.bookmarks,[{section:0,block:1,label:'B'}])
  await assert.rejects(a.updateBook(expected,{bookmarks:[]},stamp(9,5)),/targeted/)
  const restored=await a.updateBook(expected,{bookmarks:[mark(0,'A')],bookmarkChanges:[mark(0,'Restored')]},stamp(10,6))
  assert.equal(restored.bookmarks.length,2);assert.equal(restored.bookmarks[0].label,'Restored')
})
test('cloud parser receives historical version for nullable layout and version 3 for new books',async()=>{
  const state=shared(),auth=stub(state)
  let seen
  const store=createCloudStore({client:auth.client,parseBook:async(_f,_p,layout)=>{seen=layout;return parsed}})
  await store.addBook(file,parsed)
  assert.equal((await store.getMetadata(expected)).layout,3)
  await store.getBook(expected);assert.equal(seen,3)
  state.rows.get(`${alice}/${expected}`).layout=null
  await store.getBook(expected);assert.equal(seen,1)
})
test('official SDK against a loopback HTTP stub: auth, REST and Storage requests, no public or stale cache',async t=>{
  const {createServer}=await import('node:http')
  const tokenPart=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
  const accessToken=`${tokenPart({alg:'HS256',typ:'JWT'})}.${tokenPart({sub:alice,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.signature`
  const user={id:alice,email:'sdk-test@example.invalid',is_anonymous:false,app_metadata:{provider:'email'},user_metadata:{},aud:'authenticated',created_at:new Date().toISOString()}
  let row,objectBytes,authHeaders=[]
  const json=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data))}
  const server=createServer(async(req,res)=>{
    try{
      const pathname=new URL(req.url,'http://localhost').pathname
      const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks)
      if(pathname==='/auth/v1/token')return json(res,200,{access_token:accessToken,token_type:'bearer',expires_in:3600,refresh_token:'fixture-refresh-token',user})
      if(pathname==='/auth/v1/logout')return json(res,200,{})
      authHeaders.push(req.headers.authorization)
      if(req.headers.authorization!==`Bearer ${accessToken}`)return json(res,401,{message:'Not authenticated'})
      if(pathname==='/rest/v1/library_books'){
        if(req.method==='GET')return json(res,200,row?[row]:[])
        if(req.method==='POST'){row=initClocks(JSON.parse(body.toString()));return json(res,201,[row])}
      }
      if(pathname==='/rest/v1/rpc/jehu_library_update_book'&&req.method==='POST'){
        const args=JSON.parse(body.toString());assert.equal(args.p_id,expected);assert.equal(args.p_user_id,alice)
        return json(res,200,[applyAction(row,args)])
      }
      if(pathname===`/storage/v1/object/jehu-books/${alice}/${expected}`){
        if(req.method==='POST'){
          // SDK uses multipart for File; test server extracts only the known fixture bytes.
          assert.equal(req.headers['x-upsert'],'false');assert.match(body.toString(),/Cloud book example\./)
          objectBytes=Buffer.from(await file.arrayBuffer());return json(res,200,{Key:`jehu-books/${alice}/${expected}`})
        }
        if(req.method==='GET'){
          res.writeHead(200,{'content-type':'text/plain','content-length':objectBytes.length,'cache-control':'private, no-store'});return res.end(objectBytes)
        }
      }
      return json(res,404,{message:'Unexpected route '+pathname})
    }catch(e){json(res,500,{message:e.message})}
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const store=createCloudStore({url:`http://127.0.0.1:${server.address().port}`,key:'sb_publishable_fixture',parseBook:async()=>parsed})
  t.after(()=>store.signOut().catch(()=>{}))
  assert.equal((await store.signIn('sdk-test@example.invalid','fixture')).user.id,alice)
  const saved=await store.addBook(file,parsed);assert.equal(saved.book.id,expected)
  assert.equal((await store.listBooks())[0].id,expected)
  const opened=await store.getBook(expected);assert.equal(await hashFile(opened.blob),expected)
  const winner=await store.updateBook(expected,{progress:30,position:{section:0,block:1}});assert.equal(winner.progress,30)
  assert.ok(authHeaders.length>=5 && authHeaders.every(h=>h===`Bearer ${accessToken}`))
  await store.signOut()
})
