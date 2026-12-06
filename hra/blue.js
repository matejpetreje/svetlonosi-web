'use strict';
// Five moving birds compete for each thrown morsel. Only Blue's three meals count.
window.createBlueTaming=function(api){
 const $=id=>document.getElementById(id),root=$('blueGame'),canvas=$('blueCanvas'),c=canvas.getContext('2d'),held=new Set();
 const W=900,H=460,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));let s=null,checkpoint=0;
 function bird(i){return{id:i,x:[450,170,310,610,750][i],y:[255,205,345,345,205][i],dir:'down',walk:0,rest:0,phase:i*1.7};}
 function snapshot(){return s?JSON.parse(JSON.stringify(s)):null;}
 function save(){api.save(snapshot());checkpoint=0;}
 function aim(x,y){if(!s||s.phase!=='ready'||api.paused?.())return;s.aim={x:clamp(x,65,W-65),y:clamp(y,135,H-85)};paint();}
 function toss(){if(!s||s.phase!=='ready'||api.paused?.())return;held.clear();s.phase='throw';s.age=0;s.meat={...s.aim};s.throws++;s.message='Kdo bude u sousta první?';api.sfx('meat_throw');paint();save();}
 function start(restored){held.clear();checkpoint=0;s=restored?.version===1&&restored.birds?.length===5?JSON.parse(JSON.stringify(restored)):{version:1,feeds:0,throws:0,stolen:0,clock:0,phase:'ready',age:0,aim:{x:450,y:280},meat:null,birds:Array.from({length:5},(_,i)=>bird(i)),message:'Blue poznáš podle modrého kroužku. Dostaň k ní tři sousta.'};root.hidden=false;canvas.width=W;canvas.height=H;paint();save();canvas.focus({preventScroll:true});}
 function move(b,target,dt,speed){const dx=target.x-b.x,dy=target.y-b.y,d=Math.hypot(dx,dy),step=Math.min(d,speed*dt);if(d>.5){b.x+=dx/d*step;b.y+=dy/d*step;b.dir=Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up');b.walk+=dt*12;}return Math.max(0,d-step);}
 function update(dt){if(!s||api.paused?.())return;dt=Math.min(.1,Math.max(0,dt));s.clock+=dt;s.age+=dt;checkpoint+=dt;
  if(s.phase==='ready'){
   const dx=(held.has('d')||held.has('ArrowRight')?1:0)-(held.has('a')||held.has('ArrowLeft')?1:0),dy=(held.has('s')||held.has('ArrowDown')?1:0)-(held.has('w')||held.has('ArrowUp')?1:0);
   if(dx||dy){const n=Math.hypot(dx,dy);s.aim.x=clamp(s.aim.x+dx/n*280*dt,65,W-65);s.aim.y=clamp(s.aim.y+dy/n*280*dt,135,H-85);}
   for(const b of s.birds){const home=bird(b.id),target={x:home.x+Math.sin(s.clock*.55+b.phase)*70,y:home.y+Math.cos(s.clock*.7+b.phase)*32};move(b,target,dt,b.id===0?36:50);}
  }else if(s.phase==='throw'&&s.age>=.46){s.phase='race';s.age=0;}
  else if(s.phase==='race'){
   // Start every animal together, with the same speed. Aim near Blue to win the race.
   const contenders=s.birds.map(b=>({b,d:Math.hypot(b.x-s.meat.x,b.y-s.meat.y)})).sort((a,b)=>a.d-b.d||a.b.id-b.b.id);
   const winner=contenders[0];for(const b of s.birds)move(b,s.meat,dt,190);
   if(winner.d<=190*dt+12){const won=winner.b.id===0;s.feeds+=won?1:0;s.stolen+=won?0:1;s.phase=s.feeds>=3?'won':'result';s.age=0;s.winner=winner.b.id;s.message=won?'Blue přijala '+s.feeds+'. sousto. '+(s.feeds===3?'Už ti důvěřuje!':'Ještě '+(3-s.feeds)+' do ochočení.'):'Sousto vyfoukl jiný tvor. Počkej, až bude Blue stranou, a zkus to znovu.';api.sfx(won?'blue_feed':'meat_stolen');save();}
  }else if(s.phase==='result'&&s.age>=1.15){s.phase='ready';s.age=0;s.meat=null;s.message='Zamiř blízko k Blue. Ostatní mají také hlad.';save();}
  else if(s.phase==='won'&&s.age>=1.6){const result={feeds:s.feeds,throws:s.throws,stolen:s.stolen};s=null;held.clear();root.hidden=true;api.complete(result);return;}
  if(checkpoint>=1)save();paint();
 }
 function meat(x,y){c.save();c.translate(x,y);c.rotate(-.25);c.fillStyle='#452e29';c.fillRect(-12,-7,25,17);c.fillStyle='#c97669';c.fillRect(-10,-8,20,13);c.fillStyle='#e6ac8b';c.fillRect(-6,-5,9,5);c.fillStyle='#ead9ad';c.fillRect(7,0,13,5);c.restore();}
 function paint(){if(!s)return;c.imageSmoothingEnabled=false;c.clearRect(0,0,W,H);const g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,'#1c382e');g.addColorStop(1,'#324b32');c.fillStyle=g;c.fillRect(0,0,W,H);
  for(let i=0;i<38;i++){c.fillStyle=i%2?'#788c4c30':'#142d2740';c.fillRect((i*137)%W,95+(i*73)%(H-140),28,3);}
  c.strokeStyle='#93b16c33';c.lineWidth=2;c.strokeRect(45,115,W-90,H-180);
  for(const b of [...s.birds].sort((a,b)=>a.y-b.y)){const blue=b.id===0;c.fillStyle=blue?'#8edce9':'#8c997a';c.globalAlpha=.7;c.beginPath();c.ellipse(b.x,b.y+2,blue?30:24,9,0,0,Math.PI*2);c.fill();c.globalAlpha=blue?1:.72;api.actor(c,b.dir,b.x,b.y,blue?77:69,b.walk);c.globalAlpha=1;if(blue){c.fillStyle='#d3f5ff';c.font='bold 18px Georgia';c.textAlign='center';c.fillText('BLUE',b.x,b.y-85);}}
  if(s.phase==='ready'){const p=s.aim;c.strokeStyle='#f1d88c';c.lineWidth=2;c.beginPath();c.ellipse(p.x,p.y,19,7,0,0,Math.PI*2);c.stroke();c.beginPath();c.moveTo(p.x-27,p.y);c.lineTo(p.x-10,p.y);c.moveTo(p.x+10,p.y);c.lineTo(p.x+27,p.y);c.moveTo(p.x,p.y-17);c.lineTo(p.x,p.y-5);c.stroke();}
  if(s.meat&&['throw','race'].includes(s.phase)){const p=Math.min(1,s.age/.46),air=s.phase==='throw',x=air?W/2+(s.meat.x-W/2)*p:s.meat.x,y=air?H-35+(s.meat.y-H+35)*p-Math.sin(p*Math.PI)*120:s.meat.y;meat(x,y);}
  api.rokar?.(c,W/2,H-8);c.fillStyle='#d9d8bd';c.font='16px Georgia';c.textAlign='left';c.fillText('OCHOČENÍ',28,34);
  for(let i=0;i<3;i++){c.fillStyle=i<s.feeds?'#9bdae2':'#122a25';c.fillRect(151+i*40,16,30,26);c.strokeStyle='#8ba8a0';c.strokeRect(151+i*40,16,30,26);}
  c.fillStyle='#e4d7a4';c.textAlign='right';c.font='18px Georgia';c.fillText(s.feeds+' / 3 sousta pro Blue',W-28,35);
  const count=s.feeds+' / 3 sousta · ostatní ukořistili '+s.stolen;$('blueCount').textContent=count;$('blueStatus').textContent=s.message;$('blueThrow').disabled=s.phase!=='ready';
 }
 function pointer(e,throwNow=false){if(!s||api.paused?.())return;const r=canvas.getBoundingClientRect();aim((e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height);if(throwNow){canvas.focus({preventScroll:true});toss();}}
 canvas.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')pointer(e);});canvas.addEventListener('pointerdown',e=>{e.preventDefault();pointer(e,true);});
 $('blueThrow').onclick=toss;$('bluePause').onclick=()=>{held.clear();api.pause();};
 return{start,update,toss,aim,release:()=>held.clear(),key(k,down=true){if(!s)return;if(!down){held.delete(k);return;}if(['a','d','w','s','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(k))held.add(k);else if(['e',' ','Enter'].includes(k))toss();},get active(){return !!s},get state(){return snapshot()},hide(){s=null;held.clear();root.hidden=true;}};
};
