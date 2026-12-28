const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./dist/model.js'),S=require('./dist/scene.js'),window={LedgerModel:M};
vm.runInNewContext(fs.readFileSync('dist/tower3d.js','utf8').replace('root.Tower3D = {mount};','root.Tower3D = {mount,buildTower};'),{window});
const id='uiryeong-hadongthermal',records=[
 {id:'test-string',lineId:id,tower:1,part:'애자련',status:'등록',note:'',land:[],photos:[],createdAt:'2026-12-20T01:00:00Z',insulatorType:'현수',stringCount:2,conductorCount:4},
 {id:'test-protection',lineId:id,tower:1,part:'피뢰기',status:'등록',note:'',land:[],photos:[],createdAt:'2026-12-21T01:00:00Z',protectionSides:{arrester1Supply:'arc',arrester1Load:'none',arrester2Supply:'none',arrester2Load:'arrester'},arresterPresence:{1:'no',2:'yes'},arresterCircuits:['#2'],arresterSides:['arrester2Load']}
];
const before=JSON.stringify(records),base=M.scene(records,id,1,4),s={...base,circuitOneSide:'left',towerCircuitCount:2};
assert.deepEqual(M.arcGeometry(s,'#1'),[{direction:'Supply',horn:true,ring:true}]);assert.deepEqual(M.arcGeometry(s,'#2'),[]);
const svg=S.diagram(s);
assert.equal((svg.match(/data-kind="arcing-horn-ring"/g)||[]).length,3);
assert.equal((svg.match(/data-arc-direction="Supply"/g)||[]).length,3);
assert.equal((svg.match(/data-kind="surge-arrester"/g)||[]).length,3);
assert.equal((svg.match(/data-profile="suspension-gap"/g)||[]).length,3);
assert.equal((svg.match(/data-arrester-direction="Load"/g)||[]).length,3);
assert.ok(svg.includes('data-kind="insulator-fitting" data-layout="suspension" data-strands="2"'));
const parts=window.Tower3D.buildTower(s).parts,ribs=parts.filter(p=>p.disc&&p.color[0]==='#294550');
assert.equal(ribs.length,36);assert.ok(new Set(ribs.map(p=>p.points[0][1])).size>3);assert.ok(ribs.every(p=>p.points[0][2]<0));assert.ok(parts.some(p=>p.color[0]==='#7c6344'));
const tension={...s,insulatorType:'내장',stringSides:{supply:1,load:2}},tsvg=S.diagram(tension);
assert.ok(tsvg.includes('data-layout="tension"'));assert.equal((tsvg.match(/data-profile="tension-gap"/g)||[]).length,3);assert.ok(tsvg.includes('data-string-side="supply"')&&tsvg.includes('data-string-side="load"'));
assert.equal(JSON.stringify(records),before);
assert.equal(M.arcGeometry({...s,protectionSides:{arrester1Supply:'none'},arcFittings:{horn1:'yes'}},'#1').length,0);
assert.deepEqual(M.arcGeometry({arcFittings:{horn1:'yes'}},'#1'),[{direction:'',horn:true,ring:false}]);
assert.equal(M.arcGeometry({arcFittings:{horn1:'yes'},ignoreLegacyArc:true},'#1').length,0);
fs.writeFileSync('/tmp/model_suspension.svg',svg);fs.writeFileSync('/tmp/model_tension.svg',tsvg);
console.log('PASS: actual selected insulator fittings + arc and arrester all phases, suspension vertical gap, tension directional, bundle yoke, past records unchanged');
