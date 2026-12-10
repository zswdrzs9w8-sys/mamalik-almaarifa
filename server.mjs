import http from 'node:http';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createMatch,applyAction,publicState,GameRuleError} from './game.mjs';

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

export function createServer(){
 const rooms=new Map();
 return http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   if(req.method==='POST'&&url.pathname==='/api/create'){
    const body=await readBody(req);
    let room;
    do{room=randomBytes(4).toString('hex').toUpperCase()}while(rooms.has(room));
    const token=randomUUID();
    const game=createMatch(body,room);
    rooms.set(room,{token,game});
    return json(res,200,{room,token,state:publicState(game)});
   }
   const parts=url.pathname.match(/^\/api\/([A-Z0-9]+)\/(state|action)$/);
   if(parts){
    const [,room,route]=parts;
    const record=rooms.get(room);
    if(!record)return json(res,404,{error:'الغرفة غير موجودة'});
    if(req.method==='GET'&&route==='state')return json(res,200,publicState(record.game,Date.now(),req.headers['x-host-token']===record.token));
    if(req.method==='POST'&&route==='action'){
     if(req.headers['x-host-token']!==record.token)return json(res,403,{error:'التحكم متاح للحكم'});
     applyAction(record.game,await readBody(req));
     return json(res,200,publicState(record.game,Date.now(),true));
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
