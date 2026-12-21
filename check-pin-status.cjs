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
for(const [name,status] of Object.entries({'가공지선':'info-only','피뢰기':'photo','항공장애등':'empty','항공구':'info-only','기초':'empty','스페이서':'info-only','철탑 전경':'empty'})){
  const node=nodes.find(b=>b.textContent===name);
  assert.equal(node?.className,'pinButton '+status,name);
  assert.equal(typeof node.onclick,'function');
}
assert.match(nodes.find(b=>b.textContent==='가공지선')['aria-label'],/정보만 등록/);
for(const [state,color] of [
  [{},'#d63233'],
  [{insulatorInfoSaved:true},'#f6c744'],
  [{insulatorInfoSaved:true,insulatorPhotos:[1]},'#008859']
]){
  const diagram=D.diagram(state,'status',true);
  assert.match(diagram,new RegExp('data-level="0"[^]*?fill="'+color+'"'));
}
const css=fs.readFileSync('dist/style.css','utf8');
assert.match(css,/\.pinButton\.info-only::before[^{}]*\{background:#f6c744/);
const html=fs.readFileSync('dist/index.html','utf8');
assert.match(html,/pinLegend[^]*?사진 있음[^]*?정보만 등록[^]*?미등록/);
console.log('PASS equipment pins and elevation: blank/reset red, info or explicit zero yellow, photo green');
