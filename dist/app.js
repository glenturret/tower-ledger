'use strict';
const APP_VERSION=176,$=id=>document.getElementById(id),M=LedgerModel;
const skyEditor=window.parent!==window&&new URLSearchParams(location.search).get('skyEditor')==='1';
let db,records=[],circuitLayouts={},lineId=M.LINES[0].id,tower=1,circuit=1,part='항공등',photos=[],photoPositions=[],photoAppliedAt=[],processing=0,saving=false,dirty=false,current='linesView',previous='linesView';
const originalNames=new Map(M.LINES.map(item=>[item.id,item.name]));
let lineVoltages={},lineConductors={};
const mainScene=TowerScene.mount($('mainScene'),{interactive:true,onString:openStringPhotos}),editScene=TowerScene.mount($('editScene'));
let plateOcrBusy=false;
let pendingPlateAutoRead;
const autoReadAttempts=new Set();
const plateOcrMessages=new Map(),plateOcrTexts=new Map();
const expandedEquipmentPhotos=new Set();
let resetPending=false;
const line=()=>M.LINES.find(l=>l.id===lineId),latest=p=>M.latest(scopedRecords(),lineId,tower,p),stamp=d=>new Date(d).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
function toast(message){const el=$('toast'),dialogs=[...document.querySelectorAll('dialog[open]')],host=dialogs.at(-1)||document.body;if(el.parentElement!==host)host.append(el);el.textContent=message;el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,5000);}
function req(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function transaction(stores,mode,action){
  return new Promise((resolve,reject)=>{const tx=db.transaction(stores,mode);action(tx);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||Error('저장에 실패했습니다.'));tx.onabort=()=>reject(tx.error||Error('저장이 취소되었습니다.'));});}
async function reload(){
  records=(await req(db.transaction('records').objectStore('records').getAll())).map(M.migrate);
  const saved=await req(db.transaction('meta').objectStore('meta').get('circuitLayouts'));
  circuitLayouts=validatedLayouts(saved?.value);
  const voltages=await req(db.transaction('meta').objectStore('meta').get('lineVoltages'));
  applyVoltages(voltages?.value);
  const conductors=await req(db.transaction('meta').objectStore('meta').get('lineConductors'));
  lineConductors=validLineConductors(conductors?.value);
  render();
}
function ask(title,message,acceptLabel='확인'){return new Promise(resolve=>{const dialog=$('confirmDialog');$('confirmTitle').textContent=title;$('confirmMessage').textContent=message;$('acceptConfirm').textContent=acceptLabel;dialog.returnValue='';dialog.addEventListener('close',()=>resolve(dialog.returnValue==='accept'),{once:true});dialog.showModal();});}
async function confirmSave(summary){return await ask('1차 확인','저장할 내용을 확인해주세요.\n'+summary,'계속')&&await ask('2차 확인','이 내용으로 최종 저장할까요?\n'+summary,'최종 저장');}
function show(view){current=view;['linesView','listView','towerView','settingsView'].forEach(id=>$(id).hidden=id!==view);render();window.scrollTo(0,0);if(view==='linesView'&&availableVersion>APP_VERSION)checkVersion();}
function summary(s){return layoutLabel()+' · 피뢰기·아킹혼·아킹링 '+protectionOverview(s.protectionPreview)+' · '+(s.towerType||s.towerHeight?'철탑 '+(s.towerType||'형태 미등록')+' · '+(s.towerHeight?s.towerHeight+' m':'높이 미등록')+' · ':'')+'항공장애표시구 '+M.ballLabel(s)+ ' · 항공장애등 '+(s.lightIntensity||'미등록')+' · 애자련 '+(s.insulatorType||'미등록')+' '+(M.insulatorLayoutLabel(s)||'련수 미등록')+(M.insulatorInfoLabel(s)?' · '+M.insulatorInfoLabel(s):'')+' · 가공지선 '+M.groundLabel(s.groundWires,s.circuitOneSide)+' · 지형 '+(s.terrain||'미등록');}
const noteDrafts=new Map();
const pendingNotes=new Set();
function noteSection(scope,part){
  const lineOnly=scope==='line';
  const noteKey=()=>lineOnly?lineId:lineId+':'+tower;
  const input=$(scope+'Note'),save=$(lineOnly?'saveLineNote':'saveTowerNote'),history=$(scope+'NoteHistory');
  input.oninput=()=>{
    const value=input.value;
    if(value)noteDrafts.set(noteKey(),value);
    else noteDrafts.delete(noteKey());
    save.disabled=!value.trim()||pendingNotes.has(noteKey());
  };
  function renderNotes(){
    const value=noteDrafts.get(noteKey())||'';
    if(input.value!==value)input.value=value;
    save.disabled=!value.trim()||pendingNotes.has(noteKey());
    const notes=records.filter(r=>r.part===part&&r.lineId===lineId&&(lineOnly||r.tower===tower)&&r.note);
    notes.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
    const fragment=document.createDocumentFragment();
    for(const note of notes){
      const entry=document.createElement('article'),date=document.createElement('time'),body=document.createElement('p');
      date.dateTime=note.createdAt;
      date.textContent='작성일 '+stamp(note.createdAt);
      body.textContent=note.note;
      entry.append(date,body);
      fragment.append(entry);
    }
    history.replaceChildren(fragment);
  }
  save.onclick=async()=>{
    const key=noteKey(),draft=noteDrafts.get(key);
    if(!draft?.trim()||pendingNotes.has(key))return;
    const record={id:crypto.randomUUID(),lineId,...(lineOnly?{}:{tower}),part,status:'등록',note:draft.trim(),land:[],photos:[],createdAt:new Date().toISOString()};
    pendingNotes.add(key);
    save.disabled=true;
    try{
      await transaction('records','readwrite',tx=>tx.objectStore('records').add(record));
      records.push(record);
      if(noteDrafts.get(key)===draft)noteDrafts.delete(key);
      toast('특이사항을 저장했습니다.');
    }catch{toast('메모를 저장하지 못했습니다. 다시 시도해주세요.');}
    finally{pendingNotes.delete(key);render();}
  };
  return renderNotes;
}
const renderTowerNotes=noteSection('tower','특이사항');
const renderLineNotes=noteSection('line','선로 특이사항');
function renderLineVegetation(){
  const latestLand=new Map();
  for(const r of records){
    if(r.part!=='부지'||r.lineId!==lineId)continue;
    const previous=latestLand.get(r.tower);
    if(!previous||Date.parse(r.createdAt)>=Date.parse(previous.createdAt))latestLand.set(r.tower,r);
  }
  for(const [key,tag] of [['Vine','칡넝쿨'],['Bamboo','대나무'],['Dureup','두룹']]){
    const towers=[...latestLand.values()].filter(r=>r.status!=='초기화'&&r.land.some(v=>v===tag||(tag==='칡넝쿨'&&v==='칡밭'))).sort((a,b)=>a.tower-b.tower);
    const list=$('line'+key+'List');
    $('line'+key+'Title').textContent=tag+' 모아보기 · '+towers.length+'기';
    if(!towers.length){list.textContent='부지에 '+tag+'을 체크한 철탑이 없습니다.';continue;}
    const grid=document.createElement('div');grid.className='towergrid';
    for(const r of towers){
      const button=document.createElement('button');button.type='button';
      button.textContent=r.tower+'호';button.onclick=()=>openTower(r.tower);grid.append(button);
    }
    list.replaceChildren(grid);
  }
}
function renderSceneSummary(s){
  const fields=[
    ['철탑', [s.towerType,s.towerHeight?s.towerHeight+' m':''].filter(Boolean).join(' · ')||'미등록'],
    ['회선 배치',layoutLabel()],
    ['피뢰기·아킹혼·아킹링',protectionOverview()],['항공장애표시구',M.ballLabel(s)],
    ['항공장애등',s.specialAviationLayout?'7개 · 광도 '+Object.values(s.specialLampUnits||{}).filter(v=>M.CHOICES['항공등'].includes(v)).length+'개 등록':s.lightIntensity||'미등록'],
    ['애자련',[s.insulatorType,M.insulatorLayoutLabel({...s,conductorCount:undefined}),M.insulatorInfoLabel(s),...[1,2].map(n=>s['supportCount'+n]?'#'+n+' 점퍼지지애자 '+s['supportCount'+n]+'조':'')].filter(Boolean).join(' · ')||'미등록'],
    ['가공지선',M.groundLabel(s.groundWires,s.circuitOneSide)+M.groundCounts(latest('가공지선')||{})],['지형',s.terrain||'미등록']
  ];
  $('sceneSummary').replaceChildren(...fields.map(([name,value])=>{
    const cell=document.createElement('div'),title=document.createElement('dt'),detail=document.createElement('dd');
    title.textContent=name;detail.textContent=value;cell.append(title,detail);return cell;
  }));
}
function filterTowerGrid(){
  const query=$('search').value.trim();
  const filter=$('towerFilters').querySelector('[aria-pressed="true"]').value;
  let matches=0;
  for(const cell of $('towerGrid').children){
    const done=cell.classList.contains('done');
    cell.hidden=!cell.dataset.number.includes(query)||(filter==='done'&&!done)||(filter==='empty'&&done)||
      (filter==='no-tower'&&!!cell.dataset.tower)||(filter==='no-entrance'&&!!cell.dataset.entrance);
    if(!cell.hidden)matches++;
  }
  $('towerMatches').textContent=matches?'표시 '+matches+'기':'조건에 맞는 철탑이 없습니다.';
}
function setTowerFilter(value){
  for(const button of $('towerFilters').children)button.setAttribute('aria-pressed',String(button.value===value));
}
$('towerFilters').onclick=e=>{
  if(e.target.tagName!=='BUTTON')return;
  setTowerFilter(e.target.value);filterTowerGrid();
};
$('towerShortcuts').onclick=e=>{
  const target=e.target.closest('button')?.dataset.target;
  if(target==='mainScene'||target==='towerOverviewPhotos'){
    setEquipmentMode(target!=='mainScene');
  }
  if(target)$(target==='mainScene'?'equipmentHeading':target).scrollIntoView({block:'start'});
};
function renderTowerFieldTools(){
  const start=line().start??1,end=line().end??line().count;
  const previous=$('prevTower'),next=$('nextTowerBtn');
  previous.disabled=tower<=start;
  next.disabled=tower>=end;
  previous.textContent=previous.disabled?'이전 없음':'‹ '+(tower-1)+'호';
  next.textContent=next.disabled?'다음 없음':(tower+1)+'호 ›';
  previous.setAttribute('aria-label',previous.disabled?'이전 철탑 없음':'이전 철탑 '+(tower-1)+'호');
  next.setAttribute('aria-label',next.disabled?'다음 철탑 없음':'다음 철탑 '+(tower+1)+'호');
  $('towerNavNumber').textContent=tower+'호';
}
async function moveToNeighbor(delta){
  const number=tower+delta;
  if(current!=='towerView'||number<(line().start??1)||number>(line().end??line().count))return;
  if(skyEditor){
    if(pendingNotes.size)return toast('메모 저장을 마친 뒤 이동해주세요.');
    if([...noteDrafts.values()].some(value=>value.trim())&&
        !await ask('저장하지 않고 이동','이 창에 입력한 저장 전 메모가 사라집니다. 철탑을 이동할까요?','이동'))return;
    parent.postMessage({type:'sky:tower',lineId,tower:number},location.origin);
    return;
  }
  openTower(number,{keepEquipmentMode:true});
}
$('prevTower').onclick=()=>void moveToNeighbor(-1);
$('nextTowerBtn').onclick=()=>void moveToNeighbor(1);
$('towerFieldTools').onclick=e=>{
  const name=e.target.closest('button[data-quick-part]')?.dataset.quickPart;
  if(name)openEditor(name);
};
$('quickPhotoFinder').onclick=openPhotoFinder;
// Retain legacy GPS records for backup round trips only.
const isLedgerRecord=record=>record.part!=='진입로';
function render(){
 if(current==='linesView'){
  const recordedByLine=new Map(M.LINES.map(item=>[item.id,new Set()]));
  const lastEditByLine=new Map(Object.entries(lineConductors).map(([id,row])=>[id,Date.parse(row.at)]));
  for(const record of records){
    if(!isLedgerRecord(record)||!recordedByLine.has(record.lineId))continue;
    if(record.tower!==undefined)recordedByLine.get(record.lineId).add(record.tower);
    const time=Date.parse(record.createdAt);
    if(Number.isFinite(time)&&time>(lastEditByLine.get(record.lineId)??-Infinity))lastEditByLine.set(record.lineId,time);
  }
  const fragment=document.createDocumentFragment();
  const ordered=M.sortedLines().sort((a,b)=>(lastEditByLine.get(b.id)??-Infinity)-(lastEditByLine.get(a.id)??-Infinity)||0);
  for(const item of ordered){const b=document.createElement('button');b.className='linecard';const title=document.createElement('strong');title.textContent=item.name;const detail=document.createElement('span');detail.textContent='총 '+(item.total??item.count)+'기 · '+(item.total?'관리 '+(item.start??1)+'~'+(item.end??item.count)+'호 · ':'')+'등록 '+recordedByLine.get(item.id).size+'기';const arrow=document.createElement('span');arrow.textContent='›';const progress=document.createElement('progress');
    progress.max=item.count;progress.value=recordedByLine.get(item.id).size;
    progress.setAttribute('aria-hidden','true');
    b.append(title,detail,progress,arrow);b.onclick=()=>{lineId=item.id;tower=item.start??1;circuit=1;$('search').value='';setTowerFilter('all');show('listView');};fragment.append(b);}
  $('lineCards').replaceChildren(fragment);
  if(typeof QuickPlace!=='undefined')QuickPlace.render();
  return;
 }
 if(current==='listView'){
  renderVoltage();renderLineNotes();renderLineVegetation();
  const recorded=new Set(records.filter(r=>isLedgerRecord(r)&&r.lineId===lineId&&r.tower!==undefined).map(r=>r.tower)),fragment=document.createDocumentFragment();
  $('leftCircuit').value=circuitLayouts[lineId]||'';$('rightCircuit').textContent=oppositeCircuit($('leftCircuit').value);$('circuitLayoutSummary').textContent=layoutLabel();$('lineTitle').textContent=line().name;$('towerCount').textContent=line().count;$('recorded').textContent=recorded.size;
  for(let n=line().start??1;n<=(line().end??line().count);n++){const done=recorded.has(n),b=document.createElement('button');b.className='towercell'+(done?' done':'');b.dataset.number=n;const title=document.createElement('span');title.textContent=n+'호';const small=document.createElement('small');small.textContent=done?'● 기록 있음':'○ 기록 없음';b.append(title,small);b.onclick=()=>openTower(n);fragment.append(b);}
  $('towerGrid').replaceChildren(fragment);filterTowerGrid();
  if(typeof QuickPlace!=='undefined')QuickPlace.render();
  return;
 }
 if(current==='towerView'){
  renderTowerNotes();renderTowerFieldTools();
  $('towerLine').textContent=line().name;$('towerTitle').textContent=tower+'호 철탑';
  const state=towerSceneState();mainScene.update(state);if($('detailScene').open)detailedScene.update(state);renderPhotoPins();renderSceneSummary(state);
  const photoCount=scopedRecords().filter(record=>record.lineId===lineId&&record.tower===tower).reduce((total,record)=>total+record.photos.length,0);$('openPhotoFinder').textContent='사진 찾기'+(photoCount?' · '+photoCount+'장':'');
  renderParts();
  renderNumberPlatePhotos();
  if(typeof QuickPlace!=='undefined')QuickPlace.render();
 }
}
function preview(){const s=towerSceneState();if(part==='항공구'){Object.assign(s,readBallInput());updateBallTotal();}if(part==='항공등'){if(s.specialAviationLayout)s.specialLampUnits=readSpecialLamps();else{s.lightIntensity=M.lampIntensity(readLamps());s.lampUnits=readLamps();}}if(part==='애자련'){updateStringOptions();Object.assign(s,{supportCount1:undefined,supportCount2:undefined},readInsulator(),readInsulatorDates(),supportCounts(),{insulatorDiscs:Number($('insulatorDiscs').value)||undefined});s.suspensionUnified=s.insulatorType==='현수';s.insulatorPhotos=insulatorPhotoCounts(s.suspensionUnified,photoPositions);}if(part==='애자련'||part==='피뢰기'){s.arresterRegistered=true;const input=readArrester();Object.assign(s,input,{protectionPreview:input});}if(part==='가공지선'){groundVisibility();const g=readGround();s.groundWires=M.validGround(g)?g:undefined;}if(part==='지형')s.terrain=readPartChecklist().join(' · ');if(part==='S.B 댐퍼'){Object.assign(s,Object.fromEntries([...M.DAMPER_KEYS,'damperCount'].map(k=>[k,undefined])),readDamperCounts());}if(part==='스페이서')s.spanSpacerCount=optionalCount('spacerCount');if(part==='철탑 기본정보'){updatePairedLineFields();Object.assign(s,readTower(),{conductorCount:M.scene(scopedRecords(),lineId,tower,Number($('lineConductorCount').value)).conductorCount});}editScene.update(s);$('editSummary').textContent=summary(s);}
function fillPartChecklist(name,record){
  const positions=$('fallPositions');
  positions.hidden=name!=='추락방지장치';
  for(const input of positions.querySelectorAll('input')){
    input.checked=!positions.hidden && (record?.fallProtectionPositions||[]).includes(input.value);
  }
  const field=$('partChecklist');
  field.hidden=!M.checklistFields[name];
  field.replaceChildren();
  if(field.hidden)return;
  const legend=document.createElement('legend');
  legend.textContent=(name==='추락방지장치'?'장치 종류':name)+' · 복수 선택';
  field.append(legend);
  const checked=M.checkedValues(name,record);
  for(const value of M.CHOICES[name]){
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';
    input.value=value;
    input.checked=checked.includes(value);
    label.append(input,' '+value);
    field.append(label);
  }
}
function readPartChecklist(id='partChecklist'){
  return [...$(id).querySelectorAll('input:checked')].map(input=>input.value);
}
function optionalCount(id){
  const input=$(id);
  return input.value===''?undefined:Number(input.value);
}
function supportCounts(){
  const supportCount1=optionalCount('supportCount1'),supportCount2=optionalCount('supportCount2');
  if(supportCount1===undefined&&supportCount2===undefined){
    return {supportInsulatorCount:latest('애자련')?.supportInsulatorCount};
  }
  return {supportCount1,supportCount2};
}
function readDamperCounts(){
  const counts={};
  for(const key of M.DAMPER_KEYS){
    const value=optionalCount(key);
    if(value!==undefined)counts[key]=value;
  }
  if(!Object.keys(counts).length)counts.damperCount=latest('S.B 댐퍼')?.damperCount;
  return counts;
}
function fillCounts(name,record){
  for(const id of ['supportCount1','supportCount2',...M.GROUND_KEYS,...M.DAMPER_KEYS])$(id).value=record?.[id]??'';
  $('spacerFields').hidden=name!=='스페이서';
  $('spacerSpan').textContent=name==='스페이서'?tower+'호 → '+nextTower():'';
  $('spacerCount').disabled=name!=='스페이서';
  $('spacerCount').value=name==='스페이서'?(spacerRecord()?.spacerCount??''):'';
  $('oldGroundCounts').textContent=[1,2].map(n=>{
    const count=record?.['groundDamper'+n];
    return count===undefined?'':'#'+n+' 기존 '+count+'개 (방향 미지정)';
  }).filter(Boolean).join(' · ');
  $('damperField').hidden=name!=='S.B 댐퍼';
  const legacyDamper=$('legacyDamper');
  legacyDamper.hidden=name!=='S.B 댐퍼'||record?.damperCount===undefined;
  legacyDamper.textContent=legacyDamper.hidden?'':'기존 수량 '+record.damperCount+'개 (회선·방향 미지정)';
  const legacy=$('legacySupport');
  legacy.hidden=name!=='애자련'||!record?.supportInsulatorCount;
  legacy.textContent=legacy.hidden?'':'기존 점퍼지지애자 '+record.supportInsulatorCount+'조 (회선 미지정) · 해당 회선에 입력해주세요.';
}
function openEditor(p){if(p==='스페이서'&&!hasFourConductors())return;resetPending=false;insulatorDraftCleared=false;$('resetStatus').textContent='';$("towerOcrReview").hidden=true;part=p;dirty=false;photos=[];photoPositions=[];photoAppliedAt=[];$('recordForm').reset();$('editorTower').textContent=line().name+' / '+tower+'호';$('partTitle').textContent=M.sharedPart(p)?equipmentName(p):equipmentName(p)+' #'+circuit;$("photoHeading").textContent=p==="철탑 번호찰"?"철탑 번호찰 사진":p==="철탑 전경"?"철탑 전경 사진":"사진 첨부";$("photoHelp").textContent=p==="철탑 번호찰"?"번호찰을 촬영하거나 사진 보관함에서 선택하세요.":p==="철탑 전경"?"철탑 전체가 보이는 사진을 촬영하거나 보관함에서 선택하세요. 최대 8장까지 저장할 수 있습니다.":"사진을 촬영하거나 보관함에서 선택하세요.";const last=latest(p),hasChoice=!!M.CHOICES[p]&&!M.checklistFields[p]&&!['애자련','항공등','피뢰기'].includes(p);$('choiceField').hidden=!hasChoice;$('choiceInput').disabled=!hasChoice;$('choiceInput').required=hasChoice;$('choiceLabel').textContent=p==='항공등'?'항공장애등 광도':p==='애자련'?'애자련 형태':p==='피뢰기'?'피뢰기 설치 회선':'지형';$('choiceInput').replaceChildren(new Option('선택해주세요',''),...(M.CHOICES[p]||[]).map(v=>new Option(v,v)));fillBallFields(p,last);fillPartChecklist(p,last);$('landOptions').hidden=p!=='부지';if(last){$('noteInput').value=last.note;photos=[...last.photos];photoAppliedAt=last.photos.map((_,i)=>last.photoAppliedAt?.[i]||last.createdAt);photoPositions=last.photoPositions?.length===photos.length?[...last.photoPositions]:photos.map(()=>'general');$('choiceInput').value=last.lightIntensity||last.insulatorType||last.terrain||last.arresterCircuit||'';$('landOptions').querySelectorAll('input').forEach(el=>el.checked=last.land.includes(el.value));}$('insulatorFields').hidden=p!=='애자련';$('insulatorPhotoFields').hidden=p!=='애자련';document.querySelectorAll('#insulatorPhotoFields input').forEach(el=>el.disabled=p!=='애자련');const specialLamp=p==='항공등'&&M.specialAviationLayout(lineId,tower);$('lampPhotoFields').hidden=p!=='항공등'||specialLamp;document.querySelectorAll('#lampPhotoFields input').forEach(el=>el.disabled=p!=='항공등'||specialLamp);$('specialLampPhotoFields').hidden=!specialLamp;document.querySelectorAll('#specialLampPhotoFields input').forEach(el=>el.disabled=!specialLamp);$('foundationPhotoFields').hidden=p!=='기초';document.querySelectorAll('#foundationPhotoFields input').forEach(el=>el.disabled=p!=='기초');$('groundPhotoFields').hidden=p!=='가공지선';document.querySelectorAll('#groundPhotoFields input').forEach(el=>el.disabled=p!=='가공지선');$('signPhotoFields').hidden=p!=='표시찰';document.querySelectorAll('#signPhotoFields input').forEach(el=>el.disabled=p!=='표시찰');$('generalPhotoFields').hidden=['애자련','항공등','기초','가공지선','표시찰'].includes(p);$('groundFields').hidden=p!=='가공지선';document.querySelectorAll('#insulatorFields input,#insulatorFields select').forEach(el=>{el.disabled=p!=='애자련';if(el.type==='radio')el.checked=el.value===last?.insulatorType;});document.querySelectorAll('#groundFields input,#groundFields select,#groundFields button').forEach(el=>el.disabled=p!=='가공지선');fillCounts(p,last);fillInsulatorDates(p,last);
 for(const [side,id] of insulatorDateFields)$('insulator'+id+'Strings').value=p==='애자련'?(last?.stringSides?.[side]??''):'';
 $('insulatorDiscs').value=last?.insulatorDiscs??'';$('lampFields').hidden=p!=='항공등'||specialLamp;for(const key of M.LAMP_KEYS){$(key).disabled=p!=='항공등'||specialLamp;$(key).value=last?.lampUnits?.[key]||'';}$('specialLampFields').hidden=!specialLamp;for(const key of M.SPECIAL_LAMP_KEYS){$(key).disabled=!specialLamp;$(key).value=last?.specialLampUnits?.[key]||'';}$('towerFields').hidden=p!=='철탑 기본정보';$('towerPaintColor').disabled=$('towerTypeChoice').disabled=$('towerHeight').disabled=$('towerCircuitCount').disabled=p!=='철탑 기본정보';$('towerCircuitCount').value=last?.towerCircuitCount??'';fillPairedLineFields(p,last);$('towerPaintColor').value=last?.towerPaintColor||'';fillTowerType(last?.towerType);$('towerHeight').value=last?.towerHeight??'';$('opgwBoxInstalled').checked=last?.opgwBoxInstalled===true;fillGround(p==='가공지선'&&!last?.groundWires?{count:0}:last?.groundWires);renderPhotos();renderHistory();if(last?.status==='초기화'){clearEditorFields();dirty=false;}renderArresterEditor(p);fillLineConductor(p);$('editPreview').open=false;$('editor').showModal();$('editor').scrollTop=0;editScene.reset();preview();}
