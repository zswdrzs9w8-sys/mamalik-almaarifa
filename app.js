import {esc,kingdomHeader,landCount,landLabel,mapScreen} from './ui.js?v=3';
import {bindSound,playSound} from './sound.js';

const A=document.querySelector('#app');
const menuButton=document.querySelector('#mainMenu');
const skipButton=document.querySelector('#skipTurn');
const adjustButton=document.querySelector('#adjustPoints');
const scoreEditor=document.querySelector('#scoreEditor');
const qs=selector=>A.querySelector(selector);
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const colors=[['#187fa0','أزرق'],['#b83c4b','أحمر'],['#258b58','أخضر'],['#d79b25','ذهبي'],['#7145a5','بنفسجي'],['#d4662f','برتقالي']];
const storageKey='mamalik-used-v3';
const matchKey='mamalik-last-match-v1';
let slide=0,room,token,state,delay,interval,shownResult=0,busy=false,offset=0,shownPhase='';
let noticeTimer;
const now=()=>Date.now()+offset;
const slides=[
 ['هدف المباراة','تتنافس مملكتان إلى أربع ممالك على خريطة من 25 أرضًا. تبدأ كل مملكة بأرض واحدة.'],
 ['قرعة البداية','تحدد القرعة المملكة التي تبدأ. تُحسب جولة كاملة بعد أن يمر الدور على الممالك كلها.'],
 ['الخريطة والتوسع','اختر أرضًا محايدة ملاصقة لإحدى أراضيك. تظهر أراضي كل مملكة بلونها. إذا فقدت المملكة جميع أراضيها، تنتظر فرصة الاستعادة في المهمة الجانبية.'],
 ['الأرض ثم اللاعب','اختر الأرض. إذا كانت مملكتك تضم أكثر من لاعب، انتظر توقف السحب واضغط «التالي». يبدأ السؤال بعد 3 ثوانٍ ويستمر عداد الإجابة 30 ثانية. عند صفر، يقدر الحكم يسجّل الإجابة أو يضغط «انتهى الوقت».'],
 ['مزايا الأراضي','تتفعّل الميزة فور اكتشافها في الأرض. «غششني» تكشف أول حرف، و«إجابتين» تفتح خانة ثانية، و«المشاورة» تسمح بالنقاش في سؤال الدور.'],
 ['دبلها','عند اكتشاف «دبلها»، اختاروا فورًا أرضًا محايدة ملاصقة للأولى. الإجابة الصحيحة تمنحكم الأرضين.'],
 ['مهاجمة الخصم','لا تستولي بالسؤال العادي على أرض الخصم. اختر أرضًا ملاصقة لتبدأ مواجهة أسرع إجابة. يعرض الحكم الإجابة ويحدد من أجاب أولًا بصورة صحيحة.'],
 ['نتيجة الهجوم','إذا سبق المهاجم انتقلت الأرض إليه. إذا سبق المدافع أو لم يجب أحد، تبقى الأرض معه. عند خطأ سؤال عادي ينتقل السؤال إلى الخصم فقط في مباراة المملكتين.'],
 ['المهمة الجانبية','يمكن تشغيل التخمين كل جولتين أو ثلاث. يظهر نوع الإجابة قبل أول تلميح بخمس ثوانٍ. كل تلميح يستمر 30 ثانية ولكل مملكة محاولة واحدة. تختار الفائزة أراضيها من الأراضي المحايدة الملاصقة، وتختار من بقية الخريطة إذا لم تجد أرضًا ملاصقة.'],
 ['الفوز','تفوز أول مملكة تصل إلى 10 أراضٍ، أو صاحبة أكبر مساحة عند امتلاء الخريطة. تظهر النتائج النهائية، ويحسب أفضل لاعب من الإجابات الفردية المسجلة.']
];
function notify(text){
 if(scoreEditor.open){
  const status=scoreEditor.querySelector('#scoreStatus');
  status.textContent=text;
  status.hidden=false;
  return;
 }
 const element=document.querySelector('#notice');
 element.textContent=text;
 element.hidden=false;
 clearTimeout(noticeTimer);
 noticeTimer=setTimeout(()=>element.hidden=true,3400);
}
function stopTimers(){clearTimeout(delay);clearInterval(interval)}
function phaseSound(key,sound){
 if(shownPhase===key)return;
 shownPhase=key;
 playSound(sound);
}
function bonuses(){
 const notes=state.bonusMessages||[];
 return notes.length?`<div class="bonus-banner" role="status">
  ${notes.map(note=>`<p>${esc(note)}</p>`).join('')}
  ${state.hint&&state.phase!=='mapResult'?`<p>أول حرف من الإجابة <b>${esc(state.hint)}</b></p>`:''}
 </div>`:'';
}

