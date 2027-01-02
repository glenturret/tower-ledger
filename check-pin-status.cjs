const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const D=require('./dist/scene.js');
const app=fs.readFileSync('dist/app.js','utf8');
const rows={
  '가공지선':{groundWires:{count:2,left:'OPGW',right:'GW'},photos:[]},
  '피뢰기':{protectionSides:{supply1:'arrester'},photos:['example']},
  '항공등':{lampUnits:{upperSupply:''},photos:[],note:''},
  '항공구':{ballCount:0,photos:[]},
  '기초':{status:'초기화',note:'이전 기록',photos:[]},
  '스페이서':{spacerCount:0,photos:[]}
};
const nodes=[];
const layer={replaceChildren(){nodes.length=0},append(b){nodes.push(b)}};
const elements={mainScene:{querySelector:()=>layer},togglePins:{getAttribute:()=> 'true'}};
const ctx=vm.createContext({$:id=>elements[id],document:{createElement(){return {setAttribute(key,value){this[key]=value}}}},latest:name=>rows[name],hasFourConductors:()=>true,spacerRecord:()=>rows['스페이서'],equipmentName:name=>name});
vm.runInContext(app.slice(app.indexOf('const pinRecordMetadata='),app.indexOf('function towerSceneState()'))+
app.slice(app.indexOf('const pinParts ='),app.indexOf("$('togglePins').onclick"))+'renderPhotoPins()',ctx);
for(const [name,status] of Object.entries({'가공지선':'info-only','피뢰기':'photo','항공장애등':'empty','항공장애표시구':'info-only','기초':'empty','스페이서':'info-only','철탑 전경':'empty'})){
  const node=nodes.find(b=>b.textContent===name);
  assert.equal(node?.className,'pinButton '+status,name);
  assert.equal(typeof node.onclick,'function');
}
assert.match(nodes.find(b=>b.textContent==='가공지선')['aria-label'],/정보만 등록/);
for(const [state,color] of [
  [{},'#d63233'],
  [{insulatorInfoSaved:true},'#f6c744'],
  [{insulatorInfoSaved:true,insulatorPhotos:[1]},'#f6c744'],
  [{insulatorPhotos:[1]},'#f6c744'],
  [{insulatorPhotos:[2]},'#008859']
]){
  const diagram=D.diagram(state,'status',true);
  const group=diagram.match(/<g data-level="0"[^]*?<\/g>/)[0];
  assert.match(group,new RegExp('fill="'+color+'"'));
  assert.doesNotMatch(group,/<text/);
  assert.match(group,/role="button".*?aria-label="상단 애자련 사진/);
  assert.match(group,/class="levelTapArea"[^>]*r="27"/);
  assert.match(group,/class="levelDot"[^>]*r="15"/);
}
const css=fs.readFileSync('dist/style.css','utf8');
assert.match(css,/\.pinButton\.info-only::before[^{}]*\{background:#f6c744/);
const html=fs.readFileSync('dist/index.html','utf8');
assert.match(html,/pinLegend[^]*?사진 있음[^]*?정보만 등록[^]*?미등록/);
const M=require('./dist/model.js');
const mixed=D.diagram({insulatorPhotos:[2,1,0]},'mixed',true);
for(const [level,color] of [[0,'#008859'],[1,'#f6c744'],[2,'#d63233']]){
  for(const group of mixed.matchAll(new RegExp('<g data-level="'+level+'"[^]*?</g>','g'))){
    assert.match(group[0],new RegExp('fill="'+color+'"'));
    assert.doesNotMatch(group[0],/<text/);
  }
}
const window={LedgerModel:M};
vm.runInNewContext(fs.readFileSync('dist/tower3d.js','utf8').replace('root.Tower3D = {mount};','root.Tower3D = {mount,buildTower,draw};'),{window,devicePixelRatio:2});
const paints=[],texts=[],radii=[];let lastRadius;
const canvasCtx=new Proxy({createLinearGradient:()=>({addColorStop(){}}),arc(x,y,r){lastRadius=r},fill(){if(['#008859','#f6c744','#d63233'].includes(this.fillStyle)){paints.push(this.fillStyle);radii.push(lastRadius)}},fillText(s){texts.push(s)}},{get(t,k){return t[k]??(()=>{})}});
const canvas={clientWidth:390,clientHeight:430,getContext:()=>canvasCtx};
const model=window.Tower3D.buildTower({insulatorPhotos:[2,1,0]});
const hits=window.Tower3D.draw(canvas,model,{yaw:34,pitch:9,zoom:1,panX:0,panY:0},()=>{});
assert.deepEqual(paints.sort(),['#008859','#008859','#d63233','#d63233','#f6c744','#f6c744'].sort());
assert.ok(!texts.some(s=>['상','중','하'].includes(s)));
assert.deepEqual(radii,[9,9,9,9,9,9]);
assert.match(fs.readFileSync('dist/tower3d.js','utf8'),/let nearest=28, level/);
for(const level of [0,1,2])assert.ok(hits.some(h=>h.level===level&&h.button));
assert.match(html,/애자련 원형 버튼[^]*?전체 등록[^]*?일부 등록[^]*?미등록/);
console.log('PASS equipment pins unchanged; color-only phase circles on front and 3D, red none, yellow partial/info, green both, tap targets kept');
