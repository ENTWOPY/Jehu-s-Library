// Created: 2026-12-11. No dependencies; local experiment server with byte ranges.
const http=require('http'),fs=require('fs'),path=require('path');
http.createServer((req,res)=>{let file;try{file=path.resolve(__dirname,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));}catch{res.writeHead(400).end();return;}
 if(!file.startsWith(__dirname+path.sep)&&file!==__dirname){res.writeHead(403).end();return;}
 if(file===__dirname||file.endsWith(path.sep))file=path.join(file,'index.html');
 if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
 const size=fs.statSync(file).size,ext=path.extname(file),types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.mp3':'audio/mpeg','.md':'text/plain'};
 let start=0,end=size-1,status=200;const h={'Content-Type':types[ext]||'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':'no-cache'};
 if(req.headers.range){const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);if(!m||Number(m[1])>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();return;}start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):end;if(end<start){res.writeHead(416).end();return;}status=206;h['Content-Range']=`bytes ${start}-${end}/${size}`;}
 h['Content-Length']=end-start+1;res.writeHead(status,h);if(req.method==='HEAD')res.end();else fs.createReadStream(file,{start,end}).pipe(res);
}).listen(3000,'0.0.0.0',()=>console.log('Playback experiment listening on 3000'));
