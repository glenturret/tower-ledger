const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('./dist/model.js'),S=require('./dist/scene.js');
const app=fs.readFileSync('dist/app.js','utf8');
const target='gwangyang-hadongthermal',other='gwangyang-hadong';
const helpers=app.slice(app.indexOf('function hasFourConductors('),app.indexOf('function scopedRecords('));
const render=app.slice(app.indexOf('function renderEquipmentList('),app.indexOf('function equipmentCard('));
const form=app.slice(app.indexOf('function lineConductorChanged('),app.indexOf('function validVoltages('));
for(const lineId of [target,other])for(const count of [undefined,null,1,2,4]){
 const items=[],elements={},saved=count===undefined?{}:{[lineId]:{count,at:'2026-12-20T01:00:00Z'}};
 const original=JSON.stringify(saved);
 const element=()=>({append(...children){items.push(...children.filter(x=>x?.part).map(x=>x.part));}});
 const context=vm.createContext({M,lineId,lineConductors:saved,latest:()=>undefined,part:'철탑 기본정보',resetPending:false,
  $:id=>elements[id]??={replaceChildren(){},append(){}},document:{createElement:element},equipmentCard:part=>({part})});
 vm.runInContext(helpers+render+form+';renderEquipmentList();fillLineConductor("철탑 기본정보");globalThis.result={four:hasFourConductors(),changed:lineConductorChanged()};',context);
 const four=lineId===target||count===4;
 assert.equal(context.result.four,four);assert.equal(items.includes('스페이서'),four);assert.equal(items.includes('S.B 댐퍼'),!four);
 assert.equal(context.result.changed,false);assert.equal(JSON.stringify(saved),original);
 if(lineId===target){assert.equal(elements.lineConductorCount.value,'4');assert.equal(elements.lineConductorFields.disabled,true);}
}
for(let tower=1;tower<=25;tower++){
 const record={id:'s'+tower,lineId:target,tower,part:'스페이서',status:'등록',spacerCount:0,photos:[],note:'',land:[],createdAt:'2026-12-28T01:00:00Z'};
 assert.equal(M.validate({format:'tower-ledger',version:5,records:[record]})[0].spacerCount,0);
}
console.log('PASS target-only spacer visibility, fixed conductor display, metadata preservation, all 25 tower records');
