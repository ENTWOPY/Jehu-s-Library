// 2027-01-01. Cloud-first facade; originals are only persisted locally after an explicit offline request.
import * as local from './storage.js'
import { parseBook } from './books.js'
import { createCloudStore } from './cloud-storage.js'
import { listPins,pinBook,getPin,unpinBook,updatePin,listPinMetadata } from './offline-pins.js'
const env=import.meta.env||{}
export const localMode=env.VITE_LIBRARY_MODE==='local'
const cloud=createCloudStore({url:localMode?undefined:env.VITE_SUPABASE_URL,key:localMode?undefined:env.VITE_SUPABASE_PUBLISHABLE_KEY,parseBook})
export const configured=cloud.configured
let session=null,owner=null,pins=new Set(),cloudIds=new Set(),legacyIds=new Set(),recent=null,cloudUnavailable=false
const OWNER_KEY='jehu-cloud-last-owner-v1'
const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false
function setOwner(value){
  if(owner!==value){owner=value;recent=null;pins=new Set();cloudIds=new Set()}
}
export async function initLibrary(){
  if(localMode||!configured)return
  try {
    session=await cloud.getSession()
    if(session?.user?.id){
      setOwner(session.user.id);localStorage.setItem(OWNER_KEY,owner)
    }else if(offline())setOwner(localStorage.getItem(OWNER_KEY))
    else {setOwner(null);localStorage.removeItem(OWNER_KEY)}
  }catch(e){
    if(offline())setOwner(localStorage.getItem(OWNER_KEY));else throw e
  }
}
if(configured&&!localMode)cloud.onAuthChange((next,event)=>{
  const before=owner
  if(next?.user?.id){session=next;setOwner(next.user.id);localStorage.setItem(OWNER_KEY,owner)}
  else if(event==='SIGNED_OUT'){session=null;setOwner(null);localStorage.removeItem(OWNER_KEY)}
  if(before!==owner&&event!=='INITIAL_SESSION')window.dispatchEvent(new Event('jehu-account-changed'))
})
export function libraryState(){return{localMode,configured,session,owner,offline:offline(),cloudUnavailable}}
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
  pins=new Set(await listPins(owner))
  let rows=[]
  if(session&&!offline()){
    try{rows=await cloud.listBooks()}
    catch{cloudUnavailable=true;rows=await listPinMetadata(owner)}
  }else{cloudUnavailable=true;rows=await listPinMetadata(owner)}
  cloudIds=new Set(rows.map(r=>r.id))
  return [...rows.map(r=>({...r,location:'cloud',pinned:pins.has(r.id),legacyCopy:legacyIds.has(r.id)})),
    ...legacy.filter(l=>!cloudIds.has(l.id))].sort((a,b)=>(b.lastRead||b.addedAt)-(a.lastRead||a.addedAt))
}
export async function getMetadata(id){
  if(localMode)return (await local.listBooks()).find(b=>b.id===id)||null
  if(session&&!offline()){
    const row=await cloud.getMetadata(id)
    if(row){cloudIds.add(id);return {...row,location:'cloud',pinned:pins.has(id)}}
  }
  if(owner&&pins.has(id)){const pin=await getPin(owner,id);if(pin)return {...pin,location:'cloud',pinned:true}}
  return (await local.listBooks()).find(b=>b.id===id)||null
}
export async function getBook(id){
  if(localMode)return local.getBook(id)
  if(owner&&cloudIds.has(id)){
    if(recent?.id===id)return recent
    let b=null
    if(pins.has(id))b=await getPin(owner,id)
    if(b){
      if(session&&!offline()){
        try {const meta=await cloud.getMetadata(id);if(meta)b={...b,...meta}}catch{}
      }
      return b
    }
    if(!session||offline())throw Error('This book is in your cloud library. Connect to the internet, or pin it for offline reading first.')
    return cloud.getBook(id)
  }
  if(legacyIds.has(id))return local.getBook(id)
  if(session&&!offline())return cloud.getBook(id)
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
  if(owner&&pins.has(id))await updatePin(owner,id,partial)
  if(!session||offline()){
    if(pins.has(id))return
    throw Error('Connect to save your cloud reading position.')
  }
  return cloud.updateBook(id,partial)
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
  const parsed={title:b.title,author:b.author,format:b.format,sections:b.sections,layout:b.layout,warning:b.warning}
  const result=await addBook(file,parsed,b)
  // Keep the legacy original intact until user explicitly exports/removes it.
  clearRecent()
  return result
}
export const hashFile=local.hashFile
