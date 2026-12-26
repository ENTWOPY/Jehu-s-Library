// 2026-12-26. Original vector illustrations with repeatable linework.
import { writeFileSync } from 'node:fs'
let seed = 29123
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
const repeat = (n, fn) => Array.from({length:n}, (_,i)=>fn(i)).join('')
const f = n => Math.round(n*10)/10
const dot = (x,y,r,c) => '<circle cx="'+f(x)+'" cy="'+f(y)+'" r="'+f(r)+'" fill="'+c+'"/>'
const path = (d,c='none',attrs='') => '<path d="'+d+'" fill="'+c+'" '+attrs+'/>'
const stroke = (d,c,w=1) => path(d,'none','stroke="'+c+'" stroke-width="'+w+'"')
const group = (attrs,children)=>'<g '+attrs+'>'+children+'</g>'
const svg = (name,w,h,art) => writeFileSync('public/'+name+'.svg','<!-- 2026-12-26 --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+h+'">'+art+'</svg>')
function ridge(points, color, height=300, noise=2) {
  function segment(x,y,u,v,n) {
    if (u-x<4) return 'L'+f(u)+' '+f(v)
    const a=(x+u)/2, b=(y+v)/2+(random()-.5)*n
    return segment(x,y,a,b,n*.7)+segment(a,b,u,v,n*.7)
  }
  return path('M'+points[0].join(' ')+points.slice(1).map(([x,y],i)=>segment(...points[i],x,y,noise*4)).join('')+
    'V'+height+'H'+points[0][0]+'Z',color)
}
function pine(x,y,h,c) {
  const edge = side => repeat(13,i=>{
    const a=(.09+i*.067)
    return 'L'+f(x+side*h*a*(.144+random()*.096))+' '+f(y-h*(1-a-.05))+'L'+
      f(x+side*h*a*(.07+random()*.052))+' '+f(y-h*(1-a))
  })
  return path('M'+f(x)+' '+f(y-h)+edge(-1)+'L'+f(x-h*.014)+' '+f(y)+'h'+f(h*.028)+'L'+f(x)+' '+f(y-h)+edge(1)+'L'+f(x)+' '+f(y-.16*h)+'Z',c)
}
const birds = (x,y,scale,c) => group('transform="translate('+x+' '+y+') scale('+scale+')"',[[0,0,1],[30,-17,.7],[-21,-25,.5],[46,12,.6],[-58,7,.38]].map(([a,b,k])=>
  group('transform="translate('+a+' '+b+') scale('+k+')"',path('M-11 -5Q-4 -5 0 0Q5 -6 13 -5Q5 -4 0 3Q-5 -4 -11 -5',c))).join(''))
const sun = '#e19252'
let art = '<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#d3ded5"/><stop offset=".68" stop-color="#f9ebc9"/><stop offset="1" stop-color="#e6dcb9"/></linearGradient><linearGradient id="fade"><stop offset=".34" stop-color="#eeeede"/><stop offset=".65" stop-color="#eeeede" stop-opacity="0"/></linearGradient></defs>'
art += path('M0 0H1200V300H0Z','url(#sky)')+dot(893,109,65,'#eaa465')
art += group('opacity=".4"',repeat(22,i=>{const x=f(400+random()*800),y=f(45+random()*105);return path('M'+x+' '+y+'q60 -9 130 0q-52 3 -130 0','#fff5d6')}))
art += ridge([[0,140],[520,134],[640,77],[722,136],[795,114],[886,156],[1020,105],[1133,69],[1200,90]],'#c4c7ab',226,6)
art += ridge([[0,154],[473,111],[625,123],[710,167],[768,149],[888,185],[1056,116],[1200,60]],'#97ae9d',226,5)
art += ridge([[0,125],[450,102],[583,151],[656,136],[786,190],[902,206],[1008,164],[1100,143],[1200,100]],'#688e83',227,4)
art += path('M0 211H1200V300H0Z','#c5d1b9')
art += repeat(168,i=>{const x=f(random()*850+360),y=f(212+random()*88);return stroke('M'+x+' '+y+'h'+f(2+random()*65),Math.abs(890-x)<60?'#fae6b7':i%3?'#afc5b1':'#ebdfbf',f(.4+random()*1.6))})
art += ridge([[0,160],[509,140],[652,171],[690,189],[756,198],[827,216]],'#426f64',218,3)
art += ridge([[927,212],[1027,177],[1114,137],[1200,98]],'#37665c',214,4)
art += birds(759,85,1,'#334f48')
art += path('M866 239h39l-7 5h-25Z M887 236v-40l-19 40Z','#345750')+path('M890 237v-35l13 35Z','#fff8db')
for (const [c,a,b,base,slope] of [['#275747',853,1210,326,.53],['#214e41',288,741,145,-.40],['#163f35',1010,1210,311,.33]]) {
  const y=x=>base-(x-a)*slope+Math.sin(x/38)*8
  art+=ridge(Array.from({length:11},(_,i)=>{const x=a+(b-a)*i/10;return [x,f(y(x))]}),c,305,3)
  art+=repeat(58,i=>{const x=a+(b-a)*random();return pine(x,y(x)+5,(14+random()*84)*(.12+.9*(slope>0?(x-a)/(b-a):(b-x)/(b-a))),c)})
}
art += pine(1150,275,220,'#163f35')+pine(1086,283,145,'#163f35')+path('M0 0H1200V300H0Z','url(#fade)')
svg('landscape',1200,300,art)

const gold='#e6bf7c', ivory='#fff0c9'
const cover=(i,base,art)=>svg('cover-'+i,300,430,path('M0 0H300V430H0Z',base)+art)
art=repeat(132,i=>dot(12+random()*285,random()*430,random()*1.5,gold))
art+=group('transform="rotate(-28 150 275)"',repeat(8,i=>'<ellipse cx="150" cy="275" rx="'+(62+i*19)+'" ry="'+(19+i*8)+'" fill="none" stroke="'+gold+'" opacity=".72"/>')+dot(39,235,9,gold)+dot(244,310,6,ivory))
art+=dot(150,275,48,gold)+dot(166,263,46,'#192e47')+path('M244 178l2 11 10 3-10 2-2 11-2-11-10-2 10-3Z',ivory)
cover(0,'#192e47',art)
art=dot(155,262,76,'#ffd78e')+repeat(20,i=>stroke('M0 '+(255+5*i)+'h300','#bd5435',i*.16+1))
const sands=['#e79457','#d87545','#ba4a2a','#953828','#662b27','#452622']
art+=sands.map((c,i)=>path('M0 '+(235+31*i)+'Q75 '+(304+20*i+Math.sin(i)*65)+' 160 '+(285+22*i)+'T310 '+(275+25*i)+'V430H0Z',c)).join('')
cover(1,'#bd5435',art)
art=dot(154,263,75,'#edce8b')+birds(218,177,.64,'#e9c789')
for(let i=0;i<4;i++){
 const c=['#6a916c','#477459','#245341','#10362c'][i]
 const y=x=>300+36*i+Math.cos(x/57+i*.75)*35
 art+=ridge(Array.from({length:11},(_,n)=>[n*30,f(y(n*30))]),c,430,2)
 art+=repeat(38,()=>{const x=random()*300;return pine(x,y(x)+7,(14+random()*70)*(i+2)/5,c)})
}
art+=pine(45,458,242,'#10362c')+pine(262,437,186,'#10362c')
cover(2,'#245344',art)
art=dot(195,238,52,'#db7049')+birds(90,200,.8,'#1a4c65')
art+=repeat(33,i=>{const y=285+i*5, wave='M-5 '+y+'q70 '+f(Math.sin(i*.25)*46)+' 156 -16t160 -9';return path(wave+'V435H-5Z',i<12?'#528997':i<20?'#245e79':'#163f5a')+stroke(wave,'#f6e7bd',1.4)})
art+=path('M108 303h48l-9 6h-30Z M134 298V227l-27 71Z','#153f57')+path('M137 298V235l17 63Z','#fffbde')
cover(3,'#eddcb7',art)
