import {randomInt} from 'node:crypto';
import {QUESTIONS} from './questions.mjs';
import {SIDE_MISSIONS} from './side-missions.mjs';
import {correctAnswer} from './answers.mjs';

const colors=['#187fa0','#b83c4b','#258b58','#d79b25','#7145a5','#d4662f'];
const emblems=['♜','♞','♛','⚔','🛡','◆','✦','☀'];
const levels=['easy','medium','hard'];
const categories=[...new Set(QUESTIONS.map(question=>question.category))];
const questionIds=new Set(QUESTIONS.map(question=>question.id));
const startCells={2:[14,10],3:[14,10,22],4:[14,10,2,22]};
const helpNames={hint:'غششني',twoAnswers:'إجابتين',consult:'المشاورة',double:'دبلها'};
const allowedBonuses=Object.keys(helpNames);
const gridSize=25;
const answerTime=30_000;
const eventDuration={correct:2000,wrong:3500,steal:2000,attackFailed:3200};

export class GameRuleError extends Error {
 constructor(message,status=400){super(message);this.status=status}
}
const requireRule=(value,message,status)=>{if(!value)throw new GameRuleError(message,status)};
const clean=(text,limit)=>String(text??'').trim().slice(0,limit);

function shuffle(items){
 const result=[...items];
 for(let i=result.length-1;i>0;i--){
  const j=randomInt(i+1);
  [result[i],result[j]]=[result[j],result[i]];
 }
 return result;
}

export function adjacent(a,b){
 return Math.abs(Math.floor(a/5)-Math.floor(b/5))+Math.abs(a%5-b%5)===1;
}
const owns=(g,i,team)=>g.lands[i]?.owner===team;
const ownedCount=(g,team)=>g.lands.filter(land=>land.owner===team).length;
const neutralCount=g=>ownedCount(g,null);
const nextTeam=g=>(g.turn+1)%g.countries.length;

export function createMatch(body,room){
 const groups=body?.countries;
 requireRule(Array.isArray(groups)&&groups.length>=2&&groups.length<=4,'عدد الممالك يجب أن يكون من مملكتين إلى أربع');
 const interval=[0,2,3].includes(+body.settings?.sideInterval)?+body.settings.sideInterval:2;
 const difficulty=[...levels,'random'].includes(body.settings?.difficulty)?body.settings.difficulty:'random';
 const countries=groups.map((country,i)=>{
  requireRule(Array.isArray(country?.players)&&country.players.length>0&&country.players.length<=12,'اختر بين لاعب واحد و12 لاعبًا لكل مملكة');
  const players=country.players.map((name,j)=>clean(name,36)||`لاعب ${j+1}`);
  return {
   name:clean(country.name,36)||`المملكة ${i+1}`,
   color:colors.includes(country.color)?country.color:colors[i],
   emblem:emblems.includes(country.emblem)?country.emblem:emblems[i],
   players,helps:{consult:0,hint:0,twoAnswers:0,double:0},bag:[],
   stats:players.map(()=>({correct:0,totalMs:0}))
  };
 });
 requireRule(new Set(countries.map(country=>country.color)).size===countries.length,'اختر لونًا مختلفًا لكل مملكة');
 requireRule(new Set(countries.map(country=>country.emblem)).size===countries.length,'اختر شعارًا مختلفًا لكل مملكة');
 const starts=startCells[countries.length];
 const lands=Array.from({length:gridSize},(_,i)=>({
  owner:starts.includes(i)?starts.indexOf(i):null,
  category:categories[i%categories.length],
  difficulty:difficulty==='random'?levels[randomInt(levels.length)]:difficulty
 }));
 const bonusCells=shuffle(lands.flatMap((land,i)=>land.owner===null?[i]:[])).slice(0,10);
 bonusCells.forEach((i,n)=>lands[i].bonus=allowedBonuses[n%allowedBonuses.length]);
 const startingTeam=randomInt(countries.length);
 const excluded=Array.isArray(body.excluded)?[...new Set(body.excluded.filter(id=>questionIds.has(id)))]:[];
 return {
  room,phase:'lottery',turn:startingTeam,startingTeam,countries,lands,
  player:null,targets:[],used:[],excluded,settings:{sideMissions:interval>0,sideInterval:interval,difficulty},
  question:null,lastResult:null,resultId:0,round:0,usedSideMissions:[],sideMission:null,
  sideHint:0,sideAttempts:[],sidePassed:[],sideWinner:null,sideReward:0,
  pendingWinner:null,winner:null,bonusMessages:[],note:'جاري إجراء قرعة البداية'
 };
}

