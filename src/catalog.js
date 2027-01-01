// Created 2027-01-01. Search a dated open-access catalog without transmitting search text.
export const bucketCount = 256
export function terms(value) {
  return String(value ?? '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
}
export function bucket(prefix) {
  let hash=2166136261
  for(const c of prefix) hash=Math.imul(hash^c.codePointAt(0),16777619)
  return (hash>>>0)%bucketCount
}
export function prefixes(value) {
  return [...new Set(terms(value).flatMap(word=>[word.slice(0,2), word.slice(0,3)].filter(p=>p.length>=2)))]
}
export function safePdf(value,handle) {
  try{
    const u=new URL(value)
    if(!/^20\.500\.12657\/\d+$/.test(handle) || u.origin!=='https://library.oapen.org'||u.username||u.password||u.search||u.hash)return null
    const start='/bitstream/'+handle+'/'
    if(!u.pathname.startsWith(start)||!/^\d+\/[^/]+\.pdf$/i.test(u.pathname.slice(start.length)))return null
    return u.href
  }catch{return null}
}
export function safeLicense(value) {
  const m=String(value||'').match(/^https?:\/\/creativecommons\.org\/(licenses\/(?:by|by-sa|by-nd|by-nc|by-nc-sa|by-nc-nd)\/\d\.\d|publicdomain\/zero\/1\.0)\/?(?:legalcode)?\/?$/i)
  return m?'https://creativecommons.org/'+m[1].toLowerCase()+'/':null
}
export function catalogText(row) {return [row.title,row.author,row.isbn,row.doi].join(' ')}
export function selectRows(rows,query,limit=30) {
  const words=terms(query).filter(w=>w.length>=2)
  if(!words.length)return []
  const exact=words.join(' ')
  const found=[]
  for(const row of rows){
    if(!row||typeof row.title!=='string'||typeof row.handle!=='string'||!safePdf(row.pdf,row.handle)||!safeLicense(row.license))continue
    const all=terms(catalogText(row)), title=terms(row.title), titleText=title.join(' ')
    if(!words.every(word=>all.some(w=>w.startsWith(word))))continue
    const score=titleText===exact?1000:titleText.startsWith(exact)?500:words.every(w=>title.includes(w))?100:0
    found.push({row,score})
  }
  return found.sort((a,b)=>b.score-a.score||a.row.title.localeCompare(b.row.title)).slice(0,limit).map(({row})=>row)
}
export function queryBucket(query) {
  const word=terms(query).filter(w=>w.length>=2).sort((a,b)=>b.length-a.length)[0]
  return word?bucket(word.slice(0,3)):null
}
// Only published static catalog data is loaded. Exact query strings never leave the browser.
async function getJson(url,signal,compressed=false){
  const response=await fetch(url,{credentials:'omit',redirect:'error',signal})
  if(!response.ok)throw new Error('Catalog unavailable')
  if(!compressed||response.headers.get('content-encoding')?.includes('gzip'))return response.json()
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()
}
export async function searchCatalog(query,signal) {
  const words=[...new Set(terms(query).filter(w=>w.length>=2))]
  if(!words.length)return {rows:[],count:0,short:true}
  if(words.length>20)throw Error('Please use a shorter book search')
  const manifest=await getJson('/catalog/manifest.json',signal)
  if(!manifest||manifest.version!==2||!Number.isSafeInteger(manifest.count)||manifest.count<1||typeof manifest.snapshot!=='string'||!/^[a-f0-9]{16}$/.test(manifest.revision))throw Error('Catalog unavailable')
  const root='/catalog/'+manifest.revision+'/'
  const ids=[...new Set(words.map(w=>bucket(w.slice(0,3))))]
  const indexes=new Map(await Promise.all(ids.map(async id=>[id,await getJson(root+'index-'+id+'.json.gz',signal,true)])))
  let candidates=null
  for(const word of words){
    const index=indexes.get(bucket(word.slice(0,3)))
    if(!index||typeof index!=='object')throw Error('Catalog unavailable')
    const matching=new Set()
    for(const [token,posting] of Object.entries(index))if(token.startsWith(word)&&Array.isArray(posting))for(const id of posting)if(Number.isInteger(id)&&id>=0&&id<manifest.count)matching.add(id)
    candidates=candidates===null?matching:new Set([...candidates].filter(id=>matching.has(id)))
    if(!candidates.size)break
  }
  // At most 30 records, often fewer, to limit transfers on metered connections.
  const selected=[...(candidates||[])].sort((a,b)=>a-b).slice(0,30)
  const groups=[...new Set(selected.map(id=>Math.floor(id/32)))]
  const chunks=new Map(await Promise.all(groups.map(async id=>[id,await getJson(root+'books-'+id+'.json.gz',signal,true)])))
  const rows=selected.map(id=>chunks.get(Math.floor(id/32))?.[id%32]).filter(Boolean)
  return {rows:selectRows(rows,query),count:manifest.count,snapshot:manifest.snapshot,matched:candidates?.size||0}
}