export const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));
export const landCount=(state,team)=>state.lands.filter(land=>land.owner===team).length;
export const landLabel=count=>count===1?'أرض واحدة':count===2?'أرضان':`${count} أراضٍ`;

export function kingdomHeader(state,showEmblems=true){
 return `<header class="topbar"><span class="logo">${showEmblems?'♜ ':''}ممالك المعرفة</span>
  <div class="score">${state.countries.map((team,i)=>`<div class="nation ${i===state.turn?'nation-active':''}" style="--nation:${team.color};border-color:${team.color}">
   ${showEmblems?`<span class="mini-emblem" aria-hidden="true">${team.emblem}</span>`:'<span class="nation-swatch" aria-hidden="true"></span>'}<b>${esc(team.name)}</b><span>${landCount(state,i)}</span>
  </div>`).join('')}</div>
 </header>`;
}
function board(state,interactive){
 const legal=new Set(state.availableTargets||[]);
 const landMarkup=state.lands.map((land,i)=>{
  const owner=state.countries[land.owner];
  const available=interactive&&legal.has(i);
  const selected=state.targets.includes(i);
  const attack=available&&Boolean(owner)&&state.phase==='choose';
  const label=`الأرض ${i+1}، ${land.category}، ${owner?owner.name:'محايدة'}`;
  const tag=interactive?'button':'div';
  return `<${tag} class="land ${owner?'land-owned':''} ${available?'land-available':''} ${attack?'land-attack':''} ${selected?'sel':''}"
    ${owner?`style="--owner:${owner.color}"`:''} aria-label="${esc(label)}"
    ${interactive?`data-i="${i}" ${available?'':'disabled'} type="button"`:''}>
    <span class="land-number">${i+1}</span>
    <small>${esc(land.category)}</small>
   </${tag}>`;
 }).join('');
 return `<div class="board"><div class="map" aria-label="خريطة من خمسة صفوف وخمسة أعمدة">${landMarkup}</div></div>`;
}

export function mapScreen(state,instructions,{interactive=false,result=false}={}){
 return `<section class="map-only${result?' map-result':''}">
  <div class="map-session">
   <div class="map-rail">${kingdomHeader(state,false)}${instructions}</div>
   ${board(state,interactive)}
  </div>
 </section>`;
}
