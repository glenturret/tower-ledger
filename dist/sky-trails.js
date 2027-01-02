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

// Read only location samples and track boundaries, never GPX names, links or extensions.
function parseLedgerTrailGPX(xml,limit){
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('일반 GPX 파일만 가져올 수 있습니다.');
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  const root=doc.documentElement;
  if(root?.localName!=='gpx'||doc.getElementsByTagNameNS('*','parsererror').length||
    !['','http://www.topografix.com/GPX/1/0','http://www.topografix.com/GPX/1/1'].includes(root.namespaceURI||''))
      throw Error('GPX 파일 형식을 확인해 주세요.');
  const ns=root.namespaceURI;
  const children=(node,name)=>Array.from(node.children).filter(e=>e.localName===name&&e.namespaceURI===ns);
  const tracks=children(root,'trk').map(t=>children(t,'trkseg')).filter(segments=>
    segments.some(seg=>children(seg,'trkpt').length));
  if(tracks.length>1)throw Error('한 철탑에 한 경로씩 가져올 수 있어요. 경로 하나만 담긴 GPX를 선택해 주세요.');
  const points=[];
  let firstTime;
  for(const seg of tracks[0]||[]){
    let broken=points.length>0, previousTime=NaN;
    for(const pt of children(seg,'trkpt')){
      const a=pt.getAttribute('lat')?.trim(), b=pt.getAttribute('lon')?.trim();
      const lat=Number(a), lng=Number(b);
      if(!a||!b||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180){
        broken=points.length>0; previousTime=NaN; continue;
      }
      const time=Date.parse(children(pt,'time')[0]?.textContent?.trim()||'');
      if(Number.isFinite(time)&&firstTime===undefined)firstTime=time;
      if(Number.isFinite(previousTime)&&Number.isFinite(time)&&(time<previousTime||time-previousTime>60000))
        broken=points.length>0;
      // Logger apps write a point every second; steps under 4 m add nothing but length.
      if(!broken&&points.length&&skyTrailMeters(points.at(-1),{lat,lng})<4){previousTime=time;continue;}
      points.push({lat,lng,gap:broken});
      if(points.length>limit)throw Error('기록이 너무 길어요. 6,000점 이하로 나눈 GPX를 선택해 주세요.');
      broken=false; previousTime=time;
    }
  }
  if(!skyTrailGraphic(points).distance)throw Error('파일에 이어진 이동 경로가 없어요. 실제로 기록한 GPX를 선택해 주세요.');
  return {points,firstTime};
}

