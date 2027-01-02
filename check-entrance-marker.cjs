const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('dist/sky-trails.js','utf8');
const html=fs.readFileSync('dist/skyview.html','utf8');
const providers=fs.readFileSync('dist/sky-providers.js','utf8');
const prefix='tower-ledger:map:entrance:v1:', k=(id,n)=>prefix+JSON.stringify([id,n]);
const storage={};Object.defineProperties(storage,{getItem:{value:key=>storage[key]||null},setItem:{value:(key,val)=>storage[key]=val},removeItem:{value:key=>delete storage[key]}});
const route={version:1,points:[{lat:35,lng:128},{lat:35.0008,lng:128.0008}]};
let routeWrites=0, allow=true;
function setup(){
 const els=new Map(),events={},activeMarkers=new Set(),centers=[],routes=[];let visible=true,gps={point:{lat:35.002,lng:128.002},accuracy:10};
 function node(){return {value:'',hidden:false,disabled:false,open:false,attrs:{},children:[],textContent:'',parentNode:null,setAttribute(k,v){this.attrs[k]=v},append(...children){for(const el of children){if(el.parentNode)el.parentNode.children=el.parentNode.children.filter(x=>x!==el);el.parentNode=this;this.children.push(el);}},insertBefore(el,before){this.append(el);},replaceChildren(...c){this.children=[];this.value='';this.append(...c);},focus(){this.focused=true},addEventListener(k,v){this[k]=v}};}
 const el=id=>{if(!els.has(id))els.set(id,node());return els.get(id)};
 el('trailControls').append(el('trailTargets'),el('trailStatus'));
 el('trailTargets').append(el('trailLine'),el('trailNumber'));
 const map={trail(g){routes.push(g)},fitTrail(){},getLevel:()=>3,zoom(){},setCenter(p){centers.push(p)},overlay(point,content){const marker={point,content,setMap(){activeMarkers.delete(marker)}};activeMarkers.add(marker);return marker;}};
 const db={transaction(){const tx={objectStore(){return {get(){const req={result:route};queueMicrotask(()=>tx.oncomplete());return req;},put(){routeWrites++;throw Error('must not modify route')}}}};return tx;}};
 const indexedDB={open(){const request={result:db};queueMicrotask(()=>request.onsuccess());return request;}};
 const document={body:{classList:{toggle(){}}},getElementById:el,createElement:node,addEventListener(k,v){events[k]=v},hidden:false};
 const locations={isVisible:()=>visible,point:()=>undefined,cancel(){}};
 const window={addEventListener(){},confirm:()=>allow};
 const c=vm.createContext({document,window,localStorage:storage,indexedDB,Option:class{constructor(text,value){this.text=text;this.value=value}},map,locations,lines:[{id:'test-a',name:'가상 선로 A',first:1,last:2},{id:'test-b',name:'가상 선로 B',first:1,last:2}],startGps(){},readEntranceGps:()=>Promise.resolve(gps)});
 vm.runInContext(source+'\nvar trails=setupTrails(map,lines,locations,startGps,readEntranceGps);',c);
 return {el,trails:c.trails,activeMarkers,centers,routes,setVisible(value){visible=value;events['ledger:line-visibility']()},setGps(v){gps=v}};
}
const flush=()=>new Promise(setImmediate);
const saved=()=>JSON.parse(storage[k('test-a',1)]||'null');
(async()=>{
 const t=setup(),{el,trails,activeMarkers}=t;
 el('entranceMode').onclick();assert.equal(el('trailCard').hidden,false);assert.equal(el('trailTargets').parentNode,el('trailCardTargets'));
 trails.select('test-a',1);await flush();assert.equal(el('entryPick').hidden,false);
 el('entryPick').onclick();assert.equal(trails.isBusy(),true);assert.equal(el('entrySave').disabled,true);
 el('entrySave').onclick();assert.equal(saved(),null);
 assert.equal(trails.pickEntrance({lat:35.001,lng:128.001}),true);assert.equal(saved(),null);
 el('entrySave').onclick();assert.deepEqual(saved(),{lat:35.001,lng:128.001});assert.equal(trails.isBusy(),false);
 assert.ok([...activeMarkers].some(m=>m.content.textContent==='입구 1'));
 assert.equal(el('trailFit').hidden,false);assert.equal(el('trailEntrance').hidden,false);el('trailEntrance').onclick();
 assert.equal(t.centers.at(-1).lat,35.001);
 assert.equal(routeWrites,0);
 el('entryPick').onclick();trails.pickEntrance({lat:35.003,lng:128.003});allow=false;el('entrySave').onclick();assert.equal(saved().lat,35.001);el('entryCancel').onclick();allow=true;
 el('entryGps').onclick();await flush();assert.equal(el('entrySave').disabled,false);el('entrySave').onclick();assert.equal(saved().lat,35.002);
 el('entryPick').onclick();trails.pickEntrance({lat:35.009,lng:128.009});el('entryCancel').onclick();assert.equal(saved().lat,35.002);
 t.setVisible(false);assert.ok(![...activeMarkers].some(m=>m.content.textContent==='입구 1'));t.setVisible(true);
 assert.ok([...activeMarkers].some(m=>m.content.textContent==='입구 1'));
 const reopened=setup();reopened.el('entranceMode').onclick();reopened.trails.select('test-a',1);await flush();assert.ok([...reopened.activeMarkers].some(m=>m.content.textContent==='입구 1'));
 reopened.el('entryDelete').onclick();assert.equal(saved(),null);assert.equal(routeWrites,0);
 assert.equal(reopened.el('trailFit').hidden,false);
 reopened.el('trailMode').onclick();assert.equal(reopened.el('trailTargets').parentNode,reopened.el('trailControls'));
 for(const id of ['entranceMode','entryPick','entryGps','entryDelete','entrySave','entryCancel','entranceHelp','trailCardTargets'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 assert.equal((providers.match(/content\.classList\.contains\('entrance-pin'\)/g)||[]).length,4);
 assert.match(providers,/if\(!trails\.pickEntrance\(point\)\)towerPick\(point\)/);
 console.log('PASS entry-only save, cancel, replace confirmation, GPS, line filtering, reload, deletion; route untouched; all map engines support markers');
})().catch(e=>{console.error(e);process.exitCode=1})