function home(){
 stopTimers();
 slide=0;
 state=room=token=null;
 menuButton.hidden=skipButton.hidden=adjustButton.hidden=true;
 const saved=savedMatch();
 A.innerHTML=`<section class="hero"><div><h1 class="brand">ممالك المعرفة</h1><p class="subtitle">لعبة ثقافية استراتيجية تُلعب على شاشة واحدة</p>
  <div class="row"><button class="primary" id="newGame">لعبة جديدة</button>
  ${saved?'<button class="secondary" id="resumeGame">متابعة آخر مباراة</button>':''}
  <a class="secondary jamah-back" href="https://jamah-games.hakeem33.chatgpt.site/">العودة إلى جَمْعَه</a></div>
 </div></section>`;
 qs('#newGame').onclick=()=>{playSound('draw');showSlide()};
 if(saved)qs('#resumeGame').onclick=()=>resume(saved);
}
function slideVisual(i){
 if(i===2)return `<figure class="rule-visual map-preview"><img src="world-map-v2.png" alt="خريطة بطبيعة صحراوية وجبال وثلج">
  <div class="tutorial-grid" aria-hidden="true">${Array.from({length:25},(_,n)=>`<i class="${n===14?'east':n===10?'west':n===2?'north':n===22?'south':''}"></i>`).join('')}</div>
  <figcaption>تبدأ الممالك من منتصف أطراف الخريطة.</figcaption></figure>`;
 if(i===4||i===5)return '<div class="rule-visual helper-preview"><div>💡<b>غششني</b><small>أول حرف</small></div><div>✌<b>إجابتين</b><small>محاولتان</small></div><div>💬<b>المشاورة</b><small>نقاش المجموعة</small></div><div>×2<b>دبلها</b><small>أرضان</small></div></div>';
 if(i===6||i===7)return '<div class="rule-visual duel-preview"><span class="duel-team">المهاجم</span><strong>⚔ أسرع إجابة</strong><span class="duel-team">المدافع</span></div>';
 if(i===8)return '<div class="rule-visual example-prizes"><span>التلميح الأول <b>3 أراضٍ</b></span><span>التلميح الثاني <b>أرضان</b></span><span>التلميح الثالث <b>أرض واحدة</b></span></div>';
 if(i===9)return '<div class="rule-visual win-preview"><span aria-hidden="true">♛</span><strong>10 أراضٍ</strong><span>أو الصدارة عند اكتمال الخريطة</span></div>';
 return '';
}
function showSlide(){
 menuButton.hidden=false;
 const [title,body]=slides[slide];
 const lastSlide=slide===slides.length-1;
 A.innerHTML=`<section class="panel glass slides"><div><span>${slide+1} / ${slides.length}</span><h1>${title}</h1><p>${body}</p>${slideVisual(slide)}
  <div class="slide-controls">${slide?'<button class="secondary" id="back">السابق</button>':''}
  <button class="primary" id="next">${lastSlide?'ابدأ اللعبة':'التالي'}</button>
  ${lastSlide?'':'<button class="secondary" id="skipGuide" type="button">تخطي الشرح</button>'}</div></div></section>`;
 qs('#next').onclick=()=>lastSlide?setup():(slide++,showSlide());
 if(qs('#back'))qs('#back').onclick=()=>{slide--;showSlide()};
 if(!lastSlide)qs('#skipGuide').onclick=setup;
}
function kingdomCard(i){
 return `<section class="country-setup" data-kingdom="${i}" style="--team-color:${colors[i][0]}">
  <div class="setup-team-fields">
   <label>اسم المملكة<input maxlength="36" id="country${i}" value="المملكة ${i+1}"></label>
   <label>اللون<select id="color${i}">${colors.map(([value,name],j)=>`<option value="${value}" ${i===j?'selected':''}>${name}</option>`).join('')}</select></label>
  </div>
  <div class="player-count"><button type="button" data-delta="-1" aria-label="إنقاص اللاعبين">−</button>
   <label>عدد اللاعبين<input id="count${i}" type="number" inputmode="numeric" min="1" max="12" value="4"></label>
   <button type="button" data-delta="1" aria-label="زيادة اللاعبين">+</button>
  </div><div id="playerNames${i}" class="player-inputs"></div>
 </section>`;
}
function setup(){
 A.innerHTML=`<form id="matchSetup" class="panel glass setup"><h1>إعداد المباراة</h1>
  <label class="group-select">عدد الممالك <select id="countryCount"><option value="2">مملكتان</option><option value="3">ثلاث ممالك</option><option value="4">أربع ممالك</option></select></label>
  <div class="kingdom-setup-grid" id="countryCards"></div>
  <div class="setup-options"><label>مستوى الأسئلة <select id="difficulty"><option value="random">عشوائية</option><option value="easy">سهلة</option><option value="medium">متوسطة</option><option value="hard">صعبة</option></select></label>
   <label>المهمة الجانبية <select id="sideInterval"><option value="2">كل جولتين</option><option value="3">كل ثلاث جولات</option><option value="0">إلغاء</option></select></label>
  </div>
  <button class="primary" id="make" type="submit">إجراء القرعة</button>
  <p id="setupStatus" role="status" hidden></p>
 </form>`;
 const cards=qs('#countryCards');
 cards.innerHTML=Array.from({length:4},(_,i)=>kingdomCard(i)).join('');
 function visible(){
  const count=Number(qs('#countryCount').value);
  [...cards.children].forEach((card,i)=>card.hidden=i>=count);
 }
 for(const [i,card] of [...cards.children].entries()){
  const count=qs('#count'+i);
  const names=[];
  function players(){
   const fields=qs('#playerNames'+i);
   [...fields.children].forEach((input,j)=>names[j]=input.value);
   const amount=Math.min(12,Math.max(1,Math.floor(Number(count.value)||1)));
   count.value=amount;
   fields.innerHTML=Array.from({length:amount},(_,j)=>`<input maxlength="36" aria-label="اسم اللاعب ${j+1}" value="${esc(names[j]??`لاعب ${j+1}`)}">`).join('');
  }
  count.onchange=players;
  card.querySelectorAll('[data-delta]').forEach(button=>button.onclick=()=>{
   count.value=Number(count.value)+Number(button.dataset.delta);
   players();
  });
  qs('#color'+i).onchange=event=>card.style.setProperty('--team-color',event.target.value);
  players();
 }
 qs('#countryCount').onchange=visible;
 qs('#matchSetup').onsubmit=event=>{event.preventDefault();create()};
 visible();
}

