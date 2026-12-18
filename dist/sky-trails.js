// Routes are device-local, separate from the registered tower location and its records.
const SKY_TRAIL_COLORS=['#eb3343','#ff8222','#eab308','#17a856','#12a8cf','#396af2','#8b43dc'];
function skyTrailMeters(a,b){
  const r=Math.PI/180;
  const h=Math.sin((b.lat-a.lat)*r/2)**2+
    Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lng-a.lng)*r/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
}
function skyTrailGraphic(points){
  let distance=0;
  const edges=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1], b=points[i];
    if(!b.gap){
      const meters=skyTrailMeters(a,b);
      edges.push({a,b,from:distance,meters});
      distance+=meters;
    }
  }
  const groups=SKY_TRAIL_COLORS.map(color=>({color,paths:[]}));
  if(!distance)return {distance,groups:[]};
  // Split each leg at color boundaries; merge adjacent legs of the same color.
  for(const {a,b,from,meters} of edges){
    if(!meters)continue;
    for(let k=0;k<groups.length;k++){
      const lo=Math.max(0,k*distance/groups.length-from);
      const hi=Math.min(meters,(k+1)*distance/groups.length-from);
      if(hi<=lo)continue;
      const at=d=>d===0?a:d===meters?b:{lat:a.lat+(b.lat-a.lat)*d/meters,lng:a.lng+(b.lng-a.lng)*d/meters};
      const p=at(lo), q=at(hi), paths=groups[k].paths, last=paths.at(-1);
      if(last?.at(-1)===p)last.push(q);
      else paths.push([p,q]);
    }
  }
  return {distance,groups:groups.filter(g=>g.paths.length)};
}

