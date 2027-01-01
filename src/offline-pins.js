// 2027-01-01. Explicit offline byte copies + owner-scoped reading metadata outbox.
// v2 separates pin metadata from book bytes so scrolling never rewrites a book.
const DB='jehu-offline-pins-v1'
let opening
const pinRange=owner=>IDBKeyRange.bound([owner,''],[owner,'\uffff'])
const actionRange=owner=>IDBKeyRange.bound([owner,0,''],[owner,Number.MAX_SAFE_INTEGER,'\uffff'])
function database(){
  return opening??=new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,3)
    request.onupgradeneeded=()=>{
      const db=request.result
      if(!db.objectStoreNames.contains('pins'))db.createObjectStore('pins',{keyPath:['owner','id']})
      if(!db.objectStoreNames.contains('pin-meta')){
        const meta=db.createObjectStore('pin-meta',{keyPath:['owner','id']})
        const cursor=request.transaction.objectStore('pins').openCursor()
        cursor.onsuccess=()=>{const c=cursor.result;if(c){const v=c.value;meta.put({owner:v.owner,id:v.id,meta:v.meta});c.continue()}}
      }
      const out=db.objectStoreNames.contains('outbox')?request.transaction.objectStore('outbox'):db.createObjectStore('outbox',{keyPath:['owner','actionAt','actionId']})
      if(!out.indexNames.contains('by-book'))out.createIndex('by-book',['owner','id'])
    }
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opening=undefined};resolve(db)}
    request.onerror=()=>reject(request.error)
  }).catch(e=>{opening=undefined;throw e})
}
async function transact(stores,mode,operation){
  const db=await database()
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction(stores,mode)
    let result, failure
    transaction.oncomplete=()=>resolve(result)
    transaction.onabort=()=>reject(failure||transaction.error||new Error('Offline data could not be saved.'))
    const guard=fn=>{try{fn()}catch(e){failure=e;transaction.abort()}}
    const store=name=>transaction.objectStore(name)
    const read=(request,fn)=>request.onsuccess=()=>guard(()=>fn(request.result))
    guard(()=>operation(store,read,value=>result=value))
  })
}
const safeOwner=owner=>typeof owner==='string'&&/^[a-f0-9-]{36}$/i.test(owner)
const assertOwner=owner=>{if(!safeOwner(owner))throw Error('Sign in to access your offline copies.')}
const metadata=({blob,sections,...rest})=>rest
const actionKey=a=>[a.owner,a.actionAt,a.actionId]
const newer=(stamp,at=0,id='')=>stamp.actionAt>at||stamp.actionAt===at&&stamp.actionId>id
export function applyAction(meta,action){
  if(!meta)return meta
  const p=action.partial,result={...meta}
  if(p.position&&newer(action,meta.readingActionAt??meta.lastRead??0,meta.readingActionId||'')){
    result.position=p.position;result.progress=p.progress;result.lastRead=action.actionAt
    result.readingActionAt=action.actionAt;result.readingActionId=action.actionId
  }
  for(const field of ['title','author']){
    const at=field+'ActionAt',id=field+'ActionId'
    if(typeof p[field]==='string'&&newer(action,meta[at]||0,meta[id]||'')){
      result[field]=p[field];result[at]=action.actionAt;result[id]=action.actionId
    }
  }
  if(Array.isArray(p.bookmarkChanges)){
    let marks=[...(result.bookmarks||[])]
    const states={...(result.bookmarkState||{})}
    for(const change of p.bookmarkChanges){
      const key=change.section+'/'+change.block,existing=states[key]
      if(!newer(action,existing?.at||0,existing?.id||''))continue
      marks=marks.filter(m=>m.section!==change.section||m.block!==change.block)
      if(!change.remove)marks.unshift({section:change.section,block:change.block,label:change.label})
      states[key]={at:action.actionAt,id:action.actionId,label:change.label,remove:change.remove}
    }
    result.bookmarks=marks;result.bookmarkState=states
  }
  return result
}
export async function listPins(owner){
  assertOwner(owner)
  const keys=await transact(['pin-meta'],'readonly',(s,read,done)=>read(s('pin-meta').getAllKeys(pinRange(owner)),done))
  return keys.map(([,id])=>id)
}
export async function pinBook(owner,book){
  assertOwner(owner)
  const bytes=await book.blob.arrayBuffer()
  try{
    await transact(['pins','pin-meta'],'readwrite',s=>{
      s('pins').put({owner,id:book.id,bytes,sections:book.sections,mime:book.blob.type})
      s('pin-meta').put({owner,id:book.id,meta:metadata(book)})
    })
  }catch(e){if(e.name==='QuotaExceededError')throw Error('Phone storage is full. Remove an offline copy and try again.');throw e}
}
export async function getPin(owner,id){
  assertOwner(owner)
  return transact(['pins','pin-meta'],'readonly',(s,read,done)=>{
    read(s('pin-meta').get([owner,id]),row=>{
      if(!row)return done(null)
      read(s('pins').get([owner,id]),bytes=>done(bytes?{...row.meta,blob:new Blob([bytes.bytes],{type:bytes.mime}),sections:bytes.sections}:null))
    })
  })
}
export async function unpinBook(owner,id){
  assertOwner(owner)
  await transact(['pins','pin-meta'],'readwrite',s=>{s('pins').delete([owner,id]);s('pin-meta').delete([owner,id])})
}
export async function listPinMetadata(owner){
  assertOwner(owner)
  return transact(['pin-meta'],'readonly',(s,read,done)=>read(s('pin-meta').getAll(pinRange(owner)),rows=>done(rows.map(r=>r.meta))))
}
export async function queueAction(action){
  assertOwner(action.owner)
  // Reading metadata only, never blob/sections. Atomic with any explicit pin's local position.
  await transact(['outbox','pin-meta'],'readwrite',(s,read)=>{
    const out=s('outbox')
    // A newer position replaces older position-only events for the same book.
    // Retain independent bookmark/title/author edits with their original clocks.
    if(action.partial.position)read(out.index('by-book').getAll([action.owner,action.id]),rows=>{
      for(const old of rows){
        if(old.partial.position&&!old.partial.bookmarkChanges&&old.partial.title===undefined&&old.partial.author===undefined&&(old.actionAt<action.actionAt||old.actionAt===action.actionAt&&old.actionId<action.actionId))out.delete(actionKey(old))
      }
      out.put(action)
    });else out.put(action)
    read(s('pin-meta').get([action.owner,action.id]),row=>{
      if(row){row.meta=applyAction(row.meta,action);s('pin-meta').put(row)}
    })
  })
}
export async function pendingActions(owner){
  assertOwner(owner)
  return transact(['outbox'],'readonly',(s,read,done)=>read(s('outbox').getAll(actionRange(owner)),done))
}
export async function acknowledgeAction(action,winner){
  // Preserve newer local pending edits while adopting actual server winner. No byte copies touched.
  await transact(['outbox','pin-meta'],'readwrite',(s,read)=>{
    s('outbox').delete(actionKey(action))
    read(s('pin-meta').get([action.owner,action.id]),row=>{
      if(!row||!winner)return
      read(s('outbox').getAll(actionRange(action.owner)),remaining=>{
        row.meta=remaining.filter(a=>a.id===action.id).reduce(applyAction,winner)
        s('pin-meta').put(row)
      })
    })
  })
}
// Pull newly observed remote metadata into an existing pin (no original bytes touched).
export async function refreshPinMetadata(owner,id,winner){
  assertOwner(owner)
  return transact(['outbox','pin-meta'],'readwrite',(s,read,done)=>{
    read(s('pin-meta').get([owner,id]),row=>{
      if(!row)return done(winner)
      read(s('outbox').index('by-book').getAll([owner,id]),remaining=>{
        const ordered=remaining.sort((a,b)=>a.actionAt-b.actionAt||a.actionId.localeCompare(b.actionId))
        row.meta=ordered.reduce(applyAction,winner)
        s('pin-meta').put(row);done(row.meta)
      })
    })
  })
}
