// 2027-01-01: Explicit user-requested copies only. Account-scoped, separate from legacy local library.
const DB='jehu-offline-pins-v1'
let opening
function database(){
  return opening??=new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1)
    request.onupgradeneeded=()=>request.result.createObjectStore('pins',{keyPath:['owner','id']})
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  }).catch(e=>{opening=undefined;throw e})
}
async function tx(mode,operation){
  const db=await database()
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('pins',mode)
    let result
    transaction.oncomplete=()=>resolve(result)
    transaction.onabort=()=>reject(transaction.error||new Error('Offline copy could not be saved.'))
    try {const req=operation(transaction.objectStore('pins'));if(req)req.onsuccess=()=>{result=req.result}}
    catch(e){transaction.abort();reject(e)}
  })
}
const safeOwner=owner=>typeof owner==='string'&&/^[a-f0-9-]{36}$/i.test(owner)
const assertOwner=owner=>{if(!safeOwner(owner))throw Error('Sign in to access your offline copies.')}
const metadata=({blob,sections,...rest})=>rest
export async function listPins(owner){
  assertOwner(owner)
  // Keys-only first; listing must not clone all book bytes into memory.
  const range=IDBKeyRange.bound([owner,''],[owner,'\uffff'])
  const keys=await tx('readonly',store=>store.getAllKeys(range))
  return keys.map(([,id])=>id)
}
export async function pinBook(owner,book){
  assertOwner(owner)
  const bytes=await book.blob.arrayBuffer()
  await tx('readwrite',store=>store.put({owner,id:book.id,meta:metadata(book),bytes,sections:book.sections,mime:book.blob.type}))
}
export async function getPin(owner,id){
  assertOwner(owner)
  const row=await tx('readonly',store=>store.get([owner,id]))
  return row?{...row.meta,blob:new Blob([row.bytes],{type:row.mime}),sections:row.sections}:null
}
export async function unpinBook(owner,id){
  assertOwner(owner)
  await tx('readwrite',store=>store.delete([owner,id]))
}
export async function updatePin(owner,id,partial){
  assertOwner(owner)
  // Offline progress is local to the pinned copy, not silently overwriting a newer cloud position.
  const db=await database()
  await new Promise((resolve,reject)=>{
    const transaction=db.transaction('pins','readwrite'),store=transaction.objectStore('pins'),req=store.get([owner,id])
    transaction.oncomplete=resolve
    transaction.onabort=()=>reject(transaction.error||Error('Offline progress could not be saved.'))
    req.onsuccess=()=>{const row=req.result;if(row){row.meta={...row.meta,...partial};store.put(row)}}
  })
}
export async function listPinMetadata(owner){
  assertOwner(owner)
  // Cursor reads one record at a time; only metadata is retained.
  const db=await database(),range=IDBKeyRange.bound([owner,''],[owner,'\uffff'])
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('pins','readonly'),rows=[],request=transaction.objectStore('pins').openCursor(range)
    request.onsuccess=()=>{const c=request.result;if(c){rows.push(c.value.meta);c.continue()}}
    transaction.oncomplete=()=>resolve(rows)
    transaction.onabort=()=>reject(transaction.error)
  })
}
