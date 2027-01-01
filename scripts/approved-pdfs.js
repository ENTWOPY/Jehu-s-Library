// Created 2027-01-01. A small same-origin mirror of explicitly licensed, digest-pinned source editions.
import { readFile, writeFile, mkdir, rename, rm, stat, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { approvedEditions, formatLimits, validHeader } from '../src/direct-download.js'
const target='public/approved-pdfs'
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
function valid(bytes,edition){
  return bytes.length===edition.bytes&&bytes.length<=formatLimits[edition.format]&&validHeader(bytes,edition.format)&&digest(bytes)===edition.digest
}
async function download(edition){
  if(edition.bytes>formatLimits[edition.format]||edition.pages>1500)throw Error('Reader limits')
  const response=await fetch(edition.url,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(90000)})
  if(!response.ok||!response.body||response.url!==edition.url)throw Error('Source unavailable')
  const parts=[];let size=0
  for await(const part of response.body){
    size+=part.byteLength;if(size>edition.bytes||size>formatLimits[edition.format])throw Error('Excess source bytes');parts.push(part)
  }
  const bytes=Buffer.concat(parts)
  if(!valid(bytes,edition))throw Error('Source no longer matches reviewed edition')
  return bytes
}
await mkdir(target,{recursive:true})
const expected=new Set(approvedEditions.map(x=>x.digest+'.'+x.format.toLowerCase()))
for(const file of await readdir(target))if(/^[a-f0-9]{64}\.(?:pdf|epub|txt)(?:\.partial)?$/.test(file)&&!expected.has(file))await rm(target+'/'+file,{force:true})
const available=[]
for(const edition of approvedEditions){
  const path=target+'/'+edition.digest+'.'+edition.format.toLowerCase()
  try{
    let good=false
    try{
      if((await stat(path)).size===edition.bytes)good=valid(await readFile(path),edition)
    }catch{}
    if(!good){
      await rm(path,{force:true})
      await writeFile(path+'.partial',await download(edition))
      await rename(path+'.partial',path)
    }
    available.push(edition.id)
    console.log('Verified approved '+edition.format+':',edition.title,edition.bytes,'bytes')
  }catch(error){
    await rm(path+'.partial',{force:true})
    console.warn('Direct file unavailable:',edition.id,error.message)
  }
}
await writeFile(target+'/manifest.json',JSON.stringify({version:1,ids:available}))
