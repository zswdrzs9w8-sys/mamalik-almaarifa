let audio,enabled=true;
try{enabled=localStorage.getItem('mamalik-sound')!=='off'}catch{}
const cues={
 draw:[360,480],count:[490],go:[650,720],correct:[520,660,830],wrong:[310,210],
 attack:[180,120],fail:[255,170],side:[420,560,710],win:[392,520,660,784,1020]
};
export function playSound(key){
 if(!enabled)return;
 try{
  audio ||= new (window.AudioContext||window.webkitAudioContext)();
  if(audio.state==='suspended')audio.resume().catch(()=>{});
  cues[key]?.forEach((pitch,i)=>{
   const oscillator=audio.createOscillator(),gain=audio.createGain();
   const start=audio.currentTime+i*.085, duration=key==='win'?.28:.15;
   oscillator.type=key==='attack'?'triangle':'sine';
   oscillator.frequency.value=pitch;
   gain.gain.setValueAtTime(.001,start);
   gain.gain.exponentialRampToValueAtTime(.14,start+.02);
   gain.gain.exponentialRampToValueAtTime(.001,start+duration);
   oscillator.connect(gain);gain.connect(audio.destination);
   oscillator.start(start);oscillator.stop(start+duration);
  });
 }catch{}
}
export function bindSound(button){
 function label(){button.textContent=enabled?'كتم المؤثرات':'تشغيل المؤثرات';button.setAttribute('aria-pressed',String(!enabled))}
 label();
 button.addEventListener('click',()=>{
  enabled=!enabled;
  try{localStorage.setItem('mamalik-sound',enabled?'on':'off')}catch{}
  label();
  if(enabled)playSound('draw');
 });
}
