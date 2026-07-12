const http=require('http'),fs=require('fs'),path=require('path');
const root='F:\\Codex-workspace\\make-money';
const mime={
  '.html':'text/html','.css':'text/css','.js':'application/javascript',
  '.wasm':'application/wasm','.tflite':'application/octet-stream',
  '.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml',
  '.json':'application/json','.data':'application/octet-stream'
};
http.createServer((req,res)=>{
  let fp=path.join(root,req.url==='/'?'index.html':req.url);
  fs.readFile(fp,(err,data)=>{
    if(err){res.writeHead(404);res.end('Not Found');return}
    res.writeHead(200,{'Content-Type':mime[path.extname(fp)]||'text/plain','Cache-Control':'no-cache'});
    res.end(data);
  })
}).listen(8091,()=>console.log('http://localhost:8091'))