function setupTrails(map,lines,locations,startGps){
  const el=id=>document.getElementById(id);
  const box=el('trailBox'), line=el('trailLine'), number=el('trailNumber'), note=el('trailStatus');
  const start=el('trailStart'), stop=el('trailStop'), save=el('trailSave'), cancel=el('trailCancel');
  const selected=()=>lines.find(l=>l.id===line.value);
  const key=()=>JSON.stringify([line.value,Number(number.value)]);
  let state='idle', points=[], started=0, lastGood=0, gap=false, timer, distance=0, savedDistance=0;
  let cached=[], readEpoch=0, loading=false, readFailed=false, database;
  const limit=6000;
  const meters=m=>m>=1000?(m/1000).toFixed(2)+' km':Math.round(m)+' m';
  const gaps=()=>points.filter(p=>p.gap).length;
  const size=()=>meters(distance)+(gaps()?' · 기록 끊김 '+gaps()+'곳':'');
  function openStorage(){
    if(!database)database=new Promise((resolve,reject)=>{
      const open=indexedDB.open('tower-ledger-inspection-trails-v1',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('routes');
      open.onsuccess=()=>resolve(open.result);
      open.onerror=()=>reject(open.error);
    }).catch(error=>{database=null;throw error;});
    return database;
  }
  async function access(mode,id,data){
    const db=await openStorage();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('routes',mode), routes=tx.objectStore('routes');
      const request=mode==='readwrite'?routes.put(data,id):routes.get(id);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
      tx.onerror=()=>reject(tx.error);
    });
  }
  async function loadSelected(center=false){
    const epoch=++readEpoch, id=line.value, n=Number(number.value);
    cached=[];readFailed=false;loading=!!n;
    showSaved();
    if(!n)return;
    try{
      const data=await access('readonly',key());
      if(epoch!==readEpoch||state!=='idle')return;
      const val=data?.points;
      if(data?.version===1&&Array.isArray(val)&&val.length<=limit&&val.every(p=>
         p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180))cached=val;
    }catch{
      if(epoch!==readEpoch||state!=='idle')return;
      readFailed=true;
    }
    if(epoch!==readEpoch||state!=='idle')return;
    loading=false;
    showSaved();
    const point=cached[0]||locations.point(id,n);
    if(center&&point)map.setCenter(point);
  }
  function draw(){
    const graphic=skyTrailGraphic(state==='idle'?cached:points);
    if(state==='idle')savedDistance=graphic.distance;
    else distance=graphic.distance;
    map.trail(graphic.groups);
  }
  function controls(){
    const idle=state==='idle';
    start.hidden=!idle;
    start.disabled=!number.value||loading||readFailed;
    line.disabled=!idle;
    number.disabled=!idle||!line.value;
    stop.hidden=state!=='recording';
    save.hidden=state!=='review';
    save.disabled=!distance;
    cancel.hidden=idle||state==='saving';
    el('trailSummary').textContent=state==='recording'?'🔴 순시로 기록 중':(state==='review'||state==='saving')?'순시로 기록 · 저장 확인':'순시로 기록';
  }
  function showSaved(){
    draw();
    controls();
    note.textContent=!number.value?'도착할 선로와 철탑을 선택하세요.':
      loading?'이 철탑의 순시로를 확인 중입니다…':
      readFailed?'기기 저장소를 열 수 없어요. 일반 Safari 또는 홈 화면의 기별대장에서 다시 열어 주세요.':
      savedDistance?'저장된 순시로 '+meters(savedDistance)+' · 새 경로는 저장할 때만 기존 경로를 바꿉니다.':
      '진입로 입구에서 시작을 누르고, 도착하면 종료하세요.';
  }
  line.append(new Option('선로 선택',''),...lines.map(l=>new Option(l.name,l.id)));
  line.onchange=()=>{
    if(state!=='idle')return;
    number.replaceChildren(new Option('철탑 선택',''));
    const l=selected();
    if(l)for(let n=l.first;n<=l.last;n++)number.append(new Option(n+'호',String(n)));
    void loadSelected();
  };
  number.onchange=()=>{if(state==='idle')void loadSelected(true);};
  function stopRecording(){
    if(state!=='recording')return;
    clearInterval(timer);
    state='review';
    draw();
    controls();
    note.textContent=distance?'미리보기 · '+size()+' · 확인 후 저장하세요.':'연결할 위치가 충분하지 않아요. 취소하고 다시 기록해 주세요.';
  }
  function signal(message){
    if(state==='recording')note.textContent=message+(points.length?' · '+size():'');
  }
  start.onclick=()=>{
    if(!selected()||!number.value||state!=='idle'||loading||readFailed)return;
    points=[]; distance=0; gap=false; lastGood=0; started=Date.now();
    state='recording';
    box.open=true;
    draw();controls();
    signal('시작 위치를 잡는 중 · GPS가 잡히면 출발하세요.');
    timer=setInterval(()=>{
      if(document.hidden||Date.now()-(lastGood||started)>25000)
        signal(points.length?'GPS 대기 중 · 화면을 켜 둬 주세요.':'첫 GPS 위치를 기다리고 있어요.');
    },5000);
    startGps();
  };
  stop.onclick=stopRecording;
  cancel.onclick=()=>{
    if(state==='idle')return;
    if(points.length&&!window.confirm('저장하지 않은 이번 기록만 버릴까요?'))return;
    clearInterval(timer);
    state='idle';points=[];
    showSaved();
  };
  save.onclick=async ()=>{
    if(state!=='review'||!distance)return;
    if(cached.length&&!window.confirm('이 철탑의 기존 순시로를 새 경로로 바꿀까요?'))return;
    state='saving';controls();
    try{
      await access('readwrite',key(),{version:1,recordedAt:new Date(started).toISOString(),points});
    }catch{
      state='review';controls();
      note.textContent='기기에 저장하지 못했어요. 이번 기록은 화면에 남아 있으니 다시 저장해 보세요.';
      return;
    }
    const summary=size();
    cached=points;state='idle';points=[];
    showSaved();
    note.textContent='이 기기에 저장했어요 · '+summary;
  };
  line.onchange();
  function interrupt(){
    if(state!=='recording')return;
    if(points.length)gap=true;
    signal('기록 일시 중단 · 화면으로 돌아오면 이어서 기록해요.');
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)interrupt();
    else signal('GPS 신호를 다시 확인하는 중입니다.');
  });
  window.addEventListener('pagehide',interrupt);
  return {
    isBusy:()=>state!=='idle',
    select(id,n){
      if(state!=='idle'||!lines.some(l=>l.id===id&&n>=l.first&&n<=l.last))return;
      line.value=id; line.onchange();
      number.value=String(n); void loadSelected();
    },
    signal,
    receive(fix){
      if(state!=='recording'||document.hidden)return;
      const {latitude:lat,longitude:lng,accuracy}=fix.coords;
      const time=fix.timestamp, last=points.at(-1);
      if(![lat,lng,accuracy,time].every(Number.isFinite)||Math.abs(lat)>90||Math.abs(lng)>180||
        time<started||time<=lastGood||time>Date.now()+3000)return;
      if(accuracy<=0||accuracy>35){signal('GPS 오차가 커서 이 위치는 제외했어요.');return;}
      if(last&&time-lastGood>35000)gap=true;
      const next={lat,lng,gap};
      const d=last?skyTrailMeters(last,next):0;
      // Reject obviously implausible walking jumps and mark that part unrecorded.
      if(last&&!gap&&d>Math.max(45,(time-lastGood)/1000*8)){
        gap=true; signal('갑자기 튄 GPS 위치는 제외했어요.');return;
      }
      lastGood=time;
      if(last&&!gap&&d<Math.max(4,accuracy*.35)){
        signal('기록 중 · '+size());return;
      }
      gap=false;
      points.push(next);
      draw();
      signal('기록 중 · '+size()+' · 화면을 켜 두세요.');
      if(points.length>=limit){
        stopRecording();
        note.textContent='기록 한도에 도달했어요. 미리보기에서 저장해 주세요. · '+size();
      }
    }
  };
}
