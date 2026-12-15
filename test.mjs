import assert from 'node:assert/strict';
import {once} from 'node:events';
import {QUESTIONS} from './questions.mjs';
import {SIDE_MISSIONS} from './side-missions.mjs';
import {correctAnswer,normalize} from './answers.mjs';
import {adjacent,advanceSideTime,applyAction,createMatch,publicState} from './game.mjs';
import {loadMatch,saveMatch} from './match-save.mjs';
import {createServer} from './server.mjs';

assert.equal(QUESTIONS.length,240);
assert.equal(new Set(QUESTIONS.map(q=>q.id)).size,240);
assert.equal(new Set(QUESTIONS.map(q=>normalize(q.text))).size,240);
for(const question of QUESTIONS){
 assert(question.source&&question.text&&question.answer);
 assert(['easy','medium','hard'].includes(question.difficulty));
 assert(correctAnswer(question.answer,question.answer,question.aliases));
}
assert.equal(SIDE_MISSIONS.length,54);
assert.equal(new Set(SIDE_MISSIONS.map(mission=>mission.id)).size,54);
const removedMissions=['sm20','sm25','sm26','sm28','sm29',...[1,3,8,11,17,18,19,20,21,24].map(i=>'sm-new-'+String(i).padStart(2,'0'))];
const historicMissions=SIDE_MISSIONS.filter(mission=>Number(mission.id.slice(7))>=25&&mission.id.startsWith('sm-new-'));
assert(!SIDE_MISSIONS.some(mission=>removedMissions.includes(mission.id)));
assert.equal(historicMissions.length,15);
assert(historicMissions.every(mission=>mission.type==='شخصية'));
assert(historicMissions.some(mission=>mission.answer==='عمر بن عبد العزيز'));
for(const mission of SIDE_MISSIONS){
 assert.equal(mission.hints.length,3);
 assert(mission.hints.every(hint=>hint.length>=75),mission.id);
}
for(const [given,answer] of [['٩','تسعة'],['تسعة','9'],['8','السنة الثامنة للهجرة'],['عثمان','عثمان بن عفان'],['عثمن بن عفان','عثمان بن عفان'],['الفاتحة','سورة الفاتحة']]){
 assert(correctAnswer(given,answer),given);
}
for(const [given,answer] of [['1','جبل أحد'],['11 نقطة','نقطة واحدة'],['عمرو','عمر بن الخطاب'],['١٩٩٩','١٩٩٨'],['ا','السعودية']]){
 assert(!correctAnswer(given,answer),given);
}

const groups=Array.from({length:4},(_,i)=>({name:`مملكة ${i+1}`,players:[`أول ${i}`,`ثاني ${i}`]}));
function match(count,settings={},single=false){
 const countries=groups.slice(0,count).map(group=>single?{...group,players:group.players.slice(0,1)}:group);
 const game=createMatch({countries,settings:{difficulty:'easy',sideInterval:0,...settings}},'TEST');
 game.lands.forEach(land=>delete land.bonus);
 const run=(action,details={},now=1000)=>applyAction(game,{action,...details},now);
 const land=()=>publicState(game).availableTargets.find(i=>game.lands[i].owner===null);
 const pick=(index=land(),now=1000)=>run('target',{index},now);
 const question=(time=1000)=>{
  pick(undefined,time);
  run('confirmPlayer',{},time);
  run('start',{},time+3000);
 };
 return {game,run,land,pick,question};
}
function reject(fn,pattern){assert.throws(fn,pattern)}

