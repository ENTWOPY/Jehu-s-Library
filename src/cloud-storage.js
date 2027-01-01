// Created 2027-01-01. Authenticated private Supabase shelf and immutable originals.
// No book bytes or parsed text are persisted by this adapter; explicit offline pins belong to the UI/local store.
import { createClient } from '@supabase/supabase-js'
import { hashFile } from './storage.js'

const TABLE = 'library_books'
const BUCKET = 'jehu-books'
const SHA = /^[a-f0-9]{64}$/
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const ZERO_ACTION = '00000000-0000-0000-0000-000000000000'
const MIB = 1024 * 1024
const LIMITS = { PDF: 50 * MIB, EPUB: 20 * MIB, TXT: 5 * MIB, MD: 5 * MIB }
const TYPES = { PDF: 'application/pdf', EPUB: 'application/epub+zip', TXT: 'text/plain', MD: 'text/markdown' }
const clean = (s, max) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) : ''
const timestamp = (x, fallback) => Number.isSafeInteger(x) && x >= 0 && x <= 8640000000000000 ? x : fallback
const clamp = (x, max) => Math.max(0, Math.min(max, x))
const validId = id => { if (!SHA.test(id)) throw new Error('Invalid book identifier.'); return id }
const fileName = (name, format) => {
  const raw = clean(name, 512).replace(/[\\/]/g, '_')
  const expected = ({ PDF:/\.pdf$/i, EPUB:/\.epub$/i, TXT:/\.txt$/i, MD:/\.(md|markdown)$/i })[format]
  return expected?.test(raw) ? raw : (raw.slice(0,507) || 'book') + '.' + format.toLowerCase()
}
function location(pos, counts) {
  if (!Number.isInteger(pos?.section) || !Number.isInteger(pos?.block)) return null
  const section = clamp(pos.section, counts.length - 1)
  return { section, block: clamp(pos.block, Math.max(counts[section]-1, 0)) }
}
function edits(meta, partial = {}) {
  const patch = {}
  if (typeof partial.title === 'string') patch.title = clean(partial.title, 512) || meta.title
  if (typeof partial.author === 'string') patch.author = clean(partial.author, 512)
  if (Object.hasOwn(partial, 'lastRead')) patch.last_read = timestamp(partial.lastRead, meta.lastRead)
  if (Number.isFinite(partial.progress)) patch.progress = clamp(partial.progress,100)
  const pos = location(partial.position, meta.blockCounts)
  if (pos) patch.position = pos
  if (Array.isArray(partial.bookmarks)) {
    const seen = new Set()
    patch.bookmarks = []
    for (const item of partial.bookmarks.slice(0,500)) {
      const mark = location(item,meta.blockCounts)
      if (!mark) continue
      const key = mark.section + '/' + mark.block
      if (seen.has(key)) continue
      seen.add(key)
      patch.bookmarks.push({ ...mark, label: clean(item.label,512) || 'Section ' + (mark.section+1) })
    }
  }
  return patch
}
function decode(row, owner) {
  if (!row || row.user_id !== owner || !SHA.test(row.id) || !Object.hasOwn(LIMITS,row.format)
    || !Number.isInteger(row.size) || row.size < 1 || row.size > LIMITS[row.format]
    || !Array.isArray(row.block_counts) || !row.block_counts.length || row.block_counts.length > 10000
    || row.section_count !== row.block_counts.length || row.block_counts.some(n => !Number.isInteger(n) || n < 0 || n > 100000)
    || row.block_counts.reduce((a,b)=>a+b,0) > 100000) throw new Error('Cloud book metadata is invalid. Contact the library owner.')
  const meta = {
    id: row.id, title: clean(row.title,512) || 'Untitled', author:clean(row.author,512), format:row.format,
    fileName:fileName(row.file_name,row.format), size:row.size,
    addedAt:timestamp(row.added_at,0), lastRead:timestamp(row.last_read,0),
    position:location(row.position,row.block_counts) || {section:0,block:0}, progress:Number.isFinite(row.progress)?clamp(row.progress,100):0,
    bookmarks:[], warning:clean(row.warning,2048), sectionCount:row.section_count, blockCounts:row.block_counts,
    readingActionAt:timestamp(row.reading_action_at,timestamp(row.last_read,0)), readingActionId:UUID.test(row.reading_action_id)?row.reading_action_id:ZERO_ACTION,
    titleActionAt:timestamp(row.title_action_at,0), titleActionId:UUID.test(row.title_action_id)?row.title_action_id:ZERO_ACTION,
    authorActionAt:timestamp(row.author_action_at,0), authorActionId:UUID.test(row.author_action_id)?row.author_action_id:ZERO_ACTION,
    updatedAt:typeof row.updated_at==='string'?row.updated_at:null,
    ...(row.format==='MD' ? { layout: [1,2].includes(row.layout) ? row.layout : 2 }
      : ['EPUB','TXT'].includes(row.format)?{layout:[1,2,3].includes(row.layout)?row.layout:1}:{})
  }
  meta.bookmarks = edits(meta,{bookmarks:Array.isArray(row.bookmarks)?row.bookmarks:[]}).bookmarks
  // Keep bounded operation clocks (not book content) for conflict-safe optimistic
  // overlays on an offline pin. Legacy/test rows missing state seed known marks.
  const state=row.bookmark_state
  meta.bookmarkState={}
  if(state===undefined||state===null) {
    for(const mark of meta.bookmarks)meta.bookmarkState[mark.section+'/'+mark.block]={at:meta.lastRead,id:ZERO_ACTION,label:mark.label,remove:false}
  } else {
    if(typeof state!=='object'||Array.isArray(state)||Object.keys(state).length>10000)throw new Error('Cloud bookmark metadata is invalid.')
    for(const [key,value] of Object.entries(state)){
      if(!/^\d{1,5}\/\d{1,6}$/.test(key)||!value||timestamp(value.at,-1)<0||!UUID.test(value.id)||typeof value.remove!=='boolean'||typeof value.label!=='string'||value.label.length>512)throw new Error('Cloud bookmark metadata is invalid.')
      const [section,block]=key.split('/').map(Number),mark=location({section,block},meta.blockCounts)
      if(!mark||mark.section!==section||mark.block!==block||key!==section+'/'+block)throw new Error('Cloud bookmark metadata is invalid.')
      meta.bookmarkState[key]={at:value.at,id:value.id,label:clean(value.label,512),remove:value.remove}
    }
  }
  return meta
}
function visible({ blockCounts, ...meta }) { return meta }
function errorResponse(error,message) {
  if (error) throw new Error(message,{cause:error})
}
function configuration(url,key) {
  if (!url || !key) return false
  let endpoint
  try { endpoint = new URL(url) } catch { throw new Error('Invalid Supabase project URL.') }
  const local = ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname)
  if ((!local && endpoint.protocol!=='https:') || (local && !['http:','https:'].includes(endpoint.protocol)) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname!=='/') throw new Error('Use a valid HTTPS Supabase project origin.')
  if (key.startsWith('sb_publishable_')) return true
  try {
    const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
    if (payload.role === 'anon') return true
  } catch {}
  throw new Error('A Supabase publishable or legacy anon key is required. Never configure a secret key.')
}

