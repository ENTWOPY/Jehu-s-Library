// Created 2026-12-26. Updated 2026-12-28. Positions refer to the same blocks for reading and listening.
import { $, escape as esc, icon, button, toast, modal, close, pref, remember } from './ui.js'
import { createSpeech } from './speech.js'
import { openPdf } from './books.js'
import { updateBook } from './library-store.js'
import { approvedForDigest, gutenbergNotice } from './direct-download.js'

let cleanup
export function leave(){
  cleanup?.()
  cleanup=null
  delete document.body.dataset.theme
}
export function read(book, position, back){
  leave()
  const {id,sections,format}=book
  const pdf=format==='PDF'
  const source=approvedForDigest(id)
  const initial=position || book.position
  let section=initial.section, block=initial.block, original=pdf&&pref('pdf-original-'+id,'false')==='true'
  let disposed=false, documentTask, status='idle', voices=[], voiceUri=''
  let font=Math.min(32,Math.max(16,Number(pref('text-size','21'))||21))
  let theme=pref('paper','light'), speed=Number(pref('speed','1'))||1
  let finished=book.progress===100 && !position
  const pageLabel=pdf?'Page':'Section'
  const title=esc(book.title)
  document.title=book.title+' | Jehu’s Library'
  document.body.dataset.theme=theme
  $('#app').innerHTML='<div id="reader"><header><div class="row spread wrap">'+
    '<div class="row left">'+button('back','ArrowLeft','Back to library')+'<strong>'+title+'</strong></div>'+
    '<div class="row options">'+(pdf?'<button id="original" class="secondary">Original</button>':'')+
    button('contents','List','Contents and search')+button('appearance','Type','Reading settings')+
    button('mark','Bookmark','Bookmark this passage')+'</div></div><div id="progress"></div></header>'+
    '<main id="page"></main><div class="player"><div class="row spread">'+
    '<div class="row paging">'+button('prev','ChevronLeft','Previous '+pageLabel.toLowerCase())+
    '<button id="location" title="Contents"></button>'+button('next','ChevronRight','Next '+pageLabel.toLowerCase())+'</div>'+
    '<div class="row playback"><button class="primary" id="play"></button>'+
    '<button class="secondary" id="voice" title="Voice and speed" aria-label="Voice and speed"></button></div>'+
    '</div><p id="speech-status" role="status" class="speech-status" hidden></p></div></div>'
  $('#back').onclick=back
  const content=$('#page')
  const counts=[0]
  for(const s of sections)counts.push(counts.at(-1)+Math.max(1,s.blocks.length))
  let notifiedPending=false
  function save(extra={}){
    const progress=finished ? 100 : Math.floor(100*(counts[section]+block)/counts.at(-1))
    $('#progress').style.width=progress+'%'
    const fields={position:{section,block},progress,lastRead:Date.now(),...extra}
    if(book.demo){
      book.position=fields.position;book.progress=progress;book.lastRead=fields.lastRead
      book.saveDemo?.({position:book.position,progress:book.progress,lastRead:book.lastRead,bookmarks:book.bookmarks})
      return
    }
    updateBook(id,fields).then(result=>{
      if(disposed)return
      if(result?.syncPending&&!notifiedPending){notifiedPending=true;toast('Reading position saved on this device; cloud sync pending.')}
      else if(!result?.syncPending)notifiedPending=false
    }).catch(e=>toast(e.message))
  }
  function displayVoice(){
    $('#voice').innerHTML=icon('Volume2')+speed+'×'
  }
  function playLabel(){
    $('#play').innerHTML=(status==='playing'?icon('Pause')+'Pause':icon('Play')+(status==='paused'?'Resume':'Read aloud'))
  }
  function highlight(){
    if(status==='playing') releaseChosen()
    content.querySelector('.active-block')?.classList.remove('active-block')
    if(status!=='idle') content.querySelector('[data-block="'+block+'"]')?.classList.add('active-block')
  }
  function isMarked(mark) {return mark.section===section && mark.block===block}
  function markState(){
    const marked=book.bookmarks.some(isMarked)
    $('#mark').setAttribute('aria-pressed',String(marked))
    $('#mark').title=marked?'Remove bookmark':'Bookmark this passage'
    $('#mark').setAttribute('aria-label',$('#mark').title)
  }
  function focusPassage(force=false){
    const item=content.querySelector('[data-block="'+block+'"]')
    if(!item)return
    const box=item.getBoundingClientRect()
    if(force || box.top<65 || box.bottom>innerHeight-115) item.scrollIntoView({block:'start'})
  }
  function speechStatus(message=''){
    const el=$('#speech-status')
    if(!el||disposed)return
    el.textContent=message;el.hidden=!message
  }
  const speech=createSpeech({
    onChange(value){if(disposed)return;status=value;playLabel();highlight()},
    onVoices(values){voices=values;if(!disposed && $('#dialog[open] #voices'))populate()},
    onPosition(s,b){
      if(disposed)return
      const render=section!==s || original
      section=s;block=b;finished=false;original=false
      if(render)draw()
      else {markState();highlight();focusPassage();save()}
    },
    onStart(){speechStatus()},
    onError(message){speechStatus(message);toast(message)}
  })
  speech.setRate(speed)
  speech.load(sections)
  playLabel()
  displayVoice()
  $('#play').onclick=()=>{
    speechStatus()
    if(status==='playing')speech.pause()
    else if(status==='paused'){speechStatus('Starting speech…');speech.resume()}
    else {speechStatus('Starting speech…');releaseChosen();speech.play(section,block)}
  }
  $('#mark').onclick=()=>{
    const removing=book.bookmarks.some(isMarked)
    const current=sections[section]
    const label=current.title+(current.blocks[block]?' · '+current.blocks[block].text.slice(0,160):'')
    book.bookmarks=removing?book.bookmarks.filter(m=>!isMarked(m)):[{section,block,label},...book.bookmarks]
    markState()
    save({bookmarks:book.bookmarks,bookmarkChanges:[{section,block,label,remove:removing}]})
    toast(removing?'Bookmark removed':'Bookmark saved')
  }
  async function renderOriginal(canvas,s) {
    try {
      documentTask??=openPdf(book.blob)
      const doc=await documentTask
      if(disposed||!canvas.isConnected)return
      await doc.render(s+1,canvas,content.clientWidth)
    } catch(e){
      if(canvas.isConnected)canvas.replaceWith('Unable to display the original page. '+e.message)
    }
  }
  function draw(persist=true) {
    const current=sections[section]
    const scan=!current.blocks.length
    const showCanvas=pdf && (original||scan)
    if(pdf){
      $('#original').textContent=showCanvas?'Text':'Original'
      $('#original').disabled=scan
    }
    $('#location').textContent=(pdf?'Page ':'')+(section+1)+' / '+sections.length
    $('#prev').disabled=section===0
    $('#next').disabled=section===sections.length-1
    $('#play').disabled=scan
    content.classList.toggle('pdf',showCanvas)
    content.style.fontSize=font+'px'
    content.innerHTML='<div class="eyebrow">'+pageLabel+' '+(section+1)+' of '+sections.length+'</div>'+
      (!pdf?'<h1>'+esc(current.title)+'</h1>':'')+
      (book.demo?'<p class="fine">Sample reader · Progress stays in this tab. No cloud book is added.</p>':'')+
      (format==='EPUB'?'<p class="fine">Text-only EPUB reader. Images and original layout are not shown; original file is preserved.</p>':'')+
      (source?'<aside class="fine">'+esc(source.licenseLabel)+' · <a href="'+esc(source.source)+'" target="_blank" rel="noopener noreferrer">Official source</a> · <a href="'+esc(source.license)+'" target="_blank" rel="noopener noreferrer">License</a>'+(source.id.startsWith('pg84-')?'<p>'+esc(gutenbergNotice)+' The full terms are also included in the retained original.</p>':'')+'</aside>':'')+
      (scan?'<p class="fine">This page has no selectable text. Read aloud is unavailable here.</p>':'')+
      (showCanvas?'<canvas aria-label="Original page"></canvas>':current.blocks.map((b,i)=>{
        const tag=({quote:'blockquote',code:'pre',h2:'h2',h3:'h3'})[b.type] || 'p'
        return '<'+tag+' data-block="'+i+'">'+(b.type==='li'?'• ':'')+esc(b.text)+'</'+tag+'>'
      }).join(''))+
      '<div class="end">'+(section+1===sections.length?'<button id="finish" class="secondary">'+
        (finished?icon('Check')+' Finished · Read again':'Mark finished')+'</button>':
        '<button id="continue" class="secondary">Next '+pageLabel.toLowerCase()+' '+icon('ArrowRight')+'</button>')+'</div>'
    if(showCanvas) renderOriginal($('canvas'),section)
    if($('#continue'))$('#continue').onclick=()=>move(section+1)
    if($('#finish'))$('#finish').onclick=()=>{
      if(finished)return move(0,0,false)
      finished=true;speech.stop();save();back()
    }
    window.scrollTo(0,0)
    if(block){focusPassage(true);content.querySelector('[data-block="'+block+'"]')?.classList.add('chosen')}
    markState();highlight();if(persist)save()
  }
  function move(s,b=0,keepPlaying=true) {
    const play=keepPlaying && status==='playing'
    speech.stop()
    section=s;block=b;finished=false
    draw()
    if(play)speech.play(s,b)
  }
  $('#prev').onclick=()=>move(section-1)
  $('#next').onclick=()=>move(section+1)
  if(pdf)$('#original').onclick=()=>{speech.stop();original=!original;remember('pdf-original-'+id,String(original));draw(false)}
  content.onclick=e=>{
    const item=e.target.closest('[data-block]')
    if(!item||getSelection()?.toString())return
    block=+item.dataset.block
    if(status==='playing')speech.play(section,block)
    else {
      speech.stop()
      content.querySelector('.chosen')?.classList.remove('chosen')
      item.classList.add('chosen')
      markState();save()
    }
  }
  let scrolling
  function onScroll(){
    cancelAnimationFrame(scrolling)
    scrolling=requestAnimationFrame(()=>{
      if(disposed||status!=='idle'||original||finished||$('#dialog').open)return
      const items=content.querySelectorAll('[data-block]')
      if(!items.length)return
      let index=0
      // The first paragraph not yet scrolled past is the resume point.
      while(index<items.length-1 && items[index].getBoundingClientRect().bottom<90)index++
      if(index!==block && !items[block]?.classList.contains('chosen')){
        block=index;markState();save()
      }
    })
  }
  function releaseChosen(){content.querySelector('.chosen')?.classList.remove('chosen')}
  function onKey(event){
    if(['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' '].includes(event.key)) releaseChosen()
  }
  window.addEventListener('keydown',onKey)
  window.addEventListener('scroll',onScroll)
  window.addEventListener('wheel',releaseChosen)
  window.addEventListener('touchmove',releaseChosen)
  cleanup=()=>{
    disposed=true
    speech.destroy()
    documentTask?.then(doc=>doc.destroy()).catch(()=>{})
    window.removeEventListener('keydown',onKey)
    window.removeEventListener('scroll',onScroll)
    window.removeEventListener('wheel',releaseChosen)
    window.removeEventListener('touchmove',releaseChosen)
    cancelAnimationFrame(scrolling)
  }
  $('#contents').onclick=$('#location').onclick=()=>{
    modal('Contents','<input type="search" id="find" aria-label="Search in book" placeholder="Search in this book"><div id="results"></div>')
    function results(){
      const normalize=text=>text.replace(/\s+/gu,' ').trim()
      const q=normalize($('#find').value).toLowerCase()
      const hits=[]
      for(const [s,part] of sections.entries()){
        if(!q || normalize(part.title).toLowerCase().includes(q))hits.push({s,b:0,label:part.title})
        if(!q)continue
        // A phrase may span two bookmark targets. Open its first passage.
        const blocks=part.blocks.map(item=>normalize(item.text))
        const text=blocks.join(' ')
        const folded=text.toLowerCase()
        let at=folded.indexOf(q), start=0
        for(const [b,line] of blocks.entries()){
          if(at<0 || hits.length>=100)break
          start+=line.toLowerCase().length+1
          if(at>=start)continue
          hits.push({s,b,label:text.slice(Math.max(0,at-28),at+90)})
          at=folded.indexOf(q,start)
        }
        if(hits.length>=100)break
      }
      $('#results').innerHTML=hits.map(({s,b,label})=>'<button class="option" data-s="'+s+'" data-b="'+b+'"><span>'+(s+1)+'</span>'+esc(label)+'</button>').join('')||
        '<p>No matches in the available text.</p>'
    }
    $('#find').oninput=results
    $('#results').onclick=e=>{
      const item=e.target.closest('button')
      if(!item)return
      close();original=false;move(+item.dataset.s,+item.dataset.b,false)
      content.querySelector('[data-block="'+block+'"]')?.classList.add('chosen')
    }
    results()
  }
  $('#appearance').onclick=()=>{
    modal('Reading settings','<label>Text size</label><div class="row">'+button('smaller','Minus','Smaller')+
      '<span id="font">'+font+' px</span>'+button('larger','Plus','Larger')+'</div>'+
      '<label>Page color</label><div class="row themes">'+['light','sepia','dark'].map(t=>'<button data-paper="'+t+'" aria-pressed="'+(t===theme)+'" class="secondary">'+t+'</button>').join('')+'</div>')
    const resize=delta=>{
      font=Math.max(16,Math.min(32,font+delta));remember('text-size',font)
      $('#font').textContent=font+' px';content.style.fontSize=font+'px'
    }
    $('#smaller').onclick=()=>resize(-1)
    $('#larger').onclick=()=>resize(1)
    document.querySelectorAll('[data-paper]').forEach(el=>el.onclick=()=>{
      theme=el.dataset.paper;remember('paper',theme);document.body.dataset.theme=theme
      $('.themes [aria-pressed="true"]')?.setAttribute('aria-pressed','false');el.setAttribute('aria-pressed','true')
    })
  }
  function populate(){
    $('#voices').innerHTML='<option value="">Automatic · local voices only</option>'+voices.map(v=>
      '<option value="'+esc(v.voiceURI)+'">'+esc(v.name)+' ('+esc(v.lang)+')'+(v.localService?'':' · online')+'</option>').join('')
    $('#voices').value=voiceUri
    $('#voice-count').textContent=voices.filter(v=>v.localService).length+' local device voices · '+voices.filter(v=>!v.localService).length+' online voices.'
  }
  function setVoice(value){voiceUri=value;speech.setVoice(value);close()}
  function voiceMenu(){
    modal('Voice and speed','<label>Speaking voice<select id="voices"></select></label><label>Speed<select id="rate">'+
      [0.5,0.75,1,1.25,1.5,1.75,2].map(n=>'<option value="'+n+'">'+n+'×</option>').join('')+'</select></label>'+
      '<p id="voice-count" class="fine"></p><p>Local voices use your device. Online voices can send text to their provider. Your browser controls which voices are available.</p>')
    populate()
    $('#rate').value=String(speed)
    $('#rate').onchange=e=>{speed=+e.target.value;speech.setRate(speed);remember('speed',speed);displayVoice()}
    $('#voices').onchange=e=>{
      const value=e.target.value
      if(value && !voices.find(v=>v.voiceURI===value)?.localService){
        modal('Use an online voice?','<p>Your browser may send the text of this book to the voice provider. This choice lasts until you close the book.</p><div class="row"><button class="secondary" id="cancel">Cancel</button><button class="primary" id="allow">Allow online voice</button></div>')
        $('#cancel').onclick=voiceMenu
        $('#allow').onclick=()=>setVoice(value)
      }else setVoice(value)
    }
  }
  $('#voice').onclick=voiceMenu
  // Reopening an existing resume point is not a new movement. In particular,
  // stale offline pins must not overwrite a newer cross-device position simply on open.
  draw((!book.lastRead&&!book.pinned)||!!position)
}