for(const [count,positions] of [[2,[14,10]],[3,[14,10,22]],[4,[14,10,2,22]]]){
 const {game,run,pick}=match(count);
 for(const [i,position] of positions.entries())assert.equal(game.lands[position].owner,i);
 assert(game.lands.every((land,i)=>land.owner===null||positions[land.owner]===i));
 assert.equal(publicState(game).lands.filter(land=>'bonus' in land).length,0);
 run('begin');
 assert.equal(game.phase,'choose');
 assert.equal(game.player,null);
 const seen=[];
 for(let step=0;step<count;step++){
  seen.push(game.turn);
  pick();
  assert.equal(game.phase,'draw');
  assert(Number.isInteger(game.player));
  reject(()=>run('start'),/غير متاح/);
  assert.equal(game.phase,'draw');
  run('confirmPlayer',{},1000);
  assert.equal(game.endsAt,4000);
  reject(()=>run('start',{},3999),/العد التمهيدي/);
  run('start',{},4000);
  assert.equal(game.phase,'question');
  assert.equal(game.endsAt,34000);
  assert.deepEqual(Object.keys(publicState(game).question),['text']);
  const originalAnswer=game.question.answer;
  run('submit',{text:'إجابة لا تطابق أي سؤال'},7000);
  assert.equal(game.lastResult.correct,false);
  if(count===2){
   assert.equal(game.phase,'steal');
   assert.equal(game.endsAt,39000);
   assert.equal(game.lastResult.answer,undefined);
   reject(()=>run('steal',{text:originalAnswer},8999),/انتقال السؤال/);
   run('steal',{text:'إجابة غير صحيحة'},10000);
  }
  assert.equal(game.phase,'choose');
  assert.equal(game.lastResult.answer,originalAnswer);
 }
 assert.deepEqual(seen,Array.from({length:count},(_,i)=>(game.startingTeam+i)%count));
 assert.equal(game.round,1);
}
{
 const {game,run,land,question}=match(2);
 run('begin');
 const target=land();
 question();
 run('submit',{text:'خطأ'},6100);
 assert.equal(publicState(game).lastResult.answer,undefined);
 const receiver=game.stealTeam;
 run('steal',{text:game.question.answer},8200);
 assert.equal(game.lands[target].owner,receiver);
 assert.equal(game.phase,'mapResult');
 assert.equal(game.bestPlayer,undefined);
 assert(game.countries[receiver].stats.every(player=>!player.correct));
}
{
 const {game,run,question,land}=match(3);
 run('begin');
 const target=land();
 question();
 game.question=QUESTIONS.find(q=>q.id==='is08');
 const stats=game.countries[game.turn].stats[game.player];
 reject(()=>run('endAnswerTime',{},33999),/اكتمال عداد/);
 reject(()=>run('submit',{},34000),/اكتب الإجابة/);
 assert.equal(publicState(game,40500).phase,'question');
 run('submit',{text:'صلاة الميت'},41000);
 assert.equal(game.phase,'choose');
 assert.equal(game.lands[target].owner,null);
 assert.equal(stats.correct,0);
 assert.equal(publicState(game).lastResult.answer,'صلاة الجنازة');
 assert.equal(publicState(game).lastLand,target);
 const newOwner=(game.turn+1)%3;
 run('adjustLand',{index:target,team:newOwner},45000);
 assert.equal(game.lands[target].owner,newOwner);
 run('adjustLand',{index:target,team:game.turn},46000);
 assert.equal(game.lands[target].owner,game.turn);
 run('adjustLand',{index:target,team:null},47000);
 assert.equal(game.lands[target].owner,null);
 reject(()=>run('adjustLand',{index:target,team:3}),/اختر مملكة/);
}
{
 const {game,run,question,land}=match(2);
 run('begin');
 const target=land();
 question();
 run('endAnswerTime',{},42000);
 assert.equal(game.phase,'steal');
 assert.equal(game.lastResult.type,'timeout');
 assert.equal(game.lastResult.answer,undefined);
 assert.equal(game.lands[target].owner,null);
 const receiver=game.stealTeam;
 reject(()=>run('endAnswerTime',{},game.endsAt-1),/اكتمال عداد/);
 run('steal',{text:game.question.answer},game.endsAt+1000);
 assert.equal(game.lands[target].owner,receiver);
 assert(game.countries.flatMap(country=>country.stats).every(stats=>stats.correct===0));
}
{
 const {game,run,question,land}=match(2);
 run('begin');
 const target=land();
 question();
 run('endAnswerTime',{},game.endsAt);
 run('endAnswerTime',{},game.endsAt);
 assert.equal(game.lastResult.type,'timeout');
 assert(game.lastResult.final);
 assert.equal(game.lands[target].owner,null);
 assert.equal(game.phase,'choose');
}
for(const bonus of ['hint','twoAnswers','consult']){
 const {game,run,land,pick}=match(3,{},true);
 run('begin');
 const chosen=land();
 game.lands[chosen].bonus=bonus;
 assert(!('bonus' in publicState(game).lands[chosen]));
 pick(chosen);
 assert.equal(game.phase,'countdown');
 assert.equal(game.player,0);
 assert.equal(game.endsAt,4000);
 assert.equal(game.lands[chosen].bonusRevealed,true);
 assert(game.bonusMessages.length);
 const prepared=game.nextQuestion;
 if(bonus==='hint'){
  assert.equal(game.hint,prepared.answer.trim()[0]);
  assert.equal(game.used.length,1);
  assert(!('nextQuestion' in publicState(game)));
 }else if(bonus==='twoAnswers')assert.equal(game.twoAnswers,true);
 else assert.equal(game.consulting,true);
 reject(()=>run('confirmPlayer'),/غير متاح/);
 run('start',{},4000);
 if(prepared)assert.equal(game.question.id,prepared.id);
 assert.equal(game.used.length,1);
 reject(()=>run('helper',{helper:bonus},6500),/غير متاح/);
 const payload=bonus==='twoAnswers'?{text:'خطأ',text2:game.question.answer}:{text:game.question.answer};
 run('submit',payload,7000);
 assert.equal(game.lastResult.correct,true);
 assert.equal(game.mapUntil,14000);
 reject(()=>run('continue',{},13999),/الخريطة معروضة/);
 run('continue',{},14000);
 assert.equal(game.phase,'choose');
 assert.equal(game.hint,null);
 assert.equal(game.twoAnswers,false);
 assert.equal(game.consulting,false);
}
{
 const {game,run,pick}=match(3);
 run('begin');
 const first=publicState(game).availableTargets.find(i=>game.lands[i].owner===null&&game.lands.some((l,j)=>l.owner===null&&adjacent(i,j)));
 const second=game.lands.findIndex((l,i)=>l.owner===null&&adjacent(first,i));
 game.lands[first].bonus='double';
 game.lands[second].bonus='hint';
 pick(first);
 assert.equal(game.phase,'doubleChoose');
 assert.equal(game.player,null);
 assert.match(game.bonusMessages[0],/دبلها/);
 reject(()=>run('armDouble'),/غير متاح/);
 reject(()=>pick(first),/ملاصقة/);
 pick(second);
 assert.deepEqual(game.targets,[first,second]);
 assert.equal(game.phase,'draw');
 assert.equal(game.hint,game.nextQuestion.answer.trim()[0]);
 run('confirmPlayer',{},1000);
 run('start',{},4000);
 run('submit',{text:game.question.answer},7000);
 assert([first,second].every(i=>game.lands[i].owner===game.turn));
}
{
 const {game,run,land,pick}=match(3,{},true);
 run('begin');
 const first=land();
 const other=(game.turn+1)%3;
 game.lands.forEach((tile,i)=>{if(adjacent(first,i)&&tile.owner===null)tile.owner=other});
 game.lands[first].bonus='double';
 pick(first);
 assert.equal(game.phase,'countdown');
 assert.deepEqual(game.targets,[first]);
 assert.match(game.bonusMessages.at(-1),/لا توجد أرض محايدة ملاصقة/);
}
for(const outcome of ['attack','defend','nobody','timeout']){
 const {game,run,pick}=match(3);
 run('begin');
 const attacker=game.turn,defender=(game.turn+1)%3;
 const target=publicState(game).availableTargets.find(i=>game.lands[i].owner===null);
 game.lands[target].owner=defender;
 pick(target);
 run('confirmPlayer');
 run('start',{},4000);
 assert.equal(game.phase,'duel');
 assert.equal(game.endsAt,24000);
 assert(!publicState(game).question.answer);
 reject(()=>run('duelResult',{team:attacker}),/اعرض الإجابة/);
 if(outcome==='timeout'){
  assert.equal(publicState(game,30000).phase,'duel');
  assert(!publicState(game,30000).question.answer);
  run('endAnswerTime',{},30000);
 }else{
  run('revealAnswer',{},24000);
  assert(publicState(game).question.answer);
  run('duelResult',{team:outcome==='attack'?attacker:outcome==='defend'?defender:null},24000);
 }
 assert.equal(game.lands[target].owner,outcome==='attack'?attacker:defender);
 assert.equal(game.lastResult.type,outcome==='attack'?undefined:'attackFailed');
 if(['nobody','timeout'].includes(outcome))assert(game.lastResult.final&&game.lastResult.answer);
}
for(const [interval,clue] of [[2,0],[3,1],[2,2],[0,null]]){
 const {game,run,question,pick}=match(3,{sideInterval:interval});
 run('begin');
 for(let i=0;i<(interval||4)*3;i++){
  question();
  run('submit',{text:'إجابة خاطئة دائمًا'},8000);
 }
 assert.equal(game.round,interval||4);
 if(!interval){assert.equal(game.phase,'choose');continue}
 assert.equal(game.phase,'sideIntro');
 assert(game.sideMission.id.startsWith('sm-new-'));
 assert.equal(publicState(game).sideMission.hints.length,0);
 run('beginSideMission',{},9000);
 assert.equal(game.sideUntil,14000);
 assert(publicState(game).sideMission.type);
 assert.equal(publicState(game).sideMission.hints.length,0);
 reject(()=>run('sideGuess',{hint:0,team:0,text:game.sideMission.answer},13999),/غير متاح/);
 run('syncSide',{},14000);
 assert.equal(publicState(game).sideMission.hints.length,1);
 assert(!publicState(game).sideMission.answer);
 for(let i=0;i<clue;i++){
  run('sideGuess',{hint:i,team:0,text:'إجابة لا تطابق التلميح'},game.sideUntil-100);
  reject(()=>run('sideGuess',{hint:i,team:0,text:'تكرار'},game.sideUntil-99),/استخدمت/);
  run('sidePass',{hint:i,team:1},game.sideUntil-50);
  assert.equal(publicState(game).sideMission.hints.length,i+1);
  run('sideGuess',{hint:i,team:2,text:game.sideMission.answer},game.sideUntil);
  assert.equal(publicState(game).sideMission.hints.length,i+2);
  assert.equal(game.sideAttempts.length,0);
 }
 run('sideGuess',{hint:clue,team:0,text:game.sideMission.answer},game.sideUntil-1);
 assert.equal(game.phase,'sideSuccess');
 assert.equal(game.sideReward,3-clue);
 run('collectSideReward');
 reject(()=>pick(game.lands.findIndex(l=>l.owner===1)),/محايدة/);
 game.lands.find(l=>l.owner===null).bonus='hint';
 for(let i=0;i<3-clue;i++){
  const frontier=publicState(game).availableTargets;
  const footprint=[...game.sidePicks,...game.lands.flatMap((land,index)=>land.owner===0?[index]:[])];
  assert(frontier.every(cell=>footprint.some(index=>adjacent(index,cell))));
  reject(()=>pick(game.lands.findIndex((l,j)=>l.owner===null&&!game.sidePicks.includes(j)&&!frontier.includes(j))),/محايدة/);
  pick(frontier[0]);
 }
 assert.equal(game.lands.filter(l=>l.owner===0).length,4-clue);
 assert.deepEqual(game.bonusMessages,[]);
 assert.equal(game.hint,null);
 assert.equal(game.phase,'mapResult');
}
{
 const {game,run,pick}=match(3,{sideInterval:2});
 run('begin');
 game.round=1;
 game.turn=(game.startingTeam+1)%3;
 const defender=(game.turn+1)%3;
 const captured=publicState(game).availableTargets.find(i=>game.lands[i].owner===null);
 game.lands.find(l=>l.owner===defender).owner=null;
 game.lands[captured].owner=defender;
 pick(captured);
 run('confirmPlayer');
 run('start',{},4000);
 run('revealAnswer',{},7000);
 run('duelResult',{team:game.turn},7000);
 run('continue',{},game.mapUntil);
 assert.equal(game.round,2);
 assert.equal(game.phase,'sideIntro');
 assert(!game.lands.some(l=>l.owner===defender));
 run('beginSideMission',{},game.mapUntil);
 advanceSideTime(game,game.sideUntil);
 run('sideGuess',{hint:0,team:defender,text:game.sideMission.answer},game.sideUntil-1);
 run('collectSideReward');
 assert.equal(publicState(game).availableTargets.length,game.lands.filter(l=>l.owner===null).length);
 for(let i=0;i<3;i++)pick(publicState(game).availableTargets[0]);
 assert.equal(game.lands.filter(l=>l.owner===defender).length,3);
 run('continue',{},game.mapUntil);
 assert.equal(game.turn,game.startingTeam);
}
for(const goal of ['ten','full']){
 const {game,run,pick}=match(4);
 run('begin');
 const turn=game.turn;
 const others=game.countries.map((_,i)=>i).filter(i=>i!==turn);
 let target;
 if(goal==='ten'){
  for(let i=0;i<25;i++)game.lands[i].owner=i<9?turn:i>=22?others[i-22]:null;
  target=9;
 }else{
  const owners=[...Array(7).fill(turn),...Array(6).fill(others[0]),...Array(6).fill(others[1]),...Array(5).fill(others[2]),null];
  [owners[0],owners[19]]=[owners[19],owners[0]];
  game.lands.forEach((land,i)=>land.owner=owners[i]);
  target=24;
 }
 pick(target);
 run('confirmPlayer');
 run('start',{},4000);
 run('submit',{text:game.question.answer},7000);
 assert.equal(game.pendingWinner,turn);
 run('continue',{},game.mapUntil);
 assert.equal(game.phase,'finished');
 assert.equal(game.winner,turn);
 assert.equal(game.bestPlayer.correct,1);
 run('adjustLand',{index:target,team:null},15000);
 assert.equal(game.phase,'mapResult');
 assert.equal(game.pendingWinner,null);
 assert.equal(game.winner,null);
 run('continue',{},20000);
 assert.equal(game.phase,'choose');
 assert.equal(game.lands[target].owner,null);
}
{
 const {game,run,pick}=match(3);
 Object.assign(game,{phase:'sideChoose',sideWinner:0,sideReward:2,sidePicks:[]});
 game.lands.forEach((land,i)=>land.owner=i===0?0:i===1||i===5?1:null);
 assert(publicState(game).availableTargets.includes(24));
 pick(24);
 assert.deepEqual(publicState(game).availableTargets,[19,23]);
 reject(()=>pick(12),/محايدة/);
 pick(23);
 assert.equal(game.lands[24].owner,0);
 assert.equal(game.lands[23].owner,0);
}
{
 const {game,run,question}=match(3);
 run('begin');
 question();
 const target=game.targets[0];
 const correct=game.question.answer;
 const reloaded=loadMatch(JSON.parse(JSON.stringify(saveMatch(game))),game.room);
 assert.deepEqual(reloaded,game);
 applyAction(reloaded,{action:'submit',text:correct},7000);
 assert.equal(reloaded.lands[target].owner,game.turn);
 const invalid=saveMatch(game);
 invalid.phase='answerReview';
 reject(()=>loadMatch(invalid,game.room),/نسخة المباراة/);
}
{
 const {game,run,question}=match(4,{sideInterval:2});
 const oldIds=QUESTIONS.filter(q=>!q.id.startsWith('q2-')).map(q=>q.id);
 game.excluded=oldIds;
 run('begin');
 const missions=[];
 for(let i=0;i<16;i++){
  question();
  assert(game.question.id.startsWith('q2-'));
  assert.equal(game.question.difficulty,'easy');
  run('endAnswerTime',{},36000);
  assert.equal(game.lastResult.correct,false);
  if(game.phase==='sideIntro'){
   missions.push(game.sideMission.id);
   run('beginSideMission',{},36000);
   run('syncSide',{},36000+5000+3*30000);
   assert.equal(game.phase,'sideReveal');
   assert(publicState(game).sideMission.answer);
   run('finishSideReveal');
  }
 }
 assert.equal(new Set(game.used).size,16);
 assert.equal(new Set(missions).size,2);
}

