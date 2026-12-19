const assert=require('node:assert/strict'),M=require('./dist/model.js');
const old={id:'legacy',lineId:M.LINES[0].id,tower:1,part:'애자련',status:'등록',note:'',land:[],photos:[],createdAt:'2026-12-19T00:00:00Z',insulatorType:'현수',stringCount:1,insulatorYear:2020};
const next={...old,id:'dates',createdAt:'2026-12-19T01:00:00Z',insulatorDates:{supply:{year:2023,month:3},load:{year:2025}}};
const validate=(...records)=>M.validate(JSON.parse(JSON.stringify({format:'tower-ledger',version:5,records})));
assert.deepEqual(validate(old,next),[old,next]);
assert.equal(M.insulatorDateLabel(old),'기존 2020년 (방향 미지정)');
assert.equal(M.insulatorDateLabel(M.scene([old,next],old.lineId,1)),'전원측 2023년 3월 / 부하측 2025년 / 기존 2020년 (방향 미지정)');
for(const row of [{month:3},{year:2024,month:13},{year:2024,month:0},{year:2024,month:2.5},{year:2024.5}]){
 assert.throws(()=>validate({...next,insulatorDates:{load:row}}),/애자 연월/);
}
console.log('PASS directional insulator dates and legacy backups');