function prepareTurn(g,skipped=[]){
 Object.assign(g,{
  phase:'choose',player:null,question:null,targets:[],double:false,doubleAvailable:false,attack:false,
  defender:null,stealTeam:null,hint:null,twoAnswers:false,consulting:false,answerShown:false,bonusMessages:[],
  note:[...skipped.map(name=>`تخطّت ${name} دورها لأنها بلا أراضٍ.`),'اختر أرضًا محايدة أو أرض خصم ملاصقة.'].join(' ')
 });
}
function moveNext(g,skipped=[]){
 g.turn=nextTeam(g);
 if(ownedCount(g,g.turn)>0)prepareTurn(g,skipped);
 else finishTurn(g,[...skipped,g.countries[g.turn].name]);
}
function finishTurn(g,skipped=[]){
 const cycleComplete=nextTeam(g)===g.startingTeam;
 if(cycleComplete)g.round++;
 if(cycleComplete&&g.settings.sideInterval&&g.round%g.settings.sideInterval===0&&neutralCount(g)&&startSide(g))return;
 moveNext(g,skipped);
}
function drawPlayer(g){
 const team=g.countries[g.turn];
 if(!team.bag.length)team.bag=shuffle(team.players.map((_,i)=>i));
 g.player=team.bag.pop();
 g.phase='draw';
}

function revealBonus(g,index,team=g.turn){
 const land=g.lands[index];
 if(!land.bonus||land.bonusRevealed)return;
 land.bonusRevealed=true;
 g.countries[team].helps[land.bonus]++;
 g.bonusMessages.push(`اكتشفت ${g.countries[team].name} «${helpNames[land.bonus]}» في الأرض ${index+1}`);
}
function availableTargets(g){
 if(g.phase==='sideChoose')return g.lands.flatMap((land,i)=>land.owner===null&&!g.sidePicks.includes(i)?[i]:[]);
 if(g.phase==='doubleChoose')return g.lands.flatMap((land,i)=>land.owner===null&&adjacent(g.targets[0],i)?[i]:[]);
 if(g.phase!=='choose')return [];
 const own=g.lands.flatMap((land,i)=>land.owner===g.turn?[i]:[]);
 return g.lands.flatMap((land,i)=>land.owner!==g.turn&&own.some(index=>adjacent(index,i))?[i]:[]);
}

function pickQuestion(g){
 const land=g.lands[g.targets[0]];
 const used=new Set(g.used), prior=new Set(g.excluded);
 const eligible=QUESTIONS.filter(q=>!used.has(q.id)&&(g.settings.difficulty==='random'||q.difficulty===land.difficulty));
 const fresh=eligible.filter(q=>!prior.has(q.id));
 const pool=fresh.length?fresh:eligible;
 const sameCategory=pool.filter(q=>q.category===land.category);
 const sameDifficulty=sameCategory.filter(q=>q.difficulty===land.difficulty);
 const choices=sameDifficulty.length?sameDifficulty:sameCategory.length?sameCategory:pool;
 if(!choices.length)return null;
 return choices[randomInt(choices.length)];
}
function countdown(g,now){
 g.phase='countdown';
 g.endsAt=now+5000;
 g.note=g.attack?`استعدوا لمواجهة ${g.countries[g.defender].name}`:'تم اختيار الأرض واللاعب';
}
function beginQuestion(g,now){
 requireRule(now>=g.endsAt,'انتظر اكتمال العد التمهيدي',409);
 const question=pickQuestion(g);
 if(!question){
  g.phase='questionsExhausted';
  g.note='نفدت أسئلة هذا الإعداد في المباراة. يمكن إنهاؤها وعرض الأراضي الحالية.';
  return;
 }
 g.question=question;
 g.used.push(question.id);
 g.phase=g.attack?'duel':'question';
 g.startedAt=now;
 g.endsAt=now+(g.attack?20_000:answerTime);
 g.note=g.attack?'يستمع الحكم للإجابات ويحدد المملكة الأسرع':'يجيب اللاعب المختار. يمكن المشاورة باستخدام المساعدة.';
}

