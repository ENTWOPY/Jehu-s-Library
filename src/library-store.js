// 2027-01-01. Cloud-first facade; originals are only persisted locally after an explicit offline request.
import * as local from './storage.js'
import { parseBook } from './books.js'
import { createCloudStore } from './cloud-storage.js'
import { listPins,pinBook,getPin,unpinBook,listPinMetadata,queueAction,pendingActions,acknowledgeAction,applyAction,refreshPinMetadata } from './offline-pins.js'
const env=import.meta.env||{}
export const localMode=env.VITE_LIBRARY_MODE==='local'
const cloud=createCloudStore({url:localMode?undefined:env.VITE_SUPABASE_URL,key:localMode?undefined:env.VITE_SUPABASE_PUBLISHABLE_KEY,parseBook})
export const configured=cloud.configured
let session=null,owner=null,pins=new Set(),cloudIds=new Set(),legacyIds=new Set(),recent=null,cloudUnavailable=false,pendingSync=false
const OWNER_KEY='jehu-cloud-last-owner-v1'
const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false
// Browsers may report online while the API is unreachable. Don't make a
// previously authenticated offline copy wait through network retry backoff.
async function deadline(promise,ms=4500){
  let timer
  try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Cloud connection timed out.'),{code:'CLOUD_TIMEOUT'})),ms)})])}
  finally{clearTimeout(timer)}
}
let lastAction=0
const flushing=new Map()
function stamp(){
  const actionAt=Math.max(Date.now(),lastAction+1);lastAction=actionAt
  return {actionAt,actionId:crypto.randomUUID()}
}
async function overlay(meta,key){
  if(!meta||!key)return meta
  const rows=await pendingActions(key)
  return rows.filter(a=>a.id===meta.id).reduce(applyAction,meta)
}
export async function flushPending(){
  const key=owner
  if(!key||!session||offline())return false
  if(flushing.has(key))return flushing.get(key)
  const transfer=(async()=>{
    try{
      while(owner===key&&session&&!offline()){
        const pending=await pendingActions(key)
        if(!pending.length){pendingSync=false;return true}
        for(const action of pending){
          if(owner!==key||!session||offline())return false
          const winner=await cloud.updateBook(action.id,action.partial,{actionAt:action.actionAt,actionId:action.actionId})
          if(owner!==key)return false
          await acknowledgeAction(action,winner)
        }
      }
      return false
    }catch{if(owner===key)pendingSync=true;return false}
  })()
  flushing.set(key,transfer)
  try{return await transfer}finally{if(flushing.get(key)===transfer)flushing.delete(key)}
}
function setOwner(value){
  if(owner!==value){owner=value;recent=null;pins=new Set();cloudIds=new Set();pendingSync=false}
}
export async function initLibrary(){
  if(localMode||!configured)return
  try {
    session=await deadline(cloud.getSession())
    if(session?.user?.id){
      setOwner(session.user.id);localStorage.setItem(OWNER_KEY,owner)
    }else if(offline())setOwner(localStorage.getItem(OWNER_KEY))
    else {setOwner(null);localStorage.removeItem(OWNER_KEY)}
  }catch(e){
    if(offline()||e.code==='CLOUD_TIMEOUT'){session=null;setOwner(localStorage.getItem(OWNER_KEY));cloudUnavailable=true}else throw e
  }
}
if(configured&&!localMode)cloud.onAuthChange((next,event)=>{
  const before=owner
  if(next?.user?.id){session=next;setOwner(next.user.id);localStorage.setItem(OWNER_KEY,owner)}
  else if(event==='SIGNED_OUT'){session=null;setOwner(null);localStorage.removeItem(OWNER_KEY)}
  if(before!==owner&&event!=='INITIAL_SESSION')window.dispatchEvent(new Event('jehu-account-changed'))
})
export function libraryState(){return{localMode,configured,session,owner,offline:offline(),cloudUnavailable,pendingSync}}
export async function signIn(email,password){
  if(!configured)throw Error('This build needs a Supabase project URL and publishable key.')
  await cloud.signIn(email,password);await initLibrary()
}
export async function signOut(){
  // Revoke the browser session first, then hide any private offline copies on this device.
  session=null;setOwner(null);localStorage.removeItem(OWNER_KEY)
  await cloud.signOut()
}
export function requireCloud(){
  if(localMode)return
  if(!configured)throw Error('Cloud library not configured. Set the Supabase URL and publishable key before adding books.')
  if(!session||offline())throw Error('Sign in and connect to the internet to add books to your cloud library.')
}
export async function listBooks(){
  const legacy=(await local.listBooks()).map(x=>({...x,location:'legacy'}))
  legacyIds=new Set(legacy.map(x=>x.id))
  if(localMode)return legacy
  cloudUnavailable=false
  if(!owner)return legacy
  const key=owner
  pins=new Set(await listPins(key))
  let rows=[]
  if(session&&!offline()){
    try{await deadline(flushPending());rows=await deadline(cloud.listBooks());rows=await Promise.all(rows.map(row=>pins.has(row.id)?refreshPinMetadata(key,row.id,row):overlay(row,key)))}
    catch{cloudUnavailable=true;rows=await listPinMetadata(key)}
  }else{cloudUnavailable=true;rows=await listPinMetadata(key)}
  if(owner!==key)return listBooks()
  cloudIds=new Set(rows.map(r=>r.id))
  return [...rows.map(r=>({...r,location:'cloud',pinned:pins.has(r.id),legacyCopy:legacyIds.has(r.id)})),
    ...legacy.filter(l=>!cloudIds.has(l.id))].sort((a,b)=>(b.lastRead||b.addedAt)-(a.lastRead||a.addedAt))
}
export async function getMetadata(id){
  if(localMode)return (await local.listBooks()).find(b=>b.id===id)||null
  const key=owner
  const same=()=>{if(owner!==key)throw Error('Account changed. Reopen your library.')}
  if(session&&!offline()){
    await flushPending();same()
    const row=await overlay(await cloud.getMetadata(id),key);same()
    if(row){cloudIds.add(id);return {...row,location:'cloud',pinned:pins.has(id)}}
  }
  if(key&&pins.has(id)){const pin=await getPin(key,id);same();if(pin)return {...pin,location:'cloud',pinned:true}}
  const row=(await local.listBooks()).find(b=>b.id===id)||null;same();return row
}
export async function getBook(id){
  if(localMode)return local.getBook(id)
  const key=owner
  const same=()=>{if(owner!==key)throw Error('Account changed. Reopen your library.')}
  if(owner&&cloudIds.has(id)){
    if(session&&!offline()&&!cloudUnavailable)await deadline(flushPending()).catch(()=>{})
    same()
    if(recent?.id===id){const b=await overlay(recent,key);same();return b}
    let b=null
    if(pins.has(id))b=await getPin(key,id)
    same()
    if(b){
      if(session&&!offline()&&!cloudUnavailable){
        try {const meta=await deadline(cloud.getMetadata(id));if(meta)b={...b,...await refreshPinMetadata(key,id,meta)}}catch{}
      }
      same();return {...b,pinned:true}
    }
    if(!session||offline())throw Error('This book is in your cloud library. Connect to the internet, or pin it for offline reading first.')
    const result=await overlay(await cloud.getBook(id),key);same();return result
  }
  if(legacyIds.has(id))return local.getBook(id)
  if(session&&!offline()){await flushPending();same();const result=await overlay(await cloud.getBook(id),key);same();return result}
  return null
}
export async function addBook(file,parsed,extras={}){
  if(localMode)return local.addBook(file,parsed,extras)
  requireCloud()
  const selectedOwner=owner
  const result=await cloud.addBook(file,parsed,extras)
  if(owner!==selectedOwner)throw Error('Account changed. Reopen your library.')
  cloudIds.add(result.book.id)
  // Reuse the verified material just uploaded, without a second cloud transfer.
  if(!result.duplicate)recent={...result.book,blob:file,sections:parsed.sections}
  return result
}
export function clearRecent(){recent=null}
export async function updateBook(id,partial){
  if(localMode||!cloudIds.has(id))return local.updateBook(id,partial)
  if(!owner)throw Error('Sign in to save cloud reading state.')
  const key=owner, action={owner:key,id,...stamp(),partial:{}}
  if(partial.position){action.partial.position=partial.position;action.partial.progress=partial.progress;action.partial.lastRead=action.actionAt}
  if(typeof partial.title==='string')action.partial.title=partial.title
  if(typeof partial.author==='string')action.partial.author=partial.author
  if(Array.isArray(partial.bookmarkChanges))action.partial.bookmarkChanges=partial.bookmarkChanges
  await queueAction(action)
  if(owner!==key)return
  pendingSync=true
  if(session&&!offline()){
    await flushPending()
    // Covers a new snapshot committed while an older flush was finishing.
    await flushPending()
  }
  return {syncPending:pendingSync}
}
export async function deleteBook(id){
  if(localMode||!cloudIds.has(id))return local.deleteBook(id)
  requireCloud()
  await cloud.deleteBook(id)
  if(pins.has(id)){await unpinBook(owner,id);pins.delete(id)}
  cloudIds.delete(id);clearRecent()
}
export async function saveOffline(id){
  requireCloud()
  if(!cloudIds.has(id))throw Error('This is already a local book.')
  const key=owner,b=await getBook(id)
  if(!b||owner!==key)throw Error('Unable to save offline copy.')
  await pinBook(key,b);pins.add(id)
}
export async function removeOffline(id){
  if(!owner)throw Error('Sign in first.')
  await unpinBook(owner,id);pins.delete(id);clearRecent()
}
export async function removeLegacyCopy(id){
  requireCloud()
  const meta=await cloud.getMetadata(id)
  if(!meta)throw Error('No confirmed cloud copy. Local original retained.')
  // Verify the actual cloud original before deleting the legacy local bytes.
  const verified=await cloud.getBook(id)
  if(!verified)throw Error('Cloud original could not be verified. Local original retained.')
  await local.deleteBook(id);legacyIds.delete(id)
}
export async function migrateLocal(id){
  requireCloud()
  const b=await local.getBook(id)
  if(!b)throw Error('Local book not found.')
  const file=new File([b.blob],b.fileName,{type:b.blob.type})
  const parsed={title:b.title,author:b.author,format:b.format,sections:b.sections,layout:b.layout??(['MD','EPUB','TXT'].includes(b.format)?1:undefined),warning:b.warning}
  const result=await addBook(file,parsed,b)
  // Keep the legacy original intact until user explicitly exports/removes it.
  clearRecent()
  return result
}
export const hashFile=local.hashFile
