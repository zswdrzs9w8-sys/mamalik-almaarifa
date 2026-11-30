import {board,esc,kingdomHeader,landCount} from './ui.js';

const root=document.querySelector('#app');
const room=new URLSearchParams(location.search).get('room')?.trim().toUpperCase();
function draw(state){
 const team=state.countries[state.phase==='steal'?state.stealTeam:state.turn];
 const winner=state.countries[state.winner];
 const title=winner?`الفائز: ${winner.name}`:state.phase==='finished'?'النتائج النهائية':`الدور: ${team.name}`;
 const timing=['question','steal','duel','countdown'].includes(state.phase)&&!state.answerShown;
 const time=timing?Math.max(0,Math.ceil((state.endsAt-state.serverNow)/1000)):null;
 root.innerHTML=`<section class="map-only">${kingdomHeader(state)}<div class="map-session">
   <section class="map-instructions" style="--turn:${winner?.color||team.color}">
    <span class="kingdom-emblem" aria-hidden="true">${winner?.emblem||team.emblem}</span>
    <h1>${esc(title)}</h1><p>${esc(state.note)}</p>
    ${winner?`<p>${landCount(state,state.winner)} أرضًا</p>`:''}
    ${state.phase==='countdown'?'<h2>سيبدأ السؤال</h2>':''}
    ${state.question?`<p class="question">${esc(state.question.text)}</p>`:''}
    ${state.phase==='sideMission'?`<p>${esc(state.sideMission.hints.at(-1))}</p>`:''}
    ${time!==null?`<p class="question-timer">${time}</p>`:''}
   </section>${board(state)}</div></section>`;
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
