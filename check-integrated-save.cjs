const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('./dist/model.js');
const app=fs.readFileSync('dist/app.js','utf8');
const handlers=app.slice(app.indexOf("$('recordForm').onsubmit="),app.indexOf("$('back').onclick="));
const helpers=app.slice(app.indexOf('function validLineConductors('),app.indexOf('function updateLineConductorStatus('));
const lineId='uiryeong-hadongthermal',other=M.LINES[0].id;
async function run({dirty,approve=true,fail=false,selection='4'}){
 const elements={lineConductorCount:{value:selection},recordForm:{},editor:{close(){}}};
 const stored={[other]:{count:2,at:'2026-12-20T00:00:00Z'}};
 const records=[],writes=[],confirms=[];
 const ctx=vm.createContext({M,records,dirty,lineConductors:stored,lineId,part:'철탑 기본정보',tower:1,circuit:1,circuitLayouts:{},resetPending:false,processing:false,saving:false,
  photos:[],photoPositions:[],photoAppliedAt:[],navigator:{},crypto:{randomUUID:()=> 'test-id'},toast:()=>{},render:()=>{},line:()=>({name:'의령-하동화력'}),
  $:id=>elements[id]??=( {value:''} ),readBallInput:()=>({}),readInsulator:()=>({}),selected:()=>'',readTower:()=>dirty?{towerType:'검증용'}:{},readLamps:()=>({}),
  optionalCount:()=>undefined,arresterRecordForSave:()=>undefined,equipmentName:x=>x,confirmSave:async x=>{confirms.push(x);return approve;}, 
  transaction:async (stores,mode,fn)=>{
   const request={result:{value:stored}},pending=[];
   const tx={objectStore:n=>n==='records'?{add:r=>pending.push(['record',r])}:{get:()=>request,put:r=>pending.push(['meta',r])}};
   fn(tx);request.onsuccess?.();
   if(fail)throw Error('failed');
   writes.push(...pending);assert.equal([...stores].length,new Set(pending.map(([which])=>which)).size);
  }
 });
 vm.runInContext(helpers+handlers,ctx);
 await elements.recordForm.onsubmit({preventDefault(){}});
 return {writes,records,confirms,ctx};
}
(async()=>{
 for(const dirty of [true,false]){
  const r=await run({dirty});
  assert.deepEqual(r.writes.map(([k])=>k),dirty?['record','meta']:['meta']);
  assert.equal(r.records.length,dirty?1:0);
  assert.equal(r.ctx.lineConductors[lineId].count,4);
  assert.equal(r.writes.at(-1)[1].value[other].count,2);
  assert.match(r.confirms[0],/의령-하동화력 선로 전체.*4도체/);
 }
 assert.equal((await run({dirty:true,approve:false})).writes.length,0);
 const fail=await run({dirty:true,fail:true});
 assert.equal(fail.ctx.lineConductors[lineId],undefined);assert.equal(fail.records.length,0);
 console.log('PASS single form save: metadata only, combined atomic save, cancel and transaction abort');
})().catch(e=>{console.error(e);process.exitCode=1;});
