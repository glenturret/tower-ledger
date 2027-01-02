const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const source=fs.readFileSync('dist/sky-providers.js','utf8');
async function run(first, refreshed, touched=false) {
 const points=[], handlers={}; let watch;
 const els=new Map();
 const mock=()=>({attrs:{},style:{},textContent:'',disabled:false,setAttribute(k,v){this.attrs[k]=v},hasAttribute(k){return k in this.attrs},removeAttribute(k){delete this.attrs[k]},append(){},replaceChildren(){},addEventListener(name,fn){this[name]=fn}});
 const el=id=>{if(!els.has(id))els.set(id,mock());return els.get(id)};
 const form=el('form');form.querySelectorAll=()=>[el('go')];form.requestSubmit=()=>{handlers.load=form.onsubmit({preventDefault(){}})};
 const fail={code:1}, pos=accuracy=>({coords:{latitude:35.1,longitude:128.1,accuracy},timestamp:200});
 const frame={peekLedgerPosition:()=>first==null?null:pos(first),readLedgerPosition:()=>Promise.resolve().then(()=>{if(touched)el('esriMap').pointerdown();if(first==null)throw fail; return pos(first);}),startLedgerWatch(fn){watch=fn;return ()=>{}}};
 const window={frameElement:frame,L:{esri:{Vector:{}}},addEventListener(){}};
 const document={getElementById:el,querySelector:()=>form,hidden:false,createElement:()=>({...mock(),getContext:()=>null}),addEventListener(){}};
 const c=vm.createContext({window,document,console,ResizeObserver:class{observe(){}},setTimeout:()=>1,clearTimeout(){},AbortController,fetch:async url=>({ok:true,json:async()=>url.includes('config')?{apiKey:'TEST_ONLY'}:{}}),setupLocations:()=>({}),setupSearch(){},setupTrails:()=>({restore(){},isBusy(){},receive(){},signal(){}}),mockEngine:(_,view)=>{let cur=view; points.push(view);return {attach:()=>({remove(){},raise(){}}),drawTrail(){},show(v){cur=v;points.push(v);},level:()=>cur.level,center:()=>cur.center};}});
 vm.runInContext(source+'\nesriEngine=mockEngine; setupProviders([]);',c);
 el('esriTab').onclick();await handlers.load;await new Promise(setImmediate);
 if(refreshed!=null)watch(pos(refreshed));
 return points.map(p=>p.level);
}
(async()=>{
 assert.deepEqual(await run(12),[0,0]);
 assert.deepEqual(await run(900,20),[5,5,0]);
 assert.deepEqual(await run(null),[5]);
 assert.deepEqual(await run(900,20,true),[5]);
 console.log('PASS cached precise fix opens at max zoom; coarse improves; denied opens local overview; gestures cancel automatic movement');
})().catch(err=>{console.error(err);process.exitCode=1});
