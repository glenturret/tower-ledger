const assert=require('node:assert/strict');
const M=require('./dist/model.js'),D=require('./dist/scene.js');
const base={id:'base',lineId:M.LINES[0].id,tower:1,part:'애자련',status:'등록',insulatorType:'내장',stringCount:3,insulatorYear:2020,note:'',land:[],photos:['data:image/jpeg;base64,/9j/2Q=='],createdAt:'2026-12-19T00:00:00Z'};
const read=(...records)=>M.validate(JSON.parse(JSON.stringify({format:'tower-ledger',version:5,records})));
for(const [supply,load] of [[1,2],[2,1],[2,2],[1,1],[undefined,2]])for(const conductorCount of [1,2,4]){
 const record={...base,id:'next',createdAt:'2026-12-19T01:00:00Z',stringSides:{...(supply?{supply}:{}),load},conductorCount,insulatorDates:{supply:{year:2023,month:6},load:{year:2024}}};
 const [old,restored]=read(base,record);assert.deepEqual(old,base);assert.deepEqual(restored,record);
 const s=M.scene([old,restored],base.lineId,1);
 assert.deepEqual(s.stringSides,record.stringSides);
 assert.equal(s.conductorCount,conductorCount);
 const diagram=D.diagram(s),inset=D.directionalStrings(s);
 assert.equal((diagram.match(/data-string-side="supply"/g)||[]).length,6*(supply||0));
 assert.equal((diagram.match(/data-string-side="load"/g)||[]).length,6*load);
 assert.equal(inset.match(/data-kind="side-string"/g).length,(supply||0)+load);
 assert.equal(inset.match(/data-kind="conductor-wire"/g).length,conductorCount);
 assert.match(M.label(restored),/2023년 6월/);
 assert.match(M.label(restored),/기존 3련 \(방향 미지정\)/);
}
for(const stringSides of [{},{supply:0},{load:'2'},{load:3},{other:1},[1],null])assert.throws(()=>read({...base,stringSides}));
for(const conductorCount of [0,3,6,'4',null])assert.throws(()=>read({...base,conductorCount}));
assert.equal(D.directionalStrings(base),'');
console.log('PASS independent string counts, distinct wire bundles, preserved photos/dates, and legacy backup');
