const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./dist/model.js'),S=require('./dist/scene.js');
const a=M.LINES.find(l=>l.name==='의령-하동화력').id,b=M.LINES.find(l=>l.id!==a).id;
const app=fs.readFileSync('dist/app.js','utf8'),html=fs.readFileSync('dist/index.html','utf8');
assert.doesNotMatch(html,/id="insulatorConductorCount"/);
assert.match(html,/<fieldset id="towerFields"[\s\S]+id="lineConductorCount"/);
assert.doesNotMatch(html,/id="saveLineConductor"/);
const all=[{lineId:a,tower:1,part:'애자련',insulatorType:'내장',stringCount:1,conductorCount:2,createdAt:'2026-12-20T01:00:00Z'}];
const now='2026-12-21T01:00:00Z';
const sandbox={$:()=>({}),M,part:'철탑 기본정보',lineId:a};
vm.runInNewContext(app.slice(app.indexOf('function validLineConductors('),app.indexOf('function validVoltages('))+';globalThis.test={mergeLineConductors,validLineConductors}',sandbox);
const {validLineConductors,mergeLineConductors}=sandbox.test;
const copy=x=>JSON.parse(JSON.stringify(x));
function merge(existing,incoming,keep){
  const request={result:{value:existing}};let saved;
  mergeLineConductors({objectStore:()=>({get:()=>request,put:note=>saved=note.value})},copy(incoming),keep);
  request.onsuccess?.();
  return copy(saved??existing);
}
const first={[a]:{count:4,at:now}}, independent={[b]:{count:1,at:now}};
const combined=merge(independent,first,false);
assert.deepEqual(combined,{...independent,...first});
assert.deepEqual(merge(first,{[a]:{count:2,at:now},...independent},true),combined);
assert.deepEqual(merge(first,{},true),first);
assert.deepEqual(copy(validLineConductors({[a]:{count:3,at:now},[b]:{count:2,at:'invalid'}})),{});
for(const tower of [1,2,152]){
 const state=M.scene(all,a,tower,combined[a].count);
 assert.equal(state.conductorCount,4);
 assert.equal((S.directionalStrings(state).match(/data-kind="conductor-wire"/g)||[]).length,4);
}
assert.equal(M.scene(all,b,1,combined[b].count).conductorCount,1);
assert.equal(M.scene(all,a,1,undefined).conductorCount,2);
assert.equal(M.scene(all,a,1,null).conductorCount,2);
assert.equal(all[0].conductorCount,2);
const land=html.match(/id="landOptions"[^>]*>[\s\S]*?<\/fieldset>/)?.[0]??'';
assert.match(land,/type="checkbox" value="아카시아"/);
for(const values of [[],['대나무'],['아카시아'],['아카시아','대나무','칡넝쿨']]){
  const result=M.validate({format:'tower-ledger',version:5,records:[{id:'test',lineId:a,tower:1,part:'부지',status:'등록',note:'',land:values,photos:[],createdAt:now}]});
  assert.deepEqual(result[0].land,values);
}
console.log('PASS line conductor shared by towers, separate lines, legacy and backup merge, standalone acacia');
const core={id:'s',lineId:a,tower:1,part:'스페이서',status:'등록',note:'',land:[],photos:[],createdAt:now};
const testSpacers=v=>M.validate({format:'tower-ledger',version:5,records:[{...core,...v}]});
for(const n of [0,6,25])assert.equal(testSpacers({spacerCount:n})[0].spacerCount,n);
for(const n of [undefined,-1,1.5])assert.throws(()=>testSpacers({spacerCount:n}),/스페이서/);
assert.equal(testSpacers({status:'초기화'})[0].status,'초기화');
assert.equal(testSpacers({part:'철탑 기본정보',spacerCount:6})[0].spacerCount,6);
const cfg={lineId:a,lineConductors:combined,M,latest:part=>part==='철탑 기본정보'?{...core,part,spacerCount:5}:undefined};
const helpers=app.slice(app.indexOf('function hasFourConductors('),app.indexOf('function scopedRecords('));
function showParts(count){
 const out=[];
 const element=()=>({append(...children){out.push(...children.filter(x=>x?.part).map(x=>x.part));}});
 const sandbox={...cfg,lineConductors:{[a]:{count}},$ : ()=>({replaceChildren(){},append(){}}),document:{createElement:element},equipmentCard:part=>({part})};
 vm.runInNewContext(helpers+app.slice(app.indexOf('function renderEquipmentList('),app.indexOf('function equipmentCard('))+';renderEquipmentList();',sandbox);
 return out;
}
assert.ok(showParts(4).includes('스페이서')&&!showParts(4).includes('S.B 댐퍼'));
for(const count of [1,2,null])assert.ok(!showParts(count).includes('스페이서')&&showParts(count).includes('S.B 댐퍼'));
console.log('PASS spacer counts display only for 4 strands, zero allowed, backups and legacy data kept');
