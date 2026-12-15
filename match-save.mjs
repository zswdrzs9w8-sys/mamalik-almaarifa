import {QUESTIONS} from './questions.mjs';
import {SIDE_MISSIONS} from './side-missions.mjs';
import {colors,GameRuleError} from './game.mjs';

const questions=new Map(QUESTIONS.map(question=>[question.id,question]));
const missions=new Map(SIDE_MISSIONS.map(mission=>[mission.id,mission]));
const categories=new Set(QUESTIONS.map(question=>question.category));
const difficulties=['easy','medium','hard'];
const bonuses=['hint','twoAnswers','consult','double'];
const phases=['lottery','choose','doubleChoose','draw','countdown','question','steal','duel','mapResult',
 'sideIntro','sideMission','sideSuccess','sideReveal','sideChoose','finished','questionsExhausted'];

const integer=(value,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const string=(value,max)=>typeof value==='string'&&value.length<=max;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const list=(value,test,max)=>Array.isArray(value)&&value.length<=max&&value.every(test);
const oneOf=(value,values)=>values.includes(value);
const optional=(value,test)=>value==null||test(value);
const validRule=valid=>{if(!valid)throw new GameRuleError('تعذر قراءة نسخة المباراة المحفوظة',422)};

export function saveMatch(game){
 const {question,nextQuestion,sideMission,...progress}=game;
 return {...progress,question:question?.id??null,nextQuestion:nextQuestion?.id??null,sideMission:sideMission?.id??null};
}

export function loadMatch(saved,room){
 validRule(object(saved)&&list(saved.countries,object,4)&&saved.countries.length>=2);
 const team=value=>integer(value,0,saved.countries.length-1);
 const cell=value=>integer(value,0,24);
 const bool=value=>typeof value==='boolean';
 const nonNegative=value=>integer(value);
 const timed=value=>integer(value,0,Date.now()+86_400_000);
 const knownQuestion=id=>questions.has(id);
 const knownMission=id=>missions.has(id);
 const stats=entry=>object(entry)&&nonNegative(entry.correct)&&nonNegative(entry.totalMs);
 validRule(saved.countries.every(country=>string(country.name,36)&&colors.includes(country.color)&&
  list(country.players,name=>string(name,36),12)&&country.players.length>0&&
  list(country.bag,i=>integer(i,0,country.players.length-1),12)&&
  list(country.stats,stats,12)&&country.stats.length===country.players.length));
 validRule(list(saved.lands,land=>object(land)&&(land.owner===null||team(land.owner))&&categories.has(land.category)&&
  difficulties.includes(land.difficulty)&&optional(land.bonus,value=>bonuses.includes(value))&&
  optional(land.bonusRevealed,bool),25)&&saved.lands.length===25);

 const rules={
  phase:value=>phases.includes(value),turn:team,startingTeam:team,
  player:value=>optional(value,i=>integer(i,0,saved.countries[saved.turn]?.players.length-1)),
  targets:value=>list(value,cell,3),used:value=>list(value,knownQuestion,questions.size),
  excluded:value=>list(value,knownQuestion,questions.size),round:nonNegative,resultId:nonNegative,
  settings:value=>object(value)&&oneOf(value.sideInterval,[0,2,3])&&oneOf(value.difficulty,[...difficulties,'random']),
  question:value=>optional(value,knownQuestion),nextQuestion:value=>optional(value,knownQuestion),
  sideMission:value=>optional(value,knownMission),usedSideMissions:value=>list(value,knownMission,missions.size),
  sideHint:value=>integer(value,-1,2),sideAttempts:value=>list(value,team,4),sidePassed:value=>list(value,team,4),
  sideWinner:value=>optional(value,team),sideReward:value=>integer(value,0,3),sidePicks:value=>optional(value,picks=>list(picks,cell,3)),
  sideUntil:value=>optional(value,timed),startedAt:value=>optional(value,timed),endsAt:value=>optional(value,timed),mapUntil:value=>optional(value,timed),
  pendingWinner:value=>optional(value,team),winner:value=>optional(value,team),lastLand:value=>optional(value,cell),
  mapResultReason:value=>optional(value,reason=>oneOf(reason,['round','side'])),
  finishedFrom:value=>optional(value,phase=>phases.includes(phase)),
  attack:value=>optional(value,bool),answerShown:value=>optional(value,bool),twoAnswers:value=>optional(value,bool),
  consulting:value=>optional(value,bool),defender:value=>optional(value,team),stealTeam:value=>optional(value,team),
  hint:value=>optional(value,hint=>string(hint,8)),
  note:value=>string(value,1000),bonusMessages:value=>list(value,message=>string(message,240),8),
  lastResult:value=>optional(value,result=>object(result)&&nonNegative(result.id)&&timed(result.until)&&
   bool(result.correct)&&bool(result.final)&&optional(result.type,type=>oneOf(type,['timeout','attackFailed']))&&
   optional(result.answer,answer=>string(answer,200))&&optional(result.detail,detail=>string(detail,240))),
  bestPlayer:value=>optional(value,player=>object(player)&&string(player.name,36)&&team(player.team)&&
   nonNegative(player.correct)&&nonNegative(player.avgMs))
 };
 for(const [field,valid] of Object.entries(rules))validRule(valid(saved[field]));
 const {phase}=saved;
 if(['countdown','question','steal','duel'].includes(phase))validRule(timed(saved.endsAt)&&saved.targets.length>0);
 if(['question','steal','duel'].includes(phase))validRule(saved.question&&timed(saved.startedAt));
 if(['countdown','question','draw','duel'].includes(phase))validRule(saved.player!=null&&saved.targets.length>0);
 if(phase==='steal')validRule(team(saved.stealTeam));
 if(phase==='duel'||(phase==='countdown'&&saved.attack))validRule(team(saved.defender));
 if(phase.startsWith('side'))validRule(saved.sideMission);
 if(phase==='sideMission')validRule(timed(saved.sideUntil));
 if(phase==='sideSuccess'||phase==='sideChoose')validRule(team(saved.sideWinner)&&Array.isArray(saved.sidePicks)&&saved.sideReward>0);
 if(phase==='mapResult')validRule(timed(saved.mapUntil)&&saved.mapResultReason);

 const progress=Object.fromEntries(Object.keys(rules).filter(field=>Object.hasOwn(saved,field)).map(field=>[field,saved[field]]));
 return {...progress,room,countries:saved.countries,lands:saved.lands,
  question:questions.get(saved.question)??null,nextQuestion:questions.get(saved.nextQuestion)??null,
  sideMission:missions.get(saved.sideMission)??null};
}
