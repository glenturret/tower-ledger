const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const window={LedgerModel:require('./dist/model.js')};
vm.runInNewContext(fs.readFileSync('dist/tower3d.js','utf8').replace('root.Tower3D = {mount};','root.Tower3D = {mount,buildTower};'),{window});
const build=window.Tower3D.buildTower;
for(const [insulatorType,discs] of [['내장',14],['현수',11]]){
 for(const [supply,load] of [[1,2],[2,1],[2,2],[1,1],[0,1]]){
  for(const conductorCount of [1,2,4]){
   const opts={insulatorType,stringSides:{...(supply?{supply}:{}),load},conductorCount};
   const {parts}=build(opts);
   const glass=parts.filter(p=>p.disc&&p.color[0]==='#103f47');
   assert.equal(glass.filter(p=>p.points[0][2]>0).length,6*supply*discs);
   assert.equal(glass.filter(p=>p.points[0][2]<0).length,6*load*discs);
   for(const sign of [-1,1]){
    const span=parts.filter(p=>p.color[0]==='#395362' && p.points.length===2 && p.points.some(point=>point[2]===sign*150));
    assert.equal(span.length,6*(sign>0&&!supply?0:conductorCount));
   }
  }
 }
}
const legacy=build({insulatorType:'현수',stringCount:2,stringArrangement:'V'});
assert.equal(legacy.parts.filter(p=>p.disc&&p.color[0]==='#103f47').length,132);
console.log('PASS 3D insulator geometry on both directions in tension and suspension, real conductor strand counts, and legacy V');
