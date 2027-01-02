import test from 'node:test'
import assert from 'node:assert/strict'
import {webkit,chromium} from 'playwright'
const engine=process.env.DISCOVERY_CHROMIUM_EXECUTABLE?chromium:webkit
const opts=engine===chromium?{executablePath:process.env.DISCOVERY_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{executablePath:process.env.DISCOVERY_WEBKIT_EXECUTABLE}
test('mobile speech refreshes voices in click and keeps diagnostic visible',{skip:process.env.MOBILE_SPEECH_E2E!=='1'},async t=>{
 const browser=await engine.launch(opts);t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 await page.addInitScript(()=>{
   const remote={name:'Online',voiceURI:'remote',localService:false,lang:'en-US'}
   const local={name:'Device',voiceURI:'local',localService:true,lang:'en-US'}
   window.voiceReady=false;window.spoken=[]
   const synth=new EventTarget()
   synth.getVoices=()=>window.voiceReady?[remote,local]:[remote]
   synth.speak=u=>{window.spoken.push({voice:u.voice.voiceURI,gesture:navigator.userActivation?.isActive});u.onerror({error:'audio-hardware'})}
   synth.cancel=()=>{}
   Object.defineProperty(window,'speechSynthesis',{value:synth})
   Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {constructor(text){this.text=text}}})
 })
 await page.goto(process.env.LIBRARY_URL||'http://127.0.0.1:4211')
 await page.locator('.book .open').first().click()
 await page.locator('#reader').waitFor()
 await page.evaluate(()=>{window.voiceReady=true})
 await page.locator('#play').click()
 assert.equal(await page.locator('#speech-status').textContent(),'Check your audio output and try again.')
 assert.ok(await page.locator('#speech-status').isVisible())
 const spoken=await page.evaluate(()=>window.spoken)
 assert.equal(spoken.length,1);assert.equal(spoken[0].voice,'local')
 if(spoken[0].gesture!==undefined)assert.equal(spoken[0].gesture,true)
 await page.locator('#voice').click()
 assert.match(await page.locator('#voice-count').textContent(),/^1 local device voices/)
 await page.getByRole('button',{name:'Close',exact:true}).click()
 await page.locator('#next').click()
 assert.match(await page.locator('#location').textContent(),/^2\s*\//)
})
test('actual platform speech reports audible-engine availability honestly',{skip:process.env.MOBILE_SPEECH_E2E!=='1'},async t=>{
 const browser=await engine.launch(opts);t.after(()=>browser.close())
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 await page.goto(process.env.LIBRARY_URL||'http://127.0.0.1:4211')
 await page.locator('.book .open').first().click();await page.locator('#reader').waitFor()
 const info=await page.evaluate(()=>({api:!!window.speechSynthesis,voices:window.speechSynthesis?.getVoices().length||0,local:window.speechSynthesis?.getVoices().filter(v=>v.localService).length||0}))
 t.diagnostic(JSON.stringify(info))
 if(!info.local){
   await page.locator('#play').click()
   assert.match(await page.locator('#speech-status').textContent(),/local voice|does not support/)
 }
})
