// Created 2027-01-01. Build searchable shards from OAPEN's CC0 book-only KBART metadata.
import { readFile, writeFile, mkdir, rm, rename, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { bucket, bucketCount, terms, catalogText, safePdf, safeLicense } from '../src/catalog.js'
const SOURCE='https://memo.oapen.org/file/oapen/OAPENLibrary_KBART_books.tsv'
const MAX=32*1024*1024
const target='public/catalog', staging='public/catalog-building'
const refresh=process.argv.includes('--refresh')
async function readFeed(){
  if(process.env.OAPEN_CATALOG_TSV){
    const path=resolve(process.env.OAPEN_CATALOG_TSV)
    if((await stat(path)).size>MAX)throw Error('Catalog too large')
    return readFile(path,'utf8')
  }
  const response=await fetch(SOURCE,{redirect:'error',signal:AbortSignal.timeout(90000)})
  if(!response.ok || !response.body)throw Error('Catalog fetch failed: '+response.status)
  const parts=[];let size=0
  for await(const part of response.body){size+=part.byteLength;if(size>MAX)throw Error('Catalog too large');parts.push(part)}
  return Buffer.concat(parts).toString('utf8')
}
export function parseFeed(tsv){
  const [header,...lines]=tsv.replace(/^\uFEFF/,'').split(/\r?\n/)
  const keys=header.split('\t')
  const rows=[], seen=new Set()
  for(const line of lines){
    const values=line.split('\t')
    if(values.length!==keys.length)continue
    const r=Object.fromEntries(keys.map((k,i)=>[k,values[i]]))
    if(r.access_type!=='F'||r.coverage_depth!=='fulltext'||r.publication_type!=='monograph'||r.embargo_info||!r.publication_title?.trim())continue
    const handle=r.title_id
    const license=safeLicense(r.notes?.replace(/^Publication licence:\s*/i,'').trim())
    const pdf=r.title_url?.split('||').map(u=>safePdf(u.trim(),handle)).find(Boolean)
    if(!license||!pdf||seen.has(handle))continue
    seen.add(handle)
    rows.push({title:r.publication_title.slice(0,1024),author:(r.first_author||r.first_editor||'').slice(0,512),publisher:(r.publisher_name||'').slice(0,256),year:(r.date_monograph_published_print||'').slice(0,10),isbn:[r.print_identifier,r.online_identifier,r.other_ISBNs].filter(Boolean).join(' ').slice(0,256),doi:(r.doi_identifier||'').slice(0,256),handle,license,pdf})
  }
  return rows
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(!refresh&&!process.env.OAPEN_CATALOG_TSV){
    try { if(JSON.parse(await readFile(target+'/manifest.json','utf8')).version===2)process.exit(0) }catch{}
  }
  try{
    const rows=parseFeed(await readFeed())
    if(rows.length<1000)throw Error('Incomplete catalog; retaining previous snapshot')
    // Store the book metadata once. Each search term points to integer book IDs.
    const indexes=Array.from({length:bucketCount},()=>Object.create(null))
    for(const [id,row] of rows.entries())for(const word of new Set(terms(catalogText(row)).filter(w=>w.length>=2))){
      for(const key of new Set([bucket(word.slice(0,2)),bucket(word.slice(0,3))])){
        const index=indexes[key]
        ;(index[word]??=[]).push(id)
      }
    }
    const revision=createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0,16)
    await rm(staging,{recursive:true,force:true});await mkdir(staging+'/'+revision,{recursive:true})
    const zipped=(name,value)=>writeFile(staging+'/'+revision+'/'+name+'.json.gz',gzipSync(JSON.stringify(value)))
    // Small groups of books keep each result's metadata request cheap.
    await Promise.all(indexes.map((index,i)=>zipped('index-'+i,index)))
    for(let i=0;i<rows.length;i+=32)await zipped('books-'+(i/32),rows.slice(i,i+32))
    await writeFile(staging+'/manifest.json',JSON.stringify({version:2,count:rows.length,snapshot:new Date().toISOString().slice(0,10),revision,source:SOURCE}))
    await rm(target,{recursive:true,force:true});await rename(staging,target)
    console.log('OAPEN catalog snapshot:',rows.length,'licensed whole books with PDF links')
  }catch(error){
    console.warn('Open-access catalog not refreshed:',error.message,'Reader remains usable; an absent catalog is reported as unavailable.')
    process.exitCode=refresh?1:0
  }
}