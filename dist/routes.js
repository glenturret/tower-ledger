// Each walk keeps its tower identity even when the user visits another tower.
let walk=null, gpsWatch=null, closingWalk=false, routeMessage='', routeGap=false;
const routeElement=id=>document.getElementById(id);

function drawWalk(points){
  const canvas=routeElement('routePlot');
  canvas.hidden=!points.length;
  routeElement('routeKey').hidden=canvas.hidden;
  if(canvas.hidden)return;
  const ctx=canvas.getContext('2d'), origin=points[0];
  const longitudeScale=Math.cos(origin.lat*Math.PI/180);
  const xy=points.map(p=>[(p.lon-origin.lon)*longitudeScale,origin.lat-p.lat]);
  let left=0,right=0,top=0,bottom=0;
  for(const [x,y] of xy){
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  const scale=Math.min(584/Math.max(right-left,0.0001),264/Math.max(bottom-top,0.0001));
  const pixels=xy.map(([x,y])=>[320+(x-(left+right)/2)*scale,160+(y-(top+bottom)/2)*scale]);
  ctx.clearRect(0,0,640,320);ctx.beginPath();
  pixels.forEach(([x,y],i)=>{if(!i||points[i].gap)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
  ctx.strokeStyle='#216953';ctx.lineWidth=5;ctx.stroke();
  for(const [point,color,radius] of [[pixels[0],'#16704b',9],[pixels.at(-1),'#c65119',5]]){
    ctx.beginPath();ctx.arc(...point,radius,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
  }
}

function renderRoutes(){
  const mine=walk&&walk.lineId===lineId&&walk.tower===tower;
  routeElement('routeStart').hidden=!!mine;
  routeElement('routeStart').disabled=!!walk;
  routeElement('routeEnd').hidden=!mine;
  routeElement('routeEnd').disabled=closingWalk;
  const picker=routeElement('routeChoice'), selected=picker.value;
  const saved=records.filter(r=>r.part==='진입로'&&r.points?.length&&r.id!==walk?.id&&r.lineId===lineId&&r.tower===tower).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  picker.replaceChildren(...saved.map(r=>new Option(stamp(r.createdAt)+(r.finished?'':' · 중간 기록'),r.id)));
  if(saved.some(r=>r.id===selected))picker.value=selected;
  routeElement('routePicker').hidden=!!mine||!saved.length;
  const points=(mine?walk:saved.find(r=>r.id===picker.value))?.points||[];
  routeElement('routeStatus').textContent=mine?routeMessage:walk?'다른 철탑에서 기록 중 · '+M.LINES.find(l=>l.id===walk.lineId).name+' '+walk.tower+'호':saved.length?'저장된 진입로 '+saved.length+'개':'저장된 진입로가 없습니다.';
  drawWalk(points);
}
function stopGPS(){
  if(gpsWatch!==null)navigator.geolocation.clearWatch(gpsWatch);
  gpsWatch=null;
}
async function checkpoint(record){
  const snapshot={...record,points:record.points.slice()};
  await transaction('records','readwrite',tx=>tx.objectStore('records').put(snapshot));
  const index=records.findIndex(r=>r.id===snapshot.id);
  if(index<0)records.push(snapshot);else records[index]=snapshot;
}
routeElement('routeChoice').onchange=renderRoutes;
document.addEventListener('visibilitychange',()=>{if(document.hidden&&walk)routeGap=true;});
routeElement('routeStart').onclick=()=>{
  if(walk)return;
  if(!navigator.geolocation)return toast('이 브라우저에서 GPS를 사용할 수 없습니다.');
  const record={id:crypto.randomUUID(),lineId,tower,part:'진입로',status:'등록',land:[],photos:[],note:'',createdAt:new Date().toISOString(),points:[],finished:false};
  walk=record;routeGap=false;routeMessage='현재 위치를 기다리는 중입니다. 위치 접근을 허용해주세요.';renderRoutes();
  try{
    gpsWatch=navigator.geolocation.watchPosition(async location=>{
      if(walk!==record||closingWalk)return;
      const {latitude:lat,longitude:lon,accuracy}=location.coords,time=location.timestamp;
      if(!Number.isFinite(lat)||!Number.isFinite(lon)||!Number.isFinite(time))return;
      const prev=record.points.at(-1);
      if(accuracy>65){routeGap=true;routeMessage='GPS 정확도가 낮아 다음 위치를 기다립니다.';renderRoutes();return;}
      if(prev&&prev.lat===lat&&prev.lon===lon)return;
      record.points.push({lat,lon,time,gap:routeGap||!!prev&&time-prev.time>90000});
      routeGap=false;routeMessage='기록 중 · GPS 위치 '+record.points.length+'개';renderRoutes();
      try{await checkpoint(record);}catch{if(walk===record){routeMessage='중간 저장 실패 · 화면을 유지하고 종료 시 다시 저장하세요.';renderRoutes();}}
    },error=>{
      if(walk!==record||closingWalk)return;
      routeGap=true;
      routeMessage=error.code===1?'위치 접근이 차단됐습니다. Safari 위치 권한을 확인하세요.':'GPS 수신 대기 중 · 위치가 잡히면 기록합니다.';
      if(error.code===1){stopGPS();if(!record.points.length)walk=null;toast(routeMessage);}
      renderRoutes();
    },{enableHighAccuracy:true,maximumAge:0,timeout:20000});
  }catch{walk=null;renderRoutes();toast('GPS를 시작할 수 없습니다. 위치 권한을 확인하세요.');}
};
routeElement('routeEnd').onclick=async()=>{
  if(!walk||closingWalk)return;
  stopGPS();
  const record=walk;
  if(!record.points.length){walk=null;renderRoutes();return toast('수신한 위치가 없어 기록을 종료했습니다.');}
  closingWalk=true;renderRoutes();
  try{
    await checkpoint({...record,finished:true});
    walk=null;routeElement('routeChoice').replaceChildren();toast('이 철탑의 진입로를 저장했습니다.');
  }catch{routeMessage='저장 실패 · 종료 버튼을 눌러 다시 저장하세요.';}
  finally{closingWalk=false;renderRoutes();}
};
