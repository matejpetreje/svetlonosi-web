'use strict';
// One audio graph and scheduler per page. Replays never stack music or ambience.
window.createRunnerAudio=function(scene){
 const sound=window.createForestAudio();let enabled=true,timer=null,active=false;
 try{enabled=localStorage.getItem('svetlonosi-sound')!=='off';}catch{}
 function tick(){const s=scene();sound.setSliding(s.phase==='play'&&s.sliding);sound.update({runner:['play','finish'].includes(s.phase)||s.phase==='cutscene'&&s.cutsceneTimer>=7.55,night:['handoff','gameover'].includes(s.phase)||s.phase==='cutscene'&&s.cutsceneTimer>=1.35,dialogue:s.phase==='chapter_title'});}
 function paint(){const b=document.getElementById('sound');if(b){b.textContent='Zvuk: '+(enabled?'zapnutý':'vypnutý');b.setAttribute('aria-label',enabled?'Vypnout zvuk':'Zapnout zvuk');}}
 function activate(){active=true;sound.setEnabled(enabled);if(timer===null)timer=window.setInterval(tick,100);paint();tick();}
 function toggle(){enabled=!enabled;try{localStorage.setItem('svetlonosi-sound',enabled?'on':'off');}catch{}if(active)sound.setEnabled(enabled);else if(enabled)activate();paint();}
 document.addEventListener('visibilitychange',()=>sound.visibility(document.hidden));window.addEventListener('pagehide',()=>{if(timer!==null){window.clearInterval(timer);timer=null;}sound.visibility(true);});window.addEventListener('pageshow',()=>{if(active){sound.visibility(false);if(timer===null)timer=window.setInterval(tick,100);}});
 paint();document.getElementById('sound').onclick=toggle;
 return{activate,toggle,tick,sfx:name=>sound.sfx(name),get state(){return{...sound.state,preference:enabled,scheduler:timer!==null};}};
};

