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

// This exception must never apply to another line or adjacent tower.
const target=M.scene([],'uiryeong-hadongthermal',85,4);
assert.equal(target.specialAviationLayout,true);
for(const [line,tower] of [['uiryeong-hadongthermal',84],['uiryeong-hadongthermal',86],['other',85]]){
  const other=M.scene([],line,tower,4);
  assert.equal(other.specialAviationLayout,false);
  assert.equal(buildTower({...fixture,...other,lampUnits:fixture.lampUnits}).lamps.length,3);
}
for(const state of [target,{...target,...fixture},{...target,lightIntensity:'고광도'}]){
  const svg=S.diagram(state);
  const rows=[...svg.matchAll(/data-lamp-row="(\d)"/g)].map(m=>Number(m[1]));
  assert.deepEqual(rows,[1,2,2,3,3,4,4]);
  assert.equal((svg.match(/data-lamp="/g)||[]).length,7);
  const special=buildTower(state);
  assert.equal(special.lamps.length,7);
  assert.deepEqual(Array.from(special.lamps.map(x=>x.point[1])),[99.7,74.7,74.7,50.7,50.7,28.7,28.7]);
  assert.equal(new Set(special.lamps.map(x=>x.key)).size,7);
  assert.ok(special.lamps[1].point[0]<0&&special.lamps[2].point[0]>0);
}
assert.ok(buildTower(target).lamps.every(l=>l.intensity==='미등록'));
assert.ok(buildTower({...target,lightIntensity:'고광도'}).lamps.every(l=>l.intensity==='고광도'));
console.log('PASS only target tower has seven lights, 1/2/2/2 in both view modes');
// Seven individually saved intensities; no derived value overwrites explicit unknown.
const individual=Object.fromEntries(M.SPECIAL_LAMP_KEYS.map((key,i)=>[key,['저광도','중광도','고광도','','저광도','중광도','고광도'][i]]));
const oldPhoto='data:image/jpeg;base64,YQ==';
const r={id:'lamp85',lineId:'uiryeong-hadongthermal',tower:85,part:'항공등',note:'',status:'등록',land:[],photos:Array(8).fill(oldPhoto).concat(Array(7).fill(oldPhoto)),photoPositions:Array(8).fill('upperSupply').concat(M.SPECIAL_LAMP_KEYS),createdAt:'2026-12-23T00:00:00Z',specialLampUnits:individual,lampUnits:{upperSupply:'고광도',upperLoad:'',lowerSupply:'',lowerLoad:''}};
const validated=M.validate({format:'tower-ledger',version:5,records:[r]});
assert.deepEqual(validated[0].specialLampUnits,individual);
assert.equal(validated[0].photos.length,15);
assert.throws(()=>M.validate({format:'tower-ledger',version:5,records:[{...r,tower:84}]}));
const saved=M.scene(validated,r.lineId,85,4);
const seven=buildTower(saved).lamps;
assert.deepEqual(Array.from(seven,l=>l.intensity),['저광도','중광도','고광도','미등록','저광도','중광도','고광도']);
const specialSvg=S.diagram(saved);
for(const colorClass of ['specialLampLow','specialLampMedium','specialLampHigh','specialLampUnknown'])assert.match(specialSvg,new RegExp(colorClass));
assert.match(specialSvg,/class="aviationHalo"[^>]*r="13"/);
assert.match(specialSvg,/class="aviationHalo"[^>]*r="22"/);
assert.match(specialSvg,/class="aviationHalo"[^>]*r="32"/);
assert.equal(buildTower({...saved,specialLampUnits:{...individual,[M.SPECIAL_LAMP_KEYS[0]]:'미설치'}}).lamps.length,6);
assert.equal(M.SPECIAL_LAMP_KEYS.length,7);
console.log('PASS individual intensities, legacy photos, backup validation, and distinct orange-red brightness');

// Eco finish is light yellow-green across all modeled views, not the old olive.
const green={towerPaintColor:'친환경',towerNumber:1,nextTower:'2호',conductorCount:4};
const greenSvg=S.diagram(green);
for(const shade of ['#769a42','#acd36e','#d9efad']){
  assert.ok(greenSvg.includes(shade));
  assert.ok(buildTower(green).parts.some(p=>Array.isArray(p.color)&&p.color.includes(shade)));
  assert.ok(!S.diagram({towerPaintColor:'은분'}).includes(shade));
}
assert.doesNotMatch(greenSvg,/#424632|#657048|#99a47b/);
assert.match(greenSvg,/class="dayElevation"/);
assert.match(S.diagram({towerPaintColor:'항공도장'}),/class="nightElevation"/);
console.log('PASS light lime finish in front, span, 3D; other paint finishes unchanged');
