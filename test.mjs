import assert from 'node:assert/strict';
import {once} from 'node:events';
import {QUESTIONS} from './questions.mjs';
import {SIDE_MISSIONS} from './side-missions.mjs';
import {correctAnswer,normalize} from './answers.mjs';
import {adjacent,applyAction,createMatch,publicState} from './game.mjs';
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
  run('start',{},time+5000);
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
  assert.equal(game.endsAt,6000);
  reject(()=>run('start',{},5999),/العد التمهيدي/);
  run('start',{},6000);
  assert.equal(game.phase,'question');
  assert.equal(game.endsAt,36000);
  assert.deepEqual(Object.keys(publicState(game).question),['text']);
  const originalAnswer=game.question.answer;
  run('submit',{text:'إجابة لا تطابق أي سؤال'},7000);
  assert.equal(game.phase,'answerReview');
  run('reviewAnswer',{decision:'wrong'},7000);
  assert.equal(game.lastResult.correct,false);
  if(count===2){
   assert.equal(game.phase,'steal');
   assert.equal(game.endsAt,39000);
   assert.equal(game.lastResult.answer,undefined);
   reject(()=>run('steal',{text:originalAnswer},8999),/انتقال السؤال/);
   run('steal',{text:'إجابة غير صحيحة'},10000);
   run('reviewAnswer',{decision:'wrong'},10000);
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
 assert.equal(publicState(game).review.answer,undefined);
 assert.equal(publicState(game,6100,true).review.answer,game.question.answer);
 run('reviewAnswer',{decision:'wrong'},6100);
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
 reject(()=>run('endAnswerTime',{},35999),/اكتمال عداد/);
 reject(()=>run('submit',{},36000),/اكتب الإجابة/);
 assert.equal(publicState(game,40500).phase,'question');
 run('submit',{text:'صلاة الميت'},41000);
 assert.equal(game.phase,'answerReview');
 assert.equal(game.lands[target].owner,null);
 assert.equal(stats.correct,0);
 assert.equal(publicState(game).review.text,'صلاة الميت');
 assert.equal(publicState(game,41000,true).review.answer,'صلاة الجنازة');
 run('reviewAnswer',{decision:'edit'},42000);
 assert.equal(game.phase,'question');
 assert.equal(game.endsAt,36000);
 run('submit',{text:'صلاة على الميت'},43000);
 run('reviewAnswer',{decision:'correct'},64000);
 assert.equal(game.lands[target].owner,game.turn);
 assert.deepEqual(stats,{correct:1,totalMs:37000});
 assert.equal(publicState(game).review,null);
 reject(()=>run('reviewAnswer',{decision:'correct'},64001),/المرحلة الحالية/);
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
 run('steal',{text:'إجابة مختلفة'},game.endsAt+1000);
 assert.equal(game.phase,'answerReview');
 assert.equal(publicState(game).review.team,receiver);
 run('reviewAnswer',{decision:'correct'},game.endsAt+2000);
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
 assert.equal(game.endsAt,6000);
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
 run('start',{},6000);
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
 run('start',{},6000);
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
 run('start',{},6000);
 assert.equal(game.phase,'duel');
 assert.equal(game.endsAt,26000);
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
  run('reviewAnswer',{decision:'wrong'},8000);
 }
 assert.equal(game.round,interval||4);
 if(!interval){assert.equal(game.phase,'choose');continue}
 assert.equal(game.phase,'sideIntro');
 assert(game.sideMission.id.startsWith('sm-new-'));
 assert.equal(publicState(game).sideMission.hints.length,0);
 run('beginSideMission');
 assert.equal(publicState(game).sideMission.hints.length,1);
 assert(!publicState(game).sideMission.answer);
 for(let i=0;i<clue;i++){
  reject(()=>run('nextSideHint'),/محاولات/);
  run('sideGuess',{team:0,text:'إجابة لا تطابق التلميح'});
  reject(()=>run('sideGuess',{team:0,text:'تكرار'}),/استخدمت/);
  run('sidePass',{team:1});run('sidePass',{team:2});
  run('nextSideHint');
  assert.equal(publicState(game).sideMission.hints.length,i+2);
 }
 run('sideGuess',{team:0,text:game.sideMission.answer});
 assert.equal(game.phase,'sideSuccess');
 assert.equal(game.sideReward,3-clue);
 run('collectSideReward');
 reject(()=>pick(game.lands.findIndex(l=>l.owner===1)),/محايدة/);
 game.lands.find(l=>l.owner===null).bonus='hint';
 for(let i=0;i<3-clue;i++)pick(game.lands.findIndex((l,j)=>l.owner===null&&!game.sidePicks.includes(j)));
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
 run('start',{},6000);
 run('revealAnswer',{},7000);
 run('duelResult',{team:game.turn},7000);
 run('continue',{},game.mapUntil);
 assert.equal(game.round,2);
 assert.equal(game.phase,'sideIntro');
 assert(!game.lands.some(l=>l.owner===defender));
 run('beginSideMission');
 run('sideGuess',{team:defender,text:game.sideMission.answer});
 run('collectSideReward');
 for(let i=0;i<3;i++)pick(game.lands.findIndex((l,j)=>l.owner===null&&!game.sidePicks.includes(j)));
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
 run('start',{},6000);
 run('submit',{text:game.question.answer},7000);
 assert.equal(game.pendingWinner,turn);
 run('continue',{},game.mapUntil);
 assert.equal(game.phase,'finished');
 assert.equal(game.winner,turn);
 assert.equal(game.bestPlayer.correct,1);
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
   run('beginSideMission');
   for(let hint=0;hint<3;hint++){
    game.countries.forEach((_,team)=>run('sidePass',{team}));
    run('nextSideHint');
   }
   assert.equal(game.phase,'sideReveal');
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
 run('submit',{text:'إجابة غير مطابقة'},7000);
 assert.equal(game.phase,'answerReview');
 run('skipTurn',{},8000);
 assert.equal(game.turn,(starting+1)%2);
 assert.equal(game.phase,'choose');
 assert.equal(publicState(game).review,null);
 assert.deepEqual(game.lands.map(land=>land.owner),owners);
 assert(game.countries.every(country=>country.stats.every(player=>player.correct===0)));
 for(let index=0;index<3;index++)run('skipTurn');
 assert.equal(game.round,2);
 assert.equal(game.phase,'sideIntro');
 reject(()=>run('skipTurn'),/غير متاح/);
}

const server=createServer().listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
try{
 assert.equal((await fetch(origin+'/')).status,200);
 assert.equal((await fetch(origin+'/display.html')).status,200);
 assert.equal((await fetch(origin+'/questions-new.mjs')).status,404);
 const create=await fetch(origin+'/api/create',{method:'POST',body:JSON.stringify({countries:groups.slice(0,2)})});
 assert.equal(create.status,200);
 const {room,token}=await create.json();
 const url=origin+'/api/'+room+'/action';
 assert.equal((await fetch(url,{method:'POST',body:'{"action":"begin"}'})).status,403);
 assert.equal((await fetch(url,{method:'POST',headers:{'x-host-token':token},body:'{"action":"begin"}'})).status,200);
}finally{await new Promise(resolve=>server.close(resolve))}

console.log('نجحت اختبارات 240 سؤالًا، 54 مهمة، مواقع البداية، القرعة والأدوار، المؤقتات، المساعدات، والهجوم، والفوز.');
