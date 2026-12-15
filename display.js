import {esc,landCount,mapScreen} from './ui.js?v=3';

const root=document.querySelector('#app');
const room=new URLSearchParams(location.search).get('room')?.trim().toUpperCase();
function draw(state){
 const team=state.countries[state.phase==='steal'?state.stealTeam:state.turn];
 const winner=state.countries[state.winner];
 const side=state.phase==='sideMission';
 const title=winner?`الفائز: ${winner.name}`:state.phase==='finished'?'النتائج النهائية':
  side?`نوع الإجابة · ${state.sideMission.type}`:`الدور: ${team.name}`;
 const timing=['question','steal','duel','countdown'].includes(state.phase)&&!state.answerShown;
 const deadline=side?state.sideUntil:timing?state.endsAt:null;
 const time=deadline===null?null:Math.max(0,Math.ceil((deadline-state.serverNow)/1000));
 const result=state.lastResult?.until>state.serverNow?state.lastResult:null;
 root.innerHTML=mapScreen(state,`<section class="map-instructions" style="--turn:${winner?.color||team.color}">
    <h1>${esc(title)}</h1><p>${esc(state.note)}</p>
    ${winner?`<p>${landCount(state,state.winner)} أرضًا</p>`:''}
    ${state.phase==='countdown'?'<h2>سيبدأ السؤال</h2>':''}
    ${result?`<h2>${result.correct?'إجابة صحيحة':result.type==='attackFailed'?'فشل الهجوم':result.type==='timeout'?'انتهى الوقت':'إجابة خاطئة'}</h2>
     ${result.final&&!result.correct?`<p>الإجابة الصحيحة <b>${esc(result.answer)}</b></p>`:''}`:
     state.question?`<p class="question">${esc(state.question.text)}</p>`:''}
    ${side&&state.sideHint>=0?`<p>${esc(state.sideMission.hints.at(-1))}</p>`:''}
    ${time!==null?`<p class="question-timer">${time}</p>`:''}
   </section>`);
}
async function poll(){
 try{
  const res=await fetch('/api/'+encodeURIComponent(room)+'/state');
  if(!res.ok)throw new Error('تعذر فتح الغرفة');
  draw(await res.json());
 }catch{root.innerHTML='<section class="hero"><h1>الغرفة غير متاحة الآن</h1></section>'}
 setTimeout(poll,1000);
}
if(room)poll();
else root.innerHTML='<section class="hero"><h1>أضف رمز الغرفة إلى الرابط</h1></section>';
