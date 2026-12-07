// خادم مولدتي – حسابات منفصلة، تخزين PostgreSQL (DATABASE_URL) أو ملف للتشغيل المحلي
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000;
const DIR=process.env.DATA_DIR||path.join(__dirname,'data');
const FILE=path.join(DIR,'db.json');
const DBURL=process.env.DATABASE_URL;
const pool=DBURL?new (require('pg').Pool)({connectionString:DBURL,ssl:/\.render\.com/.test(DBURL)?{rejectUnauthorized:false}:false}):null;

// مخزن مفتاح/قيمة بسيط
let mem={};
const wf=()=>{fs.mkdirSync(DIR,{recursive:true});const t=FILE+'.tmp';fs.writeFileSync(t,JSON.stringify(mem));fs.renameSync(t,FILE)};
const kv=pool?{
  get:async k=>{const r=await pool.query('select v from kv where k=$1',[k]);return r.rows[0]&&r.rows[0].v},
  set:async(k,v)=>{await pool.query('insert into kv(k,v) values($1,$2) on conflict(k) do update set v=$2',[k,JSON.stringify(v)])},
  del:async k=>{await pool.query('delete from kv where k=$1',[k])}
}:{get:async k=>mem[k],set:async(k,v)=>{mem[k]=v;wf()},del:async k=>{delete mem[k];wf()}};

let SECRET;
const load=async()=>{
  if(pool){
    await pool.query('create table if not exists kv(k text primary key,v jsonb)');
    if(!(await kv.get('legacy_checked'))){ // بيانات النسخة القديمة (حساب واحد) تذهب لأول مستخدم
      try{const r=await pool.query('select version,state from app_state where id=1');if(r.rows[0]&&r.rows[0].state)await kv.set('legacy',r.rows[0])}catch(e){}
      await kv.set('legacy_checked',true);
    }
  }else{
    try{const f=JSON.parse(fs.readFileSync(FILE,'utf8'));mem=f.state!==undefined?{legacy:{version:f.version,state:f.state}}:f}catch(e){}
  }
  SECRET=process.env.SECRET||await kv.get('secret');
  if(!SECRET){SECRET=crypto.randomBytes(32).toString('hex');await kv.set('secret',SECRET)}
};

const b64=b=>Buffer.from(b).toString('base64url');
const sign=s=>crypto.createHmac('sha256',SECRET).update(s).digest('base64url');
const token=id=>{const p=b64(JSON.stringify({id,exp:Date.now()+90*864e5}));return p+'.'+sign(p)};
const who=req=>{
  const t=(req.headers.authorization||'').replace('Bearer ','');const [p,s]=t.split('.');
  if(!p||!s||sign(p)!==s)return null;
  try{const j=JSON.parse(Buffer.from(p,'base64url'));return j.exp>Date.now()?j.id:null}catch(e){return null}
};
const hash=(pw,salt)=>new Promise((ok,no)=>crypto.scrypt(pw,salt,32,(e,k)=>e?no(e):ok(k.toString('hex'))));
const hits={};const limited=ip=>{const n=Date.now(),a=(hits[ip]||[]).filter(t=>n-t<6e4);a.push(n);hits[ip]=a;return a.length>10};

const TYPES={'.webmanifest':'application/manifest+json','.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const send=(res,c,b,t='application/json; charset=utf-8')=>{res.writeHead(c,{'Content-Type':t,'Cache-Control':'no-store'});res.end(typeof b==='string'||Buffer.isBuffer(b)?b:JSON.stringify(b))};
const body=(req,max=20e6)=>new Promise((ok,no)=>{let b='';req.on('data',c=>{b+=c;if(b.length>max){req.destroy();no(new Error('big'))}});req.on('end',()=>{try{ok(JSON.parse(b||'{}'))}catch(e){no(e)}});req.on('error',no)});
const uname=u=>String(u||'').trim().toLowerCase();

const api=async(req,res,url)=>{
  const ip=req.socket.remoteAddress;
  if(url==='/api/register'||url==='/api/login'){
    if(req.method!=='POST')return send(res,405,{error:'method'});
    if(limited(ip))return send(res,429,{error:'محاولات كثيرة، انتظر دقيقة'});
    const j=await body(req,1e4),u=uname(j.u),p=String(j.p||'');
    if(url==='/api/register'){
      if(u.length<3||u.length>40||p.length<6)return send(res,400,{error:'اسم المستخدم 3 أحرف على الأقل وكلمة السر 6 أحرف على الأقل'});
      if(await kv.get('user:'+u))return send(res,409,{error:'اسم المستخدم مستخدم'});
      const id=crypto.randomUUID(),salt=crypto.randomBytes(16).toString('hex');
      await kv.set('user:'+u,{id,salt,h:await hash(p,salt)});
      let st={version:0,state:null};const lg=await kv.get('legacy');
      if(lg){st=lg;await kv.del('legacy')}
      await kv.set('state:'+id,st);
      return send(res,200,{token:token(id)});
    }
    const r=await kv.get('user:'+u);
    if(!r||await hash(p,r.salt)!==r.h)return send(res,401,{error:'اسم المستخدم أو كلمة السر خاطئة'});
    return send(res,200,{token:token(r.id)});
  }
  const id=who(req);if(!id)return send(res,401,{error:'auth'});
  if(url==='/api/state'&&req.method==='GET')return send(res,200,(await kv.get('state:'+id))||{version:0,state:null});
  if(url==='/api/state'&&req.method==='PUT'){
    const j=await body(req),cur=(await kv.get('state:'+id))||{version:0};
    const n={version:cur.version+1,state:j.state};await kv.set('state:'+id,n);return send(res,200,{version:n.version});
  }
  if(url==='/api/delete'&&req.method==='POST'){
    if(limited(ip))return send(res,429,{error:'محاولات كثيرة، انتظر دقيقة'});
    const j=await body(req,1e4),u=uname(j.u),r=await kv.get('user:'+u);
    if(!r||r.id!==id||await hash(String(j.p||''),r.salt)!==r.h)return send(res,401,{error:'كلمة السر خاطئة'});
    await kv.del('user:'+u);await kv.del('state:'+id);return send(res,200,{ok:true});
  }
  send(res,404,{error:'not found'});
};

const server=http.createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(url.startsWith('/api/'))return api(req,res,url).catch(e=>{console.error(e);send(res,500,{error:'server'})});
  if(url==='/health')return send(res,200,'ok','text/plain');
  const f=path.join(__dirname,'public',url==='/'?'index.html':url);
  if(!f.startsWith(path.join(__dirname,'public')))return send(res,403,'forbidden','text/plain');
  fs.readFile(f,(e,d)=>e?send(res,404,'not found','text/plain'):send(res,200,d,TYPES[path.extname(f)]||'application/octet-stream'));
});
// لا نستمع قبل تحميل البيانات
load().then(()=>server.listen(PORT,()=>console.log('Mawladati running on :'+PORT))).catch(e=>{console.error('DB load failed',e);process.exit(1)});
