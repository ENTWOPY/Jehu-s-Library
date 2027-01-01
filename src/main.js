// Created 2026-12-26. Local library and file management.
import './styles.css'
import { $, escape as esc, icon, button, toast, modal, close, showError, download, pref, remember } from './ui.js'
import { parseBook, validateFile } from './books.js'
import { listBooks, addBook, updateBook, deleteBook, hashFile, getBook } from './storage.js'
import { createBackup, restoreBackup } from './backup.js'
import { samples } from './samples.js'
import { reviewedEditions, gutenbergSearchUrl } from './discovery.js'
import { searchCatalog, safePdf, safeLicense } from './catalog.js'
import { directMatches, directEdition, availableDirectEditions, downloadApprovedFile, gutenbergNotice } from './direct-download.js'
import { read, leave } from './reader.js'

if(import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(()=>toast('Offline access is unavailable in this browser.'))
}
const app=$('#app')
let books=[], sampleIds=[], bookmarks=false, sampleMode=false, query='', sorting='recent'
let grid=pref('view','grid')!=='list'
let busy=false
function sampleFile(item) {
  return new File([item.md], item.title+'.md',{type:'text/markdown'})
}
const sampleHashes=Promise.all(samples.map(item=>hashFile(sampleFile(item)))).catch(()=>[])
const size=b=>b<1048576 ? Math.max(1,Math.round(b/1024))+' KB' : (b/1048576).toFixed(1)+' MB'
const add='<button class="primary add">'+icon('Plus',21)+' Add books</button>'
function header() {
  return '<header><div class="wrap row topbar">'+
    '<a href="#" id="home"><img src="/icon.svg" width="38" height="38" alt="">Jehu’s Library</a>'+
    '<nav class="row"><button id="library" class="'+(!bookmarks?'active':'')+'">'+icon('Library')+'Library</button>'+
    '<button id="bookmarks" class="'+(bookmarks?'active':'')+'">'+icon('Bookmark')+'Bookmarks</button></nav>'+
    '<div class="row actions"><button id="backup" title="Backup and restore" aria-label="Backup and restore">'+icon('HardDrive',20)+'<span>Backup</span></button>'+
    (bookmarks || books.some(b=>b.lastRead && b.progress<100) ? add:'')+'</div></div></header>'
}
function hero() {
  const last=books.filter(b=>b.lastRead && b.progress<100).sort((a,b)=>b.lastRead-a.lastRead)[0]
  const title=last ? last.title : 'Your reading room'
  return '<div class="hero">'+
    '<div class="intro">'+(last?'<small>'+icon('BookOpen',16)+' Continue reading</small>':'')+
    '<h1>'+esc(title)+'</h1>'+
    (last?'<p>'+esc(last.author || last.format)+' &nbsp; · &nbsp; '+Math.floor(last.progress)+'% read</p>'+
      '<button class="primary" id="resume" data-id="'+last.id+'">Resume reading '+icon('ArrowRight',18)+'</button>'
      :'<p>Read or listen to your books, right in your browser.</p><div class="row">'+add+'<span class="hint">PDF, EPUB, TXT or Markdown</span></div>')+
    '</div></div>'
}
function collection() {
  if (bookmarks) return books.flatMap(b=>b.bookmarks.map(mark=>({...b, mark})))
  const saved=books.filter(b=>!sampleIds.includes(b.id))
  if(!sampleMode && saved.length) return books
  return samples.map((s,i)=>books.find(b=>b.id===sampleIds[i]) || {...s,id:'sample'+i,sample:i,format:'MD',addedAt:0})
}
function card(b) {
  if(bookmarks) {
    return '<button class="saved" data-id="'+b.id+'" data-section="'+b.mark.section+'" data-block="'+b.mark.block+'">'+icon('Bookmark',22)+
      '<span><strong>'+esc(b.title)+'</strong><span>'+esc(b.mark.label)+'</span></span>'+icon('ChevronRight')+'</button>'
  }
  const index=b.sample ?? sampleIds.indexOf(b.id)
  const art=index>=0 ? index : parseInt(b.id.slice(0,2),16)%4
  const subtitle=index>=0 ? 'Sample essay' : b.format==='MD'?'Markdown':b.format
  return '<article class="book" data-id="'+b.id+'"><button class="open" aria-label="Open '+esc(b.title)+'">'+
    '<span class="cover art'+art+'"><span class="cover-title">'+esc(b.title)+'</span></span>'+
    '<span class="caption"><span class="title">'+esc(b.title)+'</span>'+
    '<span class="details">'+esc(b.author ? b.author+(index<0?' · '+subtitle:'') : subtitle)+(b.lastRead?' · '+Math.floor(b.progress)+'%':'')+'</span></span></button>'+
    (b.sample===undefined?'<button class="square more" title="Book options" aria-label="Options for '+esc(b.title)+'">'+icon('Ellipsis',21)+'</button>':'')+'</article>'
}
function showBooks(){
  const all=collection(), q=query.toLowerCase().trim()
  const items=all.filter(b=>[b.title,b.author,b.mark?.label,b.fileName,b.format].some(s=>s?.toLowerCase().includes(q)))
  if(sorting==='title') items.sort((a,b)=>a.title.localeCompare(b.title))
  if(sorting==='new') items.sort((a,b)=>b.addedAt-a.addedAt)
  $('#count').textContent=items.length
  const shelf=$('#shelf')
  shelf.className=bookmarks?'marks':grid?'grid':'list'
  shelf.innerHTML=items.length?items.map(card).join(''):'<div class="empty">'+icon(q?'Search':'Bookmark',32)+'<h2>'+
    (q?'No matches':'No bookmarks yet')+'</h2><p>'+(q?'Try a different search.':'Open a book and tap the bookmark to save your place.')+'</p>'+
    (q&&!bookmarks?'<button id="free-sources" class="secondary">Search free sources</button>':'')+'</div>'
  if($('#free-sources')) $('#free-sources').onclick=()=>freeSources(query)
  // Keep shelf matches first, but explicit edition discovery remains available
  // when another format/edition of the same title is already in the library.
  if(q && items.length && !bookmarks){
    shelf.insertAdjacentHTML('beforeend','<div class="empty"><button id="other-editions" class="secondary">Find other free editions</button></div>')
    $('#other-editions').onclick=()=>freeSources(query)
  }
  shelf.onclick=e=>{
    const el=e.target.closest('[data-id]')
    if(!el) return
    const {id,section,block}=el.dataset
    if(e.target.closest('.more')) return options(books.find(b=>b.id===id))
    if(id.startsWith('sample')) return openSample(samples[Number(id.slice(6))])
    openBook(id,section!==undefined?{section:+section,block:+block}:undefined)
  }
}
function sourceLink(url,label) {
  return '<a class="source-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>'
}
function freeSources(search) {
  const matches=reviewedEditions(search)
  const request=new AbortController()
  const direct=directMatches(search)
  modal('Search free sources',
    '<p>Search for free full books by title, author, ISBN or DOI. Only public catalog chunks load from this app; search text is not sent to book providers.</p>'+
    (direct.length?'<section id="direct-results"><h3>Download inside the app</h3>'+
      direct.map(item=>'<article class="source-edition"><strong>'+esc(item.title)+'</strong><p>'+esc(item.author)+' · '+esc(item.format)+' · '+size(item.bytes)+(item.pages?' · '+item.pages+' pages':'')+'</p>'+
        '<p>'+esc(item.licenseLabel)+' · '+sourceLink(item.license,'License')+' · '+sourceLink(item.source,'Official source')+'</p>'+
        (item.id.startsWith('pg84-')?'<p class="fine">'+esc(gutenbergNotice)+'</p>':'')+
        '<button disabled class="primary direct-import" data-edition="'+esc(item.id)+'">Add &amp; read</button><p class="fine direct-status">Checking verified file…</p></article>').join('')+'</section><hr>':'')+
    '<section id="oapen-results" aria-live="polite"><p>Searching OAPEN’s open-access academic book catalog…</p></section><hr>'+
    '<h3>Many Copies · reviewed editions</h3>'+
    '<p class="fine">Only individually reviewed editions are listed here. The wider archive contains works with uncertain permissions. No automatic downloading is enabled.</p>'+
    (matches.length?matches.map(item=>
      '<article class="source-edition"><strong>'+esc(item.title)+'</strong>'+
      '<p>'+esc(item.author)+' · '+esc(item.language)+' · '+esc(item.format)+' · '+size(item.size)+'</p>'+
      '<p>'+esc(item.rights)+' '+sourceLink(item.rightsUrl,'Rights and official source')+'</p>'+
      '<p>'+esc(item.reason)+'</p>'+sourceLink(item.sourceUrl,'Open source')+'</article>').join(''):
      '<p>No reviewed editions match this search.</p>')+
    '<hr><p>Want to look further? Open the Project Gutenberg portion of Many Copies. This sends just the search text to that site; verify any new edition before downloading.</p>'+
    sourceLink(gutenbergSearchUrl(search),'Search Many Copies (Project Gutenberg)')+
    '<p class="fine">Download only editions you have permission to use. PDF, EPUB, TXT and Markdown files can be added manually to your private library.</p>'+
    '<button class="secondary" id="add-downloaded">Add downloaded file</button>')
  $('#add-downloaded').onclick=()=>{close();$('#files').click()}
  const directButtons=[...document.querySelectorAll('.direct-import')]
  if(directButtons.length){
    const activate=available=>{
      if(request.signal.aborted)return
      for(const button of directButtons){
        if(!button.isConnected)continue
        const good=available.has(button.dataset.edition)
        button.disabled=!good
        button.parentElement.querySelector('.direct-status').textContent=good?'Verified complete '+directEdition(button.dataset.edition).format+' · stored privately after downloading.':'Direct copy unavailable; use its official source.'
        if(good)button.onclick=()=>{request.abort();addDirectBook(button.dataset.edition).catch(showError)}
      }
    }
    availableDirectEditions(request.signal).then(activate).catch(()=>activate(new Set()))
  }
  const results=$('#oapen-results')
  const dialog=$('#dialog')
  dialog.addEventListener('close',()=>request.abort(),{once:true})
  searchCatalog(search,request.signal).then(result=>{
    if(!results.isConnected||request.signal.aborted)return
    if(result.short){results.textContent='Enter at least two letters or digits to search OAPEN.';return}
    const summary='<p class="fine">OAPEN catalog snapshot '+esc(result.snapshot)+' · '+result.count.toLocaleString()+' licensed whole books. '+(result.matched>30?'Showing the first 30 of '+result.matched+' matches. ':'')+'Individual link availability can change.</p>'
    results.innerHTML='<h3>Open-access books (OAPEN)</h3>'+summary+
      (result.rows.length?result.rows.map(item=>
      '<article class="source-edition"><strong>'+esc(item.title)+'</strong><p>'+esc([item.author,item.publisher,item.year].filter(Boolean).join(' · '))+' · PDF</p>'+
      '<p>Full-text open access listed by OAPEN · '+sourceLink(safeLicense(item.license),'Edition license')+'</p>'+
      sourceLink('https://library.oapen.org/handle/'+item.handle,'Edition details')+' · '+sourceLink(safePdf(item.pdf,item.handle),'Open free PDF')+
      '<p class="fine">Download the original, then use Add downloaded file below. No automatic download.</p></article>').join(''):
      '<p>No full-book matches in the current OAPEN catalog. Try a shorter title, author or ISBN. Not every book or manual has a free edition.</p>')
  }).catch(()=>{
    if(results.isConnected&&!request.signal.aborted)results.textContent='OAPEN catalog is unavailable right now (offline or not built). Your local books and reviewed Many Copies entries still work.'
  })
}
async function addDirectBook(id) {
  if(busy)return
  const edition=directEdition(id)
  if(!edition)return
  busy=true
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(new Error('The download timed out.')),120000)
  let saved=null
  modal('Adding '+edition.title,'<p id="loading">Downloading '+esc(size(edition.bytes))+' of the verified official edition…</p><progress max="1" value="0"></progress><button id="cancel-direct" class="secondary">Cancel</button>',true)
  const dialog=$('#dialog')
  const cancel=()=>{controller.abort();if($('#loading'))$('#loading').textContent='Cancelling…';if($('#cancel-direct'))$('#cancel-direct').disabled=true}
  const onClose=()=>controller.abort()
  dialog.addEventListener('close',onClose,{once:true})
  $('#cancel-direct').onclick=cancel
  try {
    const file=await downloadApprovedFile(id,controller.signal,n=>{if($('progress'))$('progress').value=n})
    controller.signal.throwIfAborted()
    clearTimeout(timeout)
    validateFile(file)
    $('#loading').textContent='Preparing the verified '+edition.format+' for offline reading…'
    $('progress').value=0
    const parsed=await parseBook(file,n=>{if($('progress'))$('progress').value=n})
    controller.signal.throwIfAborted()
    if(edition.pages && parsed.sections.length!==edition.pages)throw Error('The PDF page count does not match the reviewed edition.')
    $('#cancel-direct').disabled=true
    $('#loading').textContent='Saving the book privately…'
    saved=await addBook(file,parsed,{title:edition.title,author:edition.author})
  }catch(e){
    if(controller.signal.aborted){close();toast(controller.signal.reason?.message==='The download timed out.'?'Download timed out. No partial book was saved.':'Download cancelled. No partial book was saved.')}
    else showError(e)
  }finally{
    clearTimeout(timeout)
    dialog.removeEventListener('close',onClose)
    busy=false
  }
  if(saved){
    close();query='';bookmarks=sampleMode=false
    await home()
    toast(saved.duplicate?'Already in your library.':'Added for offline reading.')
    await openBook(saved.book.id)
  }
}
function paint() {
  document.title='Jehu’s Library'
  const imported=books.some(b=>!sampleIds.includes(b.id))
  const title=bookmarks?'Bookmarks':sampleMode||!imported?'Sample books':'My books'
  app.innerHTML=header()+'<main class="wrap">'+(bookmarks?'':hero())+
    '<div class="toolbar row spread"><h2>'+title+' <span id="count"></span></h2>'+
    '<div class="row tools"><label class="search">'+icon('Search',18)+'<input id="search" type="search" placeholder="Search '+(bookmarks?'bookmarks':'books')+'" aria-label="Search '+(bookmarks?'bookmarks':'books')+'" value="'+esc(query)+'"></label>'+
    '<label class="sort" title="Sort books">'+icon('ArrowUpDown',19)+'<select id="sort" aria-label="Sort books"><option value="recent">Recent</option><option value="title">Title A to Z</option><option value="new">Newest first</option></select></label>'+
    (bookmarks?'':'<div class="view row">'+button('grid','LayoutGrid','Grid view','aria-pressed="'+grid+'"')+button('list','List','List view','aria-pressed="'+!grid+'"')+'</div>')+
    '</div></div><section id="shelf" aria-label="'+title+'"></section>'+
    '<footer class="row spread"><span>'+icon('LockKeyhole',15)+' Saved in this browser only</span><span id="offline"></span>'+
    (imported&&!bookmarks?'<button id="samples">'+(sampleMode?'My books':'Sample books')+'</button>':'')+'</footer></main>'
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.ready.then(()=>{ if($('#offline'))$('#offline').textContent='Ready for offline reading' })
  }
  const select=next=>{bookmarks=next;sampleMode=false;query='';paint();scrollTo(0,0)}
  $('#home').onclick=e=>{e.preventDefault();select(false)}
  $('#library').onclick=()=>select(false)
  $('#bookmarks').onclick=()=>select(true)
  if($('#samples')) $('#samples').onclick=()=>{sampleMode=!sampleMode;query='';paint()}
  if($('#resume')) $('#resume').onclick=e=>openBook(e.currentTarget.dataset.id)
  $('#backup').onclick=backupMenu
  document.querySelectorAll('.add').forEach(b=>b.onclick=()=>$('#files').click())
  $('#search').oninput=e=>{query=e.target.value;showBooks()}
  $('#sort').value=sorting
  $('#sort').onchange=e=>{sorting=e.target.value;showBooks()}
  for(const id of ['grid','list']) if($('#'+id)) $('#'+id).onclick=()=>{
    grid=id==='grid'; remember('view',id);paint();$('#'+id).focus()
  }
  showBooks()
}
async function home() {
  leave()
  sampleIds=await sampleHashes
  books=await listBooks()
  paint()
  scrollTo(0,0)
}
async function openBook(id,pos) {
  if(busy)return
  busy=true
  try {
    const book=await getBook(id)
    if(!book)throw Error('This book is no longer available.')
    history.pushState({reading:true},'','#read')
    read(book,pos,()=>history.back())
  } catch(e) {showError(e)}
  finally {busy=false}
}
window.onpopstate=()=>{close();home().catch(showError)}
async function openSample(sample) {
  if(busy)return
  busy=true
  try {
    const file=sampleFile(sample)
    const {book}=await addBook(file,await parseBook(file),{author:sample.author})
    busy=false
    await openBook(book.id)
  } catch(e){showError(e)}
  finally {busy=false}
}
function options(b) {
  modal('Book details','<form id="edit"><label>Title<input id="name" required maxlength="512" value="'+esc(b.title)+'"></label>'+
    '<label>Author<input id="author" maxlength="512" value="'+esc(b.author)+'"></label>'+
    '<p>'+esc(b.fileName)+' · '+size(b.size)+' · '+b.sectionCount+(b.format==='PDF'?' pages':' sections')+'</p>'+
    (b.warning?'<p>'+esc(b.warning)+'</p>':'')+
    '<button class="primary">Save details</button></form><hr><button class="option" id="download">'+icon('Download')+'Download original</button>'+
    '<button class="option danger" id="delete">'+icon('Trash2')+'Delete from library</button>')
  $('#edit').onsubmit=async e=>{
    e.preventDefault()
    if(!$('#name').value.trim())return $('#name').focus()
    try { await updateBook(b.id,{title:$('#name').value,author:$('#author').value});close();await home() } catch(err){showError(err)}
  }
  $('#download').onclick=async()=>{
    try {
      const {blob}=await getBook(b.id)
      const safe=b.fileName.replace(/[\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/g,'_')
      download(blob,/\.(md|markdown|pdf|epub|txt)$/i.test(safe)?safe:safe+'.'+b.format.toLowerCase())
    } catch(err){showError(err)}
  }
  $('#delete').onclick=()=>{
    modal('Delete this book?','<p>“'+esc(b.title)+'”, its saved place and bookmarks will be removed from this browser. Your original file is untouched.</p>'+
      '<div class="row"><button class="secondary" id="cancel">Cancel</button><button class="primary red" id="confirm">Delete book</button></div>')
    $('#cancel').onclick=close
    $('#confirm').onclick=async()=>{
      try {await deleteBook(b.id);close();await home();toast('Book deleted from this browser.')}catch(err){showError(err)}
    }
  }
}
function backupMenu(){
  const bytes=books.reduce((n,b)=>n+b.size,0)
  modal('Backup and restore','<p>'+books.length+' saved '+(books.length===1?'book':'books')+' · '+size(bytes)+'</p>'+
    '<p>Books, bookmarks and progress stay in this browser. Clearing site data can erase them. Export a private copy before switching browsers or devices.</p>'+
    '<button class="option" id="export" '+(!books.length?'disabled':'')+'>'+icon('Download')+'Export backup</button>'+
    '<button class="option" id="import">'+icon('Upload')+'Restore from backup</button>'+
    '<p class="fine">Your .jehu file includes the original books and is unencrypted. Keep it private. Restoring adds missing books and leaves existing copies unchanged.</p>')
  $('#export').onclick=async()=>{
    try{
      modal('Preparing backup','<p>Please keep this tab open.</p>',true)
      const file=await createBackup()
      download(file,'Jehu-Library-'+new Date().toISOString().slice(0,10)+'.jehu')
      close()
    }catch(e){showError(e)}
  }
  $('#import').onclick=()=>$('#restore').click()
}
async function handleFiles(files, restore=false) {
  if(!files.length||busy||$('#reader'))return
  busy=true
  let added=0, duplicates=0
  const errors=[]
  modal(restore?'Restoring backup':'Adding books','<p id="loading"></p><progress></progress>',true)
  const progress=text=>{$('#loading').textContent=text}
  try {
    if(restore) {
      const result=await restoreBackup(files[0],progress)
      added=result.added;duplicates=result.duplicates
    } else {
      for(const [i,file] of files.entries()){
        try {
          progress(file.name)
          validateFile(file)
          const parsed=await parseBook(file,n=>{$('progress').value=(i+n)/files.length})
          const result=await addBook(file,parsed)
          if(result.duplicate)duplicates++
          else added++
          if(parsed.warning) errors.push(file.name+' · '+parsed.warning)
        }catch(e){errors.push(file.name+' · '+e.message)}
      }
    }
  }catch(e){errors.push(e.message)}
  finally {busy=false}
  query='';bookmarks=sampleMode=false
  await home()
  const result=added+' '+(added===1?'book':'books')+' added'+(duplicates?' · '+duplicates+' already in your library':'')
  if(errors.length)modal(result,errors.map(s=>'<p>'+esc(s)+'</p>').join(''))
  else {close();toast(result)}
}
for(const id of ['files','restore']) $('#'+id).onchange=e=>{
  const files=Array.from(e.target.files)
  e.target.value=''
  handleFiles(files,id==='restore').catch(showError)
}
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{
  e.preventDefault()
  if(!$('#dialog').open)handleFiles(Array.from(e.dataTransfer.files)).catch(showError)
}
history.scrollRestoration='manual'
if(location.hash) history.replaceState(null,'',location.pathname)
home().catch(showError)
