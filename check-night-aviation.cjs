const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const M=require('./dist/model.js'),S=require('./dist/scene.js');
const window={LedgerModel:M};
vm.runInNewContext(fs.readFileSync('dist/tower3d.js','utf8').replace('root.Tower3D = {mount};','root.Tower3D = {mount,buildTower,draw};'),{window,devicePixelRatio:2});
const {buildTower,draw}=window.Tower3D;
const fixture={towerPaintColor:'항공도장',lampUnits:{upperSupply:'고광도',upperLoad:'중광도',lowerSupply:'저광도',lowerLoad:'미설치'},insulatorType:'내장',stringCount:2};
const diagram=S.diagram(fixture);
assert.match(diagram,/class="nightElevation"/);
assert.match(diagram,/data-kind="stars"/);
assert.match(diagram,/#091525/);
for(const finish of [undefined,'친환경','은분']){
  const day=S.diagram({...fixture,towerPaintColor:finish});
  assert.match(day,/class="dayElevation"/);
  assert.match(day,/#b9dff2/);
  assert.doesNotMatch(day,/data-kind="stars"|nightTerrain/);
  assert.match(day,/data-lamp="upperSupply"/);
  assert.equal(buildTower({...fixture,towerPaintColor:finish}).aviation,false);
}
assert.equal(buildTower(fixture).aviation,true);

assert.match(diagram,/data-lamp="upperSupply"[^]*?whiteLamp[^]*?fill="#ffffff"/);
assert.match(diagram,/data-lamp="upperLoad"[^]*?warmLamp[^]*?fill="#ff542f"/);
assert.match(diagram,/data-lamp="lowerSupply"/);
assert.doesNotMatch(diagram,/data-lamp="lowerLoad"/);
assert.doesNotMatch(S.diagram({lightIntensity:'고광도'}),/class="aviationPulse/);
assert.match(S.diagram({lightIntensity:'고광도'}),/위치 미확인/);
const model=buildTower(fixture);
assert.equal(buildTower({}).lamps.length,0);
assert.equal(model.lamps.length,3);
assert.ok(model.lamps.find(l=>l.key==='upperSupply').point[2]>0);
assert.ok(model.lamps.find(l=>l.key==='upperLoad').point[2]<0);
assert.ok(model.lamps.find(l=>l.key==='lowerSupply').point[1]<model.lamps.find(l=>l.key==='upperSupply').point[1]);
const skyStops=[];
const ctx=new Proxy({createLinearGradient:(...args)=>({addColorStop(offset,color){if(args[0]===0&&args[1]===0&&args[2]===0&&args[3]===430)skyStops.push(color)}})},{get(t,k){return t[k]??(()=>{})}});
const canvas={clientWidth:390,clientHeight:430,getContext:()=>ctx};
function project(yaw){
  let lights;
  assert.equal(draw(canvas,model,{yaw,pitch:9,zoom:1,panX:0,panY:0},value=>lights=value).length>0,true);
  assert.ok(lights.every(l=>l.xy.every(Number.isFinite)));
  return lights;
}
assert.notDeepEqual(project(34).map(l=>l.xy),project(120).map(l=>l.xy));
assert.ok(skyStops.includes('#081324'));
skyStops.length=0;
draw(canvas,buildTower({...fixture,towerPaintColor:'은분'}),{yaw:34,pitch:9,zoom:1,panX:0,panY:0},()=>{});
assert.ok(skyStops.includes('#a6d4ec'));
assert.ok(!skyStops.includes('#081324'));

const css=fs.readFileSync('dist/style.css','utf8');
assert.match(css,/\.whiteLamp\s*\{--lamp-color:#fff/);
assert.match(css,/\.warmLamp\s*\{--lamp-color:#ff542f/);
assert.match(css,/animation:aviationPulse 2\.4s/);
assert.match(css,/prefers-reduced-motion:reduce\)\{\.aviationPulse\{animation:none/);
assert.match(diagram,/class="aviationHalo"[^>]*r="24"/);
assert.match(diagram,/class="aviationLens"[^>]*r="8.5"/);
assert.match(css,/0 0 34px 8px var\(--lamp-glow\)/);
console.log('PASS paint-dependent night/day backgrounds and projected lamps: high white, medium/low red-orange, absent off, rotation, tap targets, reduced motion');
