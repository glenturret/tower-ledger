const assert=require('node:assert/strict'),M=require('./dist/model.js');
const prev={id:'prev',part:'애자련',status:'등록',lineId:M.LINES[0].id,tower:1,insulatorType:'내장',stringSides:{supply:1,load:2},conductorCount:4,insulatorYear:2020,insulatorDates:{supply:{year:2024,month:5}},note:'',land:[],photos:['data:image/jpeg;base64,/9j/2Q=='],createdAt:'2026-12-19T00:00:00Z'};
const record={...prev,id:'next',createdAt:'2026-12-19T01:00:00Z',insulatorKinds:{supply:'자기애자',load:'폴리머애자'}};
const read=(...records)=>M.validate(JSON.parse(JSON.stringify({format:'tower-ledger',version:5,records})));
assert.deepEqual(read(prev,record),[prev,record]);
assert.equal(M.insulatorInfoLabel(M.scene([prev,record],prev.lineId,1)),'전원측 2024년 5월 · 기존 종류: 자기애자 / 부하측 기존 종류: 폴리머애자 / 기존 2020년 (방향 미지정)');
assert.equal(M.insulatorInfoLabel({...record,insulatorDates:undefined,insulatorYear:undefined,insulatorKinds:{load:'유리애자'}}),'부하측 기존 종류: 유리애자');
assert.match(M.label(record),/전원측 2024년 5월 · 기존 종류: 자기애자 \/ 부하측 기존 종류: 폴리머애자/);
for(const invalid of [{},{other:'종류'},{supply:'  '},{load:10},{load:'x'.repeat(61)},{load:'x\ny'},['text'],null])assert.throws(()=>read({...record,insulatorKinds:invalid}),/애자 종류/);
console.log('PASS separate kinds, type-only and dated records, compatibility, scene/history labels');

const makers={...record,insulatorMakers:{supply:'테스트 제조사 A',load:'테스트 제조사 B'}};
assert.deepEqual(read(prev,makers),[prev,makers]);
assert.equal(M.insulatorInfoLabel(M.scene([prev,makers],prev.lineId,1)),'전원측 2024년 5월 · 제조사: 테스트 제조사 A · 기존 종류: 자기애자 / 부하측 제조사: 테스트 제조사 B · 기존 종류: 폴리머애자 / 기존 2020년 (방향 미지정)');
assert.equal(M.insulatorInfoLabel({insulatorMakers:{load:'테스트 제조사 B'}}),'부하측 제조사: 테스트 제조사 B');
assert.throws(()=>read({...makers,insulatorMakers:{load:1}}),/애자 제조사/);
console.log('PASS maker-only data, separately preserved legacy kinds, backup and summary');