export function decideWinner(g,preferred=null){
 const counts=g.countries.map((_,i)=>ownedCount(g,i));
 const best=Math.max(...counts);
 if(best<10&&neutralCount(g)>0)return null;
 const leaders=counts.flatMap((n,i)=>n===best?[i]:[]);
 return leaders.includes(preferred)?preferred:leaders[0];
}
function finish(g,winner){
 g.winner=winner;
 const players=g.countries.flatMap((country,team)=>country.players.map((name,i)=>{
  const {correct,totalMs}=country.stats[i];
  return {name,team,correct,avgMs:correct?Math.round(totalMs/correct):null};
 })).filter(player=>player.correct);
 players.sort((a,b)=>b.correct-a.correct||a.avgMs-b.avgMs);
 g.bestPlayer=players[0]||null;
 g.phase='finished';
}
function result(g,now,props,duration){
 g.lastResult={id:++g.resultId,until:now+duration,...props};
}
function showMap(g,now,team,source,note){
 g.pendingWinner=decideWinner(g,team);
 g.phase='mapResult';
 g.mapResultReason=source;
 g.note=note;
 g.mapUntil=Math.max(now,g.lastResult?.until||0)+5000;
}
function answerQuestion(g,body,now){
 const q=g.question, steal=g.phase==='steal';
 requireRule(!steal||now>=g.startedAt,'انتظر انتقال السؤال إلى المملكة الأخرى',409);
 const ok=now<g.endsAt&&(correctAnswer(body.text,q.answer,q.aliases)||(!steal&&g.twoAnswers&&correctAnswer(body.text2,q.answer,q.aliases)));
 if(ok){
  const team=steal?g.stealTeam:g.turn;
  for(const index of steal?g.targets.slice(0,1):g.targets)g.lands[index].owner=team;
  if(!steal){
   const stats=g.countries[team].stats[g.player];
   stats.correct++;
   stats.totalMs+=Math.max(0,now-g.startedAt);
  }
  result(g,now,{correct:true,final:true},eventDuration.correct);
  showMap(g,now,team,'round','تم تحديث الخريطة');
 }else if(!steal&&g.countries.length===2){
  result(g,now,{correct:false,final:false},eventDuration.steal);
  g.phase='steal';g.stealTeam=nextTeam(g);g.hint=null;g.twoAnswers=false;
  g.startedAt=now+eventDuration.steal;g.endsAt=g.startedAt+answerTime;
  g.note=`انتقل السؤال إلى ${g.countries[g.stealTeam].name}، والمشاورة مسموحة.`;
 }else{
  result(g,now,{correct:false,final:true,answer:q.answer},eventDuration.wrong);
  finishTurn(g);
 }
}
function duelResult(g,body,now){
 requireRule(g.answerShown,'اعرض الإجابة للحكم أولًا');
 const winner=body.team===null?null:body.team;
 requireRule([null,g.turn,g.defender].includes(winner),'اختر المهاجم أو المدافع أو لم يجب أحد');
 if(winner===g.turn){
  g.lands[g.targets[0]].owner=g.turn;
  result(g,now,{correct:true,final:true},eventDuration.correct);
  showMap(g,now,g.turn,'round','نجح الهجوم وانتقلت الأرض إلى المهاجم');
 }else{
  const detail=winner===g.defender?`صدّت ${g.countries[g.defender].name} الهجوم واحتفظت بأرضها.`:'لم يجب أحد. بقيت الأرض للمدافع.';
  result(g,now,{correct:false,type:'attackFailed',final:winner===null,answer:g.question.answer,detail},eventDuration.attackFailed);
  showMap(g,now,g.turn,'round','فشل الهجوم');
 }
}

