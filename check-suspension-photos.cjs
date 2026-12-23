const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),M=require('./dist/model.js');
const app=fs.readFileSync('dist/app.js','utf8'),html=fs.readFileSync('dist/index.html','utf8');
const nodes=new Map();
function node(){return {children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},setAttribute(k,v){this[k]=v},get childElementCount(){return this.children.length},showModal(){this.open=true},click(){}}}
const $=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
const oldPhoto='data:image/jpeg;base64,/9j/2Q==';
let saved={id:'old',lineId:M.LINES[0].id,tower:1,part:'애자련',status:'등록',insulatorType:'현수',stringCount:2,note:'',land:[],photos:[oldPhoto,oldPhoto],photoPositions:['upperSupply','upperLoad'],createdAt:'2026-12-20T00:00:00Z'};
const ctx=vm.createContext({M,$,document:{createElement:node},Image:function(){},latest:()=>saved,line:()=>({name:'test'}),tower:1,equipmentName:p=>p,pinStatus:(r,n)=>n?'photo':'empty',photoTimeLabel:()=>'',records:[],lineId:M.LINES[0].id,crypto:{randomUUID:()=> 'new'},compress:async()=> 'data:image/jpeg;base64,AAAA',saving:false,transaction:async(_,__,fn)=>fn({objectStore:()=>({add:r=>saved=r})}),render(){},showPhoto(){}});
vm.runInContext(app.slice(app.indexOf('const insulatorLevels'),app.indexOf('function renderHistory'))+app.slice(app.indexOf('function openStringPhotos('),app.indexOf('function validLineConductors('))+';this.open=openStringPhotos;this.save=savePinPhoto;this.count=insulatorPhotoCounts;this.groups=insulatorPhotoGroups;',ctx);
(async()=>{
ctx.open(0);
assert.equal($('pinRows').children.length,1);
const row=$('pinRows').children[0];
assert.equal(row.children[0].textContent,'상단');
assert.equal(row.children[2].children.length,2);
await ctx.save('upperCommon',{},0);
assert.deepEqual(Array.from(saved.photoPositions),['upperSupply','upperLoad','upperCommon']);
assert.deepEqual(Array.from(ctx.count(true,saved.photoPositions)),[2,0,0]);
assert.deepEqual(Array.from(ctx.count(false,['upperCommon','middleSupply'])),[0,1,0]);
assert.equal(JSON.stringify(M.validate({format:'tower-ledger',version:5,records:[saved]})[0]),JSON.stringify(saved));
saved={...saved,insulatorType:'내장'};
ctx.open(0);
assert.deepEqual($('pinRows').children.map(r=>r.children[0].textContent),['상단 전원','상단 부하','상단 (기존 현수 사진)']);
assert.equal($('pinRows').children[2].children[1].className,'pinThumbs');
const rows=[
{lineId:ctx.lineId,tower:9,part:'부지',land:['두룹'],createdAt:'2026-12-20'},
{lineId:ctx.lineId,tower:9,part:'부지',land:[],createdAt:'2026-12-21'},
{lineId:ctx.lineId,tower:3,part:'부지',land:['두룹','칡넝쿨'],createdAt:'2026-12-20'},
{lineId:ctx.lineId,tower:5,part:'부지',land:['두룹'],createdAt:'2026-12-20'},
{lineId:ctx.lineId,tower:8,part:'부지',land:['대나무'],createdAt:'2026-12-20'},
{lineId:'other',tower:1,part:'부지',land:['두룹'],createdAt:'2026-12-20'}];
ctx.records=rows;
vm.runInContext(app.slice(app.indexOf('function renderLineVegetation('),app.indexOf('function renderSceneSummary('))+';renderLineVegetation()',ctx);
assert.equal($('lineDureupTitle').textContent,'두룹 모아보기 · 2기');
assert.deepEqual($('lineDureupList').children[0].children.map(n=>n.textContent),['3호','5호']);
assert.equal($('lineVineTitle').textContent,'칡넝쿨 모아보기 · 1기');
assert.equal($('lineBambooTitle').textContent,'대나무 모아보기 · 1기');
assert.match(html,/id="lineDureupList"/);
console.log('PASS suspension quick photo rows, mixed old/new photos preserved, common validation, tension restored, per-line latest dureup list');
})().catch(e=>{console.error(e);process.exitCode=1});
