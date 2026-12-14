// A normalized tower model. +Y is up, +Z faces the viewer in the forward view.
(function(root){
'use strict';
const sides = [-1,1];
const degrees = Math.PI / 180;
const clamp = (n,min,max) => Math.max(min,Math.min(n,max));
const mix = (a,b,t) => a.map((v,i) => v+(b[i]-v)*t);
const legs = [[-1,1,'A'],[-1,-1,'B'],[1,-1,'C'],[1,1,'D']];

function buildTower(state,activePair){
  const parts = [];
  const targets = [];
  const steel = ['#283f51','#60798a','#d6e4eb'];
  const eco = ['#343c24','#718153','#c3cd9e'];
  const orange = ['#94351e','#ed5827','#ffb179'];
  const white = ['#8297a0','#f4f7f7','#fff'];
  const glass = ['#14565b','#52b6ac','#d9fff9'];
  const gold = ['#9e4814','#f59923','#ffe9a5'];
  function paint(y){
    if(state.towerPaintColor==='친환경') return eco;
    if(state.towerPaintColor==='항공도장') return Math.floor(y*7/101)%2 ? white : orange;
    return steel;
  }
  function beam(a,b,width=.27,color=paint((a[1]+b[1])/2)){
    parts.push({points:[a,b],width,color});
  }
  function face(points,color){ parts.push({points,color}); }
  function label(point,text,color){ parts.push({points:[point],text,color}); }
  function footing(x,z){
    const ring = (radius,y) => legs.map(([dx,dz])=>[x+dx*radius,y,z+dz*radius]);
    const top = ring(1.55,2), bottom = ring(2,0);
    for(let i=0;i<4;i++){
      const next = (i+1)%4;
      face([bottom[i],bottom[next],top[next],top[i]],i%2?'#a5b0b4':'#7c8e94');
    }
    face(top,'#e0e5e4');
    beam([x-.9,2.1,z],[x+.9,2.1,z],.5,steel);
  }

  const four = state.towerCircuitCount===4;
  const pole = root.LedgerModel.poleType(state.towerType);
  const flanged = pole==='강관주';
  const {steelPoleProfile,tubularPoleProfile} = root.LedgerModel;
  const profile = flanged ? steelPoleProfile : tubularPoleProfile;
  const arms = four ? [[38,20],[47,22],[56,20],[67,19],[76,21],[85,19]]
                    : pole ? profile.arms : [[48,20],[66,23],[84,20]];
  function radius(y){
    if(pole) return profile.radius(y);
    return y<arms[0][0] ? 12-(y-2)*8/(arms[0][0]-2) : 4-(y-arms[0][0])*.025;
  }
  function shaft(bottom,top,baseRadius,topRadius,colors){
    const count = flanged ? 16 : 8;
    function point(i,y,r){
      const angle = i*2*Math.PI/count;
      return [Math.cos(angle)*r,y,Math.sin(angle)*r];
    }
    if(top===99 || top<=3){
      face(Array.from({length:count},(_,i)=>point(i,top,topRadius)),colors[2]);
    }
    for(let i=0;i<count;i++){
      const light = Math.cos((i+.5)*2*Math.PI/count-2.65);
      const color = colors[light>.9 ? 2 : light<-.3 ? 0 : 1];
      face([point(i,bottom,baseRadius),point(i+1,bottom,baseRadius),
            point(i+1,top,topRadius),point(i,top,topRadius)],color);
    }
  }
  if(pole){
    shaft(0,2.4,5,4.6,['#73868b','#a4b3b6','#d8dfde']);
    shaft(2.4,3,4,4,steel);
    // Keep sections short for depth sorting.
    for(let y=3;y<99;){
      const top = Math.min(y+5,99);
      shaft(y,top,radius(y),radius(top),paint(y));
      y = top;
    }
    if(flanged){
      for(const y of profile.joints){
        const width = radius(y)+.95;
        shaft(y-1.2,y-.55,radius(y),width,steel);
        shaft(y-.55,y+.55,width,width,steel);
        shaft(y+.55,y+1.2,width,radius(y),steel);
      }
    }else{
      shaft(98.5,99,1.7,1.7,steel);
    }
  }else{
    const levels = four ? [2,14,24,32,38] : [2,15,26,35,42,48];
    for(const [y] of arms){
      if(y>levels.at(-1)) levels.push(y);
      levels.push(y+(four?4:5));
      if(!four && y<84) levels.push(y+11);
    }
    const ring = y => legs.map(([x,z])=>[x*radius(y),y,z*radius(y)]);
    for(const [x,z,name] of legs){
      footing(12*x,12*z);
      label([15*x,1,15*z],name,'#244857');
    }
    // Closed cross sections and X bracing on the four faces.
    levels.forEach((y,index)=>{
      const top = ring(y);
      if(index===0) return;
      const base = ring(levels[index-1]);
      for(let i=0;i<4;i++){
        const next = (i+1)%4;
        beam(top[i],top[next],.42);
        beam(base[i],top[i],y <= 35 ? .74 : .52);
        beam(base[i],top[next],.3);
        beam(base[next],top[i],.3);
        if(y<=35){
          const middle = mix(base[i],top[next],.5);
          beam(mix(base[i],top[i],.5),middle,.18);
          beam(middle,mix(base[next],top[next],.5),.18);
          beam(middle,mix(top[i],top[next],.25),.18);
          beam(middle,mix(top[i],top[next],.75),.18);
        }
      }
    });

  }

  function cable(x,y,start,end,color){
    const point = z => [x,y-.0022*(z-start)**2,z];
    for(let i=0;i<10;i++){
      beam(point(start+(end-start)*i/10),point(start+(end-start)*(i+1)/10),.19,color);
    }
  }
  function string(a,b,count,color,scale){
    beam(a,b,.32,steel);
    const angle=Math.atan2(b[0]-a[0],a[1]-b[1]);
    const dx=scale*Math.cos(angle), dy=scale*Math.sin(angle);
    for(let j=1;j<=count;j++){
      const [x,y,z] = mix(a,b,j/(count+1));
      beam([x-dx,y-dy,z],[x+dx,y+dy,z],.48*scale,color);
      if(a[1]===b[1]) beam([x,y-scale,z],[x,y+scale,z],.45*scale,color);
      else beam([x,y,z-scale],[x,y,z+scale],.45*scale,color);
    }
  }
  function insulators(x,y){
    if(steelPoleProfile.showExample(state)){
      for(let i=1;i<=4;i++){
        const level = y-1.6*i;
        beam([x,level+.4,0],[x,level-.4,0],i===4 ? 1.3 : .72,steel);
      }
      return;
    }
    if(!state.insulatorType || !state.stringCount) return;
    const length = four?4.1:7;
    const tension = state.insulatorType==='내장';
    const vShape = state.stringArrangement==='V';
    const drop = vShape ? length*.82 : length;
    const spacing = four ? 1.5 : 2;
    for(const sign of sides){
      if(tension || sign===1){
        for(let i=0;i<state.stringCount;i++){
          const offset = (i-(state.stringCount-1)/2)*spacing;
          let start, end;
          if(tension){
            start = [x,y+offset,0];
            end = [x,y+offset,sign*length];
          }else{
            start = [x+(vShape ? (i===0?-1:1)*length*.62 : offset),y,0];
            end = [vShape ? x : x+offset,y-drop,0];
          }
          string(start,end,four?6:9,glass,four ? .58 : .8);
          if(offset){
            beam([x,y,0],start,.32,steel);
            if(!vShape) beam(end,[x,tension?y:y-drop,end[2]],.32,steel);
          }
        }
      }
      cable(x,tension?y:y-drop,tension?sign*length:0,sign*37,steel);
    }
    if(tension){
      let previous = [x,y,-length];
      for(let j=1;j<=12;j++){
        const point = [x,y-length*.65*Math.sin(Math.PI*j/12),length*(j/6-1)];
        beam(previous,point,.25,steel);
        previous = point;
      }
    }
  }
  for(const sign of sides){
    const side = sign===-1?'left':'right';
    const circuit = state.circuitOneSide===side?'#1':'#2';
    arms.forEach(([y,span],index)=>{
      const height = four?4:5;
      const selected = four && activePair===(index<3?'lower':'upper');
      const root = radius(y);
      const tip = sign*span;
      if(pole){
        // Each cross section gives the distance from the shaft, bottom, top and half-depth.
        const sections = flanged
          ? [[root+.2,y-.5,y+1.25,1],[span,y,y+.7,.45]]
          : [[root*.85,y-profile.rise,y-profile.rise+1.35,.85],
             [span-profile.tipLength,y,y+.8,.5],[span,y,y+.8,.5]];
        if(flanged) beam([sign*(root+.2),y-.7,0],[sign*(root+.2),y+1.5,0],1.15,steel);
        for(let i=1;i<sections.length;i++){
          const [a,low,high,depth] = sections[i-1];
          const [b,bottom,top,endDepth] = sections[i];
          const start = sign*a, end = sign*b;
          for(const side of sides){
            face([[start,low,side*depth],[end,bottom,side*endDepth],
                  [end,top,side*endDepth],[start,high,side*depth]],paint(y)[side>0?1:0]);
          }
          face([[start,high,-depth],[end,top,-endDepth],[end,top,endDepth],[start,high,depth]],paint(y)[2]);
        }
        if(!flanged && !state.insulatorType){
          beam([tip-sign*1.8,y-.85,0],[tip-sign*.45,y-.85,0],.85,steel);
        }
      }else{
        // Front and back trusses narrow to the conductor attachment.
        function joint(t,depth,upper){
          const rise = upper ? height*(1-t)+.55*t : 0;
          return [sign*(radius(y+rise)*(1-t)+span*t),y+rise,depth*(root*(1-t)+.5*t)];
        }
        for(const depth of sides){
          for(let i=0;i<5;i++){
            const a = joint(i/5,depth,false), b = joint((i+1)/5,depth,false);
            const c = joint(i/5,depth,true), d = joint((i+1)/5,depth,true);
            beam(a,b,.48);
            beam(c,d,.4);
            beam(a,c,.24);
            beam(i%2?c:a,i%2?b:d,.27);
            beam(a,joint((i+1)/5,-depth,false),.18);
          }
        }
      }
      beam([tip,y,-.6],[tip,y,.6],.7,selected?gold:steel);
      insulators(tip,y);
      if(!four || !activePair || selected){
        // Arms are built from the bottom up, photo slots run from the top down.
        const level=2-index%3;
        const points=[[tip,y,0]];
        if(state.insulatorType && state.stringCount){
          const length=four ? 4.1 : 7;
          for(let step=1;step<=4;step++){
            const offset=step*length/4;
            if(state.insulatorType==='내장'){
              points.push([tip,y,offset],[tip,y,-offset]);
            }else{
              points.push([tip,y-offset,0]);
            }
          }
        }
        targets.push({level,points,count:state.insulatorPhotos?.[level]||0});
      }
      if((!four && index===1) || (selected && index%3===1)){
        if(!state.circuitOneSide) return;
        label([tip,y+2.8,0],circuit,'#194d61');
        if(state.arresterCircuits?.includes(circuit)){
          const key = 'arrester'+circuit.slice(1);
          const positions = sides.filter(z=>state.arresterSides?.includes(key+(z>0?'Supply':'Load')));
          for(const z of positions.length?positions:[0]){
            string([sign*10,y,z*2],[sign*10,y-4,z*2],5,gold,.85);
          }
        }
      }
    });
    const ground = state.groundWires;
    const single = ground?.count===1;
    const tip = [single?0:sign*6,99,0];
    if(pole){
      if(ground && !single) beam([0,96,0],tip,1.25);
    }else{
      for(const depth of sides){
        const base = [sign*radius(89),89,depth*radius(89)];
        const inside = [0,89,depth*radius(89)];
        beam(base,tip,.47);
        beam(inside,tip,.37);
        for(let i=0;i<4;i++){
          beam(mix(base,tip,i/4),mix(inside,tip,(i+1)/4),.24);
          beam(mix(inside,tip,i/4),mix(base,tip,(i+1)/4),.24);
        }
      }
    }
    if(ground && (!single || sign===1)){
      const color = (single?ground.single:ground[side])==='OPGW'?glass:steel;
      for(const end of sides) cable(tip[0],99,0,end*40,color);
    }
    for(const [level,y] of [['upper',89],['lower',26]]){
      const intensity = state.lampUnits?.[level+(sign>0?'Supply':'Load')];
      if(!intensity || intensity==='미설치') continue;
      const z = sign*radius(y);
      beam([0,y,z],[0,y+2,z],.5,steel);
      beam([0,y+2,z],[0,y+3,z],1.9,intensity==='고광도'?white:orange);
    }
  }
  return {parts,pole,targets};
}

function draw(canvas,{parts,pole,targets},view){
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if(!width || !height) return [];
  const ratio = Math.min(devicePixelRatio || 1,3);
  const ctx = canvas.getContext('2d');
  if(canvas.width!==Math.round(width*ratio) || canvas.height!==Math.round(height*ratio)){
    canvas.width = Math.round(width*ratio);
    canvas.height = Math.round(height*ratio);
  }
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,width,height);
  ctx.lineCap = 'round';
  const yaw = view.yaw*degrees, pitch = view.pitch*degrees;
  const cx = Math.cos(yaw), sx = Math.sin(yaw), cy = Math.cos(pitch), sy = Math.sin(pitch);
  const scale = Math.min(width/64,height/116)*view.zoom;
  function project([x,y,z]){
    const across = x*cx+z*sx;
    const forward = z*cx-x*sx;
    const depth = forward*cy+(y-50)*sy;
    const factor = scale*260/(260-depth);
    return [width*(.5+view.panX)+across*factor,
            height*(.49+view.panY)+(forward*sy-(y-50)*cy)*factor,depth,factor];
  }
  function path(points){
    ctx.beginPath();
    for(const [x,y] of points) ctx.lineTo(x,y);
  }
  function groundCircle(x,z,r,color){
    const points = [];
    for(let i=0;i<64;i++){
      const a = i*Math.PI/32;
      points.push(project([x+r*Math.cos(a),0,z+r*Math.sin(a)]));
    }
    path(points);
    ctx.fillStyle = color;
    ctx.fill();
  }
  groundCircle(0,0,25,'#54847720');
  groundCircle(0,0,23.5,'#c4d8c8');
  ctx.save();
  ctx.clip();
  if(!pole){
    for(const [x,z] of legs) groundCircle(x*12,z*12,3.6,'#24423938');
  }else{
    groundCircle(0,0,6,'#24423938');
  }
  // Project the lattice shadow onto the base, away from the light.
  const shadow = ([x,y,z]) => project([x+y*.19,0,z-y*.07]);
  if(pole){
    path([[-3,0,0],[3,0,0],[1,99,0],[-1,99,0]].map(shadow));
    ctx.fillStyle = '#24423e30';
    ctx.fill();
  }
  ctx.strokeStyle = '#24423e30';
  ctx.lineWidth = Math.max(.5,scale*.23);
  ctx.beginPath();
  for(const {points,width} of parts){
    if(!width || width<.27) continue;
    const [a,b] = points.map(shadow);
    ctx.moveTo(a[0],a[1]);
    ctx.lineTo(b[0],b[1]);
  }
  ctx.stroke();
  ctx.restore();

  const projected = parts.map(part=>{
    const points = part.points.map(project);
    const depth = points.reduce((sum,p)=>sum+p[2],0)/points.length;
    return {part,points,depth};
  });
  projected.sort((a,b)=>a.depth-b.depth);
  for(const {part,points,depth} of projected){
    if(part.text) continue;
    path(points);
    if(!part.width){
      ctx.fillStyle = part.color;
      ctx.fill();
      if(pole){
        ctx.closePath();
        ctx.strokeStyle = part.color;
        ctx.lineWidth = .35;
        ctx.stroke();
      }
      continue;
    }
    const thickness = Math.max(.6,part.width*points[0][3]);
    const [dark,mid,light] = part.color;
    ctx.lineWidth = thickness;
    ctx.strokeStyle = depth < -2 ? mid : dark;
    ctx.stroke();
    if(thickness>1.2){
      ctx.lineWidth = thickness*.53;
      ctx.strokeStyle = light;
      ctx.stroke();
    }
  }
  ctx.font = 'bold 11px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for(const {part,points} of projected){
    if(!part.text) continue;
    const [x,y] = points[0];
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#f4fafc';
    ctx.strokeText(part.text,x,y);
    ctx.fillStyle = part.color;
    ctx.fillText(part.text,x,y);
  }
  const hits=[];
  for(const target of targets){
    const points=target.points.map(project);
    for(const [x,y] of points) hits.push({x,y,level:target.level});
    const [x,y]=points[0];
    ctx.beginPath();
    ctx.arc(x,y,4.5,0,Math.PI*2);
    ctx.fillStyle=target.count ? '#008859' : '#d63233';
    ctx.fill();
    ctx.lineWidth=1.5;
    ctx.strokeStyle='#fff';
    ctx.stroke();
  }
  return hits;
}

