import {randomInt} from 'node:crypto';
import {QUESTIONS} from './questions.mjs';
import {SIDE_MISSIONS} from './side-missions.mjs';
import {correctAnswer} from './answers.mjs';

export const colors=['#187fa0','#b83c4b','#258b58','#d79b25','#7145a5','#d4662f'];
const levels=['easy','medium','hard'];
const categories=[...new Set(QUESTIONS.map(question=>question.category))];
const questionIds=new Set(QUESTIONS.map(question=>question.id));
const startCells={2:[14,10],3:[14,10,22],4:[14,10,2,22]};
const helpNames={hint:'غششني',twoAnswers:'إجابتين',consult:'المشاورة',double:'دبلها'};
const allowedBonuses=Object.keys(helpNames);
const gridSize=25;
const questionLeadTime=3000;
const answerTime=30_000;
const duelTime=20_000;
const sideLeadTime=5000;
const sideHintTime=30_000;
const eventDuration={correct:2000,wrong:3500,steal:2000,attackFailed:3200};
const turnPhases=new Set(['choose','doubleChoose','draw','countdown','question','steal','duel']);
const scorePhases=new Set(['choose','mapResult','sideIntro','finished']);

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
   players,bag:[],
   stats:players.map(()=>({correct:0,totalMs:0}))
  };
 });
 requireRule(new Set(countries.map(country=>country.color)).size===countries.length,'اختر لونًا مختلفًا لكل مملكة');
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
  pendingWinner:null,winner:null,lastLand:null,bonusMessages:[],note:'جاري إجراء قرعة البداية'
 };
}

