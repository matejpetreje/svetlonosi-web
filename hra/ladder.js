'use strict';
// Five timing checks, from the bottom rung to the top. Failure resets the whole climb.
window.createLadderGame=function(api){
 const $=id=>document.getElementById(id),root=$('ladder'),canvas=$('ladderCanvas'),ctx=canvas.getContext('2d');
 const centers=[.72,.28,.66,.34,.58],widths=[.28,.24,.20,.17,.14],speeds=[.82,1.02,1.22,1.42,1.62];let s=null;
 function position(){const p=(s.clock*speeds[s.rung])%2;return .06+.88*(p<=1?p:2-p);}
 function paint(){if(!s)return;const w=canvas.width=420,h=canvas.height=550;ctx.clearRect(0,0,w,h);ctx.fillStyle='#192e29';ctx.fillRect(0,0,w,h);ctx.fillStyle='#986b42';ctx.fillRect(50,22,12,510);ctx.fillRect(358,22,12,510);ctx.fillStyle='#d5a674';ctx.fillRect(51,22,3,510);ctx.fillRect(359,22,3,510);for(let i=0;i<5;i++){const y=475-i*96;ctx.fillStyle=i<s.rung?'#c6d39e':'#8c9482';ctx.fillRect(62,y,296,10);ctx.fillStyle=i<s.rung?'#b4d18c':'#f3c83c';ctx.fillRect(62+(centers[i]-widths[i]/2)*296,y-1,widths[i]*296,12);ctx.fillStyle='#d1d6c0';ctx.font='16px Georgia';ctx.fillText(String(i+1),28,y+11);if(i===s.rung){const x=62+position()*296;ctx.fillStyle='#080e10';ctx.fillRect(x-4,y-15,8,39);ctx.fillStyle='#fff0be';ctx.fillRect(x-1,y-13,2,35);ctx.strokeStyle='#e4cf8d';ctx.lineWidth=2;ctx.strokeRect(45,y-25,331,58);}if(i<s.rung){ctx.strokeStyle='#e4edcc';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(384,y);ctx.lineTo(389,y+7);ctx.lineTo(399,y-7);ctx.stroke();}}
 $('ladderCount').textContent='ŠPRICLE '+(s.rung+1)+' / 5';$('ladderStatus').textContent=s.message||'Zastav střelku ve žlutém úseku.';$('ladderHit').disabled=s.lock>0;
 }
 function save(){api.save(s);}
 function start(restored){s=restored?JSON.parse(JSON.stringify(restored)):{version:1,rung:0,clock:0,lock:0,attempts:0,message:''};if(!Number.isInteger(s.rung)||s.rung<0||s.rung>4)s.rung=0;root.hidden=false;paint();save();}
 function hit(){if(!s||s.lock>0)return;const p=position(),r=s.rung;if(Math.abs(p-centers[r])<=widths[r]/2){api.sound(460+r*100,.09);if(r===4){s=null;root.hidden=true;api.complete();return;}s.rung++;s.clock=0;s.lock=.35;s.message='Výš! Další špricle bude těžší.';}else{s.rung=0;s.clock=0;s.lock=.7;s.attempts++;s.message='Vedle! Celý výstup začíná znovu od první špricle.';api.sound(100,.16,'triangle');}paint();save();}
 function update(dt){if(!s)return;if(s.lock>0){s.lock=Math.max(0,s.lock-dt);if(s.lock===0)s.message='';}else s.clock+=dt;paint();}
 function key(k){if(['e',' ','Enter'].includes(k))hit();return true;}
 $('ladderHit').onclick=hit;return{start,hit,key,update,position,get active(){return !!s},get state(){return s},hide(){s=null;root.hidden=true;}};
};