function setupTrails(map,lines,locations,startGps,readEntranceGps){
  const el=id=>document.getElementById(id);
  const box=el('trailBox'), line=el('trailLine'), number=el('trailNumber'), note=el('trailStatus');
  const start=el('trailStart'), stop=el('trailStop'), save=el('trailSave'), cancel=el('trailCancel');
  const chooseGpx=el('trailImport'), gpxFile=el('trailGpxFile');
  const mode=el('trailMode'), card=el('trailCard'), fit=el('trailFit'), entrance=el('trailEntrance');
  const details=el('trailDetails'), add=el('trailAdd');
  const selected=()=>lines.find(l=>l.id===line.value);
  const key=()=>JSON.stringify([line.value,Number(number.value)]);
  let state='idle', points=[], started=0, lastGood=0, gap=false, timer, distance=0, savedDistance=0;
  let cached=[], readEpoch=0, loading=false, readFailed=false, database;
  let browse=false, endpoints=[];
  const entryPrefix='tower-ledger:map:entrance:v1:';
  const entries=new Map(), entryMarkers=new Map();
  const entryMode=el('entranceMode'), entryPick=el('entryPick'), entryGps=el('entryGps'), entryDelete=el('entryDelete');
  const entrySave=el('entrySave'), entryCancel=el('entryCancel'), entryHelp=el('entranceHelp'), entryActions=el('entranceDraftActions');
  let entryDraft=null, draftMarker;
  const validEntry=(p)=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
  const entryKey=(id,n)=>JSON.stringify([id,n]);
  function loadEntries(){
    try{
      for(const k of Object.keys(localStorage).filter(k=>k.startsWith(entryPrefix))){
        try{
          const [id,n]=JSON.parse(k.slice(entryPrefix.length)), l=lines.find(v=>v.id===id);
          const point=JSON.parse(localStorage.getItem(k));
          if(l&&Number.isInteger(n)&&n>=l.first&&n<=l.last&&validEntry(point))
            entries.set(entryKey(id,n),{id,n,point:{lat:point.lat,lng:point.lng}});
        }catch{}
      }
    }catch{}
  }
  loadEntries();
  const manualEntry=()=>entries.get(key())?.point;
  function refreshEntryMarkers(){
    for(const [k,overlay] of entryMarkers){
      const record=entries.get(k);
      if(!browse||!record||!locations.isVisible(record.id)){overlay.setMap(null);entryMarkers.delete(k);}
    }
    if(!browse)return;
    for(const [k,{id,n,point}] of entries){
      if(entryMarkers.has(k)||!locations.isVisible(id))continue;
      const pin=document.createElement('button');pin.type='button';pin.className='entrance-pin';
      pin.textContent='입구 '+n;pin.title=lines.find(l=>l.id===id).name+' '+n+'호 진입로 입구';
      pin.setAttribute('aria-label',pin.title);
      pin.onclick=e=>{e.stopPropagation();if(state!=='idle'||entryDraft)return;selectTarget(id,n,false);map.setCenter(point);};
      entryMarkers.set(k,map.overlay(point,pin,3));
    }
  }
  function clearEntryDraft(){
    entryDraft=null;draftMarker?.setMap(null);draftMarker=null;
    entryHelp.hidden=true;entryHelp.textContent='';
    entryActions.hidden=true;entrySave.disabled=true;
    if(state==='idle')controls();
  }
  function setEntryPoint(point){
    if(!entryDraft||!validEntry(point))return false;
    entryDraft.point={lat:point.lat,lng:point.lng};
    draftMarker?.setMap(null);
    const pin=document.createElement('span');pin.className='entrance-pin draft';pin.textContent='입구 후보';
    draftMarker=map.overlay(entryDraft.point,pin,4);
    entryHelp.textContent='입구 후보 위치를 확인하고 ‘입구 저장’을 누르세요. 지도에서 다시 찍을 수 있어요.';
    entrySave.disabled=false;
    return true;
  }
  function beginEntry(gps=false){
    if(state!=='idle'||!selected()||!number.value||!visible())return;
    locations.cancel();
    clearEntryDraft();browse=true;
    entryDraft={key:key(),point:null};
    entryHelp.hidden=false;entryActions.hidden=false;
    entryHelp.textContent=gps?'현재 위치 확인 중…':'지도에서 진입로 입구를 터치하세요.';
    showCard();controls();
    if(gps){
      const draft=entryDraft;
      Promise.resolve().then(()=>readEntranceGps()).then(result=>{
        if(entryDraft!==draft||draft.point)return;
        if(!result||!validEntry(result.point)||!Number.isFinite(result.accuracy)||result.accuracy>50||result.accuracy<=0){
          entryHelp.textContent='GPS 오차가 커요. 지도에서 직접 입구를 찍어 주세요.';return;
        }
        if(setEntryPoint(result.point)){
          map.setCenter(result.point);const level=map.getLevel();if(level>4)map.zoom(level-4);
          entryHelp.textContent='현재 위치 후보 · GPS 오차 약 '+Math.round(result.accuracy)+'m · 확인 후 입구 저장';
        }
      }).catch(()=>{if(entryDraft===draft&&!draft.point)entryHelp.textContent='현재 위치를 확인하지 못했어요. 지도에서 직접 입구를 찍어 주세요.';});
    }
  }
  entryMode.onclick=()=>{
    if(state!=='idle')return;
    browse=true;draw();showCard();
    if(!number.value)line.focus();
    else if(!entryDraft)entryHelp.textContent='지도에서 입구를 찍거나 현재 위치를 등록하세요.';
  };
  entryPick.onclick=()=>beginEntry();
  entryGps.onclick=()=>beginEntry(true);
  entryCancel.onclick=clearEntryDraft;
  entrySave.onclick=()=>{
    const draft=entryDraft;
    if(!draft?.point||draft.key!==key()||!visible())return;
    if(entries.has(draft.key)&&!window.confirm('이 철탑의 기존 입구 위치만 새 위치로 바꿀까요?'))return;
    try{localStorage.setItem(entryPrefix+draft.key,JSON.stringify(draft.point));}
    catch{entryHelp.textContent='입구 위치를 저장하지 못했어요. 다시 시도해 주세요.';return;}
    const [id,n]=JSON.parse(draft.key);
    entryMarkers.get(draft.key)?.setMap(null);entryMarkers.delete(draft.key);
    entries.set(draft.key,{id,n,point:draft.point});
    clearEntryDraft();draw();showCard();
  };
  entryDelete.onclick=()=>{
    if(state!=='idle'||entryDraft||!manualEntry()||!window.confirm('이 철탑의 입구 점만 삭제할까요? 순시로 경로는 유지됩니다.'))return;
    const k=key();
    try{localStorage.removeItem(entryPrefix+k);}catch{entryHelp.hidden=false;entryHelp.textContent='입구 삭제를 저장하지 못했어요.';return;}
    entries.delete(k);draw();showCard();
  };

  const limit=6000;
  // A walk in progress is kept on the device, so a closed or crashed app does not lose it.
  const draftKey='tower-ledger:trail-draft:v1', resume=el('trailResume');
  let imported=false, wake;
  function keepDraft(){
    if(imported||points.length<2)return;
    try{localStorage.setItem(draftKey,JSON.stringify({line:line.value,tower:Number(number.value),started,points}));}catch{}
  }
  function dropDraft(){if(!imported)try{localStorage.removeItem(draftKey);}catch{}}
  function readDraft(){
    try{
      const d=JSON.parse(localStorage.getItem(draftKey)), l=lines.find(v=>v.id===d?.line);
      if(l&&Number.isInteger(d.tower)&&d.tower>=l.first&&d.tower<=l.last&&Number.isFinite(d.started)&&Array.isArray(d.points)&&
        d.points.length<=limit&&d.points.every(validEntry)&&skyTrailGraphic(d.points).distance)return d;
    }catch{}
    return null;
  }
  // Phones stop GPS when the screen locks, so hold the screen on while recording.
  async function holdScreen(){
    if(state!=='recording'||document.hidden||wake)return;
    try{
      const lock=await navigator.wakeLock.request('screen');
      if(state!=='recording'){void lock.release();return;}
      wake=lock;lock.addEventListener('release',()=>{if(wake===lock)wake=null;});
    }catch{}
  }
  // A web app gets no GPS once the phone is locked. Instead black out the page, which costs an
  // OLED screen almost nothing, and ignore touches until the slider is dragged across.
  const dark=el('pocket'), slide=el('pocketSlide');
  // Cover the ledger's own title bar too, or a pocket touch could press its close button.
  function setDark(on){
    dark.hidden=!on;
    const frame=window.frameElement;
    if(frame)frame.style.cssText=on?'position:fixed;inset:0;width:100vw;height:100dvh;max-height:none;z-index:9':'';
  }
  el('trailPocket').onclick=async()=>{
    if(state!=='recording')return;
    await holdScreen();
    if(state!=='recording')return;
    el('pocketWarning').textContent=wake?'전원 버튼은 누르지 마세요. 누르면 기록이 멈춰요.':
      '⚠ 이 휴대폰은 화면을 계속 켜 둘 수 없어요. 먼저 아이폰 설정 → 디스플레이 및 밝기 → 자동 잠금을 ‘안 함’으로 바꿔 주세요.';
    slide.value='0';setDark(true);
  };
  slide.oninput=()=>{if(Number(slide.value)>=95)setDark(false);};
  slide.onchange=()=>{slide.value='0';};
  function freeScreen(){const lock=wake;wake=null;void lock?.release().catch(()=>{});}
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
    const point=manualEntry()||cached[0]||locations.point(id,n);
    if(center&&visible()&&!entryDraft){
      if(browse&&savedDistance)fitRoute();
      else if(point)map.setCenter(point);
    }
  }
  function visible(){return !!line.value&&locations.isVisible(line.value);}
  function routeEnds(){
    const first=cached.findIndex((p,i)=>i<cached.length-1&&!cached[i+1].gap&&skyTrailMeters(p,cached[i+1])>0);
    let last=cached.length-1;
    while(last>0&&(cached[last].gap||!skyTrailMeters(cached[last-1],cached[last])))last--;
    return first<0?[]:[cached[first],cached[last]];
  }
  function fitRoute(){
    if(!browse||state!=='idle'||!visible()||!savedDistance)return;
    const route=skyTrailGraphic(cached);
    map.fitTrail(route.groups.flatMap(g=>g.paths.flat()));
  }
  function draw(){
    const graphic=skyTrailGraphic(state==='idle'?cached:points);
    if(state==='idle')savedDistance=graphic.distance;
    else distance=graphic.distance;
    map.trail(state!=='idle'||(visible()&&(browse||box.open))?graphic.groups:[]);
    endpoints.forEach(marker=>marker.setMap(null));endpoints=[];
    refreshEntryMarkers();
    if(state==='idle'&&browse&&visible()&&savedDistance){
      endpoints=routeEnds().flatMap((point,i)=>{
        if(i===0&&manualEntry())return [];
        const badge=document.createElement('span');
        badge.className='trail-endpoint'+(i?' finish':'');
        badge.textContent=i?'기록 끝':'입구';
        return [map.overlay(point,badge,3)];
      });
    }
  }
  function showCard(){
    mode.setAttribute('aria-pressed',String(browse));
    card.hidden=!browse||state!=='idle';
    // Reuse the same target selector so entry and route never disagree.
    if(card.hidden){if(el('trailTargets').parentNode!==el('trailControls'))el('trailControls').insertBefore(el('trailTargets'),note);return;}
    if(el('trailTargets').parentNode!==el('trailCardTargets'))el('trailCardTargets').append(el('trailTargets'));
    const l=selected(), n=Number(number.value);
    el('trailCardName').textContent=l&&n?l.name+' · '+n+'호':'철탑별 진입로';
    const showRoute=!!(n&&visible()&&savedDistance&&!loading&&!readFailed);
    fit.hidden=!showRoute||!!entryDraft;
    entrance.hidden=!!entryDraft||!(showRoute||(n&&visible()&&manualEntry()));
    entryPick.hidden=entryGps.hidden=!n||!visible()||!!entryDraft;
    entryDelete.hidden=!manualEntry()||!visible()||!!entryDraft;
    entryActions.hidden=!entryDraft;
    details.hidden=!n||!!entryDraft;
    add.hidden=!n||!visible()||loading||readFailed||!!savedDistance||!!entryDraft;
    el('trailCardStatus').textContent=!n?'선로·철탑 번호를 선택하거나 지도에서 철탑 점을 누르세요.':
      !visible()?'이 선로가 지도에서 꺼져 있어요. 선로 표시에서 다시 켜 주세요.':
      loading?'입구 위치 '+(manualEntry()?'등록됨':'미등록')+' · 순시로 확인 중…':readFailed?'입구 위치 '+(manualEntry()?'등록됨':'미등록')+' · 순시로 조회 실패':
      (manualEntry()?'입구 위치 등록됨':'입구 위치 미등록')+(savedDistance?' · 저장된 순시로 '+meters(savedDistance):' · 입구만 등록 가능');
  }
  mode.onclick=()=>{
    if(state!=='idle')return;
    if(entryDraft)clearEntryDraft();
    browse=!browse;draw();showCard();
    if(browse)fitRoute();
  };
  fit.onclick=fitRoute;
  entrance.onclick=()=>{
    if(!visible())return;
    const entry=manualEntry()||routeEnds()[0];
    if(entry){
      map.setCenter(entry);
      const level=map.getLevel();
      if(level>3)map.zoom(level-3);
    }
  };
  add.onclick=()=>{box.open=true;line.focus();};
  details.onclick=()=>{
    if(state==='idle'&&selected()&&number.value)
      parent.postMessage({type:'sky:edit',lineId:line.value,tower:Number(number.value)},location.origin);
  };
  box.addEventListener('toggle',()=>{if(state==='idle')draw();});
  document.addEventListener('ledger:line-visibility',()=>{if(state==='idle'){if(entryDraft&&!visible())clearEntryDraft();draw();showCard();}});
  function controls(){
    const idle=state==='idle';
    document.body.classList.toggle('trail-recording',!idle);
    mode.disabled=!idle;entryMode.disabled=!idle;
    showCard();
    start.hidden=!idle;
    start.disabled=!number.value||loading||readFailed||!!entryDraft;
    chooseGpx.hidden=!idle;
    chooseGpx.disabled=start.disabled;
    line.disabled=!idle||!!entryDraft;
    number.disabled=!idle||!line.value||!!entryDraft;
    stop.hidden=state!=='recording';
    el('trailPocket').hidden=state!=='recording';
    if(state!=='recording'&&!dark.hidden)setDark(false);
    save.hidden=state!=='review';
    save.disabled=!distance;
    resume.hidden=state!=='review'||imported||points.length>=limit;
    cancel.hidden=idle||state==='saving'||state==='importing';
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
    freeScreen();keepDraft();
    draw();
    controls();
    note.textContent=distance?'미리보기 · '+size()+' · 확인 후 저장하세요.':'연결할 위치가 충분하지 않아요. 취소하고 다시 기록해 주세요.';
  }
  function signal(message){
    if(state!=='recording')return;
    note.textContent=message+(points.length?' · '+size():'');
    el('pocketStatus').textContent=note.textContent;
  }
  start.onclick=()=>{
    if(!selected()||!number.value||state!=='idle'||loading||readFailed||entryDraft)return;
    points=[]; distance=0; gap=false; lastGood=0; started=Date.now(); imported=false;
    record('시작 위치를 잡는 중 · GPS가 잡히면 출발하세요.');
  };
  resume.onclick=()=>{
    if(state!=='review'||imported||points.length>=limit)return;
    gap=true; lastGood=Date.now();
    record('이어서 기록합니다 · GPS를 다시 잡는 중이에요.');
  };
  function record(message){
    state='recording';
    box.open=true;
    draw();controls();
    void holdScreen();
    signal(message);
    timer=setInterval(()=>{
      if(document.hidden||Date.now()-(lastGood||started)>25000)
        signal(points.length?'GPS 대기 중 · 화면을 켜 둬 주세요.':'첫 GPS 위치를 기다리고 있어요.');
    },5000);
    startGps();
  }
  chooseGpx.onclick=()=>{
    if(state==='idle'&&number.value&&!loading&&!readFailed&&!entryDraft)gpxFile.click();
  };
  gpxFile.onchange=async ()=>{
    const file=gpxFile.files?.[0];
    gpxFile.value='';
    if(!file||state!=='idle'||!number.value||loading||readFailed)return;
    if(file.size>5*1024*1024){
      note.textContent='5MB 이하의 GPX 파일을 선택해 주세요.';
      return;
    }
    state='importing'; controls();
    note.textContent='GPX 경로를 기기에서 읽는 중입니다…';
    try{
      let xml;
      try{xml=await file.text();}catch{throw Error('파일을 읽지 못했어요. 아이폰 파일 앱에 저장한 뒤 다시 선택해 주세요.');}
      const gpx=parseLedgerTrailGPX(xml,limit);
      imported=true;
      points=gpx.points;
      started=gpx.firstTime??Date.now();
      state='review'; draw(); controls();
      if(map.getLevel()>5)map.zoom(map.getLevel()-5);
      map.setCenter(points[0]);
      note.textContent='GPX 미리보기 · '+size()+' · 맞는 철탑이면 순시로 저장을 누르세요.';
    }catch(error){
      state='idle'; points=[]; showSaved();
      note.textContent=error.message||'GPX 경로를 가져오지 못했어요.';
    }
  };
  stop.onclick=stopRecording;
  cancel.onclick=()=>{
    if(state==='idle')return;
    if(points.length&&!window.confirm('저장하지 않은 이번 기록만 버릴까요?'))return;
    clearInterval(timer);
    dropDraft();
    state='idle';points=[];freeScreen();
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
    dropDraft();
    const summary=size();
    cached=points;state='idle';points=[];
    showSaved();
    note.textContent='이 기기에 저장했어요 · '+summary;
  };
  line.onchange();
  function interrupt(){
    if(state!=='recording')return;
    if(points.length)gap=true;
    keepDraft();
    signal('기록 일시 중단 · 화면으로 돌아오면 이어서 기록해요.');
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)interrupt();
    else{signal('GPS 신호를 다시 확인하는 중입니다.');void holdScreen();}
  });
  window.addEventListener('pagehide',interrupt);
  function selectTarget(id,n,center=browse){
    if(state!=='idle'||entryDraft||!lines.some(l=>l.id===id&&n>=l.first&&n<=l.last))return;
    line.value=id; line.onchange();
    number.value=String(n); void loadSelected(center);
  }
  window.addEventListener('storage',event=>{
    if(!event.key?.startsWith(entryPrefix))return;
    const k=event.key.slice(entryPrefix.length);
    entryMarkers.get(k)?.setMap(null);entryMarkers.delete(k);entries.delete(k);
    loadEntries();
    if(state==='idle'){draw();showCard();}
  });
  async function open(id,n,view){
    if(state!=='idle'||entryDraft||!lines.some(l=>l.id===id&&n>=l.first&&n<=l.last))return;
    browse=view;
    document.body.classList.toggle('trail-viewing',view);
    line.value=id;line.onchange();
    number.value=String(n);
    await loadSelected(view);
    if(!view&&state==='idle'&&!loading)start.onclick();
  }
  function importFor(id,n){
    if(state!=='idle'||entryDraft||!lines.some(l=>l.id===id&&n>=l.first&&n<=l.last))return;
    line.value=id;line.onchange();number.value=String(n);box.open=true;
    void loadSelected().then(()=>{if(state==='idle'&&!readFailed)note.textContent='‘GPX 가져오기’를 눌러 다른 앱에서 기록한 파일을 고르세요.';});
  }
  return {
    record:(id,n)=>open(id,n,false),
    importFor,
    view:(id,n)=>open(id,n,true),
    restore(){
      const d=readDraft();
      if(!d||state!=='idle'||entryDraft)return false;
      locations.showLine(d.line);
      line.value=d.line;line.onchange();
      number.value=String(d.tower);
      // Know the saved route first, so saving still asks before replacing it.
      void loadSelected().then(()=>{
        if(state!=='idle'||loading||line.value!==d.line||Number(number.value)!==d.tower)return;
        if(readFailed)return;
        points=d.points;started=d.started;imported=false;state='review';box.open=true;
        draw();controls();
        map.fitTrail(points);
        note.textContent='저장하지 못한 기록이 남아 있어요 · '+size()+' · 저장하거나 이어서 기록하세요.';
      });
      return true;
    },
    mark(id,n){selectTarget(id,n,false);beginEntry();},
    isBusy:()=>state!=='idle'||!!entryDraft,
    isBrowsing:()=>browse,
    select:selectTarget,
    pickEntrance(point){if(!entryDraft)return false;setEntryPoint(point);return true;},
    cancelEntrance(){if(entryDraft)clearEntryDraft();},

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
        signal('기록 중');return;
      }
      gap=false;
      points.push(next);
      if(points.length%5===0)keepDraft();
      draw();
      signal('기록 중');
      if(points.length>=limit){
        stopRecording();
        note.textContent='기록 한도에 도달했어요. 미리보기에서 저장해 주세요. · '+size();
      }
    }
  };
}
