// Created 2027-01-01. Individually reviewed immutable official PDF editions, no generic URL fetching.
import { terms } from './catalog.js'
const license='https://creativecommons.org/licenses/by-nc-sa/4.0/'
export const approvedEditions=Object.freeze([
  { id:'think-java-2', title:'Think Java: How to Think Like a Computer Scientist (2nd edition)',
    author:'Allen B. Downey and Chris Mayfield', fileName:'Think Java 2e.pdf',
    source:'https://github.com/ChrisMayfield/ThinkJava2/tree/012feca6a67950adacade05ce54ead64b362cf1b',
    url:'https://raw.githubusercontent.com/ChrisMayfield/ThinkJava2/012feca6a67950adacade05ce54ead64b362cf1b/thinkjava2.pdf',
    bytes:1957655,pages:372,digest:'b1fec11a9d39765bb23a73d94452e7c8caf50a165034543eb1efceba1fd8a68e',license,
    keywords:'programming computer science software engineering Java' },
  { id:'engineering-math', title:'Engineering Math',
    author:'Nils Tilton',fileName:'Engineering Math.pdf',
    source:'https://github.com/nilstilton/EngineeringMathBook/tree/d95d4535968c33d516181dee441e3fcd9ae71410',
    url:'https://raw.githubusercontent.com/nilstilton/EngineeringMathBook/d95d4535968c33d516181dee441e3fcd9ae71410/book/engineering-math-book.pdf',
    bytes:4812506,pages:359,digest:'bcd6f024de1a3cb624ead82a5f231f2e7b2e539fc1bc61ec5cbabb01c0c70695',license,
    keywords:'mathematical methods mechanical engineering mathematics numerical methods materials science MATLAB' }
].map(x=>Object.freeze(x)))
export const directEdition=id=>approvedEditions.find(x=>x.id===id)
export function directMatches(query){
  const words=terms(query).filter(w=>w.length>=2)
  return words.length?approvedEditions.filter(x=>words.every(w=>terms([x.title,x.author,x.keywords].join(' ')).some(t=>t.startsWith(w)))):[]
}
export const approvedPdfPath=edition=>'/approved-pdfs/'+edition.digest+'.pdf'
export async function availableDirectEditions(signal){
  const result=await fetch('/approved-pdfs/manifest.json',{mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',signal})
  if(!result.ok)throw Error('Direct-download catalog unavailable')
  const manifest=await result.json()
  if(manifest.version!==1||!Array.isArray(manifest.ids))throw Error('Direct-download catalog unavailable')
  return new Set(manifest.ids.filter(id=>directEdition(id)))
}
const PDF_LIMIT=50*1024*1024
export async function downloadApprovedPdf(id,signal,onProgress=()=>{}){
  const edition=directEdition(id)
  if(!edition)throw Error('This edition is not approved for direct download.')
  if(edition.bytes>PDF_LIMIT||edition.pages>1500)throw Error('This edition exceeds reader limits.')
  signal.throwIfAborted()
  const target=new URL(approvedPdfPath(edition),location.origin).href
  const response=await fetch(target,{mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal})
  if(!response.ok||!response.body)throw Error('The official download is unavailable. Try its source page instead.')
  if(response.url!==target)throw Error('Unexpected download destination.')
  const mime=(response.headers.get('content-type')||'').split(';')[0].trim()
  if(!['application/pdf','application/octet-stream'].includes(mime))throw Error('The source did not return a PDF.')
  const length=response.headers.get('content-length')
  if(length!==null && Number(length)!==edition.bytes)throw Error('The source file size changed; direct import stopped.')
  const reader=response.body.getReader()
  const output=new Uint8Array(edition.bytes)
  let total=0
  try{
    for(;;){
      signal.throwIfAborted()
      const {value,done}=await reader.read()
      if(done)break
      if(total+value.byteLength>edition.bytes||total+value.byteLength>PDF_LIMIT)throw Error('The source file exceeds the approved size.')
      output.set(value,total);total+=value.byteLength
      onProgress(total/edition.bytes)
    }
  }finally{await reader.cancel().catch(()=>{})}
  if(total!==edition.bytes||new TextDecoder().decode(output.subarray(0,5))!=='%PDF-')throw Error('The source file is incomplete or is not a PDF.')
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',output)),b=>b.toString(16).padStart(2,'0')).join('')
  if(actual!==edition.digest)throw Error('The source file no longer matches the reviewed edition.')
  signal.throwIfAborted()
  return new File([output],edition.fileName,{type:'application/pdf'})
}
