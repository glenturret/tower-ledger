const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');const M=require('./dist/model.js'),D=require('./dist/scene.js');
const base={id:'one',lineId:M.LINES[0].id,tower:1,part:'애자련',insulatorType:'내장',stringCount:2,status:'등록',note:'',land:[],photos:[],createdAt:'2026-11-06T00:00:00Z'};
const validate=r=>M.validate({format:'tower-ledger',version:4,records:[r]});assert.doesNotThrow(()=>validate(base));assert.throws(()=>validate({...base,stringCount:3}));
for(const type of ['내장','현수'])for(const count of [1,2]){const html=D.diagram({insulatorType:type,stringCount:count});assert.equal([...html.matchAll(/data-kind="insulator-string"/g)].length,6*count);assert(html.includes('rotate('+(type==='내장'?90:0)+')'));}
const arresterSvg=D.diagram({arresterCircuits:['#1','#2'],circuitOneSide:'left'});assert.equal([...arresterSvg.matchAll(/data-kind="surge-arrester"/g)].length,2);assert.match(arresterSvg,/data-circuit="#1" data-side="left"/);assert.match(arresterSvg,/data-circuit="#2" data-side="right"/);assert.match(D.diagram({arresterCircuits:['#1'],circuitOneSide:'right'}),/data-circuit="#1" data-side="right"/);
const ballCircuits=[{count:9,color:'orange'},{count:6,color:'white'}];
for(const groundWires of [undefined,{count:1,single:'OPGW'},{count:2,left:'OPGW',right:'GW'}]){
  const svg=D.diagram({groundWires,ballCount:15,ballCircuits});
  const markers=svg.match(/<circle class="marker-ball"[^>]+>/g);
  assert.equal(markers.length,15);
  assert.equal(markers.filter(marker=>marker.includes('#dc854a')).length,9);
  assert.equal(markers.filter(marker=>marker.includes('#ffffff')).length,6);
}
assert.match(D.diagram({ballCount:15}),/기존 15개 · 회선별 미지정/);
const direction='1호→2호 정방향';for(const position of ['좌측','중앙','우측'])for(const single of ['OPGW','GW'])assert.doesNotThrow(()=>validate({...base,part:'가공지선',groundWires:{count:1,position,single,direction}}));
for(const left of ['OPGW','GW'])for(const right of ['OPGW','GW']){const groundWires={count:2,left,right,direction};assert(M.validGround(groundWires));assert.doesNotThrow(()=>validate({...base,part:'가공지선',groundWires}));const html=D.diagram({groundWires});assert(html.includes('좌 '+left));assert(html.includes('우 '+right));}
for(const g of [{count:1,single:'OPGW',position:'',direction},{count:2,left:'OPGW',right:'',direction},{count:2,left:'OPGW',right:'GW',direction:'reverse'}])assert.throws(()=>validate({...base,part:'가공지선',groundWires:g}));
const legacy={...base};delete legacy.stringCount;delete legacy.lineId;const migrated=M.validate({format:'tower-ledger',version:2,records:[legacy]})[0];assert.equal(migrated.lineId,M.LINES[0].id);assert.equal(migrated.stringCount,undefined);
const second={...base,id:'two',lineId:M.LINES[1].id,stringCount:1};assert.equal(M.scene([base,second],base.lineId,1).stringCount,2);assert.equal(M.scene([base,second],second.lineId,1).stringCount,1);
const arrester={...base,id:'arrester',part:'피뢰기',arresterCircuits:['#1','#2'],createdAt:'2026-11-07T00:00:00Z'};assert.deepEqual(M.scene([base,arrester],base.lineId,1).arresterCircuits,['#1','#2']);
const legacyInfo={...base,id:'legacy-info',part:'철탑 기본정보',towerNumberPlate:'미부착'},plate={...base,id:'plate',part:'철탑 번호찰',towerNumberPlate:'부착'};assert.doesNotThrow(()=>M.validate({format:'tower-ledger',version:5,records:[plate]}));assert.equal(M.label(plate),'사진 없음');assert.equal(M.label({...plate,photos:['data:image/jpeg;base64,/9j/2Q==']}),'사진 1장');assert.equal(M.CHOICES['철탑 번호찰'],undefined);assert.equal(M.scene([legacyInfo],base.lineId,1).towerNumberPlate,'미부착');assert.equal(M.scene([legacyInfo,plate],base.lineId,1).towerNumberPlate,'부착');
const positioned={...base,id:'positioned',photos:['data:image/jpeg;base64,/9j/2Q=='],photoPositions:['upperSupply']};assert.doesNotThrow(()=>M.validate({format:'tower-ledger',version:5,records:[positioned]}));assert.throws(()=>M.validate({format:'tower-ledger',version:5,records:[{...positioned,photoPositions:['wrong']}]}));
const foundation={...positioned,id:'foundation',part:'기초',photoPositions:['foundationA']};assert.doesNotThrow(()=>M.validate({format:'tower-ledger',version:5,records:[foundation]}));assert.equal(M.label(foundation),'사진 1장');
const groundPhoto={...positioned,id:'ground-photo',part:'가공지선',groundWires:{count:1,position:'중앙',single:'OPGW',direction},photoPositions:['groundSingleCenter']};assert.doesNotThrow(()=>M.validate({format:'tower-ledger',version:5,records:[groundPhoto]}));
for(const [lineId,tower,ok] of [[M.LINES[0].id,136,true],[M.LINES[0].id,137,false],[M.LINES[1].id,57,true],[M.LINES[1].id,58,false]])ok?assert.doesNotThrow(()=>validate({...base,lineId,tower})):assert.throws(()=>validate({...base,lineId,tower}));
const js=fs.readFileSync('dist/app.js','utf8'),html=fs.readFileSync('dist/index.html','utf8'),ids=[...html.matchAll(/id="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size);for(const [,id] of js.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(id),id);
assert.match(js,/async function confirmSave/);assert.doesNotMatch(js,/\bconfirm\(/);
assert.notEqual(D.diagram({terrain:'산악지'}),D.diagram({terrain:'논'}));assert.notEqual(D.diagram({terrain:'도심지'}),D.diagram({terrain:'논'}));
console.log('PASS: 1/2 strings drawn, direct choices, OPGW/GW positions and direction, invalid combinations, legacy migration, separate lines, range limits, ball quantity, terrain, DOM references, two confirmations.');

for(const layout of [{insulatorType:'현수',stringCount:2,stringArrangement:'V'},{insulatorType:'내장',stringCount:3}]){
  const [restored]=M.validate({format:'tower-ledger',version:5,records:[{...base,...layout}]});
  const state=M.scene([restored],base.lineId,base.tower);
  const svg=D.diagram(state);
  assert.equal(M.stringLabel(state),layout.stringArrangement?'V조':'3련');
  assert.equal(svg.match(/data-kind="insulator-string"/g).length,6*layout.stringCount);
  if(layout.stringArrangement){
    assert.match(svg,/rotate\(-36\)/);
    assert.match(svg,/rotate\(36\)/);
  }
}
assert.equal(M.validStrings({insulatorType:'현수',stringCount:3}),false);
assert.equal(M.validStrings({...base,stringArrangement:'V'}),false);
assert.equal(M.stringLabel({insulatorType:'현수',stringCount:2}),'2련');
console.log('PASS V suspension, triple tension, legacy parallel strings and backup validation');

const levels=['upper','middle','lower'];
const slots=levels.flatMap(level=>[level+'Supply',level+'Load']);
const allLevels={...positioned,photos:slots.map(()=>positioned.photos[0]),photoPositions:slots,photoAppliedAt:slots.map(()=>base.createdAt)};
const [saved]=M.validate({format:'tower-ledger',version:5,records:[allLevels]});
assert.deepEqual(saved.photoPositions,slots);
const clickable=D.diagram({...base,insulatorPhotos:[1,0,2]},'test',true);
for(const i of [0,1,2])assert.equal(clickable.split('data-level="'+i+'"').length-1,2);
assert(!D.diagram(base).includes('data-level='));
console.log('PASS insulator photo levels, six backup positions and front-view targets');

for(const towerCircuitCount of [2,4]){
  for(const insulatorType of ['현수','내장']){
    const svg=D.diagram({towerCircuitCount,insulatorType,stringCount:2},'photo',true);
    const arms=3*towerCircuitCount;
    assert.equal(svg.match(/data-level="/g).length,arms);
    const jumpers=insulatorType==='내장'?arms:0;
    assert.equal((svg.match(/data-kind="jumper"/g)||[]).length,jumpers);
    const mirrors=[...svg.matchAll(/<use href="#([^"]+)"/g)];
    assert.equal(mirrors.length,jumpers);
    for(const [,id] of mirrors)assert(svg.includes('id="'+id+'"'));
  }
}
console.log('PASS tension jumpers and mirrored strings, one photo target per attachment');

const legacyRoute={...base,id:'archived-walk',part:'진입로',points:[{lat:35,lon:128,time:1700000000000}]};
const restored=M.validate(JSON.parse(JSON.stringify({format:'tower-ledger',version:5,records:[legacyRoute,base]})));
assert.deepEqual(restored[0].points,legacyRoute.points);
assert.doesNotMatch(html,/진입로|routeStart|routes\.js/);
assert.doesNotMatch(js,/renderRoutes|navigator\.geolocation/);
console.log('PASS legacy GPS backup compatibility without route controls');

const release=require('./dist/version.json').version;
assert.equal(Number(js.match(/const APP_VERSION=(\d+)/)[1]),release);
const localAssets=[...html.matchAll(/(?:href|src)="([^"]+\.(?:js|css))\?v=(\d+)"/g)];
assert(localAssets.some(([,name])=>name==='app.js'));
for(const [,name,version] of localAssets)assert.equal(Number(version),release,name);
console.log('PASS release version matches the app and asset URLs');