function startSide(g){
 const remaining=SIDE_MISSIONS.filter(mission=>!g.usedSideMissions.includes(mission.id));
 const fresh=remaining.filter(mission=>mission.id.startsWith('sm-new-'));
 const pool=fresh.length?fresh:remaining;
 if(!pool.length)return false;
 g.sideMission=pool[randomInt(pool.length)];
 g.usedSideMissions.push(g.sideMission.id);
 Object.assign(g,{phase:'sideIntro',sideHint:0,sideAttempts:[],sidePassed:[],sideWinner:null,sideReward:0,
  note:`المهمة الجانبية بعد الجولة ${g.round}`});
 return true;
}
function sideAttempt(g,body,pass){
 const team=body.team;
 requireRule(Number.isInteger(team)&&g.countries[team],'اختر المملكة التي أجابت أولًا');
 requireRule(!g.sideAttempts.includes(team),'هذه المملكة استخدمت فرصتها في هذا التلميح',409);
 if(pass){
  g.sideAttempts.push(team);
  g.sidePassed.push(team);
 }else{
  requireRule(clean(body.text,120),'اكتب إجابة المملكة');
  if(correctAnswer(body.text,g.sideMission.answer,g.sideMission.aliases)){
   Object.assign(g,{sideWinner:team,sideReward:3-g.sideHint,sidePicks:[],targets:[],phase:'sideSuccess'});
   return;
  }
  g.sideAttempts.push(team);
  g.note=`إجابة ${g.countries[team].name} خاطئة. الفرصة لبقية الممالك.`;
 }
}
function target(g,input,now){
 const index=input.index;
 requireRule(Number.isInteger(index)&&g.lands[index],'اختر أرضًا صالحة');
 const land=g.lands[index];
 const valid=availableTargets(g).includes(index);
 if(g.phase==='sideChoose'){
  requireRule(valid,'اختر أرضًا محايدة لم تُحدَّد');
  g.sidePicks.push(index);g.targets=[...g.sidePicks];
  if(g.sidePicks.length>=Math.min(g.sideReward,neutralCount(g))){
   g.bonusMessages=[];
   for(const picked of g.sidePicks){g.lands[picked].owner=g.sideWinner;revealBonus(g,picked,g.sideWinner)}
   showMap(g,now,g.sideWinner,'side',`حصلت ${g.countries[g.sideWinner].name} على ${g.sidePicks.length} أرض`);
  }
 }else if(g.phase==='doubleChoose'){
  requireRule(valid,'الأرض الثانية يجب أن تكون محايدة وملاصقة للأولى');
  g.targets.push(index);
  revealBonus(g,index);
  g.phase='afterDraw';
  g.note='تم اختيار الأرضين لدبلها';
 }else{
  requireRule(valid,'اختر أرضًا ملاصقة لإحدى أراضيكم');
  g.targets=[index];
  g.attack=land.owner!==null;
  g.defender=land.owner;
  g.doubleAvailable=!g.attack&&g.countries[g.turn].helps.double>0&&
   g.lands.some((candidate,i)=>candidate.owner===null&&adjacent(index,i));
  if(!g.attack)revealBonus(g,index);
  g.note=g.attack?`مواجهة أسرع إجابة ضد ${g.countries[g.defender].name}`:'تم اختيار الأرض';
  drawPlayer(g);
 }
}

