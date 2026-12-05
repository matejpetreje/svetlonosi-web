
'use strict';
window.Campaign717=(()=>{
 const key='svetlonosi-717-chapters-v1',handoff='svetlonosi-717-handoff';let unlocked=false,pending=false;
 function chapter2(){try{unlocked=unlocked||localStorage.getItem(key)==='2';}catch{}return unlocked;}
 function completeFirst(){pending=true;try{sessionStorage.setItem(handoff,'complete');}catch{}}
 function forestReady(legacySave=false){try{pending=pending||sessionStorage.getItem(handoff)==='complete';}catch{}
  if(pending||legacySave){unlocked=true;try{localStorage.setItem(key,'2');}catch{}try{sessionStorage.removeItem(handoff);}catch{}pending=false;}
  return chapter2();
 }
 return{chapter2,completeFirst,forestReady};
})();