function mount(onString){
  const element = document.createElement('div');
  element.className = 'towerViewer';
  element.innerHTML = `
    <div class="viewHeader">
      <div class="viewSwitch">
        <button type="button" aria-pressed="true">3D</button>
        <button type="button" aria-pressed="false">정면도</button>
      </div>
      <span class="viewAngle"></span>
    </div>
    <div class="pinFrame">
      <canvas tabindex="0" role="img" aria-label="철탑 3D 모형. 방향키로 회전, 더하기와 빼기로 확대 축소, Home으로 초기화"></canvas>
      <div class="frontView" hidden></div>
    </div>
    <div class="viewTools">
      <button type="button" aria-label="왼쪽으로 회전">↶</button>
      <button type="button" aria-label="오른쪽으로 회전">↷</button>
      <button type="button">처음 위치</button>
      <button type="button" aria-label="축소">−</button>
      <button type="button" aria-label="확대">＋</button>
    </div>`;
  const canvas = element.querySelector('canvas');
  const front = element.querySelector('.frontView');
  const tools = element.querySelector('.viewTools');
  const angle = element.querySelector('.viewAngle');
  const [orbitButton,frontButton] = element.querySelectorAll('.viewSwitch button');
  const [left,right,reset,minus,plus] = tools.children;
  const initial = {yaw:26,pitch:14,zoom:1,panX:0,panY:0,flat:false};
  const view = {...initial};
  let model;
  let hits=[];
  let frame;
  function schedule(){
    if(frame || view.flat || !model) return;
    frame = requestAnimationFrame(()=>{
      frame = null;
      hits=draw(canvas,model,view);
    });
  }
  new ResizeObserver(schedule).observe(canvas);
  function setView(next){
    Object.assign(view,next);
    view.zoom = clamp(view.zoom,1,4);
    view.pitch = clamp(view.pitch,9,65);
    view.yaw = (view.yaw%360+360)%360;
    const limit = (view.zoom-1)*.5;
    view.panX = clamp(view.panX,-limit*.6,limit*.6);
    view.panY = clamp(view.panY,-limit,limit);
    if(next.flat!==undefined){
      canvas.hidden = tools.hidden = view.flat;
      front.hidden = !view.flat;
      orbitButton.setAttribute('aria-pressed',String(!view.flat));
      frontButton.setAttribute('aria-pressed',String(view.flat));
    }
    angle.textContent = view.flat ? '1호 → 2호 정방향' :
      '회전 '+(Math.round(view.yaw)%360)+'° · '+view.zoom.toFixed(1)+'배';
    minus.disabled = view.zoom<=1;
    plus.disabled = view.zoom>=4;
    schedule();
  }
  function zoom(factor,dx=0,dy=0){
    const next = clamp(view.zoom*factor,1,4);
    setView({zoom:next,panX:view.panX*next/view.zoom+dx,panY:view.panY*next/view.zoom+dy});
  }
  orbitButton.onclick = () => setView({flat:false});
  frontButton.onclick = () => setView({flat:true});
  left.onclick = () => setView({yaw:view.yaw-30});
  right.onclick = () => setView({yaw:view.yaw+30});
  minus.onclick = () => zoom(1/1.3);
  plus.onclick = () => zoom(1.3);
  reset.onclick = () => setView(initial);
  canvas.onkeydown = event=>{
    const action = {
      ArrowLeft:left.onclick,ArrowRight:right.onclick,
      ArrowUp:()=>setView({pitch:view.pitch+5}),ArrowDown:()=>setView({pitch:view.pitch-5}),
      '+':plus.onclick,'-':minus.onclick,Home:reset.onclick
    }[event.key];
    if(action){ event.preventDefault(); action(); }
  };
  const touches = new Map();
  let tap;
  canvas.onpointerdown = event=>{
    if(event.button!==0 || touches.size>=2) return;
    tap=touches.size===0 ? event : null;
    canvas.setPointerCapture(event.pointerId);
    touches.set(event.pointerId,event);
  };
  canvas.onpointermove = event=>{
    const prev = touches.get(event.pointerId);
    if(!prev) return;
    if(tap && Math.hypot(event.clientX-tap.clientX,event.clientY-tap.clientY)>7) tap=null;
    const dx = event.clientX-prev.clientX, dy = event.clientY-prev.clientY;
    touches.set(event.pointerId,event);
    if(touches.size===1){
      if(view.zoom>1) setView({yaw:view.yaw+dx*.55,panY:view.panY+dy/canvas.clientHeight});
      else setView({yaw:view.yaw+dx*.55,pitch:view.pitch+dy*.32});
      return;
    }
    const other = [...touches.values()].find(point=>point.pointerId!==event.pointerId);
    const distance = point=>Math.max(1,Math.hypot(point.clientX-other.clientX,point.clientY-other.clientY));
    zoom(distance(event)/distance(prev),dx/(2*canvas.clientWidth),dy/(2*canvas.clientHeight));
  };
  canvas.onlostpointercapture = canvas.onpointercancel = event=>{
    touches.delete(event.pointerId);
    tap=null;
  };
  canvas.onpointerup=event=>{
    touches.delete(event.pointerId);
    if(!tap || event.pointerId!==tap.pointerId) return;
    tap=null;
    const bounds=canvas.getBoundingClientRect();
    const x=event.clientX-bounds.left, y=event.clientY-bounds.top;
    let nearest=22, level;
    for(const point of hits){
      const distance=Math.hypot(x-point.x,y-point.y);
      if(distance<nearest){
        nearest=distance;
        level=point.level;
      }
    }
    if(level!==undefined) onString?.(level);
  };
  return {
    element, setView,
    getView:()=>({...view}),
    reset:()=>setView(initial),
    update(state,activePair,diagram){
      model = buildTower(state,activePair);
      front.replaceChildren(diagram);
      setView(view);
    }
  };
}
root.Tower3D = {mount};
})(window);
