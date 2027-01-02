// Created 2026-12-26. Local library and file management.
import './styles.css'
import { $, escape as esc, icon, button, toast, modal, close, showError, download, pref, remember } from './ui.js'
import { parseBook, validateFile } from './books.js'
import { listBooks, addBook, updateBook, deleteBook, hashFile, getBook, getMetadata, initLibrary, libraryState, signIn, signOut, requireCloud, saveOffline, removeOffline, migrateLocal, removeLegacyCopy, clearRecent, localMode, flushPending } from './library-store.js'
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
function canAdd(){
  const state=libraryState()
  return localMode||Boolean(state.configured&&state.session&&!state.offline&&!state.cloudUnavailable)
}
const add=()=>'<button class="primary add"'+(canAdd()?'':' disabled title="Cloud account required"')+'>'+icon('Plus',21)+' Add books</button>'
const demoStates=new Map()
function demoState(id){
  if(demoStates.has(id))return demoStates.get(id)
  try{return JSON.parse(sessionStorage.getItem('jehu-sample-preview-'+id)||'null')}catch{return null}
}
function saveDemoState(id,fields){
  demoStates.set(id,fields)
  try{sessionStorage.setItem('jehu-sample-preview-'+id,JSON.stringify(fields))}catch{}
}
function header() {
  return '<header><div class="wrap row topbar">'+
    '<a href="#" id="home"><img src="/icon.svg" width="38" height="38" alt="">Jehu’s Library</a>'+
    '<nav class="row"><button id="library" class="'+(!bookmarks?'active':'')+'">'+icon('Library')+'Library</button>'+
    '<button id="bookmarks" class="'+(bookmarks?'active':'')+'">'+icon('Bookmark')+'Bookmarks</button></nav>'+
    '<div class="row actions">'+(!localMode?'<button id="account" title="Cloud account" aria-label="Cloud account">'+icon('LockKeyhole',20)+'<span>Cloud</span></button>':'')+'<button id="backup" title="Backup and restore" aria-label="Backup and restore">'+icon('HardDrive',20)+'<span>Backup</span></button>'+
    (bookmarks || books.some(b=>b.lastRead && b.progress<100) ? add():'')+'</div></div></header>'
}
function hero() {
  const last=books.filter(b=>b.lastRead && b.progress<100).sort((a,b)=>b.lastRead-a.lastRead)[0]
  const title=last ? last.title : 'Your reading room'
  return '<div class="hero">'+
    '<div class="intro">'+(last?'<small>'+icon('BookOpen',16)+' Continue reading</small>':'')+
    '<h1>'+esc(title)+'</h1>'+
    (last?'<p>'+esc(last.author || last.format)+' &nbsp; · &nbsp; '+Math.floor(last.progress)+'% read</p>'+
      '<button class="primary" id="resume" data-id="'+last.id+'">Resume reading '+icon('ArrowRight',18)+'</button>'
      :'<p>Read or listen to your books, right in your browser.</p><div class="row">'+add()+'<span class="hint">PDF, EPUB, TXT or Markdown</span></div>')+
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
    '<span class="details">'+esc(b.author ? b.author+(index<0?' · '+subtitle:'') : subtitle)+(b.location==='cloud'?' · '+(b.pinned?'Offline copy':'Cloud'):!localMode&&b.location==='legacy'?' · Local legacy':'')+(b.lastRead?' · '+Math.floor(b.progress)+'%':'')+'</span></span></button>'+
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
function onlineSearch(initial='') {
  modal('Search books online','<p>Find free full books in OAPEN and individually verified editions. Searching works without a cloud account.</p>'+
    '<form id="online-form"><label for="online-query">Online catalog search</label><input id="online-query" type="search" required minlength="2" placeholder="Title, author, ISBN or DOI" value="'+esc(initial)+'"><button class="primary" type="submit">Search catalog</button></form>')
  $('#online-form').onsubmit=e=>{
    e.preventDefault()
    const text=$('#online-query').value.trim()
    if(text.length>=2)freeSources(text)
  }
}
function freeSources(search) {
  const matches=reviewedEditions(search)
  const request=new AbortController()
  const direct=directMatches(search)
  modal('Search free sources',
    '<p>Online results for <strong>'+esc(search)+'</strong> <button class="secondary" id="change-query">New search</button></p>'+
    '<p>Search for free full books by title, author, ISBN or DOI. Only public catalog chunks load from this app; search text is not sent to book providers.</p>'+
    (direct.length?'<section id="direct-results"><h3>Verified complete editions</h3>'+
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
    '<button class="secondary" id="add-downloaded"'+(canAdd()?'':' disabled')+'>Add downloaded file</button>')
  $('#change-query').onclick=()=>{request.abort();onlineSearch(search)}
  $('#add-downloaded').onclick=()=>{try{requireCloud();close();$('#files').click()}catch(e){showError(e)}}
  const directButtons=[...document.querySelectorAll('.direct-import')]
  if(directButtons.length){
    const activate=available=>{
      if(request.signal.aborted)return
      for(const button of directButtons){
        if(!button.isConnected)continue
        const edition=directEdition(button.dataset.edition)
        const saved=books.find(b=>b.id===edition.digest)
        const previewOnly=!saved&&!canAdd()
        const good=!!saved||available.has(button.dataset.edition)
        button.disabled=!good
        button.textContent=saved?'Read saved copy':previewOnly?'Read sample':'Add & read'
        button.parentElement.querySelector('.direct-status').textContent=saved?'Already in your library. No repeat source download.':good?previewOnly?'Verified read-only sample · loaded into memory, not added or saved offline.':localMode?'Verified complete file · stored privately in browser.':'Verified complete file · stored in your private cloud library.':'Direct copy unavailable; use its official source.'
        if(good)button.onclick=()=>{request.abort();addDirectBook(button.dataset.edition,{previewOnly}).catch(showError)}
      }
    }
    activate(new Set());availableDirectEditions(request.signal).then(activate).catch(()=>activate(new Set()))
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
      '<p class="fine">'+(canAdd()?'Download the original, then use Add downloaded file below.':'Cloud setup/sign-in required to save a downloaded book.')+' No verified direct download from this provider.</p></article>').join(''):
      '<p>No full-book matches in the current OAPEN catalog. Try a shorter title, author or ISBN. Not every book or manual has a free edition.</p>')
  }).catch(()=>{
    if(results.isConnected&&!request.signal.aborted)results.textContent='OAPEN catalog is unavailable right now (offline or not built). Your local books and reviewed Many Copies entries still work.'
  })
}
async function addDirectBook(id,{previewOnly=false,replace=false}={}) {
  if(busy)return
  const edition=directEdition(id)
  if(!edition)return
  // Check the digest before any provider request; saved editions open directly.
  const existing=books.find(b=>b.id===edition.digest)
  if(existing){close();return openBook(existing.id)}
  if(!previewOnly)requireCloud()
  busy=true
  const controller=new AbortController()
  const timeout=setTimeout(()=>controller.abort(new Error('The download timed out.')),120000)
  let saved=null,previewed=null
  modal((previewOnly?'Reading sample: ':'Adding ')+edition.title,'<p id="loading">Downloading '+esc(size(edition.bytes))+' of the verified official edition…</p><progress max="1" value="0"></progress><button id="cancel-direct" class="secondary">Cancel</button>',true)
  const dialog=$('#dialog')
  const cancel=()=>{controller.abort();if($('#loading'))$('#loading').textContent='Cancelling…';if($('#cancel-direct'))$('#cancel-direct').disabled=true}
  const onClose=()=>controller.abort()
  dialog.addEventListener('close',onClose,{once:true})
  $('#cancel-direct').onclick=cancel
  try {
    const existingRemote=previewOnly?null:await getMetadata(edition.digest)
    controller.signal.throwIfAborted()
    if(existingRemote){saved={book:existingRemote,duplicate:true}}else{
    const file=await downloadApprovedFile(id,controller.signal,n=>{if($('progress'))$('progress').value=n})
    controller.signal.throwIfAborted()
    clearTimeout(timeout)
    validateFile(file)
    $('#loading').textContent='Preparing the verified '+edition.format+'…'
    $('progress').value=0
    const parsed=await parseBook(file,n=>{if($('progress'))$('progress').value=n})
    controller.signal.throwIfAborted()
    if(edition.pages && parsed.sections.length!==edition.pages)throw Error('The PDF page count does not match the reviewed edition.')
    $('#cancel-direct').disabled=true
    if(previewOnly)previewed={file,parsed,edition}
    else{
      $('#loading').textContent=localMode?'Saving in this browser…':'Saving to your private cloud library…'
      saved=await addBook(file,parsed,{title:edition.title,author:edition.author})
    }
    }
  }catch(e){
    if(controller.signal.aborted){close();toast(controller.signal.reason?.message==='The download timed out.'?'Download timed out. No partial book was saved.':'Download cancelled. No partial book was saved.')}
    else showError(e)
  }finally{
    clearTimeout(timeout)
    dialog.removeEventListener('close',onClose)
    busy=false
  }
  if(previewed){
    close()
    openDemoParsed(previewed.file,previewed.parsed,edition.digest,edition.title,edition.author,replace,edition.id)
  }
  if(saved){
    close();query='';bookmarks=sampleMode=false
    await home()
    toast(saved.duplicate?'Already in your library.':localMode?'Added for offline reading.':'Added to your cloud library.')
    await openBook(saved.book.id)
  }
}
function paint() {
  document.title='Jehu’s Library'
  const imported=books.some(b=>!sampleIds.includes(b.id))
  const title=bookmarks?'Bookmarks':sampleMode||!imported?'Sample books':'My books'
  app.innerHTML=header()+'<main class="wrap">'+(bookmarks?'':'<section class="online-discovery"><button id="online-entry" class="primary">'+icon('Search',20)+' Search books online</button><p class="fine">Explore free online editions, separately from your shelf. '+(canAdd()?'Save supported editions directly.':'Browse and preview verified editions without signing in; saving requires cloud setup.')+'</p></section>'+hero())+
    '<div class="toolbar row spread"><h2>'+title+' <span id="count"></span></h2>'+
    '<div class="row tools"><label class="search">'+icon('Search',18)+'<input id="search" type="search" placeholder="Search '+(bookmarks?'bookmarks':'books on shelf')+'" aria-label="Search '+(bookmarks?'bookmarks':'books on shelf')+'" value="'+esc(query)+'"></label>'+
    '<label class="sort" title="Sort books">'+icon('ArrowUpDown',19)+'<select id="sort" aria-label="Sort books"><option value="recent">Recent</option><option value="title">Title A to Z</option><option value="new">Newest first</option></select></label>'+
    (bookmarks?'':'<div class="view row">'+button('grid','LayoutGrid','Grid view','aria-pressed="'+grid+'"')+button('list','List','List view','aria-pressed="'+!grid+'"')+'</div>')+
    '</div></div><section id="shelf" aria-label="'+title+'"></section>'+
    '<footer class="row spread"><span>'+icon('LockKeyhole',15)+' '+(localMode?'Saved in this browser only':'Cloud library · offline copies only by request')+'</span><span id="offline"></span>'+
    (imported&&!bookmarks?'<button id="samples">'+(sampleMode?'My books':'Sample books')+'</button>':'')+'</footer></main>'
  if(!localMode){
    const state=libraryState()
    const status=!state.configured?'Cloud setup required for adding books. You can read the sample books and existing local copies without an account.':state.owner&&(state.offline||state.cloudUnavailable)?'Cloud unavailable. Your pinned books are available on this device.':!state.session?'Sign in to your cloud account to add books. Sample books remain readable without signing in.':state.cloudUnavailable?'Cloud unavailable. Only explicitly saved offline books and legacy local copies are available.':'Cloud library connected. Books stay in the cloud unless you choose Save for offline.'+(state.pendingSync?' Reading changes pending sync.':'')
    app.querySelector('main').insertAdjacentHTML('afterbegin','<p id="cloud-status" class="fine">'+esc(status)+(state.cloudUnavailable&&!state.offline?' <button class="secondary" id="retry-cloud">Retry cloud</button>':'')+'</p>')
    if($('#retry-cloud'))$('#retry-cloud').onclick=()=>initLibrary().then(home).catch(showError)
    $('#account').onclick=accountMenu
  }
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.ready.then(()=>{ if($('#offline'))$('#offline').textContent=localMode?'Ready for offline reading':'Reader shell ready offline' })
  }
  const select=next=>{bookmarks=next;sampleMode=false;query='';paint();scrollTo(0,0)}
  $('#home').onclick=e=>{e.preventDefault();select(false)}
  $('#library').onclick=()=>select(false)
  $('#bookmarks').onclick=()=>select(true)
  if($('#samples')) $('#samples').onclick=()=>{sampleMode=!sampleMode;query='';paint()}
  if($('#resume')) $('#resume').onclick=e=>openBook(e.currentTarget.dataset.id)
  $('#backup').onclick=backupMenu
  document.querySelectorAll('.add').forEach(b=>b.onclick=()=>{try{requireCloud();$('#files').click()}catch(e){showError(e)}})
  if($('#online-entry'))$('#online-entry').onclick=()=>onlineSearch()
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
async function openBook(id,pos,replace=false) {
  if(busy)return
  busy=true
  try {
    const book=await getBook(id)
    if(!book)throw Error('This book is no longer available.')
    history[replace?'replaceState':'pushState']({reading:true,id,owner:libraryState().owner},'','#read')
    read(book,pos,()=>history.back())
  } catch(e) {showError(e)}
  finally {busy=false}
}
window.onpopstate=()=>{clearRecent();close();home().catch(showError)}
window.addEventListener('jehu-account-changed',()=>{if($('#reader')){leave();history.replaceState(null,'',location.pathname);home().catch(showError)}else if(!$('#dialog').open)home().catch(showError)})
window.addEventListener('online',()=>{flushPending().catch(()=>{});if(!$('#reader')&&!$('#dialog').open)home().catch(showError)})
window.addEventListener('offline',()=>{if(!$('#reader')&&!$('#dialog').open)home().catch(showError)})
function openDemoParsed(file,parsed,id,title,author,replace=false,edition){
  const stored=demoState(id)||{}
  const validPos=p=>Number.isInteger(p?.section)&&p.section>=0&&p.section<parsed.sections.length&&Number.isInteger(p.block)&&p.block>=0&&p.block<Math.max(1,parsed.sections[p.section].blocks.length)
  const book={...parsed,id,title,author,blob:file,position:validPos(stored.position)?stored.position:{section:0,block:0},
        progress:Number.isFinite(stored.progress)?Math.max(0,Math.min(100,stored.progress)):0,lastRead:Number.isSafeInteger(stored.lastRead)?stored.lastRead:0,
        bookmarks:Array.isArray(stored.bookmarks)?stored.bookmarks.filter(m=>validPos(m)&&typeof m.label==='string').slice(0,500).map(m=>({section:m.section,block:m.block,label:m.label.slice(0,512)})):[],
        demo:true,saveDemo:fields=>saveDemoState(id,fields)}
  history[replace?'replaceState':'pushState']({reading:true,id,owner:libraryState().owner,demo:true,...(edition?{edition}:{})},'','#read')
  read(book,undefined,()=>history.back())
}
async function openSample(sample,replace=false) {
  if(busy)return
  busy=true
  try {
    const file=sampleFile(sample)
    const parsed=await parseBook(file)
    if(!localMode){
      // Built-in samples are provided by the app, not cloud library additions.
      // Keep only sample reading metadata in this tab, never persist original bytes.
      openDemoParsed(file,parsed,'sample'+samples.indexOf(sample),sample.title,sample.author,replace)
      return
    }
    const {book}=await addBook(file,parsed,{author:sample.author})
    busy=false
    await openBook(book.id)
  } catch(e){showError(e)}
  finally {busy=false}
}
function accountMenu(){
  const state=libraryState()
  if(!state.configured){modal('Cloud library setup','<p>This branch needs a configured Supabase project and owner account. Built-in samples and existing local books remain readable. New imports are not saved to the device automatically.</p>');return}
  if(state.session||state.owner){
    modal('Cloud account','<p>Signed in as '+esc(state.session?.user?.email||'library owner')+'.</p><p>Offline copies are accessible in this browser while signed in. Sign out hides the private shelf and offline copies.</p><button id="signout" class="secondary">Sign out</button>')
    $('#signout').onclick=async()=>{try{await signOut();close();await home()}catch(e){showError(e)}}
    return
  }
  modal('Sign in to your library','<form id="signin"><label>Email<input id="email" type="email" required autocomplete="username"></label><label>Password<input id="password" type="password" required autocomplete="current-password"></label><button class="primary">Sign in</button></form><p class="fine">Use your existing Supabase owner account. This app does not create accounts.</p>')
  $('#signin').onsubmit=async e=>{e.preventDefault();const email=$('#email').value,password=$('#password').value;$('#signin button').disabled=true;try{await signIn(email,password);close();await home()}catch(err){showError(err)}}
}
function options(b) {
  modal('Book details','<form id="edit"><label>Title<input id="name" required maxlength="512" value="'+esc(b.title)+'"></label>'+
    '<label>Author<input id="author" maxlength="512" value="'+esc(b.author)+'"></label>'+
    '<p>'+esc(b.fileName)+' · '+size(b.size)+' · '+b.sectionCount+(b.format==='PDF'?' pages':' sections')+'</p>'+
    (b.warning?'<p>'+esc(b.warning)+'</p>':'')+
    '<button class="primary">Save details</button></form><hr><button class="option" id="download">'+icon('Download')+'Download original</button>'+
    (!localMode && b.location==='cloud'?'<button class="option" id="pin">'+icon('Download')+(b.pinned?'Remove offline copy':'Save for offline')+'</button><p class="fine">'+(b.pinned?'Removes only the downloaded device copy.':'Keeps a private copy on this device for reading without connection.')+'</p>':'')+
    (!localMode && b.location==='legacy'?'<button class="option" id="migrate"'+(canAdd()?'':' disabled')+'>'+icon('Upload')+'Copy to cloud library</button><p class="fine">Your existing local copy is preserved.</p>':'')+
    (b.legacyCopy?'<button class="option" id="remove-legacy">'+icon('Trash2')+'Remove old local copy</button><p class="fine">Keeps the verified cloud original and any explicit offline pin.</p>':'')+
    (b.location==='cloud'?'<p class="fine">Cloud deletion is temporarily disabled while safe concurrent deletion is being validated.</p>':'<button class="option danger" id="delete">'+icon('Trash2')+'Delete from library</button>'))
  if($('#pin'))$('#pin').onclick=async()=>{
    modal(b.pinned?'Removing offline copy':'Saving for offline','<p>Please wait…</p>',true)
    try{if(b.pinned)await removeOffline(b.id);else await saveOffline(b.id);close();await home();toast(b.pinned?'Offline copy removed; cloud book kept.':'Saved for offline on this device.')}catch(e){showError(e)}
  }
  if($('#remove-legacy'))$('#remove-legacy').onclick=()=>{
    modal('Remove old device copy?','<p>We will verify the cloud original first. Only the legacy device copy is removed; the cloud original and offline pin are unchanged.</p><button class="primary" id="confirm-legacy">Verify cloud and remove local</button>')
    $('#confirm-legacy').onclick=async()=>{try{await removeLegacyCopy(b.id);close();await home();toast('Old device copy removed.')}catch(e){showError(e)}}
  }
  if($('#migrate'))$('#migrate').onclick=async()=>{
    modal('Copying local book to cloud','<p>Please wait. Your original local copy will not be deleted.</p>',true)
    try{await migrateLocal(b.id);close();await home();toast('Copied to cloud library; legacy copy preserved.')}catch(e){showError(e)}
  }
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
  if($('#delete'))$('#delete').onclick=()=>{
    modal('Delete this book?','<p>“'+esc(b.title)+'”, its saved place and bookmarks will be removed '+(b.location==='cloud'?'from your cloud library and this device’s offline copy.':'from this browser. Your original file is untouched.')+'</p>'+
      '<div class="row"><button class="secondary" id="cancel">Cancel</button><button class="primary red" id="confirm">Delete book</button></div>')
    $('#cancel').onclick=close
    $('#confirm').onclick=async()=>{
      try {await deleteBook(b.id);close();await home();toast(b.location==='cloud'?'Cloud book deleted.':'Book deleted from this browser.')}catch(err){showError(err)}
    }
  }
}
function backupMenu(){
  const bytes=books.reduce((n,b)=>n+b.size,0)
  modal('Backup and restore','<p>'+books.length+' saved '+(books.length===1?'book':'books')+' · '+size(bytes)+'</p>'+
    '<p>Cloud books use your private account. Legacy local books and explicit offline copies stay on this device. Export a private backup when needed.</p>'+
    '<button class="option" id="export" '+(!books.length?'disabled':'')+'>'+icon('Download')+'Export backup</button>'+
    '<button class="option" id="import"'+(canAdd()?'':' disabled')+'>'+icon('Upload')+'Restore from backup</button>'+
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
  try{requireCloud()}catch(e){showError(e);return}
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
const resumeOnReload=location.hash==='#read'&&history.state?.reading?history.state:null
async function start(){
  await initLibrary();await home()
  const state=libraryState()
  if(resumeOnReload?.demo&&!localMode&&resumeOnReload.owner===state.owner&&/^sample[0-9]+$/.test(resumeOnReload.id)&&samples[Number(resumeOnReload.id.slice(6))]){
    await openSample(samples[Number(resumeOnReload.id.slice(6))],true)
  }else if(resumeOnReload?.demo&&!localMode&&resumeOnReload.owner===state.owner&&directEdition(resumeOnReload.edition)?.digest===resumeOnReload.id){
    await addDirectBook(resumeOnReload.edition,{previewOnly:true,replace:true})
  }else if(resumeOnReload&&resumeOnReload.owner===state.owner&&books.some(b=>b.id===resumeOnReload.id)){
    await openBook(resumeOnReload.id,undefined,true)
  }else if(location.hash)history.replaceState(null,'',location.pathname)
}
start().catch(e=>{paint();showError(e)})
