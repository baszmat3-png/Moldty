// خادم مولدتي – بدون أي مكتبات خارجية
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||3000;
const DIR=process.env.DATA_DIR||path.join(__dirname,'data');
const FILE=path.join(DIR,'db.json');
// إذا وُجد DATABASE_URL تُحفظ البيانات في PostgreSQL، وإلا في الملف (للتشغيل المحلي)
const DBURL=process.env.DATABASE_URL;
const pool=DBURL?new (require('pg').Pool)({connectionString:DBURL,ssl:/\.render\.com/.test(DBURL)?{rejectUnauthorized:false}:false}):null;
if(!pool)fs.mkdirSync(DIR,{recursive:true});
let db={version:0,state:null};
const load=async()=>{
  if(pool){
    await pool.query('create table if not exists app_state(id int primary key,version int not null,state jsonb)');
    const r=await pool.query('select version,state from app_state where id=1');
    if(r.rows[0])db={version:r.rows[0].version,state:r.rows[0].state};
  }else{try{db=JSON.parse(fs.readFileSync(FILE,'utf8'))}catch(e){}}
};
const persist=async()=>{
  if(pool)return pool.query('insert into app_state(id,version,state) values(1,$1,$2) on conflict(id) do update set version=$1,state=$2',[db.version,JSON.stringify(db.state)]);
  const t=FILE+'.tmp';fs.writeFileSync(t,JSON.stringify(db));fs.renameSync(t,FILE);
};
const TYPES={'.webmanifest':'application/manifest+json','.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const send=(res,c,b,t='application/json; charset=utf-8')=>{res.writeHead(c,{'Content-Type':t,'Cache-Control':'no-store'});res.end(b)};
const server=http.createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(url==='/api/state'&&req.method==='GET')return send(res,200,JSON.stringify(db));
  if(url==='/api/state'&&req.method==='PUT'){
    let body='';req.on('data',c=>{body+=c;if(body.length>20e6)req.destroy()});
    req.on('end',async()=>{let j;try{j=JSON.parse(body)}catch(e){return send(res,400,'{"error":"bad json"}')}
      try{db={version:db.version+1,state:j.state};await persist();send(res,200,JSON.stringify({version:db.version}))}catch(e){console.error(e);send(res,500,'{"error":"save failed"}')}});
    return;
  }
  if(url==='/health')return send(res,200,'ok','text/plain');
  let f=path.join(__dirname,'public',url==='/'?'index.html':url);
  if(!f.startsWith(path.join(__dirname,'public')))return send(res,403,'forbidden','text/plain');
  fs.readFile(f,(e,d)=>e?send(res,404,'not found','text/plain'):send(res,200,d,TYPES[path.extname(f)]||'application/octet-stream'));
});
// لا نستمع قبل تحميل البيانات، حتى لا يكتب العميل حالة فارغة فوق البيانات الحقيقية
load().then(()=>server.listen(PORT,()=>console.log('Mawladati running on :'+PORT))).catch(e=>{console.error('DB load failed',e);process.exit(1)});
