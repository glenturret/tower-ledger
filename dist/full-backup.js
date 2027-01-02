'use strict';
// 통합 백업: 기별대장 + 지도 핀 + 진입로 입구 + 순시로 + 선로 표시 설정 + 개인 메모.
// 학습관(암호화 저장)은 포함하지 않는다. 복원은 "없는 것만 추가"한다.
(()=>{
  const FORMAT='tower-ledger-full';
  const PIN='tower-ledger:preview:location:v1:';
  const ENTRANCE='tower-ledger:map:entrance:v1:';
  const HIDDEN='tower-ledger:map:line-visibility:v1';
  const FIELD='tower-ledger:personal-field-notes:v1';
  const CLEAR='tower-ledger:personal-clearance-notes:v1';
  const SEP='\n--- 백업에서 가져온 메모 ---\n';

  const panel=document.createElement('div');
  panel.className='panel';
  panel.innerHTML='<h2>통합 백업 (권장)</h2><p>기록·사진, 지도 위치, 진입로 입구, 순시로, 선로 표시 설정, 개인 메모 2종을 파일 하나에 담습니다. <b>학습관 자료와 진도는 포함되지 않습니다.</b> 파일에 실제 위치가 들어가므로 다른 사람에게 보내지 마세요.</p><button id="fullExportBtn" class="primary" type="button">통합 백업 만들기</button><label class="filebutton">통합 백업 불러오기<input id="fullImportFile" type="file" accept=".json,application/json"></label><p class="caption">지금 있는 자료는 그대로 두고, 없는 것만 추가합니다.</p><p id="fullBackupStatus" class="caption" role="status" aria-live="polite"></p>';
  $('settingsView').querySelector('.panel').before(panel);
  const status=$('fullBackupStatus');

  const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
  const geo=(lat,lng)=>Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lng)&&Math.abs(lng)<=180;
  const place=(id,n)=>{const l=M.LINES.find(v=>v.id===id);return !!l&&Number.isInteger(n)&&n>=(l.start??1)&&n<=(l.end??l.count);};
  const route=v=>plain(v)&&v.version===1&&Array.isArray(v.points)&&v.points.length>0&&v.points.length<=6000&&v.points.every(p=>p&&geo(p.lat,p.lng));

  let trailDb;
  function openTrails(){
    return trailDb||(trailDb=new Promise((resolve,reject)=>{
      const open=indexedDB.open('tower-ledger-inspection-trails-v1',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('routes');
      const timer=setTimeout(()=>{trailDb=null;reject(Error('순시로 저장소가 응답하지 않습니다. 다른 탭을 닫고 다시 시도해주세요.'));},10000);
      open.onsuccess=()=>{clearTimeout(timer);resolve(open.result);};
      open.onerror=()=>{clearTimeout(timer);trailDb=null;reject(open.error||Error('순시로 저장소를 열 수 없습니다.'));};
    }));
  }
  async function readTrails(){
    const tx=(await openTrails()).transaction('routes').objectStore('routes');
    const [keys,values]=await Promise.all([req(tx.getAllKeys()),req(tx.getAll())]);
    return keys.map((key,i)=>({key,value:values[i]}));
  }
  function readPoints(prefix,toPoint){
    const rows=[];let bad=0;
    for(const k of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
      try{
        const value=JSON.parse(localStorage.getItem(k));
        if(value===null)continue;
        const [lineId,tower]=JSON.parse(k.slice(prefix.length));
        const point=toPoint(value);
        if(!place(lineId,tower)||!geo(point.lat,point.lng))throw Error();
        rows.push({lineId,tower,...point});
      }catch{bad++;}
    }
    return {rows,bad};
  }

  // 아직 저장하지 않은 메모: 현장 참고 메모, 철탑·선로 특이사항
  const dirtyNote=()=>fieldNotesDirty()||noteDrafts.size>0||pendingNotes.size>0;
  // 복원 중에는 다른 백업 버튼도 잠근다.
  const lock=on=>{window.fullBackupBusy=on;for(const id of ['fullExportBtn','fullImportFile','exportBtn','importFile']){const el=document.getElementById(id);if(el)el.disabled=on;}};
  // 기록은 한 건씩 검사한다. 한 건이 잘못돼도 나머지는 백업·복원된다.
  function splitRecords(ledger,list){
    M.validate({...ledger,records:[]});
    const good=[],bad=[],ids=new Set();
    for(const raw of list){
      try{const [record]=M.validate({...ledger,records:[raw]});if(ids.has(record.id))throw Error();ids.add(record.id);good.push(record);}
      catch{bad.push(raw);}
    }
    return {good,bad};
  }

  $('fullExportBtn').onclick=async()=>{
    const button=$('fullExportBtn');
    if(dirtyNote()){status.textContent='저장하지 않은 메모나 특이사항이 있습니다. 저장한 뒤 다시 눌러주세요.';return;}
    button.disabled=true;status.textContent='백업을 만드는 중입니다. 사진이 많으면 오래 걸립니다.';
    try{
      await reload();
      const pins=readPoints(PIN,v=>({lat:v[0],lng:v[1]}));
      const entrances=readPoints(ENTRANCE,v=>({lat:v.lat,lng:v.lng}));
      const trails=[];let bad=pins.bad+entrances.bad;
      for(const {key,value} of await readTrails()){
        try{
          const [lineId,tower]=JSON.parse(key);
          if(!place(lineId,tower)||!route(value))throw Error();
          trails.push({lineId,tower,route:value});
        }catch{bad++;}
      }
      let hiddenLines=null;
      try{const v=JSON.parse(localStorage.getItem(HIDDEN));if(Array.isArray(v))hiddenLines=v;}catch{bad++;}
      const head={format:'tower-ledger',version:5,exportedAt:new Date().toISOString(),lines:M.LINES,circuitLayouts,lineVoltages,lineConductors};
      const {good,bad:unreadable}=splitRecords(head,records);
      const rest={pins:pins.rows,entrances:entrances.rows,trails,hiddenLines,unreadable,
        fieldNotes:localStorage.getItem(FIELD)||'',clearanceNotes:localStorage.getItem(CLEAR)||''};
      // 큰 문자열 하나를 만들지 않도록 기록을 한 건씩 조각으로 담는다.
      const parts=['{"format":"'+FORMAT+'","version":1,"exportedAt":"'+head.exportedAt+'","ledger":'+JSON.stringify(head).slice(0,-1)+',"records":['];
      good.forEach((r,i)=>parts.push(new Blob([(i?',':'')+JSON.stringify(r)])));
      parts.push(']},'+JSON.stringify(rest).slice(1));
      const blob=new Blob(parts,{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download='철탑대장-통합백업-'+head.exportedAt.slice(0,10)+'.json';
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      status.textContent='기록 '+good.length+' · 지도 위치 '+rest.pins.length+' · 입구 '+rest.entrances.length+' · 순시로 '+trails.length+' · 메모 '+[rest.fieldNotes,rest.clearanceNotes].filter(Boolean).length+'건을 담았습니다 ('+Math.max(0.1,blob.size/1048576).toFixed(1)+'MB). 파일 앱에서 저장됐는지 확인하세요.'+(bad?' 읽을 수 없는 항목 '+bad+'건은 빠졌습니다.':'')+(unreadable.length?' 형식이 맞지 않는 기록 '+unreadable.length+'건은 파일에 보관만 하고 불러오지 않습니다.':'');
    }catch(error){status.textContent='백업 실패 · '+(error?.message||'알 수 없는 오류');}
    finally{button.disabled=false;}
  };

  // 전부 검사한 뒤에만 저장을 시작한다.
  function check(data){
    const fail=()=>{throw Error('통합 백업 파일의 내용이 올바르지 않습니다.');};
    if(data?.format!==FORMAT||data.version!==1)throw Error('통합 백업 파일을 선택해주세요.');
    for(const key of ['pins','entrances','trails'])if(!Array.isArray(data[key]))fail();
    for(const row of [...data.pins,...data.entrances])if(!row||!place(row.lineId,row.tower)||!geo(row.lat,row.lng))fail();
    data.trails=data.trails.filter(row=>!(row?.route?.version===1&&Array.isArray(row.route.points)&&!row.route.points.length));
    for(const row of data.trails)if(!row||!place(row.lineId,row.tower)||!route(row.route))fail();
    if(data.hiddenLines!==null&&!Array.isArray(data.hiddenLines))fail();
    for(const key of ['fieldNotes','clearanceNotes'])if(typeof data[key]!=='string'||data[key].length>100000)fail();
    if(!Array.isArray(data.ledger?.records))fail();
    const unique=rows=>[...new Map(rows.map(r=>[JSON.stringify([r.lineId,r.tower]),r])).values()];
    for(const key of ['pins','entrances','trails'])data[key]=unique(data[key]);
    return splitRecords(data.ledger,data.ledger.records);
  }
  function mergeNote(current,incoming){
    const blocks=v=>v.split(SEP).map(x=>x.trim()).filter(Boolean);
    const have=new Set(blocks(current));
    const add=blocks(incoming).filter(x=>!have.has(x));
    return add.length?[current.trim()?current:'',...add].filter(Boolean).join(SEP):current;
  }
  // 저장된 값이 없거나 깨진 경우만 '없음'으로 본다.
  const missing=(prefix,rows,toPoint)=>rows.filter(r=>{
    try{const p=toPoint(JSON.parse(localStorage.getItem(prefix+JSON.stringify([r.lineId,r.tower]))));return !geo(p.lat,p.lng);}catch{return true;}
  });
  const missingPins=rows=>missing(PIN,rows,v=>({lat:v[0],lng:v[1]}));
  const missingEntrances=rows=>missing(ENTRANCE,rows,v=>({lat:v.lat,lng:v.lng}));
  async function missingTrails(rows){
    const existing=new Set((await readTrails()).filter(t=>route(t.value)).map(t=>t.key));
    return rows.filter(t=>!existing.has(JSON.stringify([t.lineId,t.tower])));
  }

  $('fullImportFile').onchange=async event=>{
    const input=event.target,file=input.files[0];if(!file)return;
    let stage='파일 확인',finished='';const done=[];
    lock(true);
    status.textContent='파일을 읽는 중입니다. 큰 파일은 시간이 걸립니다. 화면을 닫지 마세요.';
    try{
      const data=JSON.parse(await file.text());
      const {good:incoming,bad}=check(data);
      const left=bad.length+(Array.isArray(data.unreadable)?data.unreadable.length:0);
      const leftNote=left?' 형식이 맞지 않는 기록 '+left+'건은 복원하지 않습니다. 이 백업 파일을 지우지 마세요.':'';
      if(dirtyNote())throw Error('저장하지 않은 메모나 특이사항을 먼저 저장해주세요.');
      await reload();
      const ids=new Set(records.map(r=>r.id)),add=incoming.filter(r=>!ids.has(r.id));
      const merged=[...records,...add],changed=new Set(add.filter(r=>r.tower!==undefined&&M.latest(merged,r.lineId,r.tower,r.part)===r).map(r=>JSON.stringify([r.lineId,r.tower,r.part])));
      const newer=changed.size;
      const trailCount=(await missingTrails(data.trails)).length;
      const message='새로 추가: 기록 '+add.length+' · 지도 위치 '+missingPins(data.pins).length+' · 입구 '+missingEntrances(data.entrances).length+' · 순시로 '+trailCount+' (기존 자료 유지)'
        +(incoming.length-add.length?'. 이미 있는 기록 '+(incoming.length-add.length)+'건은 사진 포함 지금 상태 그대로 둡니다':'')
        +(newer?'. 주의: '+newer+'개 항목은 지금보다 최신 기록이 있어 화면 표시가 바뀝니다':'')
        +(left?'. 형식이 맞지 않는 기록 '+left+'건은 제외합니다':'')
        +'. 메모를 고친 뒤 옛 파일을 불러오면 옛 메모가 덧붙을 수 있습니다. 다른 탭의 기별대장은 닫아주세요.';
      status.textContent='확인을 기다리는 중입니다.';
      if(!await confirmSave(message)){status.textContent='불러오기를 취소했습니다. 바뀐 자료는 없습니다.';return;}
      status.textContent='저장하는 중입니다. 화면을 닫지 마세요.';

      stage='기록·사진';
      // 확인하는 동안 바뀌었을 수 있으므로 저장 거래 안에서 다시 읽는다.
      let added=0;
      await transaction(['records','meta'],'readwrite',tx=>{
        const store=tx.objectStore('records'),meta=tx.objectStore('meta');
        store.getAllKeys().onsuccess=e=>{const now=new Set(e.target.result);for(const r of add)if(!now.has(r.id)){store.add(r);added++;}};
        meta.get('circuitLayouts').onsuccess=e=>meta.put({key:'circuitLayouts',value:{...validatedLayouts(data.ledger.circuitLayouts),...validatedLayouts(e.target.result?.value)}});
        mergeVoltages(tx,data.ledger.lineVoltages,true);mergeLineConductors(tx,data.ledger.lineConductors,true);
      });
      done.push('기록 '+added);

      stage='순시로';
      let trails=0;
      if(data.trails.length){
        const db=await openTrails();
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('routes','readwrite'),store=tx.objectStore('routes');
          for(const t of data.trails){
            const key=JSON.stringify([t.lineId,t.tower]),read=store.get(key);
            read.onsuccess=()=>{if(!route(read.result)){store.put(t.route,key);trails++;}};
          }
          tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('순시로 저장이 취소되었습니다.'));
        });
      }
      done.push('순시로 '+trails);

      stage='지도 위치·메모';
      const pins=missingPins(data.pins),entrances=missingEntrances(data.entrances);
      const writes=[
        ...pins.map(r=>[PIN+JSON.stringify([r.lineId,r.tower]),JSON.stringify([r.lat,r.lng])]),
        ...entrances.map(r=>[ENTRANCE+JSON.stringify([r.lineId,r.tower]),JSON.stringify({lat:r.lat,lng:r.lng})])
      ];
      if(data.hiddenLines&&localStorage.getItem(HIDDEN)===null)writes.push([HIDDEN,JSON.stringify(data.hiddenLines)]);
      const skipped=[];
      for(const [key,value,name] of [[FIELD,data.fieldNotes,'현장 참고 메모'],[CLEAR,data.clearanceNotes,'활선 이격거리 메모']]){
        const current=localStorage.getItem(key)||'',next=mergeNote(current,value);
        if(next===current)continue;
        if(next.length>12000)skipped.push(name);else writes.push([key,next]);
      }
      const undo=[];
      try{for(const [key,value] of writes){const old=localStorage.getItem(key);localStorage.setItem(key,value);undo.push([key,old]);}}
      catch(error){let stuck=0;for(const [key,old] of undo.reverse()){try{old===null?localStorage.removeItem(key):localStorage.setItem(key,old);}catch{stuck++;}}if(stuck)done.push('되돌리지 못한 지도 위치·메모 '+stuck);throw error;}

      const result='불러왔습니다. 기록 '+added+' · 지도 위치 '+pins.length+' · 입구 '+entrances.length+' · 순시로 '+trails+'건 추가.'+leftNote+(skipped.length?' '+skipped.join(', ')+'는 합치면 12,000자를 넘어 가져오지 않았습니다. 백업 파일을 보관하세요.':'');
      status.textContent=result;
      finished=result;
    }catch(error){status.textContent='불러오기 실패 ('+stage+' 단계) · '+(error?.message||'저장 공간이 부족할 수 있습니다.')+(done.length?' 일부는 저장됐습니다('+done.join(', ')+'). 공간을 확보한 뒤 같은 파일을 다시 불러오면 나머지를 추가합니다.':' 바뀐 자료는 없습니다.');
      // 일부만 저장됐으면 화면 자료를 다시 읽어 옛 값으로 덮어쓰지 않게 한다.
      if(done.length){try{await reload();}catch{status.textContent+=' 앱을 닫았다가 다시 열어주세요.';}}
    }
    finally{lock(false);input.value='';}
    if(!finished)return;
    // 열려 있던 화면이 옛 내용으로 덮어쓰지 않도록 앱을 다시 연다.
    try{
      if(!dirtyNote())await ask('불러오기 완료',finished+' 화면을 새로고침합니다.','확인');
      if(dirtyNote()){status.textContent=finished+' 작성 중인 메모를 저장한 뒤 앱을 닫았다가 다시 열어주세요.';await reload();return;}
      location.reload();
    }catch{status.textContent=finished+' 앱을 닫았다가 다시 열어주세요.';}
  };
})();
