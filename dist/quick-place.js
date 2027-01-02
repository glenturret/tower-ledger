'use strict';
// One-tap tower and entrance positions from the ledger. Shares the map's storage format.
const QuickPlace=(()=>{
  const TOWER='tower-ledger:preview:location:v1:', ENTRANCE='tower-ledger:map:entrance:v1:';
  const STAMPS='tower-ledger:entrance-stamps:v1', KEEP=24*3600e3, LIMIT=20;
  const names={tower:'철탑 위치',entrance:'입구'};
  const key=(kind,id,n)=>(kind==='tower'?TOWER:ENTRANCE)+JSON.stringify([id,n]);
  const valid=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
  const meters=(a,b)=>Math.hypot((a.lat-b.lat)*111195,(a.lng-b.lng)*111195*Math.cos(a.lat*Math.PI/180));
  const clock=at=>new Date(at).toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'});
  function read(kind,id,n){
    try{
      const v=JSON.parse(localStorage.getItem(key(kind,id,n)));
      const p=Array.isArray(v)?{lat:v[0],lng:v[1]}:v;
      return valid(p)?{lat:p.lat,lng:p.lng}:null;
    }catch{return null;}
  }
  function write(kind,id,n,{lat,lng}){
    localStorage.setItem(key(kind,id,n),JSON.stringify(kind==='tower'?[lat,lng]:{lat,lng}));
  }
  function stamps(){
    try{
      const list=JSON.parse(localStorage.getItem(STAMPS));
      return Array.isArray(list)?list.filter(s=>valid(s)&&Math.abs(Date.now()-s.at)<KEEP):[];
    }catch{return [];}
  }
  const keepStamps=list=>localStorage.setItem(STAMPS,JSON.stringify(list.slice(-LIMIT)));
  // Watch briefly and keep the best fix: the first one on a phone is often tens of metres off.
  function bestFix(progress){
    return new Promise((resolve,reject)=>{
      if(!navigator.geolocation){reject({code:0});return;}
      let best,failure,watch;
      const finish=()=>{
        clearTimeout(soon);clearTimeout(late);navigator.geolocation.clearWatch(watch);
        if(best)resolve(best);else reject(failure||{code:3});
      };
      const soon=setTimeout(()=>{if(best)finish();},8000), late=setTimeout(finish,16000);
      const started=Date.now();
      watch=navigator.geolocation.watchPosition(({coords,timestamp})=>{
        const fix={lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy};
        if(!valid(fix)||!(fix.accuracy>0)||timestamp<started-5000)return;
        if(!best||fix.accuracy<best.accuracy){best=fix;progress?.(Math.round(fix.accuracy));}
        if(best.accuracy<=8||Date.now()-started>8000)finish();
      },error=>{failure=error;if(error.code===1)finish();},{enableHighAccuracy:true,maximumAge:0,timeout:15000});
    });
  }
  const problem=error=>error?.code===1?'위치 접근이 꺼져 있어요. 아이폰 설정에서 위치 권한을 켜 주세요.':
    error?.code===0?'이 브라우저에서는 위치를 쓸 수 없어요.':'현재 위치를 잡지 못했어요. 하늘이 트인 곳에서 다시 눌러 주세요.';
  let busy=false;
  async function locate(button){
    if(busy)return null;
    busy=true;
    const label=button.textContent;
    button.disabled=true;button.textContent='위치 잡는 중…';
    try{
      const fix=await bestFix(m=>{button.textContent='위치 잡는 중… 오차 '+m+'m';});
      if(fix.accuracy>50){toast('GPS 오차가 '+Math.round(fix.accuracy)+'m로 커서 저장하지 않았어요. 잠시 후 다시 눌러 주세요.');return null;}
      return fix;
    }catch(error){toast(problem(error));return null;}
    finally{busy=false;button.disabled=false;button.textContent=label;}
  }
  // A tower pin almost on top of another one usually means the wrong number is open.
  function neighbour(id,n,point){
    const l=M.LINES.find(v=>v.id===id);
    for(let i=l.start??1;i<=(l.end??l.count);i++){
      const other=i!==n&&read('tower',id,i);
      if(other&&meters(other,point)<40)return i;
    }
  }
  async function save(kind,id,n,point,about){
    const close=kind==='tower'&&neighbour(id,n,point);
    const message=M.LINES.find(l=>l.id===id).name+' '+n+'호\n'+about+
      (close?'\n\n⚠ '+close+'호 위치와 거의 같은 자리예요. 철탑 번호를 확인해 주세요.':'')+
      (read(kind,id,n)?'\n\n이미 등록된 위치가 있어요. 새 위치로 바꿉니다.':'');
    if(!await ask(names[kind]+' 저장',message,'저장'))return false;
    try{write(kind,id,n,point);}catch{toast('위치를 저장하지 못했습니다. 저장 공간을 확인해 주세요.');return false;}
    toast(n+'호 '+names[kind]+'를 지도에 저장했습니다.');
    render();
    return true;
  }
  async function here(kind,button){
    const id=lineId,n=tower,fix=await locate(button);
    if(fix)await save(kind,id,n,fix,'지금 서 있는 곳 · GPS 오차 약 '+Math.round(fix.accuracy)+'m');
  }
  async function stamp(button){
    const fix=await locate(button);
    if(!fix)return;
    try{keepStamps([...stamps(),{lat:fix.lat,lng:fix.lng,accuracy:Math.round(fix.accuracy),at:Date.now()}]);}
    catch{toast('입구를 저장하지 못했습니다. 저장 공간을 확인해 주세요.');return;}
    toast('입구를 찍었습니다. 철탑을 열면 그 철탑 입구로 저장할 수 있어요.');
    render();
  }
  async function useStamp(s){
    const id=lineId,n=tower;
    if(!await save('entrance',id,n,s,clock(s.at)+'에 찍은 입구 · GPS 오차 약 '+s.accuracy+'m'))return;
    try{keepStamps(stamps().map(v=>v.at===s.at?{...v,used:n+'호'}:v));}catch{}
    render();
  }
  function make(tag,text,className){
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(className)node.className=className;
    return node;
  }
  function action(text,run,className){
    const button=make('button',text,className);
    button.type='button';button.onclick=()=>void run(button);
    return button;
  }
  // The walked route lives in the map's own database; read only its length here.
  const routes=new Map();
  function readRoute(id,n){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open('tower-ledger-inspection-trails-v1',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('routes');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result, get=db.transaction('routes').objectStore('routes').get(JSON.stringify([id,n]));
        get.onsuccess=()=>{db.close();resolve(get.result);};
        get.onerror=()=>{db.close();reject(get.error);};
      };
    }).then(v=>{
      const list=Array.isArray(v?.points)&&v.points.every(valid)?v.points:[];
      return {distance:list.reduce((sum,p,i)=>i&&!p.gap?sum+meters(list[i-1],p):sum,0),at:Date.parse(v?.recordedAt)};
    });
  }
  function checkRoute(){
    const id=lineId,n=tower,k=JSON.stringify([id,n]);
    readRoute(id,n).catch(()=>null).then(route=>{
      const old=routes.get(k);
      routes.set(k,route);
      if(JSON.stringify(old)!==JSON.stringify(route)&&current==='towerView'&&lineId===id&&tower===n)renderTower(false);
    });
  }
  function routeRow(){
    const route=routes.get(JSON.stringify([lineId,tower])), done=route?.distance>0, box=make('div','','placeRow');
    const head=make('div');
    const far=done?(route.distance>=1000?(route.distance/1000).toFixed(1)+'km':Math.round(route.distance)+'m'):'';
    head.append(make('strong','가는 길'),make('span',done?far+' 저장됨':route===null?'확인 못 함':'기록 없음',done?'placeDone':'placeMissing'));
    box.append(head);
    if(!skyEditor){
      const buttons=make('div','','placeButtons'), id=lineId, n=tower;
      const go=kind=>document.getElementById('skyOpen').openAt({kind,lineId:id,tower:n});
      if(done)buttons.append(action('길 보기',()=>go('trail-view'),'primary'));
      buttons.append(action(done?'다시 기록':'걸으며 길 기록',()=>go('trail-record')));
      buttons.append(action('다른 앱 기록(GPX) 가져오기',()=>go('trail-import')));
      box.append(buttons,make('p','입구에서 누르고 걸어가세요. 기록 중 ‘주머니 모드’를 누르면 화면을 까맣게 한 채 넣고 걸을 수 있어요.','caption'));
    }
    return box;
  }
  function row(kind){
    const point=read(kind,lineId,tower), box=make('div','','placeRow');
    const state=make('span',point?'등록됨':'미등록',point?'placeDone':'placeMissing');
    const head=make('div');head.append(make('strong',names[kind]),state);
    const buttons=make('div','','placeButtons');
    buttons.append(action(kind==='tower'?'지금 철탑 밑이에요':'지금 입구예요',b=>here(kind,b),point?'':'primary'));
    if(!skyEditor)buttons.append(action('지도에서 찍기',()=>document.getElementById('skyOpen').openAt({kind,lineId,tower})));
    box.append(head,buttons);
    return box;
  }
  function renderTower(check=true){
    const card=document.getElementById('placeCard');
    if(busy)return;
    const parts=[row('tower')], at=read('tower',lineId,tower);
    const list=read('entrance',lineId,tower)?[]:stamps().reverse();
    if(at)list.sort((a,b)=>meters(a,at)-meters(b,at));
    if(list.length){
      const offer=make('div','','placeOffer');
      offer.append(make('strong','오늘 찍어 둔 입구가 있어요'));
      for(const s of list.slice(0,3))offer.append(action(clock(s.at)+(at?' · 철탑에서 '+Math.round(meters(s,at))+'m':'')+(s.used?' · '+s.used+'에 사용':'')+' → '+tower+'호 입구로 저장',()=>useStamp(s),'primary'));
      parts.push(offer);
    }
    parts.push(row('entrance'),routeRow());
    card.replaceChildren(...parts);
    if(check&&typeof indexedDB!=='undefined')checkRoute();
  }
  function renderHome(){
    const list=stamps(), last=list.at(-1);
    document.getElementById('stampStatus').textContent=last?'최근 입구 '+list.length+'곳 · 마지막 '+clock(last.at)+(last.used?' ('+last.used+')':' · 철탑을 열어 저장하세요'):'입구에 도착하면 한 번만 누르세요. 철탑은 나중에 고르면 됩니다.';
    document.getElementById('stampUndo').hidden=!last;
  }
  function render(){
    if(current==='towerView')renderTower();
    else if(current==='linesView')renderHome();
    else if(current==='listView')renderList();
  }
  function renderList(){
    for(const cell of document.getElementById('towerGrid').children){
      const n=Number(cell.dataset.number);
      cell.dataset.tower=read('tower',lineId,n)?'1':'';
      cell.dataset.entrance=read('entrance',lineId,n)?'1':'';
    }
    filterTowerGrid();
  }
  document.getElementById('stampEntrance').onclick=event=>void stamp(event.currentTarget);
  document.getElementById('stampUndo').onclick=async()=>{
    const list=stamps(), last=list.at(-1);
    if(!last||!await ask('찍은 입구 지우기',clock(last.at)+'에 찍은 입구를 지울까요?\n철탑에 이미 저장한 입구는 그대로 남습니다.','지우기'))return;
    try{keepStamps(list.slice(0,-1));}catch{}
    render();
  };
  // Positions may also change in the map, which runs in its own frame.
  window.addEventListener('storage',event=>{
    if(!event.key||[TOWER,ENTRANCE,STAMPS].some(p=>event.key.startsWith(p)))render();
  });
  return {render};
})();