const insulatorLevels = ['상단','중단','하단'];
const insulatorSlots = ['upper','middle','lower'].map(level=>[level+'Supply',level+'Load']);
const commonInsulatorSlots=['upperCommon','middleCommon','lowerCommon'];
function insulatorPhotoGroups(level,suspension,positions=[]){
  const directional=insulatorSlots[level],common=commonInsulatorSlots[level];
  if(suspension)return [{position:common,keys:[common,...directional],label:insulatorLevels[level],canAdd:true}];
  return [...directional.map(position=>({position,keys:[position],label:photoPositionLabel(position,'애자련'),canAdd:true})),...(positions.includes(common)?[{position:common,keys:[common],label:insulatorLevels[level]+' (기존 현수 사진)',canAdd:false}]:[])];
}
function insulatorPhotoCounts(suspension,positions){
  return insulatorSlots.map((pair,level)=>suspension
    ? (insulatorPhotoGroups(level,true)[0].keys.some(key=>positions.includes(key))?2:0)
    : pair.filter(key=>positions.includes(key)).length);
}
function photoPositionLabel(position,name){
  if(name==='항공등'&&M.specialLampLabel(position))return M.specialLampLabel(position);
  if(name==='애자련'){
    const commonLevel=commonInsulatorSlots.indexOf(position);
    if(commonLevel>=0)return insulatorLevels[commonLevel];
    const level=insulatorSlots.findIndex(pair=>pair.includes(position));
    if(level>=0) return insulatorLevels[level]+(position.endsWith('Supply')?' 전원':' 부하');
  }
  return {tagSign:'태그 사진',dangerSign:'위험표시찰',nationalSign:'국가지점 번호찰',upperSupply:'상부 전원',upperLoad:'상부 부하',lowerSupply:'하부 전원',lowerLoad:'하부 부하',foundationOverall:'기초 전체',foundationA:'A각',foundationB:'B각',foundationC:'C각',foundationD:'D각',groundSingleSupply:'OPGW 전원',groundSingleCenter:'OPGW 중앙',groundSingleLoad:'OPGW 부하',ground1Supply:'#1 전원',ground1Center:'#1 중앙',ground1Load:'#1 부하',ground2Supply:'#2 전원',ground2Center:'#2 중앙',ground2Load:'#2 부하',groundControlBox:'OPGW 제어함'}[position]||'기타 사진';}
