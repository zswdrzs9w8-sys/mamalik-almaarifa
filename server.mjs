import http from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createMatch,applyAction,advanceSideTime,publicState,GameRuleError} from './game.mjs';
import {loadMatch,saveMatch} from './match-save.mjs';

const publicFiles=new Set([
 'index.html','display.html','app.js','display.js','ui.js','sound.js',
 'style.css','animations.css','visuals.css','projection.css','world-map-v2.png'
]);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
 '.js':'text/javascript; charset=utf-8','.png':'image/png'};
const json=(res,status,data)=>{
 res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
 res.end(JSON.stringify(data));
};
async function readBody(req){
 req.setEncoding('utf8');
 let raw='';
 for await(const chunk of req){
  raw+=chunk;
  if(raw.length>60000)throw new GameRuleError('الطلب كبير جدًا',413);
 }
 try{
  const value=JSON.parse(raw||'{}');
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();
  return value;
 }catch{throw new GameRuleError('تعذر قراءة الطلب')}
}

const roomCode=token=>createHash('sha256').update(token).digest('hex').slice(0,24).toUpperCase();
const judgeState=(game,now=Date.now())=>({...publicState(game,now),save:saveMatch(game)});

export function createServer(){
 const rooms=new Map();
 return http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(req.method==='POST'&&url.pathname==='/api/create'){
    const body=await readBody(req);
    const token=randomBytes(32).toString('hex');
    const room=roomCode(token);
    const game=createMatch(body,room);
    rooms.set(room,{token,game});
    return json(res,200,{room,token,state:judgeState(game)});
   }
   const restore=url.pathname.match(/^\/api\/([A-F0-9]{24})\/restore$/);
   if(req.method==='POST'&&restore){
    const [,room]=restore;
    const token=req.headers['x-host-token'];
    if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||roomCode(token)!==room){
     return json(res,403,{error:'استعادة المباراة متاحة للحكم'});
    }
    const body=await readBody(req);
    let record=rooms.get(room);
    if(record&&record.token!==token)return json(res,403,{error:'استعادة المباراة متاحة للحكم'});
    if(!record){
     record={token,game:loadMatch(body.save,room)};
     rooms.set(room,record);
    }
    const now=Date.now();
    advanceSideTime(record.game,now);
    return json(res,200,judgeState(record.game,now));
   }
   const parts=url.pathname.match(/^\/api\/([A-Z0-9]+)\/(state|action)$/);
   if(parts){
    const [,room,route]=parts;
    const record=rooms.get(room);
    if(!record)return json(res,404,{error:'الغرفة غير موجودة'});
    if(req.method==='GET'&&route==='state'){
     const now=Date.now();
     advanceSideTime(record.game,now);
     return json(res,200,publicState(record.game,now));
    }
    if(req.method==='POST'&&route==='action'){
     if(req.headers['x-host-token']!==record.token)return json(res,403,{error:'التحكم متاح للحكم'});
     applyAction(record.game,await readBody(req));
     return json(res,200,judgeState(record.game));
    }
    return json(res,405,{error:'طريقة الطلب غير متاحة'});
   }
   const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
   if(!publicFiles.has(name))return json(res,404,{error:'الصفحة غير موجودة'});
   const data=await readFile(new URL(name,import.meta.url));
   res.writeHead(200,{'content-type':mime[extname(name)],'cache-control':'no-cache'});
   res.end(data);
  }catch(error){
   if(error instanceof GameRuleError)return json(res,error.status,{error:error.message});
   console.error(error);
   json(res,500,{error:'تعذر إكمال الطلب'});
  }
 });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const server=createServer();
 server.listen(Number(process.env.PORT??3000),()=>console.log(`ممالك المعرفة http://localhost:${server.address().port}`));
}