// SDK auth may persist login tokens, but fetch is no-store and rejects redirects,
// and only the authenticated project's API receives the requests.
export function createCloudStore({ url, key, client, parseBook } = {}) {
  if (!client && configuration(url,key)) {
    const origin = new URL(url).origin
    client = createClient(url,key,{
      global:{fetch:async(input,init)=>{
        const destination=new URL(typeof input==='string' ? input : input instanceof URL ? input.href : input.url)
        if (destination.origin!==origin) throw new Error('Unexpected cloud API destination.')
        const response=await fetch(input,{...init,cache:'no-store',redirect:'error',credentials:'omit'})
        const method=(init?.method || input?.method || 'GET').toUpperCase()
        if (response.ok && method==='GET' && destination.pathname.startsWith('/storage/v1/object/') && response.body) {
          // Bound even an incorrectly configured or corrupted remote object before
          // the SDK materializes the entire Blob in memory. Per-format length and
          // SHA-256 are checked separately against the shelf metadata.
          const limit=LIMITS.PDF
          if(Number(response.headers.get('content-length'))>limit) {
            await response.body.cancel()
            throw new Error('Cloud original exceeds the maximum reader size.')
          }
          let received=0
          const stream=response.body.pipeThrough(new TransformStream({transform(chunk,controller){
            received+=chunk.byteLength
            if(received>limit) throw new Error('Cloud original exceeds the maximum reader size.')
            controller.enqueue(chunk)
          }}))
          return new Response(stream,{headers:response.headers,status:response.status,statusText:response.statusText})
        }
        return response
      }},
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}
    })
  }
  const configured = Boolean(client)
  const requireClient = () => { if (!client) throw new Error('Cloud library is not configured.') }
  const storage = () => client.storage.from(BUCKET)
  const table = () => client.from(TABLE)
  const objectKey = (owner,id) => `${owner}/${validId(id)}`
  const select = (owner,id) => table().select('*').eq('user_id',owner).eq('id',validId(id)).maybeSingle()
  async function getSession() {
    if (!client) return null
    const { data,error } = await client.auth.getSession()
    errorResponse(error,'Unable to restore cloud sign-in. Sign in again.')
    const session = data?.session
    return session?.user && UUID.test(session.user.id) && !session.user.is_anonymous ? session : null
  }
  async function owner() {
    requireClient()
    const session=await getSession()
    if (!session) throw new Error('Sign in to use your cloud library.')
    return session.user.id
  }
  async function checkOwner(uid) {
    if (await owner()!==uid) throw new Error('Cloud session changed. Sign in again and retry.')
  }
  async function row(uid,id) {
    const {data,error}=await select(uid,id)
    errorResponse(error,'Unable to check the cloud shelf. Check your connection and try again.')
    await checkOwner(uid)
    return data ? decode(data,uid) : null
  }
  async function listBooks() {
    const uid=await owner(), rows=[]
    for(let offset=0;;offset+=100) {
      const {data,error}=await table().select('*').eq('user_id',uid).order('id').range(offset,offset+99)
      errorResponse(error,'Unable to load the cloud shelf. Check your connection and try again.')
      await checkOwner(uid)
      if (!Array.isArray(data)) throw new Error('Cloud shelf returned an invalid response.')
      rows.push(...data.map(r=>visible(decode(r,uid))))
      if(data.length<100) break
      if(offset>=9900) throw new Error('Cloud shelf has too many books to list.')
    }
    return rows.sort((a,b)=>(b.lastRead||b.addedAt)-(a.lastRead||a.addedAt))
  }
  async function getMetadata(id) {
    const uid=await owner(), result=await row(uid,id)
    return result ? visible(result) : null
  }
  async function verifiedBlob(uid,id,expectedSize,format) {
    await checkOwner(uid)
    const {data,error}=await storage().download(objectKey(uid,id))
    errorResponse(error,'Unable to retrieve the cloud original. Check your connection and retry.')
    if (!(data instanceof Blob) || data.size!==expectedSize || await hashFile(data)!==id) throw new Error('Cloud book bytes did not match the saved fingerprint. The file was not opened.')
    await checkOwner(uid)
    // Normalize MIME only after verifying the immutable original bytes.
    return new Blob([data],{type:TYPES[format]})
  }
  async function getBook(id) {
    if (typeof parseBook!=='function') throw new Error('Cloud reader parser is unavailable.')
    const uid=await owner(), meta=await row(uid,id)
    if(!meta) return null
    const blob=await verifiedBlob(uid,id,meta.size,meta.format)
    const parsed=await parseBook(new File([blob],meta.fileName,{type:blob.type}),undefined,meta.layout)
    await checkOwner(uid)
    if(!parsed || parsed.format!==meta.format || !Array.isArray(parsed.sections) || !parsed.sections.length) throw new Error('Cloud book format could not be validated.')
    const counts=parsed.sections.map(section=>section.blocks.length)
    // Reparse current layout and clamp any saved positions to current parsed data.
    const current={...meta,blockCounts:counts,sectionCount:counts.length,position:location(meta.position,counts)||{section:0,block:0}, warning:clean(parsed.warning,2048)||meta.warning}
    current.bookmarks=edits(current,{bookmarks:meta.bookmarks}).bookmarks
    return {...visible(current),blob,sections:parsed.sections}
  }
  async function addBook(file,parsed,extras={}) {
    const uid=await owner(), format=parsed?.format
    if (!Object.hasOwn(LIMITS,format) || !Array.isArray(parsed.sections) || !parsed.sections.length || !Number.isInteger(file.size) || file.size<1 || file.size>LIMITS[format]) throw new Error('Cannot save an unrecognized or oversized book to cloud storage.')
    const id=await hashFile(file), existing=await row(uid,id)
    if(existing)return {book:visible(existing),duplicate:true}
    const filename=fileName(file.name,format), now=Date.now(), counts=parsed.sections.map(s=>s.blocks.length)
    if(counts.length>10000 || counts.reduce((sum,n)=>sum+n,0)>100000) throw new Error('Book has too many sections or passages.')
    const base={
      user_id:uid,id,title:clean(parsed.title,512)||clean(filename,512)||'Untitled',author:clean(parsed.author,512),
      format,file_name:filename,size:file.size,layout:format==='MD'?(parsed.layout??2):['EPUB','TXT'].includes(format)?(parsed.layout??3):null,
      added_at:timestamp(extras.addedAt,now),last_read:0,position:{section:0,block:0},progress:0,bookmarks:[],
      warning:clean(parsed.warning,2048),section_count:counts.length,block_counts:counts
    }
    Object.assign(base,edits(decode(base,uid),extras))
    await checkOwner(uid)
    // Never overwrite an immutable object. If a previous interrupted save left it
    // there, verify exact bytes; then safely insert shelf metadata. No cleanup on
    // uncertain insert outcome, because another device may have committed the row.
    const upload=await storage().upload(objectKey(uid,id),file,{upsert:false,contentType:TYPES[format],cacheControl:'0'})
    if(upload.error) {
      const status=Number(upload.error.statusCode??upload.error.status??0)
      const duplicate=status===409 || (status===400 && /already exists|duplicate/i.test(upload.error.message||''))
      if(!duplicate) errorResponse(upload.error,'Unable to upload the cloud original. Check your connection or storage limit and retry.')
      const racing=await row(uid,id)
      if(racing) return {book:visible(racing),duplicate:true}
      await verifiedBlob(uid,id,file.size,format)
    }
    await checkOwner(uid)
    const {data,error}=await table().insert(base).select('*').maybeSingle()
    if(error?.code==='23505') {
      const racing=await row(uid,id)
      if(racing) return {book:visible(racing),duplicate:true}
    }
    errorResponse(error,'The original may be in private cloud storage, but the shelf entry was not confirmed. Retry the same book to recover.')
    await checkOwner(uid)
    if(!data) throw new Error('The cloud shelf did not confirm the save. Retry the same book.')
    return {book:visible(decode(data,uid)),duplicate:false}
  }
  const pending=new Map()
  let lastGeneratedAt=0
  // Capture order at invocation, not when network/queue happens. Callers writing
  // offline outbox entries pass the original immutable action stamp on every retry.
  function actionStamp(action) {
    if(action!==undefined) {
      if(!Number.isSafeInteger(action?.actionAt)||action.actionAt<0||
        action.actionAt>Date.now()+300000||!UUID.test(action.actionId))
        throw new Error('Invalid action timestamp or identifier. Check the device clock.')
      return {actionAt:action.actionAt,actionId:action.actionId.toLowerCase()}
    }
    lastGeneratedAt=Math.max(Date.now(),lastGeneratedAt+1)
    return {actionAt:lastGeneratedAt,actionId:crypto.randomUUID()}
  }
  function rpcPatch(old,partial,stamp) {
    const patch=edits(old,partial)
    delete patch.bookmarks
    if(Object.hasOwn(partial,'lastRead')||Object.hasOwn(partial,'progress')||Object.hasOwn(partial,'position')){
      if(!Object.hasOwn(patch,'progress')||!Object.hasOwn(patch,'position'))
        throw new Error('Cloud reading actions require a complete position and progress.')
      patch.last_read=stamp.actionAt
    }
    if(Array.isArray(partial.bookmarks)&&!Array.isArray(partial.bookmarkChanges))
      throw new Error('Cloud bookmark changes need a targeted add or remove action.')
    if(Array.isArray(partial.bookmarkChanges)) {
      if(partial.bookmarkChanges.length>500) throw new Error('Too many bookmark changes in one action.')
      const seen=new Set()
      patch.bookmark_changes=partial.bookmarkChanges.map(item=>{
        const mark=location(item,old.blockCounts)
        if(!mark || mark.section!==item.section || mark.block!==item.block || typeof item.remove!=='boolean')
          throw new Error('Invalid bookmark position or action.')
        const k=mark.section+'/'+mark.block
        if(seen.has(k)) throw new Error('Multiple actions for one bookmark in the same update.')
        seen.add(k)
        return {...mark,label:item.remove?'':clean(item.label,512)||'Section '+(mark.section+1),remove:item.remove}
      })
    }
    return patch
  }
  async function updateBook(id,partial,action) {
    const stamp=actionStamp(action), payload=structuredClone(partial)
    const uid=await owner(), k=`${uid}/${validId(id)}`
    const prior=pending.get(k)||Promise.resolve()
    const current=prior.catch(()=>{}).then(async()=>{
      await checkOwner(uid)
      const old=await row(uid,id)
      if(!old) throw new Error('Book no longer in this library.')
      const patch=rpcPatch(old,payload,stamp)
      if(!Object.keys(patch).length) return visible(old)
      await checkOwner(uid)
      const {data,error}=await client.rpc('jehu_library_update_book',{
        p_user_id:uid,p_id:id,p_patch:patch,p_action_at:stamp.actionAt,p_action_id:stamp.actionId
      }).maybeSingle()
      errorResponse(error,'Unable to save cloud reading details. Check your connection, device clock and bookmark limits, then retry.')
      await checkOwner(uid)
      if(!data) throw new Error('Book no longer in this library.')
      return visible(decode(data,uid))
    })
    pending.set(k,current)
    try{return await current}finally{if(pending.get(k)===current)pending.delete(k)}
  }
  async function deleteBook(id) {
    await owner();validId(id)
    // Database metadata and object storage have no common transaction. Do not
    // expose deletion until a tombstone/cleanup protocol closes concurrent add races.
    throw new Error('Cloud deletion is not available yet. You may remove an offline copy separately.')
  }
  async function signIn(email,password) {
    requireClient()
    const {data,error}=await client.auth.signInWithPassword({email,password})
    errorResponse(error,'Cloud sign-in failed. Check your email and password.')
    if(!data?.session?.user || data.session.user.is_anonymous || !UUID.test(data.session.user.id)) throw new Error('Cloud sign-in did not return a valid account.')
    return data.session
  }
  async function signOut() {
    if(!client)return
    const {error}=await client.auth.signOut({scope:'local'})
    errorResponse(error,'Could not sign out. Check your connection and try again.')
  }
  function onAuthChange(callback) {
    if(!client)return ()=>{}
    const {data}=client.auth.onAuthStateChange((event,session)=>{
      const valid=session?.user && UUID.test(session.user.id) && !session.user.is_anonymous ? session : null
      // Avoid awaiting Supabase calls inside its auth callback lock.
      setTimeout(()=>callback(valid,event),0)
    })
    return ()=>data.subscription.unsubscribe()
  }
  return { configured,getSession,signIn,signOut,onAuthChange,listBooks,getMetadata,getBook,addBook,updateBook,deleteBook }
}
