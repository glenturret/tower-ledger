const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync('dist/index.html','utf8');
// The map dialog opens from the tower screen too, so it must not sit inside a section that gets hidden.
assert.ok(html.indexOf('<dialog id="skyDialog"')>html.indexOf('</main>'));
const store={};Object.defineProperties(store,{getItem:{value:k=>store[k]??null},setItem:{value:(k,v)=>{store[k]=String(v)}}});
function node(){return {textContent:'',dataset:{},children:[],disabled:false,append(...c){this.children.push(...c)},replaceChildren(...c){this.children=c}}}
const els={},el=id=>els[id]||=node();
let fixes=[],answer=true,asked='',said='';
const c=vm.createContext({localStorage:store,document:{getElementById:el,createElement:node},window:{addEventListener(){}},setTimeout,clearTimeout,
 navigator:{geolocation:{watchPosition(ok,fail){setImmediate(()=>fixes.forEach(f=>f.code?fail(f):ok({coords:{latitude:f[0],longitude:f[1],accuracy:f[2]},timestamp:Date.now()+(f[3]||0)})));return 1},clearWatch(){}}},
 M:{LINES:[{id:'a',name:'가상 선로',start:1,end:9,count:9}]},lineId:'a',tower:5,current:'towerView',skyEditor:false,
 toast:m=>{said=m},ask:async(_,m)=>{asked=m;return answer},filterTowerGrid(){}});
vm.runInContext(fs.readFileSync('dist/quick-place.js','utf8')+';QuickPlace.render()',c);
const buttons=()=>{const out=[];(function walk(n){for(const k of n.children){if(k.onclick)out.push(k);walk(k)}})(el('placeCard'));return out};
const press=async text=>{const b=buttons().find(v=>v.textContent.includes(text));assert.ok(b,text);b.onclick();await new Promise(r=>setTimeout(r,40))};
const pin=(kind,n)=>store['tower-ledger:'+(kind==='tower'?'preview:location':'map:entrance')+':v1:'+JSON.stringify(['a',n])];
(async()=>{
 // Arrival: one tap, no tower chosen. Later the tower screen offers it.
 fixes=[[35,128,30],[35.0001,128.0001,6]];
 el('stampEntrance').onclick({currentTarget:el('stampEntrance')});await new Promise(r=>setTimeout(r,40));
 assert.equal(pin('entrance',5),undefined);
 fixes=[[35.003,128,99,-60000],[35.003,128.001,7]]; // the stale cached fix is ignored
 await press('철탑 밑');assert.equal(pin('tower',5),'[35.003,128.001]');
 answer=false;await press('5호 입구로 저장');assert.equal(pin('entrance',5),undefined,'cancel saves nothing');
 answer=true;await press('5호 입구로 저장');assert.equal(pin('entrance',5),'{"lat":35.0001,"lng":128.0001}');
 assert.ok(!buttons().some(b=>b.textContent.includes('입구로 저장')),'no offer once registered');
 c.tower=6;c.QuickPlace;vm.runInContext('QuickPlace.render()',c);
 answer=false;await press('철탑 밑');assert.match(asked,/5호 위치와 거의 같은/);answer=true;
 c.tower=5;await press('철탑 밑');assert.match(asked,/이미 등록된 위치/);
 c.tower=6;fixes=[{code:1}];await press('철탑 밑');assert.match(said,/권한/);assert.equal(pin('tower',6),undefined);
 console.log('PASS one-tap entrance now and tower later, best GPS fix, cancel, replace and wrong-number warnings, denied GPS');
})().catch(e=>{console.error(e);process.exitCode=1});
