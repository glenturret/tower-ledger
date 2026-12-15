const assert=require('node:assert/strict');
const M=require('./dist/model.js'), D=require('./dist/scene.js');
const base={id:'g',lineId:M.LINES[0].id,tower:28,part:'가공지선',status:'등록',note:'',land:[],photos:[],createdAt:'2026-11-17T00:00:00Z',groundWires:{count:1,position:'중앙',single:'OPGW',direction:'1호→2호 정방향'}};
const restore=r=>M.validate({format:'tower-ledger',version:5,records:[{...base,...r}]})[0];
assert.match(M.label(restore({groundDamper1:7})),/방향 미지정 댐퍼 7개/);
for(const key of M.GROUND_KEYS){
  assert.equal(restore({[key]:0})[key],0);
  assert.throws(()=>restore({[key]:-1}));
}
assert.equal(restore({}).groundDamper1Load,undefined);
assert.match(D.diagram({towerNumber:28,ballCount:2}),/28호 → 29호/);
assert.match(D.diagram({towerNumber:86,nextTower:'인출측',ballCount:1}),/86호 → 인출측/);
const state=M.scene([{...base,part:'애자련',supportCount1:4,supportCount2:2}],base.lineId,28);
assert.equal(D.diagram(state).match(/data-support=/g).length,6);