export function applyAction(g,body,now=Date.now()){
 const phase=g.phase, action=body.action;
 if(action==='begin'&&phase==='lottery'){prepareTurn(g);return}
 if(action==='target'&&['choose','doubleChoose','sideChoose'].includes(phase)){target(g,body,now);return}
 if(action==='confirmPlayer'&&phase==='draw'){
  if(g.doubleAvailable){g.phase='afterDraw';g.note='يمكن تفعيل دبلها لاختيار أرض ثانية ملاصقة'}
  else countdown(g,now);
  return;
 }
 if(action==='armDouble'&&phase==='afterDraw'&&!g.double){
  requireRule(g.doubleAvailable&&g.countries[g.turn].helps.double>0,'لا تتوفر دبلها لهذا الدور');
  g.countries[g.turn].helps.double--;
  g.double=true;g.phase='doubleChoose';g.note='دبلها مفعّلة. اختر أرضًا محايدة ملاصقة للأولى.';
  return;
 }
 if(action==='confirmTargets'&&phase==='afterDraw'){countdown(g,now);return}
 if(action==='start'&&phase==='countdown'){beginQuestion(g,now);return}
 if(action==='endExhausted'&&phase==='questionsExhausted'){finish(g,null);return}
 if(action==='helper'&&phase==='question'){
  requireRule(now<g.endsAt,'انتهى وقت الإجابة',409);
  const property={hint:'hint',twoAnswers:'twoAnswers',consult:'consulting'}[body.helper];
  const inventory=g.countries[g.turn].helps;
  requireRule(property&&Object.hasOwn(inventory,body.helper)&&inventory[body.helper]&&!g[property],'هذه المساعدة غير متاحة');
  inventory[body.helper]--;
  g[property]=body.helper==='hint'?g.question.answer.trim()[0]:true;
  if(body.helper==='consult')g.note='المشاورة مسموحة لهذا السؤال';
  return;
 }
 if((action==='submit'&&phase==='question')||(action==='steal'&&phase==='steal')){answerQuestion(g,body,now);return}
 if(action==='revealAnswer'&&phase==='duel'){g.answerShown=true;return}
 if(action==='duelResult'&&phase==='duel'){duelResult(g,body,now);return}
 if(action==='beginSideMission'&&phase==='sideIntro'){g.phase='sideMission';g.note='لكل مملكة محاولة عند هذا التلميح';return}
 if(['sideGuess','sidePass'].includes(action)&&phase==='sideMission'){sideAttempt(g,body,action==='sidePass');return}
 if(action==='nextSideHint'&&phase==='sideMission'){
  requireRule(g.sideAttempts.length===g.countries.length,'أكمل محاولات الممالك أو سجّل تجاوزها لهذا التلميح',409);
  if(g.sideHint===2)g.phase='sideReveal';
  else {g.sideHint++;g.sideAttempts=[];g.sidePassed=[];g.note='لكل مملكة محاولة عند هذا التلميح'}
  return;
 }
 if(action==='finishSideReveal'&&phase==='sideReveal'){moveNext(g);return}
 if(action==='collectSideReward'&&phase==='sideSuccess'){g.phase='sideChoose';g.bonusMessages=[];return}
 if(action==='continue'&&phase==='mapResult'){
  requireRule(now>=g.mapUntil,'الخريطة معروضة الآن للممالك',409);
  if(g.pendingWinner!==null)finish(g,g.pendingWinner);
  else if(g.mapResultReason==='side')moveNext(g);
  else finishTurn(g);
  return;
 }
 throw new GameRuleError('هذا الإجراء غير متاح في المرحلة الحالية',409);
}

export function publicState(g,now=Date.now()){
 const {excluded,usedSideMissions,resultId,...state}=g;
 const question=g.question?{text:g.question.text,
  ...(g.phase==='duel'&&g.answerShown?{answer:g.question.answer}:{})}:null;
 const showSideAnswer=['sideSuccess','sideReveal','sideChoose'].includes(g.phase);
 const sideMission=g.sideMission?{
  type:g.sideMission.type,
  hints:g.phase==='sideIntro'?[]:g.sideMission.hints.slice(0,g.sideHint+1),
  ...(showSideAnswer?{answer:g.sideMission.answer}:{})
 }:null;
 return {
  ...state,serverNow:now,question,sideMission,availableTargets:availableTargets(g),
  countries:g.countries.map(({bag,...country})=>country),
  lands:g.lands.map(({difficulty,bonus,...land})=>({...land,...(land.bonusRevealed?{bonus}:{})}))
 };
}