function renderHistory(){$('history').replaceChildren();const items=scopedRecords().filter(r=>r.lineId===lineId&&r.tower===tower&&r.part===part).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));if(!items.length){$('history').textContent='등록 이력이 없습니다.';return;}items.forEach(r=>{const div=document.createElement('div');div.className='historyitem';const title=document.createElement('strong');title.textContent=(r.part==='애자련'&&r.circuit?'기존 #'+r.circuit+' · ':'')+M.label(r,circuitLayouts[r?.lineId]);const date=document.createElement('small');date.textContent=stamp(r.createdAt);const note=document.createElement('p');note.textContent=r.note;const pics=document.createElement('div');pics.className='historyphotos';r.photos.forEach((src,i)=>{const item=document.createElement('div');item.className='historyphoto';const caption=document.createElement('small');caption.textContent=photoPositionLabel(r.photoPositions?.[i],r.part)+(['철탑 번호찰','표시찰','철탑 전경'].includes(r.part)?' · '+photoTimeLabel(r,i):'');const img=document.createElement('img');img.src=src;img.alt=caption.textContent+' '+(i+1);img.loading='lazy';img.decoding='async';const remove=document.createElement('button');remove.type='button';remove.textContent='사진 삭제';remove.onclick=()=>deleteHistoryPhoto(r,i);item.append(caption,img,remove);pics.append(item);});div.append(title,document.createElement('br'),date,note,pics);$('history').append(div);});}
function showPhoto(src,title,caption){$('photoViewerImage').src=src;$('photoViewerImage').alt=title;$('photoViewerTitle').textContent=title;$('photoViewerCaption').textContent=caption;$('photoViewer').showModal();}
function renderPhotoFinder(){const query=$('photoSearch').value.trim().toLocaleLowerCase('ko-KR'),items=scopedRecords().filter(record=>record.lineId===lineId&&record.tower===tower&&record.photos.length).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)),fragment=document.createDocumentFragment();let shown=0;for(const record of items){const recordText=[record.part,equipmentName(record.part),record.part==='표시찰'?'':M.label(record,circuitLayouts[record?.lineId]),record.note].join(' ').toLocaleLowerCase('ko-KR'),matches=record.photos.map((src,index)=>({src,index,label:photoPositionLabel(record.photoPositions?.[index],record.part)})).filter(photo=>!query||recordText.includes(query)||photo.label.toLocaleLowerCase('ko-KR').includes(query)||photo.label.replace('단 ','부 ').includes(query));if(!matches.length)continue;shown+=matches.length;const card=document.createElement('article');card.className='photoFinderCard';const head=document.createElement('div');head.className='photoFinderHead';const text=document.createElement('div');const title=document.createElement('strong');title.textContent=equipmentName(record.part);const detail=document.createElement('small');detail.textContent=M.label(record,circuitLayouts[record?.lineId])+' · '+stamp(record.createdAt);text.append(title,detail);const open=document.createElement('button');open.type='button';open.textContent='항목 열기';open.onclick=()=>{if(record.circuit)circuit=record.circuit;$('photoFinder').close();openEditor(record.part);};head.append(text,open);const grid=document.createElement('div');grid.className='photoFinderPhotos';for(const photo of matches){const button=document.createElement('button');button.type='button';button.className='finderThumb';const image=document.createElement('img');image.src=photo.src;image.alt=photo.label;image.loading='lazy';image.decoding='async';const caption=document.createElement('span');caption.textContent=photo.label;button.append(image,caption);button.onclick=()=>showPhoto(photo.src,equipmentName(record.part)+' · '+photo.label,line().name+' / '+tower+'호 / '+stamp(record.createdAt));grid.append(button);}card.append(head,grid);fragment.append(card);}$('photoFinderResults').replaceChildren(fragment);$('photoFinderSummary').textContent=shown?shown+'장의 사진을 찾았습니다.':query?'검색 결과가 없습니다.':'등록된 사진이 없습니다.';}
function openPhotoFinder(){$('photoFinderTower').textContent=line().name+' / '+tower+'호';$('photoSearch').value='';renderPhotoFinder();$('photoFinder').showModal();}
async function deleteHistoryPhoto(record,index){if(!await ask('사진 삭제','이 기록에서 선택한 사진을 삭제할까요? 삭제 후에는 복구할 수 없습니다.','삭제'))return;const wasLatest=latest(part)?.id===record.id,updated={...record,photos:record.photos.filter((_,photoIndex)=>photoIndex!==index),photoAppliedAt:record.photos.map((_,i)=>record.photoAppliedAt?.[i]||record.createdAt).filter((_,photoIndex)=>photoIndex!==index),...(record.photoPositions?{photoPositions:record.photoPositions.filter((_,photoIndex)=>photoIndex!==index)}:{})};try{await transaction('records','readwrite',tx=>tx.objectStore('records').put(updated));const position=records.findIndex(item=>item.id===record.id);if(position>=0){records[position]=updated;recordIndexLength=-1;}if(wasLatest){photos=[...updated.photos];photoAppliedAt=[...updated.photoAppliedAt];photoPositions=updated.photoPositions?.length===photos.length?[...updated.photoPositions]:photos.map(()=>'general');}renderPhotos();renderHistory();render();toast('사진을 삭제했습니다.');}catch{toast('사진을 삭제하지 못했습니다. 저장 공간을 확인해주세요.');}}
async function closeEditor(){if(saving)return toast('저장을 마치는 중입니다. 잠시만 기다려주세요.');if((dirty||arresterChanged()||lineConductorChanged())&&!await ask('저장하지 않고 닫기','입력한 변경 내용은 저장되지 않습니다.','닫기'))return;$('editor').close();}
function restoreRequiredFields(){
  $('choiceInput').required=!$('choiceInput').disabled;
}
function clearEditorFields(){
  legacyLayout=null;insulatorDraftCleared=true;
  for(const el of $('recordForm').querySelectorAll('input,select,textarea')){
    if(el.type==='checkbox'||el.type==='radio')el.checked=false;
    else if(!['groundSingle','lineConductorCount'].includes(el.id))el.value='';
  }
  photos=[];photoPositions=[];photoAppliedAt=[];
  $('towerOcrReview').hidden=true;
  fillTowerType();
  groundVisibility();updatePairedLineFields();renderPhotos();preview();
}
$('resetInputs').onclick=async()=>{
  if(saving||processing)return toast('사진 처리나 저장이 끝난 뒤 초기화해주세요.');
  if(!await ask('입력 초기화',equipmentName(part)+'의 선택·체크·메모·첨부 사진을 모두 비울까요?'+(part==='애자련'?' 회선별 피뢰기·아킹혼·아킹링 선택도 함께 비웁니다.':'')+'\n관리대장 저장을 눌러야 반영되며, 이전 기록은 유지됩니다.','초기화'))return;
  clearEditorFields();resetPending=true;dirty=true;if(part==='철탑 기본정보'){fillLineConductor(part);preview();}
  $('choiceInput').required=false;
  $('resetStatus').textContent='초기화 대기 · 관리대장 저장을 누르면 이 항목을 비운 상태로 저장합니다.';
};
async function saveResetRecord(){
  if(!await confirmSave(line().name+' / '+tower+'호 / '+equipmentName(part)+' 초기화 (이전 기록 유지)'))return;
  const cleared=name=>({id:crypto.randomUUID(),lineId,tower,part:name,status:'초기화',note:'',land:[],photos:[],photoPositions:[],photoAppliedAt:[],createdAt:new Date().toISOString(),...(name==='피뢰기'?{arresterCircuits:[]}:{} )});
  const rows=[cleared(part)];
  if(part==='철탑 기본정보'&&!latest('스페이서')&&spacerRecord()?.spacerCount!==undefined)rows[0].spacerCount=spacerRecord().spacerCount;
  if(part==='애자련')rows.push(cleared('피뢰기'));
  rows.forEach(record=>M.validate({format:'tower-ledger',version:5,records:[record]}));
  saving=true;$('saveRecord').disabled=true;
  try{
    await transaction('records','readwrite',tx=>rows.forEach(record=>tx.objectStore('records').add(record)));
    records.push(...rows);resetPending=false;dirty=false;$('editor').close();render();toast('이 항목을 초기화했습니다. 이전 기록은 보관되어 있습니다.');
  }catch{toast('초기화 내용을 저장하지 못했습니다. 다시 시도해주세요.');}
  finally{saving=false;$('saveRecord').disabled=false;}
}
const radioPointerState=new WeakMap();
$('recordForm').addEventListener('pointerdown',event=>{
  const input=event.target.closest('label')?.querySelector('input[type=radio]');
  if(input)radioPointerState.set(input,input.checked);
});
$('recordForm').addEventListener('keydown',event=>{if(event.key===' '&&event.target.type==='radio')radioPointerState.set(event.target,event.target.checked);});
$('recordForm').addEventListener('click',event=>{
  const input=event.target;if(input.type!=='radio')return;
  const checked=radioPointerState.get(input);radioPointerState.delete(input);
  if(checked){input.checked=false;input.dispatchEvent(new Event('input',{bubbles:true}));}
});
$('closeEditor').onclick=closeEditor;$('editor').addEventListener('cancel',e=>{e.preventDefault();void closeEditor();});$('recordForm').oninput=e=>{if(e.target.id==='lineConductorCount'){updateLineConductorStatus();preview();return;}resetPending=false;restoreRequiredFields();if(part==='철탑 기본정보')updateLineConductorStatus();$('resetStatus').textContent='';dirty=true;preview();};
$('recordForm').onsubmit=async e=>{e.preventDefault();if(processing)return toast('사진을 처리하는 중입니다. 잠시만 기다려주세요.');if(saving)return;if(resetPending)return saveResetRecord();
const lineEdit=lineConductorDraft();
const writeRecord=!lineEdit||dirty;
const choice=$('choiceInput').value,balls=readBallInput(),ballCount=balls.ballCount;if(part==='항공구'&&ballCount!==undefined&&(!Number.isInteger(ballCount)||ballCount<0||ballCount>100))return toast('항공장애표시구 총수는 0~100개로 입력해주세요.');if(part==='항공구'&&balls.ballCircuits&&!M.validBallCircuits(balls.ballCircuits,ballCount))return toast('각 회선의 개수와 색상을 확인해주세요.');if(!['애자련','항공등','피뢰기'].includes(part)&&!M.checklistFields[part]&&M.CHOICES[part]&&!M.CHOICES[part].includes(choice))return toast('항목을 선택해주세요.');const insulator=readInsulator(),groundWires=selected('groundCount')?readGround():undefined;if(part==='애자련'&&!M.validStrings(insulator))return toast('애자련 형태와 배치를 확인해주세요.');if(part==='가공지선'&&groundWires&&!M.validGround(groundWires))return toast('가공지선 조수와 종류를 선택해주세요.');if(part==='철탑 기본정보'&&!lineEdit&&!readTower().towerType&&!readTower().towerHeight&&!readTower().towerCircuitCount&&!readTower().towerPaintColor)return toast('철탑 기본정보를 한 항목 이상 입력해주세요.');if(part==='철탑 기본정보'){const {pairedLines}=readTower();if(pairedLines?.upper&&pairedLines.upper===pairedLines.lower)return toast('상부와 하부에 서로 다른 선로명을 입력해주세요.');}const dates=part==='애자련'?readInsulatorDates():{};if((dates.suspensionDate&&!M.validInsulatorDates({supply:dates.suspensionDate}))||(dates.insulatorDates&&!M.validInsulatorDates(dates.insulatorDates)))return toast('애자 연월은 2020.5 또는 2020 형식으로 입력해주세요. 월은 1~12입니다.');if((dates.suspensionMaker&&!M.validInsulatorKinds({supply:dates.suspensionMaker}))||(dates.insulatorMakers&&!M.validInsulatorKinds(dates.insulatorMakers)))return toast('애자 제조사는 60자 이내로 입력해주세요.');const lampUnits=readLamps(),insulatorDiscs=Number($('insulatorDiscs').value)||undefined;const spacerCount=part==='스페이서'?optionalCount('spacerCount'):undefined;if(part==='스페이서'&&(!Number.isSafeInteger(spacerCount)||spacerCount<0))return toast('스페이서 개수를 0 이상의 정수로 입력해주세요.');const record={id:crypto.randomUUID(),lineId,tower,part,...(M.sharedPart(part)?{}:{circuit}),...(part==='추락방지장치'?{fallProtectionPositions:readPartChecklist('fallPositions')}:{}),status:'등록',note:$('noteInput').value.trim(),land:part==='부지'?[...$('landOptions').querySelectorAll('input:checked')].map(x=>x.value):[],photos:[...photos],photoPositions:[...photoPositions],photoAppliedAt:[...photoAppliedAt],createdAt:new Date().toISOString(),...(part==='항공구'?balls:part==='항공등'?lampRecordFields(lampUnits):part==='애자련'?{...insulator,...dates,insulatorDiscs,arcFittings:latest('애자련')?.arcFittings,...supportCounts()}:part==='S.B 댐퍼'?readDamperCounts():part==='스페이서'?{spacerCount}:M.checklistFields[part]?{[M.checklistFields[part]]:readPartChecklist()}:part==='피뢰기'?readArrester():part==='가공지선'?{groundWires,...readGroundCounts(),opgwBoxInstalled:$('opgwBoxInstalled').checked}:part==='철탑 기본정보'?readTower():{})};const arrester=arresterRecordForSave(record);
const mainSummary=writeRecord?line().name+(M.sharedPart(part)?'':' #'+circuit)+' / '+tower+'호 / '+equipmentName(part)+' / '+M.label(record,circuitLayouts[record?.lineId])+(arrester?' / 피뢰기 '+M.label(arrester):''):'';
const lineSummary=lineEdit?line().name+' 선로 전체 / 도체 구성: '+(M.conductorLabel(lineEdit.count)||'미지정'):'';
if(!await confirmSave([mainSummary,lineSummary].filter(Boolean).join('\n')))return;
saving=true;$('saveRecord').disabled=true;
try{
  await saveEditorTransaction(writeRecord?[record,...(arrester?[arrester]:[])]:[],lineEdit);
const newPlatePhoto=record.part==="철탑 번호찰"?record.photos.filter(src=>!latest("철탑 번호찰")?.photos.includes(src)).at(-1):undefined;if(writeRecord){records.push(record);if(arrester)records.push(arrester);}dirty=false;$('editor').close();render();toast(lineEdit?'선로 전체에 도체 구성을 저장했습니다.':'관리대장에 저장했습니다.');if(newPlatePhoto)void readPlatePhoto(newPlatePhoto,{autoSave:true});navigator.storage?.persist?.().catch(()=>{});}catch(err){toast('저장하지 못했습니다. 저장 공간을 확인해주세요.');}finally{saving=false;$('saveRecord').disabled=false;}};
$('back').onclick=()=>show('listView');$('linesBack').onclick=()=>show('linesView');$('search').oninput=filterTowerGrid;$('settingsBtn').onclick=()=>{if(current!=='settingsView')previous=current;show('settingsView');};$('settingsBack').onclick=()=>show(previous);
// Personal notes stay on this browser and are never used for equipment or safety decisions.
const fieldNotesKey='tower-ledger:personal-field-notes:v1';
const fieldNotesInput=$('fieldNotesInput'),fieldNotesSave=$('fieldNotesSave'),fieldNotesStatus=$('fieldNotesStatus');
let savedFieldNotes='';
try{savedFieldNotes=localStorage.getItem(fieldNotesKey)||'';fieldNotesInput.value=savedFieldNotes;}catch{
  fieldNotesStatus.textContent='브라우저에서 메모를 불러올 수 없습니다.';
}
const fieldNotesDirty=()=>fieldNotesInput.value!==savedFieldNotes;
fieldNotesInput.oninput=()=>{fieldNotesSave.disabled=!fieldNotesDirty();};
fieldNotesSave.onclick=async()=>{
  const draft=fieldNotesInput.value;
  if(!fieldNotesDirty())return;
  fieldNotesSave.disabled=true;
  try{
    if(!draft.trim()&&!await ask('참고 메모 비우기','이 브라우저에 저장한 메모를 모두 지울까요?','지우기'))return;
    localStorage.setItem(fieldNotesKey,draft);
    savedFieldNotes=draft;
    fieldNotesStatus.textContent='이 브라우저에 저장했습니다. 전체 기록 백업에는 포함되지 않습니다.';
  }catch{fieldNotesStatus.textContent='메모를 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.';}
  finally{fieldNotesSave.disabled=!fieldNotesDirty();}
};
$('appVersion').textContent='v'+APP_VERSION;
$('versionLines').textContent='선로 '+M.LINES.length+'개 · 철탑 '+M.LINES.reduce((total,l)=>total+(l.total??l.count),0)+'기';
const versionBadge=$('versionBadge');
const updateStatus=$('updateStatus');
let availableVersion=0;
function showVersion(label){
  versionBadge.textContent='v'+APP_VERSION+' · '+label;
}
function offerUpdate(manual=false){
  if(availableVersion<=APP_VERSION)return;
  const url=new URL(location.href);
  // The CDN may briefly serve the previous HTML even after version.json changes.
  const retry=Number(url.searchParams.get('appVersion'))===availableVersion && url.searchParams.has('refresh');
  const busy=$('importFile').files.length||fieldNotesDirty()||noteDrafts.size||pendingNotes.size||processing||saving||plateOcrBusy||window.fullBackupBusy||
    $('lineVoltage').disabled||$('leftCircuit').disabled||document.querySelector('dialog[open]');
  if(!busy && !document.hidden && (manual || (current==='linesView'&&!retry))){
    url.searchParams.set('appVersion',availableVersion);
    url.searchParams.set('refresh',Date.now());
    updateStatus.textContent='새 버전을 불러오는 중입니다.';
    location.replace(url.href);
    return;
  }
  const reason=busy?'작성 중인 내용을 저장하고 작업을 마친 뒤 업데이트하세요.':
    retry?'새 파일이 아직 준비되지 않았습니다. 잠시 후 다시 시도하세요.':'준비되면 업데이트를 눌러 주세요.';
  showVersion('새 버전 있음');
  $('updateNotice').hidden=false;
  $('updateMessage').textContent=updateStatus.textContent='v'+availableVersion+' · '+reason;
}
async function checkVersion(manual=false){
  const button=$('updateBtn');
  if(button.disabled)return;
  button.disabled=true;
  updateStatus.textContent='최신 버전을 확인하는 중입니다.';
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8000);
  try{
    const response=await fetch('version.json?check='+Date.now(),{cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error();
    const {version}=await response.json();
    if(!Number.isSafeInteger(version)||version<1)throw Error();
    availableVersion=version;
    if(version>APP_VERSION)return offerUpdate(manual);
    $('updateNotice').hidden=true;
    showVersion('최신 버전');
    updateStatus.textContent='현재 최신 버전입니다.';
  }catch{
    showVersion('버전 확인 대기');
    updateStatus.textContent='버전을 확인하지 못했습니다. 인터넷 연결 후 다시 시도하세요.';
  }finally{
    clearTimeout(timer);
    button.disabled=false;
  }
}
showVersion('버전 확인 중');
$('updateBtn').onclick=$('applyUpdate').onclick=()=>checkVersion(true);
window.addEventListener('pageshow',()=>checkVersion());
window.addEventListener('online',()=>checkVersion());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkVersion();});
$('exportBtn').onclick=()=>{const data={format:'tower-ledger',version:5,exportedAt:new Date().toISOString(),lines:M.LINES,records,circuitLayouts,lineVoltages,lineConductors};const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='철탑대장-전체선로-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);$('backupStatus').textContent='전체 선로 백업을 요청했습니다. 파일 앱에서 저장 여부를 확인하세요.';};
$('importFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());const incoming=M.validate(data);if(data.version<3&&!await ask('이전 백업 불러오기','이전 버전 백업은 345KV 신남원-의령에 연결됩니다.','계속'))return;const ids=new Set(records.map(r=>r.id)),add=incoming.filter(r=>!ids.has(r.id));if(!await confirmSave(add.length+'개 기록을 각 선로에 추가 (기존 기록 유지)'))return;const layouts={...validatedLayouts(data.circuitLayouts),...circuitLayouts};await transaction(['records','meta'],'readwrite',tx=>{add.forEach(r=>tx.objectStore('records').add(r));tx.objectStore('meta').put({key:'circuitLayouts',value:layouts});mergeVoltages(tx,data.lineVoltages,true);mergeLineConductors(tx,data.lineConductors,true);});await reload();toast(add.length+'개 기록을 불러왔습니다.');}catch(err){toast('불러오기 실패: '+err.message);}finally{e.target.value='';}};
window.addEventListener('beforeunload',e=>{if(dirty&&$('editor').open){e.preventDefault();e.returnValue='';}});
(async()=>{try{const open=indexedDB.open('tower-ledger-v1',1);open.onupgradeneeded=()=>{open.result.createObjectStore('records',{keyPath:'id'});open.result.createObjectStore('meta',{keyPath:'key'});};db=await req(open);await reload();if(skyEditor)setupSkyTower();}catch(err){toast('저장소를 열 수 없습니다. Safari 일반 모드에서 다시 열어주세요.');document.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);}})();
function photoBox(src,index,label){const box=document.createElement('div');box.className='photoitem';const img=document.createElement('img');img.src=src;img.alt=label;img.loading='lazy';img.decoding='async';const b=document.createElement('button');b.type='button';b.textContent='삭제';b.onclick=()=>{photos.splice(index,1);photoPositions.splice(index,1);photoAppliedAt.splice(index,1);dirty=true;renderPhotos();};box.append(img);if(['철탑 번호찰','표시찰','철탑 전경'].includes(part)){const time=document.createElement('small');time.className='photoAppliedTime';time.textContent=photoTimeLabel({photoAppliedAt},index);box.append(time);}box.append(b);return box;}
function renderPositionPhotos(position,statusId,previewId,label){const items=photos.map((src,index)=>({src,index})).filter(item=>photoPositions[item.index]===position);$(statusId).textContent='현재 사진 '+items.length+'장';$(previewId).replaceChildren(...items.map(item=>photoBox(item.src,item.index,label+' 사진')));}
const insulatorPhotoFields=[...insulatorSlots.flat(),...commonInsulatorSlots].map(position=>{
  const label=photoPositionLabel(position,'애자련');
  const section=document.createElement('section');
  section.className='positionPhoto';
  section.dataset.insulatorPosition=position;
  section.innerHTML=`<h3>${label}</h3><div class="photobuttons">
    <label class="filebutton">사진 촬영<input id="${position}Camera" type="file" accept="image/*" capture="environment"></label>
    <label class="filebutton">사진 보관함<input id="${position}Gallery" type="file" accept="image/*" multiple></label>
    </div><p id="${position}PhotoStatus" class="caption"></p><div id="${position}PhotoPreview" class="photos"></div>`;
  for(const input of section.querySelectorAll('input')) input.onchange=event=>addPhotos(event,position);
  $('insulatorPhotoRows').append(section);
  return [position,position+'PhotoStatus',position+'PhotoPreview',label];
});
function renderPhotos(){const general=photos.map((src,index)=>({src,index})).filter(item=>(photoPositions[item.index]||'general')==='general');$('photoStatus').textContent='현재 사진 '+photos.length+'/8장';$('photoPreview').replaceChildren(...general.map(item=>photoBox(item.src,item.index,'첨부 사진')));for(const args of [['tagSign','tagSignStatus','tagSignPreview','태그 사진'],['dangerSign','dangerSignStatus','dangerSignPreview','위험표시찰'],['nationalSign','nationalSignStatus','nationalSignPreview','국가지점 번호찰'],...M.SPECIAL_LAMP_SLOTS.map(([key,label])=>[key,key+'Status',key+'Preview',label]),['upperSupply','lampUpperSupplyStatus','lampUpperSupplyPreview','상부등 전원'],['upperLoad','lampUpperLoadStatus','lampUpperLoadPreview','상부등 부하'],['lowerSupply','lampLowerSupplyStatus','lampLowerSupplyPreview','하부등 전원'],['lowerLoad','lampLowerLoadStatus','lampLowerLoadPreview','하부등 부하'],['foundationA','foundationAStatus','foundationAPreview','A각'],['foundationB','foundationBStatus','foundationBPreview','B각'],['foundationC','foundationCStatus','foundationCPreview','C각'],['foundationD','foundationDStatus','foundationDPreview','D각'],['foundationOverall','foundationOverallStatus','foundationOverallPreview','기초 전체'],['groundSingleSupply','groundSingleSupplyStatus','groundSingleSupplyPreview','OPGW 전원'],['groundSingleCenter','groundSingleCenterStatus','groundSingleCenterPreview','OPGW 중앙'],['groundSingleLoad','groundSingleLoadStatus','groundSingleLoadPreview','OPGW 부하'],['ground1Supply','ground1SupplyStatus','ground1SupplyPreview','#1 전원'],['ground1Center','ground1CenterStatus','ground1CenterPreview','#1 중앙'],['ground1Load','ground1LoadStatus','ground1LoadPreview','#1 부하'],['ground2Supply','ground2SupplyStatus','ground2SupplyPreview','#2 전원'],['ground2Center','ground2CenterStatus','ground2CenterPreview','#2 중앙'],['ground2Load','ground2LoadStatus','ground2LoadPreview','#2 부하'],['groundControlBox','groundControlBoxStatus','groundControlBoxPreview','OPGW 제어함']])renderPositionPhotos(...args);if(part==='애자련')renderInsulatorPositionPhotos();}
function renderInsulatorPositionPhotos(){
  const suspension=selected('insulatorType')==='현수';
  const groups=insulatorSlots.flatMap((_,level)=>insulatorPhotoGroups(level,suspension,photoPositions));
  for(const section of $('insulatorPhotoRows').children){
    const position=section.dataset.insulatorPosition;
    const group=groups.find(g=>g.position===position);
    section.hidden=!group;
    for(const input of section.querySelectorAll('input'))input.disabled=!group?.canAdd;
    section.querySelector('.photobuttons').hidden=!group?.canAdd;
    if(!group)continue;
    section.querySelector('h3').textContent=group.label;
    const items=photos.map((src,index)=>({src,index})).filter(item=>group.keys.includes(photoPositions[item.index]));
    $(position+'PhotoStatus').textContent='현재 사진 '+items.length+'장';
    $(position+'PhotoPreview').replaceChildren(...items.map(item=>photoBox(item.src,item.index,group.label+' 사진')));
  }
  $('insulatorPhotoHelp').textContent=(suspension?'상·중·하 세 위치':'여섯 위치')+'를 합쳐 최대 8장까지 저장합니다.';
}
function compress(file,name=part){const detailed=name==='철탑 번호찰';return new Promise((resolve,reject)=>{if(!file.type.startsWith('image/'))return reject(new Error('이미지 파일을 선택해주세요.'));const url=URL.createObjectURL(file),im=new Image();im.onload=()=>{try{const scale=Math.min(1,(detailed?1600:1280)/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*scale);c.height=Math.round(im.height*scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',detailed ? .72 : .65));}catch(e){reject(e);}finally{URL.revokeObjectURL(url);}};im.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('사진을 읽지 못했습니다. JPEG 사진으로 다시 선택해주세요.'));};im.src=url;});}
async function addPhotos(event,position='general'){if(processing)return;processing++;$('saveRecord').disabled=true;try{const files=[...event.target.files];const limit=part==='항공등'&&M.specialAviationLayout(lineId,tower)?15:8;if(files.length+photos.length>limit)throw new Error('한 기록에는 사진을 최대 '+limit+'장 넣을 수 있습니다.');for(const file of files){const photo=await compress(file);if(!photos.some((src,i)=>src===photo && photoPositions[i]===position)){photos.push(photo);photoPositions.push(position);photoAppliedAt.push(new Date().toISOString());dirty=true;}}renderPhotos();}catch(e){renderPhotos();toast(e.message);}finally{event.target.value='';processing--;$('saveRecord').disabled=false;}}

$('camera').onchange=event=>addPhotos(event);$('gallery').onchange=event=>addPhotos(event);for(const [id,position] of Object.entries({tagSignCamera:'tagSign',tagSignGallery:'tagSign',dangerSignCamera:'dangerSign',dangerSignGallery:'dangerSign',nationalSignCamera:'nationalSign',nationalSignGallery:'nationalSign',lampUpperSupplyPhoto:'upperSupply',lampUpperLoadPhoto:'upperLoad',lampLowerSupplyPhoto:'lowerSupply',lampLowerLoadPhoto:'lowerLoad',foundationAPhoto:'foundationA',foundationBPhoto:'foundationB',foundationCPhoto:'foundationC',foundationDPhoto:'foundationD',foundationOverallPhoto:'foundationOverall',groundSingleSupplyPhoto:'groundSingleSupply',groundSingleCenterPhoto:'groundSingleCenter',groundSingleLoadPhoto:'groundSingleLoad',ground1SupplyPhoto:'ground1Supply',ground1CenterPhoto:'ground1Center',ground1LoadPhoto:'ground1Load',ground2SupplyPhoto:'ground2Supply',ground2CenterPhoto:'ground2Center',ground2LoadPhoto:'ground2Load',groundControlBoxPhoto:'groundControlBox'}))$(id).onchange=event=>addPhotos(event,position);

// Preserve retired layouts when editing unrelated fields in an older record.
let insulatorDraftCleared=false;
function updateStringOptions(){
  const suspension=selected('insulatorType')==='현수';
  for(const id of ['directionalStringFields','insulatorDateFields'])$(id).hidden=$(id).disabled=suspension;
  $('suspensionFields').hidden=$('suspensionFields').disabled=!suspension;
  renderInsulatorPositionPhotos();
  const values=readInsulator();
  renderStrengthReference(values);
  const help=$('stringHelp');
  const old=M.stringLabel(values);
  help.hidden=!old;
  help.textContent=old?'기존 '+old+' (방향 미지정) · 양측에 자동 입력하지 않습니다.':'';
}
function readInsulator(){
  const insulatorType=selected('insulatorType');
  const old=insulatorDraftCleared?null:latest('애자련');
  if(insulatorType==='현수'){
    const count=$('suspensionStrings').value;
    const unmerged=!count&&old?.insulatorType==='현수'&&old.stringSides&&M.suspensionDefaults(old).count===undefined;
    return {insulatorType,stringCount:count==='V'?2:Number(count)||undefined,stringArrangement:count==='V'?'V':undefined,stringSides:unmerged?old.stringSides:undefined,conductorCount:old?.conductorCount};
  }
  const takeOld=old&&(!old.stringArrangement||insulatorType===old.insulatorType)&&!(old.stringCount===3&&insulatorType!=='내장');
  const stringSides=Object.fromEntries(insulatorDateFields.flatMap(([side,id])=>{
    const value=$('insulator'+id+'Strings').value;
    return value?[[side,Number(value)]]:[];
  }));
  return {insulatorType,stringCount:takeOld?old.stringCount:undefined,stringArrangement:takeOld?old.stringArrangement:undefined,
    stringSides:Object.keys(stringSides).length?stringSides:undefined,
    conductorCount:old?.conductorCount};
}

const insulatorDateFields=[['supply','Supply'],['load','Load']];
function fillInsulatorDates(part,record){
  const enabled=part==='애자련';
  const common=M.suspensionDefaults(enabled?record:undefined);
  $('suspensionStrings').value=common.count??'';
  $('suspensionYearMonth').value=common.date?.year?String(common.date.year)+(common.date.month?'.'+common.date.month:''):'';
  $('suspensionMaker').value=common.maker??'';
  const legacyDirections=enabled&&record?.insulatorType==='현수'&&!record.suspensionUnified&&!!(record.stringSides||record.insulatorDates||record.insulatorMakers);
  $('suspensionLegacy').hidden=!legacyDirections;
  $('suspensionLegacy').textContent=legacyDirections?'기존 전원·부하 기록은 저장 이력에 남습니다. 두 값이 같을 때만 공통칸에 미리 표시합니다.':'';
  for(const [side,id] of insulatorDateFields){
    const saved=enabled?record?.insulatorDates?.[side]:undefined;
    const date=$('insulator'+id+'YearMonth');
    const maker=$('insulator'+id+'Maker');
    date.disabled=maker.disabled=!enabled;
    maker.value=enabled?record?.insulatorMakers?.[side]??'':'';
    date.value=saved?.year?String(saved.year)+(saved.month?'.'+saved.month:''):'';
  }
  const legacy=$('insulatorLegacyYear');
  legacy.hidden=!enabled||!record?.insulatorYear;
  legacy.textContent=legacy.hidden?'':'기존 '+record.insulatorYear+'년 (방향 미지정) · 양쪽에 자동 입력하지 않습니다.';
}
function readInsulatorDates(){
  if(selected('insulatorType')==='현수'){
    const date=$('suspensionYearMonth').value.trim(),maker=$('suspensionMaker').value.trim();
    return {suspensionUnified:true,...(date?{suspensionDate:M.parseInsulatorYearMonth(date)??{}}:{}),...(maker?{suspensionMaker:maker}:{})};
  }
  const rows={},makers={};
  for(const [side,id] of insulatorDateFields){
    const date=$('insulator'+id+'YearMonth').value.trim();
    const maker=$('insulator'+id+'Maker').value.trim();
    if(maker)makers[side]=maker;
    if(date)rows[side]=M.parseInsulatorYearMonth(date)??{};
  }
  return {insulatorYear:latest('애자련')?.insulatorYear,insulatorDates:Object.keys(rows).length?rows:undefined,insulatorKinds:insulatorDraftCleared?undefined:latest('애자련')?.insulatorKinds,insulatorMakers:Object.keys(makers).length?makers:undefined};
}

function selected(name){return document.querySelector('[name="'+name+'"]:checked')?.value||'';}
function readGroundCounts(){
  const values=Object.fromEntries(M.GROUND_KEYS.map(key=>[key,optionalCount(key)]));
  for(const key of ['groundDamper1','groundDamper2']){
    if(values[key+'Supply']===undefined && values[key+'Load']===undefined)
      values[key]=latest('가공지선')?.[key];
  }
  return values;
}
function readGround(){const count=Number(selected('groundCount'));return {count,direction:'1호→2호 정방향',...(count===1?{position:'중앙',single:'OPGW'}:count===2?{left:$('groundLeft').value,right:$('groundRight').value}:{})};}
function applyGroundCircuitLabels(count){
  const oneSide=circuitLayouts[lineId];
  for(const [side,word] of [['left','좌측'],['right','우측']]){
    const circuit=M.groundCircuit(side,oneSide);
    $(side==='left'?'groundLeftText':'groundRightText').textContent=word+(circuit?' '+circuit:'')+' 가공지선';
  }
  $('groundLayoutHint').textContent=oneSide?'선로 전체 회선 배치 자동 적용 · '+layoutLabel():'선로 정보에서 ‘선로 전체 회선 배치’를 지정하면 좌우에 #1·#2가 표시됩니다.';
  for(const n of [1,2]){
    const left=M.groundCircuit('left',oneSide),side=oneSide?(left==='#'+n?'좌측':'우측'):'';
    $('groundPhotoTitle'+n).textContent='#'+n+(side?' · '+side:'');
    const where=count==='2'&&side?' ('+side+')':'';
    for(const [key,label] of [['Supply','전원측'],['Load','부하측']]){
      $('groundDamper'+n+key+'Text').textContent='#'+n+where+' '+label+' 댐퍼(개)';
    }
  }
}
function groundVisibility(){const count=selected('groundCount');applyGroundCircuitLabels(count);$('singleGround').hidden=count!=='1';$('doubleGround').hidden=count!=='2';$('groundSinglePhotoGroup').hidden=count!=='1';$('groundDoublePhotoGroup').hidden=count!=='2';if(count==='1')$('groundSingle').value='OPGW';$('groundControlBoxGroup').hidden=!(count==='1'||count==='2'&&[$('groundLeft').value,$('groundRight').value].includes('OPGW'));}
function fillGround(g){document.querySelectorAll('[name="groundCount"]').forEach(el=>el.checked=el.value===String(g?.count??2));$('groundSingle').value='OPGW';$('groundLeft').value=g?.left||'';$('groundRight').value=g?.right||'';groundVisibility();}
document.querySelector('[data-ground="single"]').onclick=()=>{fillGround({count:1,single:'OPGW'});dirty=true;preview();};

function readLamps(){return Object.fromEntries(M.LAMP_KEYS.map(key=>[key,$(key).value]));}
function readSpecialLamps(){return Object.fromEntries(M.SPECIAL_LAMP_KEYS.map(key=>[key,$(key).value]));}
function lampRecordFields(lampUnits){if(!M.specialAviationLayout(lineId,tower))return {lampUnits};const old=latest('항공등');return {...(old?.lampUnits?{lampUnits:old.lampUnits}:{}),...(old?.lightIntensity?{lightIntensity:old.lightIntensity}:{}),specialLampUnits:readSpecialLamps()};}
for(const key of M.SPECIAL_LAMP_KEYS)$(key+'Photo').onchange=event=>addPhotos(event,key);

// Judge only the current saved equipment record, not older revisions or photo metadata.
const pinRecordMetadata=new Set(['id','lineId','tower','part','status','createdAt','circuit','photos','photoPositions','photoAppliedAt','legacyPhotos','ignoreLegacyArc']);
function pinHasValue(value){
  if(typeof value==='string')return !!value.trim();
  if(typeof value==='number')return Number.isFinite(value);
  if(typeof value==='boolean')return true;
  return !!value&&typeof value==='object'&&Object.values(value).some(pinHasValue);
}
function pinHasInfo(record){
  return !!record&&record.status!=='초기화'&&Object.entries(record).some(([key,value])=>!pinRecordMetadata.has(key)&&pinHasValue(value));
}
function pinStatus(record,count=record?.photos?.length||0){
  if(!record||record.status==='초기화')return 'empty';
  return count?'photo':pinHasInfo(record)?'info-only':'empty';
}
function towerSceneState(){
  const strings=latest('애자련');
  const positions=strings?.status==='초기화'?[]:strings?.photoPositions||[];
  return {
    ...M.scene(scopedRecords(),lineId,tower,hasFourConductors()?4:lineConductors[lineId]?.count),towerNumber:tower,nextTower:nextTower(),circuitOneSide:circuitLayouts[lineId],lineVoltage:currentVoltage(),
    spanSpacerCount:hasFourConductors()?spacerRecord()?.spacerCount:undefined,
    insulatorInfoSaved:pinHasInfo(strings),
    insulatorPhotos:insulatorPhotoCounts(strings?.insulatorType==='현수',positions)
  };
}
function hasFourConductors(){
  return (M.LINES.find(l=>l.id===lineId)?.fixedConductorCount??lineConductors[lineId]?.count??latest('애자련')?.conductorCount)===4;
}
function spacerRecord(){
  const current=latest('스페이서');
  if(current)return current;
  const legacy=latest('철탑 기본정보');
  return legacy?.spacerCount===undefined?undefined:{...legacy,part:'스페이서',status:'등록'};
}
// Index the ledger in memory only. No IndexedDB schema or record changes.
let recordIndexSource,recordIndexLength=-1,recordIndex=new Map();
function scopedRecords(){
  if(recordIndexSource!==records||recordIndexLength!==records.length){
    recordIndex=new Map();
    for(const r of records){
      if(!isLedgerRecord(r))continue;
      const key=r.lineId+':'+r.tower;
      if(!recordIndex.has(key))recordIndex.set(key,[]);
      recordIndex.get(key).push(r);
    }
    recordIndexSource=records;recordIndexLength=records.length;
  }
  return (recordIndex.get(lineId+':'+tower)||[]).filter(r=>M.sharedPart(r.part)||r.circuit===undefined||r.circuit===circuit);
}
function updateTypeField(){
  const custom = !$('towerTypeChoice').value;
  $('towerType').hidden = !custom;
  $('towerType').disabled = !custom || $('towerTypeChoice').disabled;
}
function fillTowerType(value=''){
  const preset = M.poleType(value)===value ? value : '';
  $('towerTypeChoice').value = preset;
  $('towerType').value = preset ? '' : value;
  updateTypeField();
}
$('towerTypeChoice').oninput = updateTypeField;

function readTower(){return {spacerCount:latest('철탑 기본정보')?.spacerCount,towerPaintColor:$('towerPaintColor').value||undefined,towerType:$('towerTypeChoice').value||$('towerType').value.trim(),towerHeight:Number($('towerHeight').value)||undefined,towerCircuitCount:Number($('towerCircuitCount').value)||undefined,pairedLines:readPairedLines()};}
const detailedScene=TowerScene.mount($('largeScene'),{interactive:true,onString:openStringPhotos});
$('enlargeScene').onclick=()=>{const state=towerSceneState();$('detailTitle').textContent=line().name+' · '+tower+'호 철탑';detailedScene.update(state);detailedScene.setView?.(mainScene.getView());$('detailSummary').textContent=summary(state);$('detailScene').showModal();};
$('closeDetail').onclick=()=>$('detailScene').close();
$('openPhotoFinder').onclick=openPhotoFinder;$('closePhotoFinder').onclick=()=>$('photoFinder').close();$('photoSearch').oninput=renderPhotoFinder;$('closePhotoViewer').onclick=()=>$('photoViewer').close();

function validatedLayouts(value){
  return Object.fromEntries(M.LINES.filter(line=>['left','right'].includes(value?.[line.id])).map(line=>[line.id,value[line.id]]));
}
function layoutLabel(){
  const side=circuitLayouts[lineId];
  if(!side)return '회선 좌우 배치 미지정';
  return side==='left'?'좌측 #1 · 우측 #2':'좌측 #2 · 우측 #1';
}
function oppositeCircuit(side){return side==='left'?'#2':side==='right'?'#1':'—';}
$('leftCircuit').onchange=()=>{const side=$('leftCircuit').value;$('rightCircuit').textContent=oppositeCircuit(side);if(side)saveLayout(side);else render();};
async function saveLayout(side){
  if(circuitLayouts[lineId]===side)return;
  if(!db)return toast('저장소를 여는 중입니다.');
  const selectedLine=lineId;
  $('leftCircuit').disabled=true;
  try{
    const updated={...circuitLayouts,[selectedLine]:side};
    await transaction('meta','readwrite',tx=>tx.objectStore('meta').put({key:'circuitLayouts',value:updated}));
    circuitLayouts=updated;
    render();
    toast('해당 선로의 모든 철탑에 회선 배치를 적용했습니다.');
  }catch{
    render();
    toast('회선 배치를 저장하지 못했습니다.');
  }finally{
    $('leftCircuit').disabled=false;
  }
}

function setEquipmentMode(list){
  $('modelMode').setAttribute('aria-pressed',String(!list));
  $('listMode').setAttribute('aria-pressed',String(list));
  $('modelPanel').hidden=list;
  $('listPanel').hidden=!list;
  $('towerOverviewPhotos').hidden=!list;
  $('numberPlatePhotos').hidden=!list&&!latest('철탑 번호찰')?.photos.length;
  if(list){
    renderEquipmentList();
    renderTowerOverview();
  }
}
$('modelMode').onclick=()=>setEquipmentMode(false);
$('listMode').onclick=()=>setEquipmentMode(true);

function renderParts(){
  setEquipmentMode($('modelPanel').hidden);
  $('towerBasics').replaceChildren(equipmentCard('철탑 기본정보',latest('철탑 기본정보')));
  $('modelBasics').replaceChildren(equipmentButton('지형',latest('지형'),true));
}
function renderEquipmentList(){
  const list=$('partList');
  list.replaceChildren();
  const groups=[
    ['설비',['기초','표시찰','가공지선','애자련','피뢰기',hasFourConductors()?'스페이서':'S.B 댐퍼','항공구','항공등','추락방지장치']],
    ['주변 환경',['지형','부지']]
  ];
  for(const [title,parts] of groups){
    const section=document.createElement('section');
    section.className='equipmentSection';
    const heading=document.createElement('h3');
    heading.textContent=title;
    const grid=document.createElement('div');
    grid.className='equipmentGrid';
    for(const name of parts)grid.append(equipmentCard(name,name==='스페이서'?spacerRecord():latest(name)));
    section.append(heading,grid);
    list.append(section);
  }
}
function equipmentCard(name,record){
  const card=document.createElement('div');card.className='equipmentCard';card.dataset.part=name;
  const editor=equipmentButton(name,record);
  const toggle=document.createElement('button');toggle.type='button';toggle.className='equipmentPhotosToggle';
  const count=record?.photos.length||0;
  const text=document.createElement('span');text.textContent='사진 '+count+'장';
  const arrow=document.createElement('span');arrow.className='equipmentPhotoArrow';arrow.textContent='⌄';arrow.setAttribute('aria-hidden','true');
  toggle.append(text,arrow);toggle.setAttribute('aria-label',equipmentName(name)+' 사진 '+count+'장 미리보기');
  const panel=document.createElement('div');panel.className='equipmentPhotoPanel';
  panel.id='equipment-photos-'+M.PARTS.indexOf(name);toggle.setAttribute('aria-controls',panel.id);
  const key=lineId+':'+tower+':'+name;
  let loaded=false;
  function setExpanded(expanded){
    toggle.setAttribute('aria-expanded',String(expanded));panel.hidden=!expanded;card.classList.toggle('isExpanded',expanded);
    if(expanded){
      expandedEquipmentPhotos.add(key);
      if(!loaded){
        loaded=true;
        if(!count){const empty=document.createElement('p');empty.className='caption';empty.textContent='저장된 사진이 없습니다. 항목 이름을 눌러 사진을 첨부하세요.';panel.append(empty);}
        else{
          const grid=document.createElement('div');grid.className='equipmentPhotoGrid';
          record.photos.forEach((src,index)=>{
            const label=record.photoPositions?.[index]&&record.photoPositions[index]!=='general'?photoPositionLabel(record.photoPositions[index],record.part):'사진 '+(index+1);
            const thumb=document.createElement('button');thumb.type='button';thumb.className='equipmentPhotoThumb';
            const img=document.createElement('img');img.src=src;img.alt=equipmentName(name)+' · '+label;img.loading='lazy';
            const caption=document.createElement('span');caption.textContent=label;
            const time=document.createElement('small');time.textContent=photoTimeLabel(record,index);
            thumb.append(img,caption,time);thumb.onclick=()=>showPhoto(src,equipmentName(name)+' · '+label,line().name+' / '+tower+'호 / '+photoTimeLabel(record,index));
            grid.append(thumb);
          });
          panel.append(grid);
        }
      }
    }else expandedEquipmentPhotos.delete(key);
  }
  toggle.onclick=()=>setExpanded(toggle.getAttribute('aria-expanded')!=='true');
  setExpanded(expandedEquipmentPhotos.has(key));card.append(editor,toggle,panel);return card;
}
function equipmentButton(name,record,compact=false){
  const button=document.createElement('button');
  button.type='button';
  button.className='partrow';
  const heading=document.createElement('span');
  heading.textContent=equipmentName(name);
  if(record&&!compact){
    const date=document.createElement('small');
    date.textContent=stamp(record.createdAt);
    heading.append(date);
  }
  const value=document.createElement('span');
  value.className='value';
  const base=M.label(name==='애자련'&&record?{...record,conductorCount:undefined}:name==='철탑 기본정보'&&record?{...record,spacerCount:undefined}:record,circuitLayouts[record?.lineId]);
  const saved=name==='철탑 기본정보'?M.conductorLabel(M.LINES.find(l=>l.id===lineId)?.fixedConductorCount??lineConductors[lineId]?.count):'';
  value.textContent=(saved?(record&&base!=='미등록'?base+' · ':'')+saved+' (선로 공통)':base)+' ›';
  button.append(heading,value);
  button.onclick=()=>openEditor(name);
  return button;
}

function renderTowerOverview(){
  $('towerOverviewCard').replaceChildren(equipmentCard('철탑 전경',latest('철탑 전경')));
}
async function attachTowerOverview(event){
  if(!event.target.files.length)return;
  openEditor('철탑 전경');
  await addPhotos(event);
}
$('overviewCamera').onchange=attachTowerOverview;
$('overviewGallery').onchange=attachTowerOverview;

function protectionOverview(draft){
  const r=draft??latest('피뢰기'),i=latest('애자련');
  return [1,2].flatMap(n=>{
    const split=M.protectionSideLabel(r,n),value=M.protectionType(r,i,n);
    return split?[split]:value?['#'+n+' '+M.protectionNames[value]]:[];
  }).join(' / ')||'미확인';
}
function readArrester(){
  const old=latest('피뢰기');
  const presence={},types={...old?.protectionTypes},positions={...old?.protectionSides};
  const selectedSides=new Set(old?.arresterSides||[]);
  for(const n of [1,2]){
    const sideList=M.ARRESTER_SIDES.filter(s=>s.circuit==='#'+n);
    const changed=sideList.filter(({id})=>$(id).value&&$(id).value!==M.protectionSide(old,id));
    const oldYes=M.arresterPresence(old,n);
    if(oldYes)presence[n]=oldYes;
    if(!changed.length)continue;
    delete types[n];
    for(const {id} of changed){
      const choice=$(id).value;
      positions[id]=choice;
      if(choice==='arrester')selectedSides.add(id);else selectedSides.delete(id);
    }
    const oldUnlocated=oldYes==='yes'&&!sideList.some(({id})=>old?.arresterSides?.includes(id));
    const resolved=sideList.every(({id})=>positions[id]&&positions[id]!=='unknown');
    if(sideList.some(({id})=>selectedSides.has(id))||(oldUnlocated&&!resolved))presence[n]='yes';
    else if(resolved||oldYes==='no')presence[n]='no';
    else delete presence[n];
  }
  const arresterCircuits=[1,2].filter(n=>presence[n]==='yes').map(n=>'#'+n);
  const arresterSides=M.ARRESTER_SIDES.filter(({id})=>selectedSides.has(id)).map(({id})=>id);
  const arresterCounts=Object.fromEntries(M.ARRESTER_SIDES.flatMap(({id})=>{
    const count=old?.arresterCounts?.[id];
    return count!==undefined&&arresterSides.includes(id)===(count>0)?[[id,count]]:[];
  }));
  return {protectionTypes:types,...(Object.keys(positions).length?{protectionSides:positions}:{}),...(old?.status==='초기화'||old?.ignoreLegacyArc?{ignoreLegacyArc:true}:{}),arresterPresence:presence,arresterCircuits,arresterSides,arresterCounts};
}
function arresterChanged(){
  if(part!=='애자련'&&part!=='피뢰기')return false;
  const old=latest('피뢰기');
  return M.ARRESTER_SIDES.some(({id})=>$(id).value&&$(id).value!==M.protectionSide(old,id));
}
function renderArresterEditor(name){
  const visible=name==='애자련'||name==='피뢰기';
  $('arresterSection').hidden=!visible;
  const record=latest('피뢰기'),insulator=latest('애자련');
  for(const {id} of M.ARRESTER_SIDES){
    const saved=M.protectionSide(record,id);
    $(id).value=visible&&saved!=='unknown'?saved:'';
    $(id).disabled=!visible;
  }
  for(const n of [1,2]){
    const prior=M.protectionType(record,insulator,n);
    const sideList=M.ARRESTER_SIDES.filter(s=>s.circuit==='#'+n);
    const hasUnfilled=sideList.some(({id})=>!M.protectionSide(record,id)||M.protectionSide(record,id)==='unknown');
    const unresolved=prior==='conflict'||prior==='arc'||(prior==='arrester'&&!sideList.some(({id})=>M.protectionSide(record,id)==='arrester'));
    const note=$('protectionConflict'+n);
    note.hidden=!visible||!hasUnfilled||!unresolved;
    note.textContent='기존 회선 기록: '+(M.protectionNames[prior]||'미확인')+'. 방향이 없는 값은 양쪽에 자동으로 넣지 않습니다.';
  }
  $('arresterSummary').textContent='저장된 종류 · '+protectionOverview();
}
function arresterRecordForSave(info){
  if(info.part!=='애자련')return;
  const previous=latest('피뢰기');
  if(!arresterChanged())return;
  return {...previous,id:crypto.randomUUID(),lineId,tower,part:'피뢰기',status:'등록',
    ...readArrester(),arresterCircuit:undefined,
    note:previous?.note||'',photos:previous?.photos||[],land:previous?.land||[],createdAt:info.createdAt};
}

$('manageNumberPlate').onclick=()=>openEditor('철탑 번호찰');
async function attachNumberPlate(event){
  if(!event.target.files.length)return;
  openEditor('철탑 번호찰');
  await addPhotos(event);
}
$('plateCamera').onchange=attachNumberPlate;
$('plateGallery').onchange=attachNumberPlate;

function photoTimeLabel(record,index){
  const date=new Date(record.photoAppliedAt?.[index]||record.createdAt);
  return '적용시간: '+date.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})+' (한국시간)';
}

function setPlateOcrStatus(message){
  plateOcrMessages.set(lineId+':'+tower,message);
  $('plateOcrStatus').textContent=message;
}

async function readPlatePhoto(src,{autoSave=false,precision=false}={}){
  if(plateOcrBusy){if(autoSave)pendingPlateAutoRead={src,lineId,tower};return;}
  const targetLine=lineId,targetTower=tower;
  const initialInfoId=latest('철탑 기본정보')?.id;
  const sameTower=()=>lineId===targetLine&&tower===targetTower&&current==='towerView';
  plateOcrTexts.delete(targetLine+':'+targetTower);
  plateOcrBusy=true;renderNumberPlatePhotos();
  setPlateOcrStatus('사진 인식을 준비합니다. 처음에는 조금 걸릴 수 있습니다.');
  let stage='read';
  try{
    if(typeof PlateOCR==='undefined'){const error=new Error('인식 도구 없음');error.code='OCR_ENGINE';throw error;}
    const result=await PlateOCR.recognize(src,message=>{if(sameTower())setPlateOcrStatus(message);},{precision});
    if(!sameTower())return;
    plateOcrTexts.set(lineId+':'+tower,result.text||'');
    if(!latest('철탑 번호찰')?.photos.includes(src)){setPlateOcrStatus('번호찰 사진이 변경되었습니다. 새 사진에서 다시 읽어주세요.');return;}
    if($('editor').open){setPlateOcrStatus('열려 있는 편집을 마친 뒤 사진 읽기를 다시 눌러주세요.');return;}
    if(result.towerNumber&&result.towerNumber!==targetTower){setPlateOcrStatus('사진에서 '+result.towerNumber+'호가 읽혔습니다. 현재 '+targetTower+'호의 번호찰이 맞는지 확인해주세요.');return;}
    if(!result.towerType&&!result.towerHeight){setPlateOcrStatus('형태·높이를 정확히 읽지 못했습니다. 글자가 선명한 사진으로 다시 시도하거나 기본정보에 직접 입력해주세요.');return;}
    const savedPole = M.poleType(latest('철탑 기본정보')?.towerType);
    const keepPole = savedPole && result.towerType && result.towerType!==savedPole;
    if(autoSave){
      if(keepPole && !result.towerHeight){
        setPlateOcrStatus('선택한 '+savedPole+' 형태를 유지했습니다. 번호찰 인식 결과는 정밀하게 읽고 확인에서 볼 수 있습니다.');
        return;
      }
      if(result.ambiguous){setPlateOcrStatus('인식 방식마다 형태·높이가 다르게 읽혀 자동 저장하지 않았습니다. 정밀하게 읽고 확인을 눌러 사진과 비교해주세요.');return;}
      if(latest('철탑 기본정보')?.id!==initialInfoId){setPlateOcrStatus('인식 중 기본정보가 변경되어 자동 반영을 멈췄습니다. 아래 읽기 버튼으로 확인해주세요.');return;}
      if(!((result.effectiveConfidence??Math.max(result.confidence||0,result.compactConfidence||0))>=65)){setPlateOcrStatus('사진에서 읽은 형태·높이를 자동 확정하지 못했습니다. 인식된 글자를 확인하거나 정밀하게 읽고 확인을 눌러주세요.');return;}
      const previous=latest('철탑 기본정보');
      const record={...(previous||{status:'등록',note:'',land:[],photos:[]}),id:crypto.randomUUID(),lineId:targetLine,tower:targetTower,part:'철탑 기본정보',status:'등록',createdAt:new Date().toISOString(),...(result.towerType&&!keepPole?{towerType:result.towerType}:{}),...(result.towerHeight?{towerHeight:result.towerHeight}:{})};
      stage='save';
      M.validate({format:'tower-ledger',version:5,records:[record]});
      await transaction('records','readwrite',tx=>tx.objectStore('records').add(record));
      records.push(record);
      if(sameTower()){
        render();
        setPlateOcrStatus('자동 저장 완료 · '+[keepPole?savedPole+' 유지':result.towerType?'형태 '+result.towerType:'',result.towerHeight?'높이 '+result.towerHeight+' m':''].filter(Boolean).join(' · ')+(!result.towerType||!result.towerHeight?' · 읽지 못한 항목은 기존 값을 유지했습니다.':''));
        toast('사진에서 읽은 철탑 기본정보를 자동 저장했습니다.');
      }
      return;
    }
    if($('photoViewer').open)$('photoViewer').close();
    openEditor('철탑 기본정보');
    if(result.towerType&&!keepPole)fillTowerType(result.towerType);
    if(result.towerHeight)$('towerHeight').value=result.towerHeight;
    $('towerOcrReview').hidden=false;
    $('towerOcrReview').textContent=(keepPole?'선택한 '+savedPole+' 형태를 유지했습니다. ':result.ambiguous?'서로 다른 값이 읽혔습니다. 후보 중 한 값이 입력되어 있으니 사진과 꼭 비교해주세요. ':'')+'사진 인식 결과: 형태 '+(result.towerType||'미인식')+' · 높이 '+(result.towerHeight?result.towerHeight+' m':'미인식')+'. 사진과 비교한 뒤 저장해주세요. 읽지 못한 항목은 기존 값을 유지했습니다.';
    dirty=true;preview();
    setPlateOcrStatus('사진에서 읽은 값을 기본정보에 입력했습니다. 확인 후 저장해주세요.');
    toast('사진에서 읽은 형태·높이를 확인한 뒤 관리대장 저장을 눌러주세요.');
  }catch(error){
    if(sameTower())setPlateOcrStatus(stage==='save'?'글자는 읽었지만 기본정보를 저장하지 못했습니다. 기기 저장 공간을 확인해주세요.':error.code==='OCR_ENGINE'?'사진 인식 도구를 실행하지 못했습니다. 사진 선명도와는 관계없는 실행 오류입니다. 인터넷 연결을 확인하고 다시 시도해주세요.':'사진에서 글자를 추출하는 중 오류가 발생했습니다. 다시 시도하거나 기본정보에 직접 입력해주세요.');
  }finally{
    plateOcrBusy=false;if(current==='towerView')renderNumberPlatePhotos();
    const pending=pendingPlateAutoRead;pendingPlateAutoRead=undefined;
    if(pending&&pending.lineId===lineId&&pending.tower===tower&&current==='towerView')void readPlatePhoto(pending.src,{autoSave:true});
  }
}

function autoReadExistingPlate(){
  const plate=latest('철탑 번호찰'),info=latest('철탑 기본정보');
  if(!plate?.photos.length||info?.status==='초기화'||info?.towerType&&info?.towerHeight)return;
  const key=lineId+':'+tower+':'+plate.id;
  if(autoReadAttempts.has(key))return;
  autoReadAttempts.add(key);
  void readPlatePhoto(plate.photos.at(-1),{autoSave:true});
}

function renderNumberPlatePhotos(){
  const plate=latest('철탑 번호찰');
  const info=latest('철탑 기본정보'),key=lineId+':'+tower;
  const hasPhotos=!!plate?.photos.length;
  $('plateOcrStatus').textContent=hasPhotos?(plateOcrMessages.get(key)||(info?.towerType&&info?.towerHeight?'형태·높이가 이미 등록되어 자동 읽기를 건너뛰었습니다. 사진 값으로 갱신하려면 아래 사진에서 자동 반영을 눌러주세요.':'저장된 사진이 있습니다. 아래 사진에서 자동 반영을 눌러 실행하거나 다시 시도할 수 있습니다.')):'번호찰 사진을 저장하면 형태·높이 자동 인식이 시작됩니다.';
  $('plateOcrDetails').hidden=!hasPhotos||!plateOcrTexts.get(key);
  $('plateOcrText').textContent=plateOcrTexts.get(key)||'';
  const fragment=document.createDocumentFragment();
  for(const [index,src] of (plate?.photos||[]).entries()){
    const title=tower+'호 철탑 번호찰'+(plate.photos.length>1?' · '+(index+1):'');
    const button=document.createElement('button');
    button.type='button';button.className='numberPlatePhoto';
    button.setAttribute('aria-label',title+' 크게 보기');
    const img=document.createElement('img');img.src=src;img.alt=title;img.loading='lazy';
    const time=document.createElement('span');time.className='photoAppliedTime';time.textContent=photoTimeLabel(plate,index);button.append(img,time);const read=document.createElement('button');read.type='button';read.className='readPlatePhoto';read.textContent='사진에서 자동 반영';read.disabled=plateOcrBusy;read.onclick=()=>readPlatePhoto(src,{autoSave:true});const item=document.createElement('div');item.append(button,read);
    button.onclick=()=>showPhoto(src,title,line().name+' / '+photoTimeLabel(plate,index));
    const review=document.createElement('button');review.type='button';review.className='reviewPlatePhoto';review.textContent='정밀하게 읽고 확인';review.disabled=plateOcrBusy;review.onclick=()=>readPlatePhoto(src,{precision:true});item.append(review);
    fragment.append(item);
  }
  $('numberPlatePhotoList').replaceChildren(fragment);
  $('numberPlateStatus').textContent=plate?.photos.length?'저장된 사진 '+plate.photos.length+'장':'번호찰 사진을 첨부해주세요.';
}

function openTower(number,{keepEquipmentMode=false}={}){
  if(skyEditor&&current==='listView'){
    if(number===tower){history.back();return;}
    parent.postMessage({type:'sky:tower',lineId,tower:number},location.origin);
    return;
  }
  if(!Number.isInteger(number)||number<(line().start??1)||number>(line().end??line().count))return;
  tower=number;
  if(!keepEquipmentMode)$('modelPanel').hidden=false;
  mainScene.reset();
  show('towerView');
  autoReadExistingPlate();
}
$('towerJump').onsubmit=event=>{
  event.preventDefault();
  const value=$('search').value.trim();
  const number=Number(value);
  if(!/^\d+$/.test(value)||number<(line().start??1)||number>(line().end??line().count)){
    toast((line().start??1)+'~'+(line().end??line().count)+' 사이의 철탑 번호를 입력해주세요.');
    return;
  }
  $('search').blur();
  openTower(number);
};

function nextTower(){
  return tower<(line().end??line().count)?(tower+1)+'호':'인출측';
}
function fillBallFields(name,record){
  $('ballSpan').textContent=tower+'호 → '+nextTower();
  const split=name==='항공구';
  $('ballCircuitFields').hidden=!split;
  for(const number of [1,2]){
    const entry=record?.ballCircuits?.[number-1];
    const count=$('ballCount'+number);
    const color=$('ballColor'+number);
    const presence=$('ballPresence'+number);
    count.disabled=color.disabled=presence.disabled=!split;
    presence.value=entry?.presence??'';
    count.value=entry?.count??'';
    color.value=entry?.color??'';
  }
}
function readBallInput(){
  const ballCircuits=[1,2].map(number=>({
    count:optionalCount('ballCount'+number),
    color:$('ballColor'+number).value,
    presence:$('ballPresence'+number).value
  }));
  const previous=latest('항공구');
  if(ballCircuits.every(row=>row.count===undefined&&!row.color&&!row.presence)&&previous&&!previous.ballCircuits){
    return {ballCount:previous.ballCount,ballCircuits:undefined};
  }
  const ballCount=ballCircuits.every(row=>row.count!==undefined)?ballCircuits[0].count+ballCircuits[1].count:undefined;
  return {ballCount,ballCircuits};
}
function updateBallTotal(){
  if($('ballCircuitFields').hidden)return;
  const {ballCount}=readBallInput();
  $('ballCircuitTotal').textContent=ballCount===undefined?'확인한 항목만 입력하세요. 모두 비워도 저장됩니다.':'합계 '+ballCount+'개 (최대 100개)';
}

function equipmentName(part){return part==='스페이서'?'스페이서 개수':part==='추락방지장치'?'수직추락방지장치':part==='항공등'?'항공장애등':part==='항공구'?'항공장애표시구':part==='애자련'?'애자장치(애자련)':part==='피뢰기'?'피뢰기·아킹혼·아킹링':part;}


function readPairedLines(){
  if($('towerCircuitCount').value!=='4')return undefined;
  return {upper:$('upperPairedLine').value.trim(),lower:$('lowerPairedLine').value.trim()};
}
function updatePairedLineFields(){
  const enabled=part==='철탑 기본정보'&&$('towerCircuitCount').value==='4';
  $('pairedLineFields').hidden=!enabled;
  $('pairedLineFields').disabled=!enabled;
}
function fillPairedLineFields(name,record){
  $('upperPairedLine').value=record?.pairedLines?.upper||'';
  $('lowerPairedLine').value=record?.pairedLines?.lower||'';
  if(name==='철탑 기본정보'){
    $('pairedLineNames').replaceChildren(...M.sortedLines().map(item=>new Option(item.name,item.name)));
    for(const id of ['upperPairedLine','lowerPairedLine'])$(id).placeholder='예: '+line().name;
  }
  updatePairedLineFields();
}

// Keep the controls aligned with the tower even when the span diagram is present.
const pinParts = [
  '가공지선','항공구','애자련','항공등','S.B 댐퍼','피뢰기',
  '철탑 번호찰','표시찰','추락방지장치','철탑 전경','기초','부지'
];
function renderPhotoPins(){
  const scene = $('mainScene');
  let layer = scene.querySelector('.pinLayer');
  if(!layer){
    layer = document.createElement('div');
    layer.className = 'pinLayer';
    scene.querySelector('.pinFrame').append(layer);
  }
  layer.hidden = $('togglePins').getAttribute('aria-pressed') === 'false';
  layer.replaceChildren();
  for(const name of pinParts.map(p=>p==='S.B 댐퍼'&&hasFourConductors()?'스페이서':p)){
    const record=name==='스페이서'?spacerRecord():latest(name);
    const count=record?.status==='초기화'?0:record?.photos?.length||0;
    const status=pinStatus(record,count);
    const button = document.createElement('button');
    button.className = 'pinButton '+status;
    button.textContent = ({'항공등':'항공장애등','항공구':'항공장애표시구'})[name] || name;
    button.title=status==='photo'?'사진 '+count+'장':status==='info-only'?'정보만 등록':'미등록';
    button.setAttribute('aria-label',equipmentName(name)+' 편집 · '+button.title);
    button.onclick = () => openEditor(name);
    layer.append(button);
  }
}
$('togglePins').onclick = function(){
  const visible = this.getAttribute('aria-pressed') !== 'true';
  this.setAttribute('aria-pressed',String(visible));
  this.textContent = visible ? '설비 버튼 숨기기' : '설비 버튼 보기';
  renderPhotoPins();
};

$('pinClose').onclick = () => $('pinSheet').close();
$('pinSheet').oncancel = event => { if(saving) event.preventDefault(); };
// The level markers keep the two-position quick camera. Named pins open the full form.
function openStringPhotos(level){
  const name='애자련';
  const record = latest(name);
  const images = record?.photos || [];
  const positions = images.map((_,i) => record.photoPositions?.[i] || 'general');
  const slots = insulatorPhotoGroups(level,record?.insulatorType==='현수',positions);
  const rows = $('pinRows');
  rows.replaceChildren();
  $('pinTower').textContent = line().name+' · '+tower+'호';
  const levelName=' '+insulatorLevels[level];
  $('pinTitle').textContent = equipmentName(name)+levelName+' · '+images.length+'/8장';
  $('pinHelp').textContent = '사진을 누르면 확대됩니다. ＋로 선택한 사진은 바로 저장됩니다.';
  if(images.length >= 8) $('pinHelp').textContent = '사진 8장이 모두 찼습니다. 애자련 편집 화면에서 사진을 정리하세요.';
  for(const {position,keys,label,canAdd} of slots){
    const row = document.createElement('div');
    row.className = 'pinRow';
    const title = document.createElement('strong');
    title.textContent = label;
    title.className=pinStatus(record,Number(keys.some(key=>positions.includes(key))));
    row.append(title);
    if(images.length < 8 && canAdd){
      const add = document.createElement('button');
      add.textContent = '＋ 사진';
      add.setAttribute('aria-label',label+' 사진 추가');
      add.onclick = () => {
        const input = $('pinFile');
        input.value = '';
        input.onchange = () => savePinPhoto(position,input.files[0],level);
        input.click();
      };
      row.append(add);
    }
    const thumbs = document.createElement('div');
    thumbs.className = 'pinThumbs';
    images.forEach((src,i) => {
      if(!keys.includes(positions[i])) return;
      const thumb = document.createElement('button');
      const img = new Image();
      img.src = src;
      img.alt = label+' 사진 '+(i+1);
      thumb.append(img);
      thumb.onclick = () => showPhoto(src,label,$('pinTower').textContent+' · '+photoTimeLabel(record,i));
      thumbs.append(thumb);
    });
    if(thumbs.childElementCount) row.append(thumbs);
    rows.append(row);
  }
  if(!$('pinSheet').open) $('pinSheet').showModal();
}

async function savePinPhoto(position,file,level){
  const name='애자련';
  if(!file || saving) return;
  saving = true;
  $('pinClose').disabled = true;
  $('pinRows').inert = true;
  $('pinHelp').textContent = '사진을 저장하고 있습니다…';
  try{
    const src = await compress(file,name);
    const last = latest(name);
    const images = last?.photos || [];
    if(images.length >= 8) throw Error('한 기록에 최대 8장까지 저장할 수 있습니다.');
    const positions = images.map((_,i) => last.photoPositions?.[i] || 'general');
    if(images.some((photo,i) => photo === src && positions[i] === position)) throw Error('이미 이 위치에 저장한 사진입니다.');
    const now = new Date().toISOString();
    const record = {
      note:'',land:[],...last,id:crypto.randomUUID(),lineId,tower,part:name,status:'등록',createdAt:now,
      photos:[...images,src],photoPositions:[...positions,position],
      photoAppliedAt:[...images.map((_,i) => last.photoAppliedAt?.[i] || last.createdAt),now]
    };
    M.validate({format:'tower-ledger',version:5,records:[record]});
    await transaction('records','readwrite',tx => tx.objectStore('records').add(record));
    records.push(record);
    render();
    openStringPhotos(level);
  }catch(error){
    $('pinHelp').textContent = error.message || '사진을 저장하지 못했습니다. 저장 공간을 확인해주세요.';
  }finally{
    saving = false;
    $('pinClose').disabled = false;
    $('pinRows').inert = false;
  }
}

function validLineConductors(values){
  return Object.fromEntries(M.LINES.flatMap(({id})=>{
    const row=values?.[id];
    return row&&(row.count===null||[1,2,4].includes(row.count))&&typeof row.at==='string'&&Number.isFinite(Date.parse(row.at))
      ? [[id,{count:row.count,at:row.at}]]:[];
  }));
}
function mergeLineConductors(tx,values,keepExisting){
  const incoming=validLineConductors(values);
  if(!Object.keys(incoming).length)return;
  const store=tx.objectStore('meta');
  const read=store.get('lineConductors');
  read.onsuccess=()=>{
    const previous=validLineConductors(read.result?.value);
    store.put({key:'lineConductors',value:keepExisting?{...incoming,...previous}:{...previous,...incoming}});
  };
}
function lineConductorChanged(){
  return part==='철탑 기본정보'&&!M.LINES.find(l=>l.id===lineId)?.fixedConductorCount&&$('lineConductorCount').value!==String(lineConductors[lineId]?.count??'');
}
function lineConductorDraft(){
  if(!lineConductorChanged())return;
  const count=Number($('lineConductorCount').value)||null;
  if(count===null||[1,2,4].includes(count))return {lineId,count};
}
async function saveEditorTransaction(rows,lineEdit){
  const updates=lineEdit?{[lineEdit.lineId]:{count:lineEdit.count,at:new Date().toISOString()}}:null;
  const stores=[...(rows.length?['records']:[]),...(updates?['meta']:[])];
  await transaction(stores,'readwrite',tx=>{
    if(rows.length){const store=tx.objectStore('records');for(const row of rows)store.add(row);}
    if(updates)mergeLineConductors(tx,updates,false);
  });
  if(updates)lineConductors={...lineConductors,...updates};
}
function updateLineConductorStatus(){
  const fixed=M.LINES.find(l=>l.id===lineId)?.fixedConductorCount;
  const label=M.conductorLabel(fixed??lineConductors[lineId]?.count);
  $('lineConductorFields').disabled=part!=='철탑 기본정보'||resetPending||!!fixed;
  $('lineConductorStatus').textContent=(label?(fixed?'선로 지정: ':'저장됨: ')+label+'.':'선로 공통값 미지정. 기존 애자련 도체 기록은 그대로 유지됩니다.')+
    (lineConductorChanged()?' 관리대장 저장을 누르면 이 선로 전체에 적용됩니다.':'');
}
function fillLineConductor(name){
  $('lineConductorFields').disabled=name!=='철탑 기본정보';
  $('lineConductorCount').value=name==='철탑 기본정보'?String(M.LINES.find(l=>l.id===lineId)?.fixedConductorCount??lineConductors[lineId]?.count??''):'';
  updateLineConductorStatus();
}

function validVoltages(values){
  return Object.fromEntries(M.LINES.flatMap(({id})=>
    [154,345].includes(values?.[id]) ? [[id,values[id]]] : []
  ));
}

function applyVoltages(values){
  lineVoltages=validVoltages(values);
  for(const item of M.LINES){
    const original=originalNames.get(item.id);
    const voltage=lineVoltages[item.id];
    item.name=voltage ? voltage+'kV '+original.replace(/^\d+kV\s*/i,'') : original.replace(/^(154|345)KV/,'$1kV');
  }
}

function currentVoltage(){
  const prefix=originalNames.get(lineId).match(/^(154|345)kV/i);
  return lineVoltages[lineId] ?? Number(prefix?.[1] || 0);
}

function renderVoltage(){
  const voltage=currentVoltage();
  for(const input of $('lineVoltage').querySelectorAll('input')){
    input.checked=Number(input.value)===voltage;
  }
  $('voltageStatus').textContent=voltage ? '이 선로의 모든 철탑에 적용됩니다.' : '전압 미선택 · 선택하면 선로 전체에 자동 저장됩니다.';
}

// Read and merge inside the write transaction so another tab's choices survive.
function mergeVoltages(tx,values,keepExisting){
  const store=tx.objectStore('meta');
  const read=store.get('lineVoltages');
  const incoming=validVoltages(values);
  read.onsuccess=()=>{
    const previous=validVoltages(read.result?.value);
    const value=keepExisting ? {...incoming,...previous} : {...previous,...incoming};
    store.put({key:'lineVoltages',value});
  };
}

$('lineVoltage').onchange=async event=>{
  const id=lineId;
  const voltage=Number(event.target.value);
  $('lineVoltage').disabled=true;
  try{
    await transaction('meta','readwrite',tx=>mergeVoltages(tx,{[id]:voltage},false));
    applyVoltages({...lineVoltages,[id]:voltage});
    if(current==='listView'){
      $('lineTitle').textContent=line().name;
      renderVoltage();
      if(lineId===id) $('voltageStatus').textContent=voltage+'kV · 선로 전체에 저장했습니다.';
    }else if(current==='linesView') render();
    else if(current==='towerView'){
      $('towerLine').textContent=line().name;
      if($('editor').open && part==='애자련') updateStringOptions();
    }
  }catch{
    renderVoltage();
    toast('선로 전압을 저장하지 못했습니다.');
  }finally{
    $('lineVoltage').disabled=false;
  }
};

// 송전전기원 실무과정 표 1-2. Preserve distinct ratings for the same conductor.
const strengthRows=[
  [154,'현수',1,'330·410㎟ 단도체·복도체','25,000 lbs',4000],
  [154,'현수',2,'330·410㎟ 단도체·복도체','25,000 lbs',4800],
  [154,'내장',1,'330㎟ 단도체','25,000 lbs',4000],
  [154,'내장',1,'330㎟ 단도체','36,000 lbs',5500],
  [154,'내장',2,'330㎟ 단도체·복도체','25,000 lbs',4800],
  [154,'내장',2,'410㎟ 복도체','36,000 lbs',6600],
  [345,'현수',1,'480㎟ 4도체','210 kN',7000],
  [345,'현수',1,'480㎟ 복도체','25,000 lbs',4000],
  [345,'현수',2,'480㎟ 4도체','210 kN',8400],
  [345,'현수',2,'480㎟ 4도체 · 중다설 및 장경간용','300 kN',12000],
  [345,'현수',2,'480㎟ 복도체 · 선로 직각','25,000 lbs',4000],
  [345,'현수',2,'480㎟ 복도체 · 선로 평행','25,000 lbs',4800],
  [345,'내장',2,'480㎟ 4도체','300 kN',12000],
  [345,'내장',2,'480㎟ 복도체','36,000 lbs',6600]
];

function renderStrengthReference({insulatorType,stringCount,stringArrangement,stringSides}){
  const panel=$('strengthReference');
  const voltage=currentVoltage();
  const choices=stringSides?[['전원측',stringSides.supply],['부하측',stringSides.load]].filter(([,count])=>count):
    !stringArrangement&&[1,2].includes(stringCount)?[['',stringCount]]:[];
  const key=JSON.stringify([voltage,insulatorType,choices]);
  if(panel.dataset.selection===key) return;
  panel.dataset.selection=key;
  panel.hidden=!choices.length;
  panel.replaceChildren();
  if(panel.hidden) return;
  if(!voltage){
    panel.textContent='선로 목록에서 해당 선로를 열고 전압을 선택하면 애자 강도와 최대사용하중이 표시됩니다.';
    return;
  }
  for(const [side,count] of choices){
    const heading=document.createElement('strong');
    heading.textContent=(side?side+' · ':'')+voltage+'kV · '+(insulatorType||'현수 및 내장')+' '+count+'련';
    panel.append(heading);
    const rows=strengthRows.filter(([kv,type,n])=>
      kv===voltage && (!insulatorType || type===insulatorType) && n===count
    );
    if(rows.length){
      const table=document.createElement('table');
      table.innerHTML='<thead><tr><th>전선·조건</th><th>애자 강도</th><th>최대사용하중<br>(kgf)</th></tr></thead>';
      const body=table.createTBody();
      for(const [,type,,wire,strength,load] of rows){
        const row=body.insertRow();
        row.insertCell().textContent=insulatorType ? wire : type+' · '+wire;
        row.insertCell().textContent=strength;
        row.insertCell().textContent=load.toLocaleString('ko-KR');
      }
      panel.append(table);
    }else panel.append(document.createElement('br'),'해당 조합은 교재에 기재되지 않았습니다.',document.createElement('br'));
  }
  const source=document.createElement('small');
  source.textContent='교재 표 1-2 참고값 · 애자장치 최대사용하중';
  if(voltage===154 && insulatorType!=='현수' && choices.some(([,n])=>n===1)){
    source.textContent+=' · 원표에 330㎟ 단도체가 두 강도로 기재되어 있습니다.';
  }
  panel.append(source);
}

function setupSkyTower(){
  const params=new URLSearchParams(location.search);
  const selected=M.LINES.find(line=>line.id===params.get('lineId'));
  if(!selected)return;
  lineId=selected.id;
  tower=Number(params.get('tower')||1);
  if(!Number.isInteger(tower)||tower<(selected.start??1)||tower>(selected.end??selected.count))return;

  document.body.classList.add('sky-tower');
  const bar=document.createElement('nav');
  bar.id='skyNav';
  bar.innerHTML='<strong></strong><button type="button" id="skyLine">선로 정보</button>';
  bar.firstElementChild.textContent=selected.name+' '+tower+'호';
  $('back').textContent='← 위성지도';
  bar.prepend($('back'));
  $('towerView').prepend(bar,$('towerBasics'),$('placeCard'),$('towerFieldTools'),$('equipmentHeading'),$('modelPanel'),$('listPanel'));
  $('linesBack').textContent='← '+tower+'호 철탑 3D';
  history.scrollRestoration='manual';
  history.replaceState({screen:'map'},'');
  function display(screen){
    if(screen==='map'){
      parent.postMessage('sky:back',location.origin);
      return;
    }
    parent.postMessage('sky:visible',location.origin);
    if(screen==='line'){
      show('listView');
    }else{
      $('modelPanel').hidden=false;
      $('togglePins').setAttribute('aria-pressed','true');
      $('togglePins').textContent='설비 버튼 숨기기';
      mainScene.setView({flat:false,clean:false});
      show('towerView');
    }
    window.scrollTo({top:0,behavior:'instant'});
  }
  function enter(screen){
    history.pushState({screen},'');
    display(screen);
  }
  $('back').onclick=$('linesBack').onclick=()=>history.back();
  bar.querySelector('#skyLine').onclick=()=>enter('line');
  window.addEventListener('popstate',event=>display(event.state?.screen||'map'));
  window.addEventListener('message',event=>{
    if(event.source===parent&&event.origin===location.origin&&event.data==='sky:reopen'){
      mainScene.reset();
      enter('tower');
    }
  });
  enter('tower');
}