{
 const {game,run,question}=match(2,{sideInterval:2});
 reject(()=>run('skipTurn'),/غير متاح/);
 run('begin');
 const starting=game.turn;
 const owners=game.lands.map(land=>land.owner);
 question();
 run('skipTurn',{},8000);
 assert.equal(game.turn,(starting+1)%2);
 assert.equal(game.phase,'choose');
 assert.deepEqual(game.lands.map(land=>land.owner),owners);
 assert(game.countries.every(country=>country.stats.every(player=>player.correct===0)));
 for(let index=0;index<3;index++)run('skipTurn');
 assert.equal(game.round,2);
 assert.equal(game.phase,'sideIntro');
 reject(()=>run('skipTurn'),/غير متاح/);
}

const server=createServer().listen(0,'127.0.0.1');
const restarted=createServer().listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const newOrigin='http://127.0.0.1:'+restarted.address().port;
try{
 assert.equal((await fetch(origin+'/')).status,200);
 assert.equal((await fetch(origin+'/display.html')).status,200);
 assert.equal((await fetch(origin+'/questions-new.mjs')).status,404);
 const create=await fetch(origin+'/api/create',{method:'POST',body:JSON.stringify({countries:groups.slice(0,2)})});
 assert.equal(create.status,200);
 const {room,token,state:initial}=await create.json();
 const url=origin+'/api/'+room+'/action';
 const statePath='/api/'+room+'/state',restorePath='/api/'+room+'/restore';
 const post=(endpoint,body,hostToken=token)=>fetch(endpoint,{method:'POST',headers:{'x-host-token':hostToken},body:JSON.stringify(body)});
 assert.equal((await fetch(url,{method:'POST',body:'{"action":"begin"}'})).status,403);
 const began=await (await post(url,{action:'begin'})).json();
 const index=began.availableTargets.find(i=>began.lands[i].owner===null);
 const adjusted=await (await post(url,{action:'adjustLand',index,team:began.turn})).json();
 assert.equal(adjusted.lands[index].owner,began.turn);
 const current=await (await post(origin+restorePath,{save:initial.save})).json();
 assert.equal(current.lands[index].owner,began.turn);
 assert.equal((await fetch(newOrigin+statePath)).status,404);
 assert.equal((await post(newOrigin+restorePath,{save:adjusted.save},'invalid')).status,403);
 assert.equal((await post(newOrigin+restorePath,{save:{phase:'choose'}})).status,422);
 const restored=await (await post(newOrigin+restorePath,{save:adjusted.save})).json();
 assert.equal(restored.room,room);
 assert.equal(restored.lands[index].owner,began.turn);
 assert.equal(restored.phase,'choose');
 assert.deepEqual(restored.save,adjusted.save);
 const displayState=await (await fetch(newOrigin+statePath)).json();
 assert.equal(displayState.lands[index].owner,began.turn);
 assert(!('save' in displayState));
}finally{await Promise.all([server,restarted].map(instance=>new Promise(resolve=>instance.close(resolve))))}

console.log('نجحت اختبارات 240 سؤالًا، 54 مهمة، مواقع البداية، القرعة والأدوار، المؤقتات، المساعدات، والهجوم، والفوز.');
