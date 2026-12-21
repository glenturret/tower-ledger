const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./dist/model.js'), S=require('./dist/scene.js');
const window={LedgerModel:M};
vm.runInNewContext(fs.readFileSync('dist/tower3d.js','utf8').replace('root.Tower3D = {mount};','root.Tower3D = {mount,buildTower};'),{window});
const id='uiryeong-hadongthermal', app=fs.readFileSync('dist/app.js','utf8');
const opts={arrester1Supply:'arrester',arrester1Load:'',arrester2Supply:'',arrester2Load:''};
const inputs=vm.runInNewContext(app.slice(app.indexOf('function readArrester(){'),app.indexOf('function renderArresterEditor'))+';readArrester()', {M,latest:()=>undefined,$:key=>({value:opts[key]})});
const record={id:'test-only',lineId:id,tower:1,part:'피뢰기',status:'등록',note:'',land:[],photos:[],createdAt:'2026-12-21T01:00:00Z',...inputs};
const restore=M.validate({format:'tower-ledger',version:5,records:[JSON.parse(JSON.stringify(record))]});
const state=M.scene(restore,id,1);
assert.equal(state.arresterCircuits.join(),'#1');
assert.equal(state.arresterSides.join(),'arrester1Supply');
assert.match(S.diagram(state),/data-circuit="#1" data-side="left"/);
const phaseTags=diagram=>[...diagram.matchAll(/data-kind="surge-arrester" data-circuit="([^"]+)" data-side="([^"]+)" data-phase="([^"]+)"/g)].map(m=>m.slice(1));
assert.deepEqual(phaseTags(S.diagram(state)),[['#1','left','0'],['#1','left','1'],['#1','left','2']]);
assert.equal([...S.diagram(state).matchAll(/data-arrester-direction="Supply"/g)].length,3);
assert.equal([...S.diagram({...state,circuitOneSide:'right',arresterSides:['arrester1Supply','arrester1Load']}).matchAll(/data-arrester-direction="Load"/g)].length,3);
assert.doesNotMatch(S.diagram(state),/data-arrester-direction="Load"/);
const build=window.Tower3D.buildTower;
function ribs(s,pair){return build(s,pair).parts.filter(p=>p.disc&&p.color[0]==='#294550');}
for (const side of [undefined,'left','right']){
  const parts=ribs({...state,circuitOneSide:side});
  assert.equal(parts.length,36);
  assert.equal(new Set(parts.map(p=>p.points[0][1])).size,3);
  assert.ok(parts.every(p=>(side==='right'?p.points[0][0]>0:p.points[0][0]<0)&&p.points[0][2]>0));
}
assert.ok(ribs({...state,arresterSides:['arrester1Load']}).every(p=>p.points[0][2]<0));
assert.equal(ribs({...state,towerCircuitCount:4}).length,0);
for(const pair of ['upper','lower'])assert.equal(ribs({...state,towerCircuitCount:4},pair).length,36);
assert.equal(ribs({...state,arresterSides:['arrester1Supply','arrester1Load']}).length,72);
assert.equal(ribs(M.scene([],id,1)).length,0);
const block=app.slice(app.indexOf(" if(current==='linesView'){")+1,app.indexOf(" if(current==='listView'){"));
const make=()=>({children:[],append(...nodes){this.children.push(...nodes);},setAttribute(){}});
function render(records,lineConductors={}){
 const out=[];
 vm.runInNewContext('(function(){'+block+'})()', {M,records,lineConductors,current:'linesView',isLedgerRecord:r=>r.part!=='진입로',
 document:{createDocumentFragment:make,createElement:make},$:()=>({replaceChildren(f){out.push(...f.children.map(x=>x.children[0].textContent));}})});
 return out;
}
const baseline=render([]);
assert.deepEqual(render([record]),['의령-하동화력',...baseline.filter(n=>n!=='의령-하동화력')]);
assert.deepEqual(render([{...record,part:'진입로'}]),baseline);
assert.deepEqual(render([], {[id]:{count:4,at:record.createdAt}}),['의령-하동화력',...baseline.filter(n=>n!=='의령-하동화력')]);
console.log('PASS: #1 supply editor data, JSON reload, SVG and 3D with or without assigned side; recent line first only after record');
