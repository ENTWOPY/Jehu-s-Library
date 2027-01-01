// Created 2027-01-01. Fail before storage when an unapproved transfer is requested.
import test from 'node:test'
import assert from 'node:assert/strict'
import { directEdition, directMatches, downloadApprovedPdf } from '../src/direct-download.js'
test('direct import only exposes reviewed immutable editions',async()=>{
 assert.equal(directMatches('Think Java').length,1)
 assert.equal(directMatches('engineering math').length,1)
 assert.equal(directMatches('Suzuki Raider J110').length,0)
 assert.equal(directEdition('https://evil.invalid/x.pdf'),undefined)
 await assert.rejects(downloadApprovedPdf('https://evil.invalid/x.pdf',new AbortController().signal),/not approved/)
 const aborted=new AbortController();aborted.abort()
 await assert.rejects(downloadApprovedPdf('think-java-2',aborted.signal),{name:'AbortError'})
})

test('invalid, truncated, oversized and modified responses cannot become importable files',async()=>{
 const originalFetch=globalThis.fetch
 const oldLocation=globalThis.location
 globalThis.location={origin:'https://reader.invalid'}
 const edition=directEdition('think-java-2')
 const make=(body,type='application/pdf',length)=>()=>{
   const h={'content-type':type}
   if(length!==undefined)h['content-length']=String(length)
   const response=new Response(body,{headers:h})
   Object.defineProperty(response,'url',{value:'https://reader.invalid/approved-pdfs/'+edition.digest+'.pdf'})
   return Promise.resolve(response)
 }
 try{
   globalThis.fetch=make('bad','text/html')
   await assert.rejects(downloadApprovedPdf(edition.id,new AbortController().signal),/did not return a PDF/)
   globalThis.fetch=make('%PDF-','application/pdf',edition.bytes+1)
   await assert.rejects(downloadApprovedPdf(edition.id,new AbortController().signal),/size changed/)
   globalThis.fetch=make('%PDF-')
   await assert.rejects(downloadApprovedPdf(edition.id,new AbortController().signal),/incomplete/)
   const oversized=new Uint8Array(edition.bytes+1)
   globalThis.fetch=make(oversized)
   await assert.rejects(downloadApprovedPdf(edition.id,new AbortController().signal),/exceeds/)
   const tampered=new Uint8Array(edition.bytes);tampered.set(new TextEncoder().encode('%PDF-'))
   globalThis.fetch=make(tampered)
   await assert.rejects(downloadApprovedPdf(edition.id,new AbortController().signal),/no longer matches/)
 }finally{globalThis.fetch=originalFetch;if(oldLocation===undefined)delete globalThis.location;else globalThis.location=oldLocation}
})
