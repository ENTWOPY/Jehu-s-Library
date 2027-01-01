// Created 2027-01-01. Individually reviewed, digest-pinned official editions, no generic URL fetching.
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
    keywords:'mathematical methods mechanical engineering mathematics numerical methods materials science MATLAB' },
  { id:'plos-0330217', title:'Frankenstein, thematic analysis and generative artificial intelligence: Quality appraisal methods and considerations for qualitative research',
    author:'Tanisha Jowsey et al.',fileName:'PLOS ONE e0330217.pdf',
    source:'https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0330217',
    url:'https://journals.plos.org/plosone/article/file?id=10.1371/journal.pone.0330217&type=printable',
    bytes:405918,pages:13,digest:'c9534d54e5d16ae5ebe82304e33e7cee405e64d30d687344b2de12ee79885944',
    license:'https://creativecommons.org/licenses/by/4.0/',licenseLabel:'CC BY 4.0',keywords:'10.1371/journal.pone.0330217 PMC12412986 qualitative research' },
  { id:'pg84-epub',title:'Frankenstein; or, The modern Prometheus',author:'Mary Wollstonecraft Shelley',fileName:'Frankenstein - Gutenberg 84.epub',
    source:'https://www.gutenberg.org/ebooks/84',url:'https://gutenberg.pglaf.org/cache/epub/84/pg84-images-3.epub',
    format:'EPUB',bytes:440216,digest:'b6e688812023020349c0ea0810d1932709c56ce8d34a53cc966922da445ddcd1',license:'https://www.gutenberg.org/policy/license.html',
    licenseLabel:'Public domain (US); check local applicability · Gutenberg license',keywords:'Frankenstein Mary Shelley Gutenberg 84' },
  { id:'pg84-txt',title:'Frankenstein; or, The modern Prometheus',author:'Mary Wollstonecraft Shelley',fileName:'Frankenstein - Gutenberg 84.txt',
    source:'https://www.gutenberg.org/ebooks/84',url:'https://gutenberg.pglaf.org/cache/epub/84/pg84.txt',
    format:'TXT',bytes:448885,digest:'2b97b7f8aad508649481d8dd4f6b54f9b965ddb3ba634e9151c815f537b49e42',license:'https://www.gutenberg.org/policy/license.html',
    licenseLabel:'Public domain (US); check local applicability · Gutenberg license',keywords:'Frankenstein Mary Shelley Gutenberg 84' }
].map(x=>Object.freeze({format:'PDF',licenseLabel:'CC BY-NC-SA 4.0',...x})))
// The unmodified official Gutenberg originals retain the full embedded license.
// This notice is required for free redistribution of Gutenberg editions (license §1.E.1).
export const gutenbergNotice = 'This eBook is for the use of anyone anywhere in the United States and most other parts of the world at no cost and with almost no restrictions whatsoever. You may copy it, give it away or re-use it under the terms of the Project Gutenberg License included with this eBook or online at www.gutenberg.org. If you are not located in the United States, you’ll have to check the laws of the country where you are located before using this ebook.'
export const approvedForDigest=digest=>approvedEditions.find(x=>x.digest===digest)
export const directEdition=id=>approvedEditions.find(x=>x.id===id)
export function directMatches(query){
  const words=terms(query).filter(w=>w.length>=2)
  return words.length?approvedEditions.filter(x=>words.every(w=>terms([x.title,x.author,x.keywords].join(' ')).some(t=>t.startsWith(w)))):[]
}
// Legacy directory name retained so existing PDF URLs stay unchanged.
export const approvedFilePath=edition=>'/approved-pdfs/'+edition.digest+'.'+edition.format.toLowerCase()
export const approvedPdfPath=approvedFilePath
export async function availableDirectEditions(signal){
  const result=await fetch('/approved-pdfs/manifest.json',{mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',signal})
  if(!result.ok)throw Error('Direct-download catalog unavailable')
  const manifest=await result.json()
  if(manifest.version!==1||!Array.isArray(manifest.ids))throw Error('Direct-download catalog unavailable')
  return new Set(manifest.ids.filter(id=>directEdition(id)))
}
export const formatLimits={PDF:50*1024*1024,EPUB:20*1024*1024,TXT:5*1024*1024}
export const formatMime={PDF:'application/pdf',EPUB:'application/epub+zip',TXT:'text/plain'}
export function validHeader(bytes,format){
  if(format==='PDF')return new TextDecoder().decode(bytes.subarray(0,5))==='%PDF-'
  if(format==='EPUB')return bytes[0]===80&&bytes[1]===75&&bytes[2]===3&&bytes[3]===4
  if(format==='TXT')return !bytes.subarray(0,1024).includes(0)
  return false
}
export async function downloadApprovedFile(id,signal,onProgress=()=>{}){
  const edition=directEdition(id)
  if(!edition)throw Error('This edition is not approved for direct download.')
  const limit=formatLimits[edition.format]
  if(!limit||edition.bytes>limit||edition.pages>1500)throw Error('This edition exceeds reader limits.')
  signal.throwIfAborted()
  const target=new URL(approvedFilePath(edition),location.origin).href
  const response=await fetch(target,{mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal})
  if(!response.ok||!response.body)throw Error('The official download is unavailable. Try its source page instead.')
  if(response.url!==target)throw Error('Unexpected download destination.')
  const mime=(response.headers.get('content-type')||'').split(';')[0].trim()
  if(![formatMime[edition.format],'application/octet-stream'].includes(mime))throw Error('The source did not return a '+edition.format+'.')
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
      if(total+value.byteLength>edition.bytes||total+value.byteLength>limit)throw Error('The source file exceeds the approved size.')
      output.set(value,total);total+=value.byteLength
      onProgress(total/edition.bytes)
    }
  }finally{await reader.cancel().catch(()=>{})}
  if(total!==edition.bytes||!validHeader(output,edition.format))throw Error('The source file is incomplete or is not a '+edition.format+'.')
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',output)),b=>b.toString(16).padStart(2,'0')).join('')
  if(actual!==edition.digest)throw Error('The source file no longer matches the reviewed edition.')
  signal.throwIfAborted()
  return new File([output],edition.fileName,{type:formatMime[edition.format]})
}

export const downloadApprovedPdf=downloadApprovedFile
