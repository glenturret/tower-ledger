const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const M=require('./dist/model.js');
const app=fs.readFileSync('dist/app.js','utf8');
const fn=app.slice(app.indexOf('let recordIndexSource'),app.indexOf('function updateTypeField'));
const records=Array.from({length:20000},(_,i)=>({id:i,lineId:'L'+(i%17),tower:1+(i%103),part:i%7===0?'진입로':i%3===0?'기초':'애자련',circuit:i%2+1,createdAt:'2026-01-01T00:00:00Z',photos:[]}));
const context={records,lineId:'L0',tower:1,circuit:1,M,isLedgerRecord:r=>r.part!=='진입로'};
vm.createContext(context);vm.runInContext(fn,context);
const baseline=()=>context.records.filter(r=>context.isLedgerRecord(r)&&r.lineId===context.lineId&&r.tower===context.tower&&(M.sharedPart(r.part)||r.circuit===undefined||r.circuit===context.circuit));
const test=()=>assert.deepEqual(Array.from(vm.runInContext('scopedRecords()',context)),baseline());
for(let i=0;i<150;i++){context.lineId='L'+i%17;context.tower=1+i%103;context.circuit=i%2+1;test();}
context.records.push({id:'new',lineId:context.lineId,tower:context.tower,part:'기초',photos:['original']});test();
context.records[context.records.length-1]={...context.records.at(-1),photos:[]};vm.runInContext('recordIndexLength=-1',context);test();
context.records=context.records.slice();test();
const {performance}=require('node:perf_hooks');const go=(f)=>{const t=performance.now();for(let i=0;i<300;i++)f();return performance.now()-t;};
console.log('PASS: indexed results match baseline; append/replacement/reload; originals unchanged.');
console.log('Synthetic 20k rows: scan '+go(baseline).toFixed(1)+' ms; index '+go(()=>vm.runInContext('scopedRecords()',context)).toFixed(1)+' ms (300 lookups).');
