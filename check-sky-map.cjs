const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('dist/sky-providers.js','utf8');
const date=vm.runInNewContext(source+';imageDateText'),now=new Date(2027,0,2);
const hit=value=>[{attributes:{'DATE (YYYYMMDD)':value}}];
assert.equal(date(hit('20201025'),now),'촬영 2020.10 · 6년 전 사진');
assert.equal(date(hit('20260601'),now),'촬영 2026.06');
for(const none of [hit('Null'),[],undefined])assert.equal(date(none,now),'');

// Kakao rotation: a stand-in SDK with the same plane (2.5 units per metre, 2^(level-3) m per pixel).
const node=()=>({style:{setProperty(k,v){this[k]=v}},children:[],classList:{contains:()=>false},append(){},replaceChildren(){}});
const listeners={},container={...node(),clientWidth:400,clientHeight:600,setPointerCapture(){},
 getBoundingClientRect:()=>({left:0,top:0,width:400,height:600}),addEventListener:(type,fn)=>{listeners[type]=fn}};
class LatLng{constructor(a,b){this.a=a;this.b=b}getLat(){return this.a}getLng(){return this.b}toCoords(){return new Coords(this.b,this.a)}}
class Coords{constructor(x,y){this.x=x;this.y=y}getX(){return this.x}getY(){return this.y}toLatLng(){return new LatLng(this.y,this.x)}}
class Map_{constructor(_,o){this.c=o.center;this.l=o.level;assert.equal(o.draggable,false)}getLevel(){return this.l}setLevel(l){this.l=l}setCenter(c){this.c=c}relayout(){}}
const frames=[],window={kakao:{maps:{LatLng,Coords,Map:Map_,MapTypeId:{},event:{addListener(){}}}}};
const make=vm.runInNewContext(source+';kakaoEngine',{window,document:{createElement:node},AbortController,performance,
 requestAnimationFrame:fn=>frames.push(fn),cancelAnimationFrame(){}});
const picks=[],turns=[];
const map=make(container,{center:{lat:1000,lng:1000},level:3},{onPick:p=>picks.push(p)},v=>turns.push(v));
let clock=0;
const fire=(type,id,x,y)=>listeners[type]({type,pointerId:id,pointerType:'touch',button:0,clientX:200+x,clientY:300+y,timeStamp:clock+=20,target:{closest:()=>null}});
const tap=(x,y)=>{clock+=1000;fire('pointerdown',9,x,y);fire('pointerup',9,x,y);return picks.at(-1)};
const near=(a,b)=>assert.ok(Math.hypot(a.lat-b.lat,a.lng-b.lng)<1e-6,JSON.stringify([a,b]));
function two(angles,radii){
 const spot=i=>{const a=angles[0]+(angles[1]-angles[0])*i/20,r=radii[0]+(radii[1]-radii[0])*i/20,c=Math.cos(a*Math.PI/180)*r,s=Math.sin(a*Math.PI/180)*r;return [[40-c,30-s],[40+c,30+s]]};
 clock+=1000;spot(0).forEach((p,i)=>fire('pointerdown',i,...p));
 for(let i=1;i<=20;i++){spot(i).forEach((p,k)=>fire('pointermove',k,...p));frames.splice(0).forEach(fn=>fn(clock));}
 spot(20).forEach((p,i)=>fire('pointerup',i,...p));
}
const anchor=tap(40,30);
near(anchor,{lat:1000-75,lng:1000+100});
two([0,4],[80,80]);assert.equal(map.bearing(),0,'small twists while pinching are ignored');
two([0,90],[80,80]);
assert.ok(map.bearing()<-70&&turns.length);
near(tap(40,30),anchor);
two([0,0],[80,40]);assert.equal(map.level(),4);
map.north();assert.equal(map.bearing(),0);
// A very fast flick glides, but only about a screen.
const from=map.center();clock+=1000;fire('pointerdown',7,0,0);
for(let i=1;i<=4;i++){clock-=19;fire('pointermove',7,i*50,0);}
clock-=19;fire('pointerup',7,200,0);
let at=performance.now();for(let i=0;i<400&&frames.length;i++)frames.splice(0).forEach(fn=>fn(at+=16));
assert.equal(frames.length,0,'glide stops');
const pixels=Math.abs(map.center().lng-from.lng)/5;
assert.ok(pixels>150&&pixels<1000,'flick moved '+pixels+'px');
console.log('PASS imagery date label; Kakao two-finger rotation keeps the touched point, pinch changes level, small twist ignored, north reset, flick limited');