function prepareTurn(g,skipped=[]){
 Object.assign(g,{
  phase:'choose',player:null,question:null,nextQuestion:null,targets:[],attack:false,
  defender:null,stealTeam:null,hint:null,twoAnswers:false,consulting:false,answerShown:false,bonusMessages:[],
  note:neutralCount(g)===gridSize?'احتسب أرضًا من «تعديل النقاط» لاستئناف الأدوار.':
   [...skipped.map(name=>`تخطّت ${name} دورها لأنها بلا أراضٍ.`),'اختر أرضًا محايدة أو أرض خصم ملاصقة.'].join(' ')
 });
}
function moveNext(g,skipped=[]){
 if(neutralCount(g)===gridSize){prepareTurn(g);return}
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
function selectPlayer(g,now){
 const team=g.countries[g.turn];
 if(team.players.length===1){
  g.player=0;
  countdown(g,now);
  return;
 }
 if(!team.bag.length)team.bag=shuffle(team.players.map((_,i)=>i));
 g.player=team.bag.pop();
 g.phase='draw';
}

function revealBonus(g,index){
 const land=g.lands[index];
 if(!land.bonus||land.bonusRevealed)return null;
 land.bonusRevealed=true;
 g.bonusMessages.push(`اكتشفت ${g.countries[g.turn].name} «${helpNames[land.bonus]}» في الأرض ${index+1}`);
 return land.bonus;
}

function activateBonus(g,bonus){
 if(bonus==='hint'){
  const question=prepareQuestion(g);
  if(question)g.hint=question.answer.trim()[0];
 }
 if(bonus==='twoAnswers')g.twoAnswers=true;
 if(bonus==='consult')g.consulting=true;
}
function availableTargets(g){
 if(g.phase==='sideChoose'){
  const neutral=g.lands.flatMap((land,i)=>land.owner===null&&!g.sidePicks.includes(i)?[i]:[]);
  const footprint=g.lands.flatMap((land,i)=>land.owner===g.sideWinner||g.sidePicks.includes(i)?[i]:[]);
  const neighbors=neutral.filter(i=>footprint.some(index=>adjacent(i,index)));
  return neighbors.length?neighbors:neutral;
 }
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
function prepareQuestion(g){
 if(g.nextQuestion)return g.nextQuestion;
 const question=pickQuestion(g);
 if(!question)return null;
 g.nextQuestion=question;
 g.used.push(question.id);
 return question;
}
function countdown(g,now){
 g.phase='countdown';
 g.endsAt=now+questionLeadTime;
 g.note=g.attack?`استعدوا لمواجهة ${g.countries[g.defender].name}`:'تم اختيار الأرض واللاعب';
}
function beginQuestion(g,now){
 requireRule(now>=g.endsAt,'انتظر اكتمال العد التمهيدي',409);
 const question=prepareQuestion(g);
 if(!question){
  g.phase='questionsExhausted';
  g.note='نفدت أسئلة هذا الإعداد في المباراة. يمكن إنهاؤها وعرض الأراضي الحالية.';
  return;
 }
 g.question=question;
 g.nextQuestion=null;
 g.phase=g.attack?'duel':'question';
 g.startedAt=now;
 g.endsAt=now+(g.attack?duelTime:answerTime);
 g.note=g.attack?'يستمع الحكم للإجابات ويحدد المملكة الأسرع':g.consulting?'المشاورة مسموحة لهذا السؤال.':'يسجّل الحكم إجابة اللاعب.';
}

export function decideWinner(g,preferred=null){
 const counts=g.countries.map((_,i)=>ownedCount(g,i));
 const best=Math.max(...counts);
 if(best<10&&neutralCount(g)>0)return null;
 const leaders=counts.flatMap((n,i)=>n===best?[i]:[]);
 return leaders.includes(preferred)?preferred:leaders[0];
}
function finish(g,winner){
 g.finishedFrom=g.phase;
 g.winner=winner;
 const players=g.countries.flatMap((country,team)=>country.players.map((name,i)=>{
  const {correct,totalMs}=country.stats[i];
  return {name,team,correct,avgMs:correct?Math.round(totalMs/correct):null};
 })).filter(player=>player.correct);
 players.sort((a,b)=>b.correct-a.correct||a.avgMs-b.avgMs);
 g.bestPlayer=players[0]||null;
 g.phase='finished';
}
function adjustLand(g,body,now){
 const {index,team}=body;
 requireRule(Number.isInteger(index)&&g.lands[index],'اختر أرضًا صالحة');
 requireRule(team===null||(Number.isInteger(team)&&g.countries[team]),'اختر مملكة أو ألغِ احتساب الأرض');
 g.lands[index].owner=team;
 g.lastLand=index;
 if(g.phase==='mapResult'){
  g.pendingWinner=decideWinner(g,team??g.pendingWinner);
  g.mapUntil=now+5000;
  g.note='تم تعديل النقاط';
  return;
 }
 const winner=decideWinner(g,team??g.winner);
 if(g.phase==='finished'){
  if(g.winner!==null&&winner===null&&scorePhases.has(g.finishedFrom)){
   g.phase=g.finishedFrom;
   g.winner=null;
   if(g.phase==='mapResult'){
    g.pendingWinner=null;
    g.mapUntil=now+5000;
    g.note='تم تعديل النقاط';
   }
  }else g.winner=winner;
 }else if(winner!==null)finish(g,winner);
 if(g.phase==='choose'){
  if(!ownedCount(g,g.turn)&&neutralCount(g)<gridSize)finishTurn(g);
  else prepareTurn(g);
 }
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
function settleQuestion(g,now,{correct=false,timedOut=false}={}){
 const steal=g.phase==='steal';
 g.lastLand=g.targets[0];
 const incorrect=timedOut?{correct:false,type:'timeout'}:{correct:false};
 if(correct){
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
  result(g,now,{...incorrect,final:false},eventDuration.steal);
  g.phase='steal';g.stealTeam=nextTeam(g);g.hint=null;g.twoAnswers=false;
  g.startedAt=now+eventDuration.steal;g.endsAt=g.startedAt+answerTime;
  g.note=`انتقل السؤال إلى ${g.countries[g.stealTeam].name}، والمشاورة مسموحة.`;
 }else{
  result(g,now,{...incorrect,final:true,answer:g.question.answer},eventDuration.wrong);
  finishTurn(g);
 }
}
function answerQuestion(g,body,now){
 requireRule(now>=g.startedAt,'انتظر انتقال السؤال إلى المملكة الأخرى',409);
 const {answer,aliases}=g.question;
 const text=clean(body.text,120);
 const text2=g.phase==='question'&&g.twoAnswers?clean(body.text2,120):'';
 requireRule(text||text2,'اكتب الإجابة أولًا');
 settleQuestion(g,now,{correct:correctAnswer(text,answer,aliases)||correctAnswer(text2,answer,aliases)});
}
function duelResult(g,body,now,timedOut=false){
 requireRule(g.answerShown,'اعرض الإجابة للحكم أولًا');
 const winner=body.team===null?null:body.team;
 requireRule([null,g.turn,g.defender].includes(winner),'اختر المهاجم أو المدافع أو لم يجب أحد');
 g.lastLand=g.targets[0];
 if(winner===g.turn){
  g.lands[g.targets[0]].owner=g.turn;
  result(g,now,{correct:true,final:true},eventDuration.correct);
  showMap(g,now,g.turn,'round','نجح الهجوم وانتقلت الأرض إلى المهاجم');
 }else{
  const detail=winner===g.defender?`صدّت ${g.countries[g.defender].name} الهجوم واحتفظت بأرضها.`:
   timedOut?'انتهى الوقت. بقيت الأرض للمدافع.':'لم يجب أحد. بقيت الأرض للمدافع.';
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
 Object.assign(g,{phase:'sideIntro',sideHint:-1,sideUntil:null,sideAttempts:[],sidePassed:[],sideWinner:null,sideReward:0,
  note:`المهمة الجانبية بعد الجولة ${g.round}`});
 return true;
}
export function advanceSideTime(g,now=Date.now()){
 while(g.phase==='sideMission'&&now>=g.sideUntil){
  if(g.sideHint===2){
   g.phase='sideReveal';
   g.sideUntil=null;
  }else{
   g.sideHint++;
   g.sideUntil+=sideHintTime;
   g.sideAttempts=[];
   g.sidePassed=[];
   g.note='لكل مملكة محاولة في هذا التلميح.';
  }
 }
}
function sideAttempt(g,body,pass){
 requireRule(g.sideHint>=0&&body.hint===g.sideHint,'هذا التلميح غير متاح الآن',409);
 const team=body.team;
 requireRule(Number.isInteger(team)&&g.countries[team],'اختر المملكة التي أجابت أولًا');
 requireRule(!g.sideAttempts.includes(team),'هذه المملكة استخدمت فرصتها في هذا التلميح',409);
 if(pass){
  g.sideAttempts.push(team);
  g.sidePassed.push(team);
 }else{
  requireRule(clean(body.text,120),'اكتب إجابة المملكة');
  if(correctAnswer(body.text,g.sideMission.answer,g.sideMission.aliases)){
   Object.assign(g,{sideWinner:team,sideReward:3-g.sideHint,sidePicks:[],targets:[],phase:'sideSuccess',sideUntil:null});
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
  requireRule(valid,'اختر إحدى الأراضي المحايدة المظللة على الخريطة');
  g.sidePicks.push(index);g.targets=[...g.sidePicks];
  if(g.sidePicks.length>=Math.min(g.sideReward,neutralCount(g))){
   g.bonusMessages=[];
   for(const picked of g.sidePicks)g.lands[picked].owner=g.sideWinner;
   g.lastLand=index;
   showMap(g,now,g.sideWinner,'side',`حصلت ${g.countries[g.sideWinner].name} على ${g.sidePicks.length} أرض`);
  }
 }else if(g.phase==='doubleChoose'){
  requireRule(valid,'الأرض الثانية يجب أن تكون محايدة وملاصقة للأولى');
  g.targets.push(index);
  const bonus=revealBonus(g,index);
  if(bonus==='double'){
   g.bonusMessages.push('دبلها تشمل أرضين في هذا الدور.');
  }else activateBonus(g,bonus);
  g.note='تم اختيار الأرضين';
  selectPlayer(g,now);
 }else{
  requireRule(valid,'اختر أرضًا ملاصقة لإحدى أراضيكم');
  g.targets=[index];
  g.attack=land.owner!==null;
  g.defender=land.owner;
  const bonus=g.attack?null:revealBonus(g,index);
  if(bonus==='double'){
   g.phase='doubleChoose';
   if(availableTargets(g).length){
    g.note='دبلها مفعّلة. اختر أرضًا محايدة ملاصقة للأولى.';
    return;
   }
   g.bonusMessages.push('لا توجد أرض محايدة ملاصقة لاستخدام دبلها في هذا الدور.');
  }else activateBonus(g,bonus);
  g.note=g.attack?`مواجهة أسرع إجابة ضد ${g.countries[g.defender].name}`:'تم اختيار الأرض';
  selectPlayer(g,now);
 }
}

export function applyAction(g,body,now=Date.now()){
 const phase=g.phase, action=body.action;
 const hint=g.sideHint;
 advanceSideTime(g,now);
 if(phase==='sideMission'&&(g.phase!==phase||g.sideHint!==hint))return;
 if(action==='syncSide'&&phase==='sideMission')return;
 if(action==='begin'&&phase==='lottery'){prepareTurn(g);return}
 if(action==='adjustLand'&&scorePhases.has(phase)){adjustLand(g,body,now);return}
 if(action==='skipTurn'&&turnPhases.has(phase)&&neutralCount(g)<gridSize){
  g.lastResult=null;
  finishTurn(g);
  return;
 }
 if(action==='target'&&['choose','doubleChoose','sideChoose'].includes(phase)){target(g,body,now);return}
 if(action==='confirmPlayer'&&phase==='draw'){countdown(g,now);return}
 if(action==='start'&&phase==='countdown'){beginQuestion(g,now);return}
 if(action==='endExhausted'&&phase==='questionsExhausted'){finish(g,null);return}
 if((action==='submit'&&phase==='question')||(action==='steal'&&phase==='steal')){answerQuestion(g,body,now);return}
 if(action==='endAnswerTime'&&['question','steal','duel'].includes(phase)){
  requireRule(now>=g.endsAt,'انتظر اكتمال عداد السؤال',409);
  if(phase==='duel'){
   g.answerShown=true;
   duelResult(g,{team:null},now,true);
  }else settleQuestion(g,now,{timedOut:true});
  return;
 }
 if(action==='revealAnswer'&&phase==='duel'){g.answerShown=true;return}
 if(action==='duelResult'&&phase==='duel'){duelResult(g,body,now);return}
 if(action==='beginSideMission'&&phase==='sideIntro'){
  g.phase='sideMission';
  g.sideUntil=now+sideLeadTime;
  g.note='سيظهر التلميح الأول بعد العد التمهيدي.';
  return;
 }
 if(['sideGuess','sidePass'].includes(action)&&phase==='sideMission'){
  if(g.sideHint>=0&&Number.isInteger(body.hint)&&body.hint>=0&&body.hint<g.sideHint)return;
  sideAttempt(g,body,action==='sidePass');
  return;
 }
 if(['sideGuess','sidePass'].includes(action)&&phase==='sideReveal')return;
 if(action==='syncSide'&&phase==='sideReveal')return;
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
 const {excluded,usedSideMissions,resultId,nextQuestion,...state}=g;
 const question=g.question?{text:g.question.text,
  ...(g.phase==='duel'&&g.answerShown?{answer:g.question.answer}:{})}:null;
 const showSideAnswer=['sideSuccess','sideReveal','sideChoose'].includes(g.phase);
 const sideMission=g.sideMission?{
  type:g.sideMission.type,
  hints:g.phase==='sideIntro'?[]:g.sideMission.hints.slice(0,g.sideHint+1),
  ...(showSideAnswer?{answer:g.sideMission.answer}:{})
 }:null;
 return {
  ...state,serverNow:now,question,sideMission,canSkip:turnPhases.has(g.phase)&&neutralCount(g)<gridSize,
  canAdjust:scorePhases.has(g.phase),availableTargets:availableTargets(g),
  countries:g.countries.map(({bag,...country})=>country),
  lands:g.lands.map(({difficulty,bonus,...land})=>({...land,...(land.bonusRevealed?{bonus}:{})}))
 };
}
