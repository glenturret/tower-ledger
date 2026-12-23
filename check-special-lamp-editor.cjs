const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('./dist/model.js');
const app=fs.readFileSync('dist/app.js','utf8'),html=fs.readFileSync('dist/index.html','utf8');
for(const key of M.SPECIAL_LAMP_KEYS){
  for(const id of [key,key+'Photo',key+'Status',key+'Preview'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
}
const helpers=app.slice(app.indexOf('function readLamps(){'),app.indexOf('// Judge only the current saved equipment record'));
const handler=app.slice(app.indexOf("$('recordForm').onsubmit="),app.indexOf("$('back').onclick="));
const fields=Object.fromEntries(M.SPECIAL_LAMP_KEYS.map((k,i)=>[k,{value:['저광도','중광도','고광도','','저광도','중광도','고광도'][i]}]));
for(const key of M.LAMP_KEYS)fields[key]={value:'중광도'};
async function save(tower){
 const records=[],writes=[],old={lampUnits:{upperSupply:'고광도',upperLoad:'',lowerSupply:'',lowerLoad:''}};
 const elements={...fields,recordForm:{},editor:{close(){}}};
 const ctx=vm.createContext({M,records,dirty:true,lineId:'uiryeong-hadongthermal',tower,part:'항공등',circuit:1,circuitLayouts:{},resetPending:false,processing:false,saving:false,photos:['data:image/jpeg;base64,YQ=='],photoPositions:[tower===85?M.SPECIAL_LAMP_KEYS[0]:'upperSupply'],photoAppliedAt:['2026-12-23T00:00:00Z'],navigator:{},crypto:{randomUUID:()=> 'test-id'},toast:()=>{},render:()=>{},line:()=>({name:'의령-하동화력'}),
 $:id=>elements[id]??={value:''},readBallInput:()=>({}),readInsulator:()=>({}),selected:()=>'',optionalCount:()=>undefined,arresterRecordForSave:()=>undefined,equipmentName:x=>x,confirmSave:async()=>true,latest:()=>old,lineConductorDraft:()=>undefined,saveEditorTransaction:async r=>writes.push(...r)});
 vm.runInContext(helpers+handler,ctx);
 await elements.recordForm.onsubmit({preventDefault(){}});
 assert.equal(writes.length,1);
 return writes[0];
}
(async()=>{
const special=await save(85),normal=await save(84);
assert.equal(Object.keys(special.specialLampUnits).length,7);
assert.equal(special.specialLampUnits['special-1-center'],'저광도');
assert.equal(special.specialLampUnits['special-2-right'],'고광도');
assert.equal(special.lampUnits.upperSupply,'고광도');
assert.equal(normal.specialLampUnits,undefined);
assert.equal(normal.lampUnits.upperSupply,'중광도');
assert.equal(M.validate({format:'tower-ledger',version:5,records:[special]})[0].photoPositions[0],M.SPECIAL_LAMP_KEYS[0]);
assert.match(app,/specialLamp=p==='항공등'&&M.specialAviationLayout\(lineId,tower\)/);
console.log('PASS actual form save handler, seven new slots and old record preserved, normal form unchanged');
})().catch(e=>{console.error(e);process.exitCode=1});