function historyIds(){
 try{
  const value=JSON.parse(localStorage.getItem(storageKey)||'[]');
  return Array.isArray(value)?value:[];
 }catch{return []}
}
function saveHistory(){
 try{localStorage.setItem(storageKey,JSON.stringify([...new Set([...historyIds(),...state.used])]))}catch{}
}
function savedMatch(){
 try{
  const saved=JSON.parse(localStorage.getItem(matchKey));
  return saved?.room&&saved.token&&saved.save?saved:null;
 }catch{return null}
}
function saveProgress(){
 try{localStorage.setItem(matchKey,JSON.stringify({room,token,save:state.save}))}catch{}
}
async function resume(saved){
 if(busy)return;
 busy=true;
 const button=qs('#resumeGame'),newGame=qs('#newGame');
 button.disabled=newGame.disabled=true;
 button.textContent='جارٍ استعادة المباراة…';
 try{
  ({room,token}=saved);
  state=await call(`/api/${room}/restore`,{save:saved.save},55000);
  offset=state.serverNow-Date.now();
  shownResult=0;shownPhase='';
  saveProgress();
  saveHistory();
  render();
 }catch(error){
  room=token=state=null;
  button.textContent='متابعة آخر مباراة';
  notify(error.message);
 }finally{
  busy=false;
  button.disabled=newGame.disabled=false;
 }
}
async function call(path,data,timeout=15000){
 const controller=new AbortController();
 const requestTimer=setTimeout(()=>controller.abort(),timeout);
 try{
  const response=await fetch(path,{method:'POST',headers:{'content-type':'application/json','x-host-token':token||''},
   body:JSON.stringify(data),signal:controller.signal});
  const answer=await response.json().catch(()=>null);
  if(!response.ok||!answer)throw new Error(answer?.error||'الخادم غير متاح الآن. حاول مجددًا.');
  return answer;
 }catch(error){
  if(controller.signal.aborted)throw new Error('استغرق الخادم وقتًا طويلًا. حاول مرة أخرى.');
  if(error instanceof TypeError)throw new Error('تعذّر الاتصال بالخادم. تحقق من الاتصال وحاول مرة أخرى.');
  throw error;
 }finally{clearTimeout(requestTimer)}
}
async function create(){
 if(busy)return;
 const button=qs('#make'),status=qs('#setupStatus');
 const count=Number(qs('#countryCount').value);
 const countries=Array.from({length:count},(_,i)=>({
  name:qs('#country'+i).value,color:qs('#color'+i).value,
  players:[...qs('#playerNames'+i).children].map(field=>field.value)
 }));
 status.hidden=false;
 if(new Set(countries.map(team=>team.color)).size!==count){
  status.textContent='اختر لونًا مختلفًا لكل مملكة.';
  return;
 }
 busy=true;
 button.disabled=true;
 status.textContent='جارٍ تجهيز المباراة…';
 try{
  const settings={difficulty:qs('#difficulty').value,sideInterval:Number(qs('#sideInterval').value)};
  const match=await call('/api/create',{countries,settings,excluded:historyIds()},55000);
  ({room,token,state}=match);
  offset=state.serverNow-Date.now();
  shownResult=0;shownPhase='';
  saveProgress();
  playSound('draw');
  render();
 }catch(error){
  status.textContent=error.message;
 }finally{
  button.disabled=false;
  busy=false;
 }
}
async function act(action,data={}){
 if(busy)return false;
 busy=true;
 const previous=state;
 const draft=new Map([...A.querySelectorAll('.answerbox input,.side-team-card input')].map(input=>[input.id,input.value]));
 try{
  state=await call(`/api/${room}/action`,{action,...data});
  offset=state.serverNow-Date.now();
  saveProgress();
  saveHistory();
  render();
  if(previous.phase===state.phase&&previous.question?.text===state.question?.text&&previous.sideHint===state.sideHint){
   for(const [id,value] of draft){const input=document.getElementById(id);if(input)input.value=value}
  }
  return true;
 }catch(error){notify(error.message);return false}
 finally{busy=false}
}
async function timedAction(action){
 if(action==='continue'&&scoreEditor.open)return;
 const phase=state.phase;
 if(await act(action)||state.phase!==phase||qs('#retryTimed'))return;
 const retry=document.createElement('button');
 retry.className='secondary retry-timed';
 retry.id='retryTimed';
 retry.textContent='حاول المتابعة مرة أخرى';
 retry.onclick=()=>{retry.remove();timedAction(action)};
 (qs('.map-instructions')||A.firstElementChild).append(retry);
}
function clock(deadline,onExpire){
 const counter=qs('#timer');
 let lastValue,expired=false;
 const tick=()=>{
  const left=Math.max(0,Math.ceil((deadline-now())/1000));
  counter.textContent=left;
  if(lastValue!==undefined&&lastValue!==left&&left>0&&(state.phase==='countdown'||left<=3))playSound('count');
  lastValue=left;
  if(!left&&!expired&&!busy){
   expired=true;
   clearInterval(interval);
   delay=setTimeout(onExpire,45);
  }
 };
 interval=setInterval(tick,150);
 tick();
}
function reel(items,selected,duration,button,onComplete,show,onSettled){
 let index=0;
 show(items[0]);
 if(!motion.matches)interval=setInterval(()=>show(items[index++%items.length]),95);
 delay=setTimeout(()=>{
  clearInterval(interval);
  show(selected);
  button.hidden=false;
  button.onclick=onComplete;
  onSettled();
  playSound('draw');
 },motion.matches?160:duration);
}
function lottery(){
 A.innerHTML='<section class="lottery-screen"><div class="lottery-color" id="lotteryColor" aria-hidden="true"></div><p>قرعة بداية المملكة</p><h1 id="lotteryName"></h1><p id="lotteryText">جاري اختيار المملكة التي تبدأ</p><button class="primary" id="beginGame" hidden>ابدأ اللعب</button></section>';
 const button=qs('#beginGame');
 reel(state.countries,state.countries[state.startingTeam],2800,button,()=>act('begin'),team=>{
  qs('#lotteryName').textContent=team.name;
  qs('#lotteryColor').style.backgroundColor=team.color;
  qs('#lotteryColor').style.borderColor=team.color;
 },()=>{qs('#lotteryText').textContent='المملكة التي تبدأ أولًا'});
}
function draw(team){
 A.innerHTML=`<section class="panel">${kingdomHeader(state)}<section class="control glass player-draw-card" style="--turn:${team.color}">
  ${bonuses()}<h1>اختيار لاعب ${esc(team.name)}</h1>
  <p>${state.targets.length===1?'الأرض':'الأراضي'} ${state.targets.map(index=>index+1).join('، ')}</p>
  <div class="player-reel spinning" id="reel"></div><button class="primary draw-next" id="goMap" hidden>التالي</button>
 </section></section>`;
 const button=qs('#goMap');
 reel(team.players,team.players[state.player],2200,button,()=>act('confirmPlayer'),
  name=>{qs('#reel').textContent=name},
  ()=>{qs('#reel').classList.remove('spinning')});
}
function bindLands(){
 A.querySelectorAll('.land[data-i]:enabled').forEach(button=>button.onclick=()=>act('target',{index:Number(button.dataset.i)}));
}
function mapTurn(){
 const side=state.phase==='sideChoose';
 const team=state.countries[side?state.sideWinner:state.turn];
 const targetNames=state.targets.map(index=>index+1).join('، ');
 const reward=side?Math.min(state.sideReward,state.lands.filter(land=>land.owner===null).length):0;
 const title=side?'اختيار أراضي الجائزة':state.phase==='doubleChoose'?'دبلها':'اختيار الأرض';
 const instructions=side?`اختاروا ${landLabel(reward)} من الأراضي المحايدة المظللة (${state.sidePicks.length}/${reward}). تظهر الأراضي الملاصقة أولًا متى ما كانت متاحة.`:state.note;
 A.innerHTML=mapScreen(state,`<section class="map-instructions" style="--turn:${team.color}">
   <small>${side?'المملكة الفائزة بالمهمة':`الدور الآن · الجولة ${state.round+1}`}</small>
   <h1>${esc(team.name)}</h1><h2>${title}</h2><p>${esc(instructions)}</p>
   ${!side&&targetNames?`<p class="selected-land-note">الأراضي المحددة ${targetNames}</p>`:''}
   ${state.phase==='choose'?'<p class="map-key"><span>□ أرض محايدة متاحة</span><span>⚔ أرض خصم يمكن مهاجمتها</span></p>':''}
   ${bonuses()}
  </section>`,{interactive:true});
 bindLands();
 window.scrollTo(0,0);
}
function countdown(){
 A.innerHTML=`<section class="result-screen countdown-screen"><div><p>${esc(state.note)}</p><h1 class="countdown-five" id="timer"></h1><h2>سيبدأ السؤال</h2>${bonuses()}</div></section>`;
 clock(state.endsAt,()=>{playSound('go');timedAction('start')});
}
function answerResult(result){
 const failed=result.type==='attackFailed';
 playSound(failed?'fail':result.correct?'correct':'wrong');
 A.innerHTML=`<section class="result-screen ${result.correct?'good':'bad'} ${failed?'attack-failed':''}" role="status"><div>
  <div class="result-icon" aria-hidden="true">${result.correct?'✓':'✕'}</div><h1 class="result-title">${failed?'فشل الهجوم':result.correct?'إجابة صحيحة':result.type==='timeout'?'انتهى الوقت':'إجابة خاطئة'}</h1>
  ${result.detail?`<p>${esc(result.detail)}</p>`:''}
  ${!result.correct&&result.final?`<div class="correct-reveal">الإجابة الصحيحة <b>${esc(result.answer)}</b></div>`:''}
 </div></section>`;
 delay=setTimeout(render,Math.max(0,result.until-now()));
}
const endTimeControl='<div class="answer-expired" id="answerExpired" hidden><p>وصل العداد إلى صفر. تقدر تسجّل الإجابة أو تنهي الوقت.</p><button class="secondary" id="endAnswerTime" type="button">انتهى الوقت</button></div>';
function waitForAnswer(){
 qs('#endAnswerTime').onclick=()=>act('endAnswerTime');
 clock(state.endsAt,()=>{
  qs('#timer').classList.add('timer-expired');
  qs('#answerExpired').hidden=false;
 });
}
function normalQuestion(){
 const steal=state.phase==='steal',team=state.countries[steal?state.stealTeam:state.turn];
 A.innerHTML=`<section class="panel">${kingdomHeader(state)}<section class="control glass quiz-panel" style="--turn:${team.color}">
  <div class="question-team"><span class="nation-swatch" style="--nation:${team.color}" aria-hidden="true"></span> ${esc(team.name)}</div>
  <h2>${steal?'فرصة الإجابة بعد المشاورة':esc(team.players[state.player])}</h2>
  <div class="question-timer" id="timer" aria-label="ثواني الإجابة المتبقية"></div>
  <p class="question">${esc(state.question.text)}</p>
  ${state.hint?`<p class="answer-hint">أول حرف <b>${esc(state.hint)}</b></p>`:''}
  <form class="answerbox"><input id="typed" maxlength="120" aria-label="الإجابة الأولى" placeholder="اكتب الإجابة" autocomplete="off">
   ${state.twoAnswers?'<input id="typed2" maxlength="120" aria-label="الإجابة الثانية" placeholder="الإجابة الثانية" autocomplete="off">':''}
   <button class="action" type="submit">اعتماد الإجابة</button>
  </form>
  ${endTimeControl}
  <p class="note">${esc(state.note)}</p>
 </section></section>`;
 const action=steal?'steal':'submit';
 qs('form').onsubmit=event=>{
  event.preventDefault();
  const text=qs('#typed').value.trim(), text2=qs('#typed2')?.value.trim()||'';
  if(!text&&!text2)return notify('اكتب الإجابة أولًا');
  act(action,{text,text2});
 };
 qs('#typed').focus({preventScroll:true});
 waitForAnswer();
}
function duel(){
 const shown=state.answerShown;
 const sides=[state.turn,state.defender];
 A.innerHTML=`<section class="panel duel-page">${kingdomHeader(state)}<section class="control glass quiz-panel">
  <h1>⚔ مواجهة أسرع إجابة</h1><div class="duel-preview">${sides.map((id,i)=>`<span class="duel-team" style="--turn:${state.countries[id].color}"><small>${i?'المدافعة':'المهاجمة'}</small>${esc(state.countries[id].name)}</span>`).join('')}</div>
  <div class="question-timer" id="timer" aria-label="ثواني المواجهة">${shown?'—':''}</div><p class="question">${esc(state.question.text)}</p>
  ${shown?`<div class="correct-reveal">الإجابة الصحيحة <b>${esc(state.question.answer)}</b></div><h2>من أجاب بشكل صحيح أولًا؟</h2>
   <div class="duel-buttons">${sides.map(id=>`<button data-team="${id}" style="--turn:${state.countries[id].color}">${esc(state.countries[id].name)}</button>`).join('')}
   <button class="secondary" id="nobody">لم يجب أحد</button></div>`:`<div><button class="primary" id="showAnswer">عرض الإجابة</button></div>${endTimeControl}`}
 </section></section>`;
 phaseSound('duel-'+state.used.length,'attack');
 if(shown){
  A.querySelectorAll('[data-team]').forEach(button=>button.onclick=()=>act('duelResult',{team:Number(button.dataset.team)}));
  qs('#nobody').onclick=()=>act('duelResult',{team:null});
 }else{
  qs('#showAnswer').onclick=()=>act('revealAnswer');
  waitForAnswer();
 }
}
function sideIntro(){
 A.innerHTML='<section class="side-intro-screen"><div class="side-intro-rays"></div><div class="side-intro-star">★</div><h1>ستبدأ <span>المهمة الجانبية</span></h1><div class="side-intro-rule"><b>3 تلميحات</b><i></i><b>3 أراضٍ، ثم أرضان، ثم أرض واحدة</b></div><button class="primary" id="beginSideMission">ابدأ المهمة</button></section>';
 phaseSound('side-'+state.round,'side');
 qs('#beginSideMission').onclick=()=>act('beginSideMission');
}
function sideMission(){
 const mission=state.sideMission, hint=state.sideHint;
 if(hint<0){
  A.innerHTML=`<section class="result-screen countdown-screen side-countdown"><div>
   <p>نوع الإجابة</p><h1>${esc(mission.type)}</h1>
   <h2>يظهر التلميح الأول بعد</h2><div class="question-timer" id="timer" aria-label="الثواني قبل التلميح الأول">5</div>
  </div></section>`;
  clock(state.sideUntil,()=>timedAction('syncSide'));
  return;
 }
 A.innerHTML=`<section class="side-mission clue-mission"><p class="mission-kicker">نوع الإجابة · ${esc(mission.type)}</p>
  <header class="side-clue-heading"><h1>التلميح ${hint+1} من 3</h1>
   <div class="question-timer" id="timer" aria-label="ثواني التلميح المتبقية">30</div>
   <div class="prize-badge">الجائزة ${landLabel(3-hint)}</div></header>
  <div class="clue-stack"><article class="clue-card"><p>${esc(mission.hints.at(-1))}</p></article>
   ${hint>0?`<details class="previous-clues"><summary>التلميحات السابقة</summary>${mission.hints.slice(0,-1).map((clue,i)=>`<p><b>${i+1}.</b> ${esc(clue)}</p>`).join('')}</details>`:''}
  </div>
  <h2>لكل مملكة محاولة واحدة في هذا التلميح</h2>
  <div class="side-team-grid" data-groups="${state.countries.length}">${state.countries.map((team,i)=>`<div class="side-team-card ${state.sideAttempts.includes(i)?'attempted':''}" style="--team:${team.color}">
   <h3>${esc(team.name)}</h3>${state.sideAttempts.includes(i)?
    `<strong>${state.sidePassed.includes(i)?'تجاوزت التلميح':'إجابة خاطئة'}</strong>`:
    `<form data-side-guess="${i}"><input id="sideAnswer${i}" maxlength="120" aria-label="إجابة ${esc(team.name)}" placeholder="اكتب الإجابة" required>
    <button type="submit">اعتماد الإجابة</button><button type="button" class="secondary" data-side-pass="${i}">تجاوز التلميح</button></form>`}
   </div>`).join('')}</div>
  <p class="note" role="status">${esc(state.note)}</p>
 </section>`;
 A.querySelectorAll('[data-side-guess]').forEach(form=>form.onsubmit=event=>{
  event.preventDefault();
  const team=Number(form.dataset.sideGuess);
  act('sideGuess',{hint,team,text:qs('#sideAnswer'+team).value});
 });
 A.querySelectorAll('[data-side-pass]').forEach(button=>button.onclick=()=>act('sidePass',{hint,team:Number(button.dataset.sidePass)}));
 clock(state.sideUntil,()=>timedAction('syncSide'));
}
function sideSuccess(){
 const team=state.countries[state.sideWinner];
 A.innerHTML=`<section class="side-success-screen" style="--winner:${team.color}"><div class="success-confetti">${Array.from({length:18},(_,i)=>`<i style="--i:${i}"></i>`).join('')}</div>
  <div class="success-seal">✓</div><h1>إجابة صحيحة</h1><h2>${esc(team.name)}</h2>
  <div class="success-answer">${esc(state.sideMission.answer)}</div><p class="success-prize">الجائزة ${landLabel(state.sideReward)}</p>
  <button class="primary" id="collectSideReward">اختيار الأراضي</button></section>`;
 phaseSound('side-win-'+state.round,'correct');
 qs('#collectSideReward').onclick=()=>act('collectSideReward');
}
function sideReveal(){
 A.innerHTML=`<section class="side-mission side-reveal"><h1>الإجابة الصحيحة</h1><div class="correct-reveal">${esc(state.sideMission.answer)}</div>
  <button class="primary" id="finishSide">متابعة المباراة</button></section>`;
 qs('#finishSide').onclick=()=>act('finishSideReveal');
}
function mapResult(){
 A.innerHTML=mapScreen(state,`<section class="map-instructions"><h1>${esc(state.note)}</h1>${bonuses()}</section>`,{result:true});
 if(!scoreEditor.open)delay=setTimeout(()=>timedAction('continue'),Math.max(0,state.mapUntil-now()+45));
}
function openScoreEditor(){
 if(busy||!state?.canAdjust)return;
 const lands=scoreEditor.querySelector('#scoreLand');
 const owner=scoreEditor.querySelector('#scoreOwner');
 const status=scoreEditor.querySelector('#scoreStatus');
 status.hidden=true;
 lands.innerHTML=state.lands.map((land,i)=>`<option value="${i}">الأرض ${i+1} · ${esc(state.countries[land.owner]?.name??'محايدة')}</option>`).join('');
 owner.innerHTML=state.countries.map((team,i)=>`<option value="${i}">${esc(team.name)}</option>`).join('')+
  '<option value="">إلغاء النقطة وإرجاع الأرض محايدة</option>';
 lands.value=state.lastLand??state.lands.findIndex(land=>land.owner!==null);
 if(!lands.value)lands.value='0';
 const selectOwner=()=>{owner.value=state.lands[Number(lands.value)].owner??''};
 lands.onchange=selectOwner;
 selectOwner();
 scoreEditor.querySelector('form').onsubmit=async event=>{
  event.preventDefault();
  const save=scoreEditor.querySelector('#saveScore');
  status.hidden=true;
  save.disabled=true;
  if(await act('adjustLand',{index:Number(lands.value),team:owner.value===''?null:Number(owner.value)}))scoreEditor.close();
  save.disabled=false;
 };
 scoreEditor.showModal();
 stopTimers();
}
function victory(){
 const winner=state.countries[state.winner],best=state.bestPlayer;
 const rank=state.countries.map((team,index)=>({team,index,count:landCount(state,index)})).sort((a,b)=>b.count-a.count);
 A.innerHTML=`<section class="victory-screen" style="--winner:${winner?.color||'#879196'}"><div class="final-board">
  ${winner?`<div class="victory-color" aria-hidden="true"></div><p>المملكة الفائزة</p><h1>${esc(winner.name)}</h1><div class="winner-score">${landLabel(landCount(state,state.winner))}</div>`:'<h1>النتائج الحالية</h1>'}
  <div class="final-standings"><h2>النتائج النهائية</h2>${rank.map(({team,index,count})=>`<div class="final-kingdom ${state.winner===index?'winner-row':''}" style="--turn:${team.color}">
    <span class="nation-swatch" aria-hidden="true" style="--nation:${team.color}"></span><strong>${esc(team.name)}</strong><b>${landLabel(count)}</b></div>`).join('')}</div>
  ${best?`<div class="best-player"><span>أفضل لاعب</span><strong>${esc(best.name)}</strong><small>${esc(state.countries[best.team].name)} · ${best.correct} إجابة صحيحة · متوسط تسجيل الإجابة ${(best.avgMs/1000).toFixed(1)} ث</small></div>`:''}
  <button class="primary" id="again">لعبة جديدة</button>
 </div></section>`;
 if(winner)phaseSound('finished','win');
 qs('#again').onclick=home;
}
function exhausted(){
 A.innerHTML=`<section class="panel glass control"><h1>انتهى بنك الأسئلة لهذا الإعداد</h1><p>${esc(state.note)}</p>
  <button class="primary" id="showResults">عرض النتائج الحالية</button></section>`;
 qs('#showResults').onclick=()=>act('endExhausted');
}
function render(){
 stopTimers();
 menuButton.hidden=false;
 skipButton.hidden=adjustButton.hidden=true;
 const result=state.lastResult;
 if(result&&result.id!==shownResult&&result.until>now()){
  shownResult=result.id;
  answerResult(result);
  return;
 }
 switch(state.phase){
  case 'lottery': lottery();break;
  case 'draw': draw(state.countries[state.turn]);break;
  case 'choose': case 'doubleChoose': case 'sideChoose': mapTurn();break;
  case 'countdown': countdown();break;
  case 'question': case 'steal': normalQuestion();break;
  case 'duel': duel();break;
  case 'sideIntro': sideIntro();break;
  case 'sideMission': sideMission();break;
  case 'sideSuccess': sideSuccess();break;
  case 'sideReveal': sideReveal();break;
  case 'mapResult': mapResult();break;
  case 'finished': victory();break;
  case 'questionsExhausted': exhausted();break;
 }
 skipButton.hidden=!state.canSkip;
 adjustButton.hidden=!state.canAdjust;
}
menuButton.onclick=()=>{
 if(busy)return;
 home();
};
skipButton.onclick=()=>{
 if(!busy&&state?.canSkip&&confirm('تتخطى هذا الدور بدون احتساب أرض؟'))void act('skipTurn');
};
adjustButton.onclick=openScoreEditor;
scoreEditor.querySelector('#closeScore').onclick=()=>scoreEditor.close();
scoreEditor.addEventListener('close',()=>{if(state)render()});
bindSound(document.querySelector('#soundToggle'));
home();
const saved=savedMatch();
if(saved)resume(saved);
