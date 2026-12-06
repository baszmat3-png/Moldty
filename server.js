// خادم مولدتي – بدون أي مكتبات خارجية
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||3000;
const DIR=process.env.DATA_DIR||path.join(__dirname,'data');
const FILE=path.join(DIR,'db.json');
fs.mkdirSync(DIR,{recursive:true});
let db={version:0,state:null};
try{db=JSON.parse(fs.readFileSync(FILE,'utf8'))}catch(e){}
const persist=()=>{const t=FILE+'.tmp';fs.writeFileSync(t,JSON.stringify(db));fs.renameSync(t,FILE)};
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const send=(res,c,b,t='application/json; charset=utf-8')=>{res.writeHead(c,{'Content-Type':t,'Cache-Control':'no-store'});res.end(b)};
http.createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(url==='/api/state'&&req.method==='GET')return send(res,200,JSON.stringify(db));
  if(url==='/api/state'&&req.method==='PUT'){
    let body='';req.on('data',c=>{body+=c;if(body.length>20e6)req.destroy()});
    req.on('end',()=>{try{const j=JSON.parse(body);db={version:db.version+1,state:j.state};persist();send(res,200,JSON.stringify({version:db.version}))}catch(e){send(res,400,'{"error":"bad json"}')}});
    return;
  }
  if(url==='/health')return send(res,200,'ok','text/plain');
  let f=path.join(__dirname,'public',url==='/'?'index.html':url);
  if(!f.startsWith(path.join(__dirname,'public')))return send(res,403,'forbidden','text/plain');
  fs.readFile(f,(e,d)=>e?send(res,404,'not found','text/plain'):send(res,200,d,TYPES[path.extname(f)]||'application/octet-stream'));
}).listen(PORT,()=>console.log('Mawladati running on :'+PORT));
