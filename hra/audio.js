'use strict';
// Original procedural score, with locally hosted recorded cloth foley for sliding.
const forestSlideUrl=typeof document!=='undefined'&&document.currentScript?.src?new URL('assets/sfx/slide.wav',document.currentScript.src).href:null;
const forestCollapseUrl=typeof document!=='undefined'&&document.currentScript?.src?new URL('assets/sfx/building-collapse.mp3',document.currentScript.src).href:null;
window.createForestAudio=function(){
 let ac,master,music,air,water,fx,windFilter,waterFilter,noiseBuffer,enabled=false,mode='forest',nextBeat=0,beat=0,nextBird=0,nextHooper=0,nextBubble=0,notes=0,effects=0,waterLevel=0,lastEffect=null;
 const midi=n=>440*Math.pow(2,(n-69)/12);
 function tone(freq,at,duration,volume=.04,type='sine',bus=music,endFreq){
  if(!ac||!enabled)return;const o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(freq,at);if(endFreq)o.frequency.exponentialRampToValueAtTime(endFreq,at+duration);g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),at+.015);g.gain.exponentialRampToValueAtTime(.0001,at+duration);o.connect(g);g.connect(bus);o.onended=()=>{o.disconnect();g.disconnect();};o.start(at);o.stop(at+duration+.03);notes++;
 }
 // Layered, filtered voices approximate bowed strings and mellow fantasy horns.
 function fantasyNote(note,at,duration,volume,instrument='strings'){
  if(!ac||!enabled)return;const filter=ac.createBiquadFilter(),gain=ac.createGain();filter.type='lowpass';filter.frequency.value=instrument==='horn'?1050:1850;filter.Q.value=.55;gain.gain.setValueAtTime(.0001,at);gain.gain.exponentialRampToValueAtTime(volume,at+Math.min(.07,duration*.23));gain.gain.exponentialRampToValueAtTime(.0001,at+duration);filter.connect(gain);gain.connect(music);let remaining=2;
  for(const cents of [-5,5]){const o=ac.createOscillator();o.type=instrument==='horn'?'triangle':'sawtooth';o.frequency.value=midi(note)*Math.pow(2,cents/1200);o.connect(filter);o.onended=()=>{o.disconnect();if(--remaining===0){filter.disconnect();gain.disconnect();}};o.start(at);o.stop(at+duration+.03);notes++;}
 }
 function noise(at,duration,volume,frequency=700,bus=fx){if(!ac||!enabled)return;const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain();s.buffer=noiseBuffer;f.type='lowpass';f.frequency.value=frequency;g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(volume,at+.015);g.gain.exponentialRampToValueAtTime(.0001,at+duration);s.connect(f);f.connect(g);g.connect(bus);s.onended=()=>{s.disconnect();f.disconnect();g.disconnect();};s.start(at);s.stop(at+duration+.02);}
 // Both surfaces share road foley and gain; grass only raises pitch by two semitones.
 let stepBuffer;
 function footstep(grass,at){if(!ac||!enabled)return;const duration=.21;
  if(!stepBuffer){stepBuffer=ac.createBuffer(1,Math.ceil(ac.sampleRate*duration),ac.sampleRate);const data=stepBuffer.getChannelData(0);let low=0;
   for(let i=0;i<data.length;i++){const p=i/data.length,white=Math.random()*2-1;low=low*.72+white*.28;const envelope=Math.sin(Math.PI*Math.pow(p,.65))*Math.pow(1-p,1.4),grit=.55+.45*Math.sin(i/57)**2;data[i]=low*envelope*grit;}}
  const pitch=grass?Math.pow(2,2/12):1,source=ac.createBufferSource(),filter=ac.createBiquadFilter(),gain=ac.createGain();source.buffer=stepBuffer;source.playbackRate.value=pitch;filter.type='lowpass';filter.frequency.value=1050*pitch;filter.Q.value=.6;gain.gain.value=.18;source.connect(filter);filter.connect(gain);gain.connect(fx);source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};source.start(at);source.stop(at+duration/pitch+.01);
 }
 // A single, continuous recording; repeated slide requests never retrigger attacks.
 let slideBuffer,slideVoice=null,slideWanted=false,slideLoading=null;
 function loadSlide(){if(slideLoading||!ac||!forestSlideUrl||typeof fetch!=='function')return;slideLoading=fetch(forestSlideUrl).then(r=>{if(!r.ok)throw Error('Slide sound unavailable');return r.arrayBuffer();}).then(b=>ac.decodeAudioData(b)).then(buffer=>{slideBuffer=buffer;if(slideWanted&&enabled)startSlideVoice();}).catch(()=>{slideLoading=null;});}
 function startSlideVoice(){if(slideVoice||!slideBuffer||!ac||!enabled)return;const at=ac.currentTime,source=ac.createBufferSource(),gain=ac.createGain();source.buffer=slideBuffer;source.loop=true;gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.124,at+.10);source.connect(gain);gain.connect(fx);slideVoice={source,gain};source.onended=()=>{source.disconnect();gain.disconnect();};source.start(at);}
 function setSliding(on){slideWanted=!!on;if(on){if(enabled){loadSlide();startSlideVoice();}return;}if(!slideVoice)return;const voice=slideVoice;slideVoice=null;const at=ac.currentTime;voice.gain.gain.cancelScheduledValues(at);voice.gain.gain.setValueAtTime(voice.gain.gain.value,at);voice.gain.gain.linearRampToValueAtTime(0,at+.14);voice.source.stop(at+.16);}
 function slideFoley(at){if(!ac||!enabled)return;loadSlide();if(!slideBuffer)return;const source=ac.createBufferSource(),gain=ac.createGain();source.buffer=slideBuffer;source.loop=true;gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.1,at+.12);gain.gain.setValueAtTime(.1,at+.75);gain.gain.linearRampToValueAtTime(0,at+1.15);source.connect(gain);gain.connect(fx);source.onended=()=>{source.disconnect();gain.disconnect();};source.start(at);source.stop(at+1.18);}
 // Recorded falling timber and debris, replacing the short synthetic taps.
 let collapseBuffer,collapseLoading=null;
 function loadCollapse(){if(collapseLoading||!ac||!forestCollapseUrl||typeof fetch!=='function')return;collapseLoading=fetch(forestCollapseUrl).then(r=>{if(!r.ok)throw Error('Collapse sound unavailable');return r.arrayBuffer();}).then(b=>ac.decodeAudioData(b)).then(buffer=>{collapseBuffer=buffer;}).catch(()=>{collapseLoading=null;});}
 function collapseFoley(at){if(!ac||!enabled)return;loadCollapse();if(!collapseBuffer)return;const source=ac.createBufferSource(),gain=ac.createGain(),duration=collapseBuffer.duration;source.buffer=collapseBuffer;gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.72,at+.04);gain.gain.setValueAtTime(.72,at+Math.max(.05,duration-.8));gain.gain.linearRampToValueAtTime(0,at+duration);source.connect(gain);gain.connect(fx);source.onended=()=>{source.disconnect();gain.disconnect();};source.start(at);source.stop(at+duration+.02);}
 function loopNoise(bus,freq,type){const s=ac.createBufferSource(),f=ac.createBiquadFilter();s.buffer=noiseBuffer;s.loop=true;f.type=type;f.frequency.value=freq;f.Q.value=.4;s.connect(f);f.connect(bus);s.start();return f;}
 function init(){if(ac)return;const C=window.AudioContext||window.webkitAudioContext;if(!C)return;ac=new C();master=ac.createGain();const limiter=ac.createDynamicsCompressor();master.gain.value=0;master.connect(limiter);limiter.connect(ac.destination);music=ac.createGain();air=ac.createGain();water=ac.createGain();fx=ac.createGain();music.gain.value=.45;air.gain.value=.035;water.gain.value=0;fx.gain.value=.5;for(const b of [music,air,water,fx])b.connect(master);noiseBuffer=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate);const data=noiseBuffer.getChannelData(0);let brown=0;for(let i=0;i<data.length;i++){brown=(brown+Math.random()*.04-.02)/1.02;data[i]=brown*8;}windFilter=loopNoise(air,520,'lowpass');waterFilter=loopNoise(water,620,'lowpass');nextBeat=ac.currentTime+.05;nextBird=ac.currentTime+1;}
 function setEnabled(on){if(!on)setSliding(false);enabled=!!on;try{if(enabled){init();loadSlide();loadCollapse();}if(ac){if(enabled)ac.resume()?.catch?.(()=>{});master.gain.cancelScheduledValues(ac.currentTime);master.gain.setTargetAtTime(enabled?.65:0,ac.currentTime,.12);if(enabled){nextBeat=Math.max(nextBeat,ac.currentTime+.03);nextBird=ac.currentTime+1;}}}catch{}return enabled;}
 function bird(at=ac?.currentTime||0,count=2){for(let i=0;i<count;i++){tone(1500+i*210,at+i*.17,.14,.08,'sine',fx,2400+i*120);tone(2300+i*100,at+i*.17+.11,.12,.045,'sine',fx,1700);}}
 function sfx(name){if(!enabled||!ac)return;effects++;lastEffect=name;const t=ac.currentTime+.01;
  if(name==='jump'){noise(t,.17,.17,1700);tone(170,t,.19,.075,'sine',fx,390);}
  else if(name==='meat_throw'){noise(t,.12,.1,1800);}
  else if(name==='blue_feed'){tone(620,t,.12,.06,'sine',fx,900);tone(900,t+.12,.18,.05,'sine',fx,1200);}
  else if(name==='meat_stolen'){noise(t,.09,.09,1600);tone(250,t,.1,.035,'triangle',fx,180);}
  else if(name==='land'){noise(t,.14,.15,650);}
  else if(name==='slide')slideFoley(t);
  else if(name==='impact'){noise(t,.32,.28,650);tone(85,t,.20,.10,'triangle',fx,32);}
  else if(name==='rumble'){noise(t,1.05,.26,210);tone(42,t,.9,.085,'sine',fx,26);}
  else if(name==='collapse')collapseFoley(t);
  else if(name==='fog'){noise(t,.9,.09,1000);tone(220,t,.8,.025,'sine',fx,110);}
  else if(name==='hero_switch'){for(let i=0;i<3;i++)tone(midi(62+i*5),t+i*.11,.34,.06,'triangle',fx);}
  else if(name==='obstacle_pass'){noise(t,.12,.06,1450);}
  else if(name==='countdown'){tone(660,t,.12,.055,'sine',fx);}
  else if(name==='chapter_chime'||name==='handoff'){for(let i=0;i<3;i++)tone(midi(62+[0,7,12][i]),t+i*.12,.5,.06,'sine',fx);}
  else if(name==='step_path')footstep(false,t);
  else if(name==='step_grass')footstep(true,t);
  else if(name==='twig'){noise(t,.09,.16,1600);tone(740,t,.06,.025,'triangle',fx,280);}
  else if(name==='cards_in'||name==='cards_out'){const out=name==='cards_out';for(let i=0;i<12;i++){const at=t+i*.105;tone(midi((out?58:79)+(out?i:-i)),at,.24,.055,'triangle',fx);noise(at,.09,.045,1600);}tone(out?660:180,t+1.15,.7,.07,'sine',fx,out?330:90);}
  else if(name==='helmet_on'){noise(t,.07,.1,480);tone(370,t,.09,.06,'triangle',fx,240);}
  else if(name==='barrier_place'||name==='barrier_remove'){for(let i=0;i<3;i++){noise(t+i*.12,.10,.10,400);tone(140,t+i*.12,.10,.06,'triangle',fx,75);}}
  else if(name==='cloth_open'||name==='cloth_remove'){noise(t,.4,.11,1150);noise(t+.15,.3,.06,720);}
  else if(name==='build'){for(let i=0;i<18;i++){const at=t+i*.12;noise(at,.045,.09,500+i%3*350);tone(midi(62+[0,7,4,12,7,4][i%6]),at,.08,.05,'triangle',fx);}tone(880,t+2.2,.35,.08,'sine',fx);}
  else if(name==='helmet_throw'){noise(t,.3,.1,1500);tone(400,t,.32,.035,'sine',fx,170);noise(t+.36,.16,.12,450);}
  else if(name==='hammer'){for(const [f,v] of [[190,.13],[530,.08],[1130,.035],[1760,.018]])tone(f,t,.45,v,'sine',fx,f*.98);noise(t,.045,.13,2500);}
  else if(name==='hooper'){for(let i=0;i<4;i++){tone(1250+i%2*270,t+i*.085,.075,.037,'sine',fx,1850-i*120);noise(t+i*.085,.035,.025,1900);}}
  else if(name==='bag_run'){for(let i=0;i<7;i++){noise(t+i*.085,.06,.075,650);tone(250+i%2*80,t+i*.085,.07,.045,'triangle',fx,170);}}
  else if(name==='barrel'){tone(105,t,.23,.15,'sine',fx,65);noise(t,.08,.11,420);}
  else if(name==='machete'){noise(t,.20,.25,2900);tone(160,t+.18,.13,.16,'triangle',fx,55);noise(t+.19,.20,.22,480);bird(t+.30,7);}
  else if(name==='shot'){noise(t,.55,.65,1600);tone(85,t,.36,.25,'sawtooth',fx,26);}
  else if(name==='log'){noise(t,.48,.25,350);tone(70,t+.1,.24,.14,'triangle',fx,35);}
  else if(name==='bow'){noise(t,.13,.09,2200);tone(480,t,.16,.07,'triangle',fx,160);}
  else if(name==='punch'){noise(t,.13,.2,330);}
  else if(name==='pickup'){for(let i=0;i<3;i++)tone(midi(72+i*4),t+i*.085,.28,.09,'triangle',fx);}
  else if(name==='birds')bird(t,5);
 }
 function update(scene={}){if(!enabled||!ac||ac.state!=='running')return;const t=ac.currentTime,newMode=scene.runner?'runner':scene.battle?'battle':scene.mourning?'mourning':scene.chase?'chase':scene.night?'night':'forest';if(mode!==newMode){mode=newMode;nextBeat=t+.04;beat=0;}music.gain.setTargetAtTime(scene.dialogue?.27:.45,t,.35);air.gain.setTargetAtTime(mode==='battle'?.012:scene.night?.023:.045,t,.8);waterLevel=scene.water||0;water.gain.setTargetAtTime(waterLevel*.038,t,.55);windFilter.frequency.setTargetAtTime(420+Math.sin(t*.13)*150,t,1);
  const action=['battle','chase','runner'].includes(mode),step=mode==='runner'?.21:action?.24:mode==='mourning'?.64:.43;let limit=0;if(nextBeat<t-.5)nextBeat=t+.02;
  while(nextBeat<t+.18&&limit++<4){const a=nextBeat,b=beat++,bar=Math.floor(b/16)%4,root=mode==='runner'?[50,46,48,45][Math.floor(b/12)%4]:[50,46,53,48][bar];if(mode!=='runner'&&b%16===0){for(const interval of [0,7,12])tone(midi(root+interval),a,step*15,.027,'sine');}
   if(mode==='runner'){
    const motif=[0,7,12,7,3,7,12,15,12,7,3,7];fantasyNote(root+motif[b%12],a,step*1.25,.025);
    if(b%6===0){tone(midi(root-12),a,step*5.7,.075,'triangle');fantasyNote(root+3,a,step*5,.018);fantasyNote(root+7,a,step*5,.018);}
    if(b%3===0){const melody=[7,10,12,7,3,7,10,12,7,3,0,-2,4,7,11,7];fantasyNote(root+12+melody[Math.floor(b/3)%16],a,step*2.7,.055,'horn');tone(90,a,.22,.105,'sine',music,35);noise(a,.08,.04,900,music);}
    if(b%3===2)noise(a,.10,.045,1200,music);if(b%12===0)tone(midi(root+24),a,step*4,.025,'sine');
   }
   else if(action){tone(midi(root-12+(b%4===2?7:0)),a,step*.8,.08,'triangle');if(b%2===0){tone(115,a,.16,.12,'sine',music,35);noise(a,.08,.04,1800,music);}if(b%4===3)noise(a,.11,.08,1400,music);tone(midi(root+12+[0,3,7,10,7,3,12,7][b%8]),a,step*.7,.04,'triangle');}
   else if(b%2===0){const seq=mode==='mourning'?[7,3,0,-2,0,3,7,3]:[0,7,12,10,7,3,5,7];tone(midi(root+12+seq[Math.floor(b/2)%8]),a,step*2.7,.045,mode==='night'?'sine':'triangle');}nextBeat+=step;
  }
  if(waterLevel>.05&&t>nextBubble){tone(400+Math.random()*350,t,.12,.08,'sine',water,210+Math.random()*130);nextBubble=t+.25+Math.random()*.6;}if(scene.hoopers&&t>nextHooper){sfx('hooper');nextHooper=t+5+Math.random()*6;}
  if(t>nextBird){if(!scene.night&&!scene.battle&&!scene.mourning&&!scene.runner)bird(t+.03,2+Math.floor(Math.random()*2));nextBird=t+5+Math.random()*7;}
 }
 function visibility(hidden){if(hidden)setSliding(false);if(!ac)return;if(hidden)ac.suspend()?.catch?.(()=>{});else if(enabled){ac.resume()?.catch?.(()=>{});nextBeat=ac.currentTime+.05;}}
 return{setEnabled,setSliding,update,sfx,visibility,beep:(f,d,type,v)=>{if(enabled&&ac)tone(f,ac.currentTime+.005,d,v,type,fx);},get state(){return{enabled,context:ac?.state||'uninitialized',mode,notes,effects,lastEffect,water:waterLevel};}};
};

