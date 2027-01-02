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
  const route=v=>plain(v)&&v.version===1&&Array.isArray(v.points)&&v.points.length<=6000&&v.points.every(p=>p&&geo(p.lat,p.lng));

  let trailDb;
  function openTrails(){
    return trailDb||(trailDb=new Promise((resolve,reject)=>{
      const open=indexedDB.open('tower-ledger-inspection-trails-v1',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('routes');
      open.onsuccess=()=>resolve(open.result);
      open.onerror=()=>reject(open.error);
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

  $('fullExportBtn').onclick=async()=>{
    const button=$('fullExportBtn');button.disabled=true;status.textContent='백업을 만드는 중입니다.';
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
      const ledger={format:'tower-ledger',version:5,exportedAt:new Date().toISOString(),lines:M.LINES,records,circuitLayouts,lineVoltages,lineConductors};
      let warning='';
      try{M.validate(ledger);}catch{warning=' 주의: 기록 중 형식이 맞지 않는 항목이 있어 이 파일은 복원되지 않을 수 있습니다.';}
      const data={format:FORMAT,version:1,exportedAt:ledger.exportedAt,ledger,pins:pins.rows,entrances:entrances.rows,trails,hiddenLines,
        fieldNotes:localStorage.getItem(FIELD)||'',clearanceNotes:localStorage.getItem(CLEAR)||''};
      const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='철탑대장-통합백업-'+data.exportedAt.slice(0,10)+'.json';
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      status.textContent='기록 '+records.length+' · 지도 위치 '+data.pins.length+' · 입구 '+data.entrances.length+' · 순시로 '+trails.length+' · 메모 '+[data.fieldNotes,data.clearanceNotes].filter(Boolean).length+'건을 담았습니다. 파일 앱에서 저장됐는지 확인하세요.'+(bad?' 읽을 수 없는 항목 '+bad+'건은 빠졌습니다.':'')+warning;
    }catch(error){status.textContent='백업 실패 · '+error.message;}
    finally{button.disabled=false;}
  };

  // 전부 검사한 뒤에만 저장을 시작한다.
  function check(data){
    const fail=()=>{throw Error('통합 백업 파일의 내용이 올바르지 않습니다.');};
    if(data?.format!==FORMAT||data.version!==1)throw Error('통합 백업 파일을 선택해주세요.');
    for(const key of ['pins','entrances','trails'])if(!Array.isArray(data[key]))fail();
    for(const row of [...data.pins,...data.entrances])if(!row||!place(row.lineId,row.tower)||!geo(row.lat,row.lng))fail();
    for(const row of data.trails)if(!row||!place(row.lineId,row.tower)||!route(row.route))fail();
    if(data.hiddenLines!==null&&!Array.isArray(data.hiddenLines))fail();
    for(const key of ['fieldNotes','clearanceNotes'])if(typeof data[key]!=='string'||data[key].length>100000)fail();
    return M.validate(data.ledger);
  }
  function mergeNote(current,incoming){
    if(!incoming.trim()||current.includes(incoming))return current;
    return current.trim()?current+SEP+incoming:incoming;
  }

  $('fullImportFile').onchange=async event=>{
    const input=event.target,file=input.files[0];if(!file)return;
    let stage='파일 확인';
    try{
      const data=JSON.parse(await file.text());
      const incoming=check(data);
      if(fieldNotesDirty())throw Error('현장 참고 메모를 먼저 저장해주세요.');
      await reload();
      const ids=new Set(records.map(r=>r.id)),add=incoming.filter(r=>!ids.has(r.id));
      const missing=(prefix,rows)=>rows.filter(r=>{const v=localStorage.getItem(prefix+JSON.stringify([r.lineId,r.tower]));return v===null||v==='null';});
      const pins=missing(PIN,data.pins),entrances=missing(ENTRANCE,data.entrances);
      const existing=new Set((await readTrails()).map(t=>t.key));
      const trails=data.trails.filter(t=>!existing.has(JSON.stringify([t.lineId,t.tower])));
      if(!await confirmSave('새로 추가: 기록 '+add.length+' · 지도 위치 '+pins.length+' · 입구 '+entrances.length+' · 순시로 '+trails.length+' (기존 자료 유지)'))return;

      stage='기록·사진';
      const layouts={...validatedLayouts(data.ledger.circuitLayouts),...circuitLayouts};
      await transaction(['records','meta'],'readwrite',tx=>{add.forEach(r=>tx.objectStore('records').add(r));tx.objectStore('meta').put({key:'circuitLayouts',value:layouts});mergeVoltages(tx,data.ledger.lineVoltages,true);mergeLineConductors(tx,data.ledger.lineConductors,true);});

      stage='순시로';
      if(trails.length){
        const db=await openTrails();
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('routes','readwrite');
          trails.forEach(t=>tx.objectStore('routes').add(t.route,JSON.stringify([t.lineId,t.tower])));
          tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        });
      }

      stage='지도 위치·메모';
      const writes=[
        ...pins.map(r=>[PIN+JSON.stringify([r.lineId,r.tower]),JSON.stringify([r.lat,r.lng])]),
        ...entrances.map(r=>[ENTRANCE+JSON.stringify([r.lineId,r.tower]),JSON.stringify({lat:r.lat,lng:r.lng})])
      ];
      if(data.hiddenLines&&localStorage.getItem(HIDDEN)===null)writes.push([HIDDEN,JSON.stringify(data.hiddenLines)]);
      const skipped=[];
      for(const [key,value,name] of [[FIELD,data.fieldNotes,'현장 참고 메모'],[CLEAR,data.clearanceNotes,'활선 이격거리 메모']]){
        const current=localStorage.getItem(key)||'',next=mergeNote(current,value);
        if(next!==current&&next.length>12000){skipped.push(name);continue;}
        if(next!==current)writes.push([key,next]);
      }
      const undo=[];
      try{for(const [key,value] of writes){const old=localStorage.getItem(key);localStorage.setItem(key,value);undo.push([key,old]);}}
      catch(error){for(const [key,old] of undo.reverse())old===null?localStorage.removeItem(key):localStorage.setItem(key,old);throw error;}

      savedFieldNotes=localStorage.getItem(FIELD)||'';fieldNotesInput.value=savedFieldNotes;
      await reload();render();
      status.textContent='불러왔습니다. 기록 '+add.length+' · 지도 위치 '+pins.length+' · 입구 '+entrances.length+' · 순시로 '+trails.length+'건 추가.'+(skipped.length?' '+skipped.join(', ')+'는 합치면 12,000자를 넘어 가져오지 않았습니다. 백업 파일을 보관하세요.':'');
    }catch(error){status.textContent='불러오기 실패 ('+stage+' 단계) · '+error.message+' 기존 자료는 지우지 않았습니다. 같은 파일을 다시 불러와도 중복되지 않습니다.';}
    finally{input.value='';}
  };
})();
