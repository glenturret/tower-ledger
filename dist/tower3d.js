// A normalized tower model. +Y is up, +Z faces the viewer in the forward view.
(function(root){
'use strict';
const sides = [-1,1];
const degrees = Math.PI / 180;
const clamp = (n,min,max) => Math.max(min,Math.min(n,max));
const mix = (a,b,t) => a.map((v,i) => v+(b[i]-v)*t);
const legs = [[-1,1,'A'],[-1,-1,'B'],[1,-1,'C'],[1,1,'D']];

function buildTower(state,activePair){
  const modelApi=root.LedgerModel;
  const parts = [];
  const targets = [];
  const lamps = [];
  const steel = ['#35414a','#60798a','#dce4e7'];
  const eco = ['#769a42','#acd36e','#d9efad'];
  const orange = ['#94351e','#ed5827','#ffb179'];
  const white = ['#8297a0','#f4f7f7','#fff'];
  const glass = ['#103f47','#438982','#c0eadb'];
  const gold = ['#9e4814','#f59923','#ffe9a5'];
  function paint(y){
    if(state.towerPaintColor==='친환경') return eco;
    if(state.towerPaintColor==='항공도장') return Math.floor(y*7/101)%2 ? white : orange;
    return steel;
  }
  function beam(a,b,width=.27,color=paint((a[1]+b[1])/2),shape){
    parts.push({points:[a,b],width,color,shape});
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
    // Exposed cap plate and four anchor-headed studs; symbolic proportions.
    for(const dx of [-.85,.85])for(const dz of [-.85,.85]){
      beam([x+dx,2,z+dz],[x+dx,2.35,z+dz],.25,steel);
      beam([x+dx-.19,2.36,z+dz],[x+dx+.19,2.36,z+dz],.23,steel);
    }
  }

  const four = state.towerCircuitCount===4;
  const pole = root.LedgerModel.poleType(state.towerType);
  const design=modelApi.towerDesignClass(state.towerType);
  const scaleBody=({slender:1,angle:1.12,reinforced:1.22,terminal:1.32})[design?.profile]||1;
  const baseWidth=12*scaleBody;
  const ground = state.groundWires;
  const single = ground?.count===1;
  const crown = !pole && !single;
  const flanged = pole==='강관주';
  const {steelPoleProfile,tubularPoleProfile} = root.LedgerModel;
  const profile = flanged ? steelPoleProfile : tubularPoleProfile;
  const arms = four ? [[38,20],[47,22],[56,20],[67,19],[76,21],[85,19]]
                    : pole ? profile.arms : [[48,20],[66,22],[84,17.5]];
  function radius(y){
    if(pole) return profile.radius(y);
    return y<arms[0][0] ? baseWidth-(y-2)*(baseWidth-4*scaleBody)/(arms[0][0]-2) : 4*scaleBody-(y-arms[0][0])*.025;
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
    if(crown) levels.push(96);
    const ring = y => legs.map(([x,z])=>[x*radius(y),y,z*radius(y)]);
    for(const [x,z,name] of legs){
      footing(baseWidth*x,baseWidth*z);
      label([(baseWidth+3)*x,1,(baseWidth+3)*z],name,'#244857');
    }
    // Climbing ladder follows the taper of the front face.
    const rung=(y,x)=>[x,y,radius(y)+.32];
    for(let y=3;y<88;y+=1.7){
      beam(rung(y,-.8),rung(y,.8),.16,steel);
      for(const x of [-.8,.8]) beam(rung(y,x),rung(y+1.7,x),.19,steel);
    }
    // Closed cross sections and X bracing on the four faces.
    levels.forEach((y,index)=>{
      const top = ring(y);
      if(index===0) return;
      const base = ring(levels[index-1]);
      for(let i=0;i<4;i++){
        const next = (i+1)%4;
        // Gusset plates bridge the leg and the diagonal braces on each face.
        const corner=top[i];
        const finish=paint(y);
        face([corner,mix(corner,top[next],.17),mix(corner,base[i],.18)],finish[i%2]);
        beam(corner,mix(corner,base[i],.09),.87,finish);
        beam(top[i],top[next],.42);
        beam(base[i],top[i],y <= 35 ? .74 : .52);
        beam(base[i],top[next],.3);
        beam(base[next],top[i],.3);
        // Inner plane bracing joins the far and near faces, visible during rotation.
        if(i%2===0)beam(base[i],base[(i+2)%4],.18);
        const at=mix(corner,base[i],.12);
        beam(at,mix(at,top[next],.04),.36,steel);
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
    const point = z => [x,y-.00046*(z-start)**2,z];
    for(let i=0;i<20;i++){
      beam(point(start+(end-start)*i/20),point(start+(end-start)*(i+1)/20),.19,color);
    }
  }
  function string(a,b,count,color,scale){
    beam(a,b,.32,steel,'round');
    // Keep each glass disc perpendicular to its string as the camera rotates.
    for(let j=1;j<=count;j++){
      const t=j/(count+1);
      parts.push({points:[mix(a,b,t),mix(a,b,t+.01)],disc:scale,color});
    }
    // Rounded socket/clevis end hardware, aligned with the insulator axis.
    for(const [start,end] of [[a,b],[b,a]]){
      beam(start,mix(start,end,.055),.53,steel,'round');
      beam(mix(start,end,.055),mix(start,end,.09),.72,steel,'round');
    }
  }
  const tension = state.insulatorType==='내장';
  const vShape = !state.stringSides&&state.stringArrangement==='V';
  const length = four ? 4.1 : pole ? 7 : tension ? 11 : 8.6;
  const drop = vShape ? length*.82 : length;
  const spread = state.conductorCount===4?(four ? .54 : .82):(four ? .42 : .62);
  const wires = state.conductorCount===1?[[0,0]]:state.conductorCount===4?sides.flatMap(i=>sides.map(j=>[i*spread,j*spread])):sides.map(i=>[i*spread,0]);
  const wire = ['#395362','#637c8a','#99b1bb'];
  const countFor=(sign,active=true)=>active&&state.stringSides?(state.stringSides[sign>0?'supply':'load']||0):(state.stringCount||0);
  function insulators(x,y,points,active){
    if(steelPoleProfile.showExample(state)&&!state.stringSides){
      for(let i=1;i<=4;i++){
        const level = y-1.6*i;
        beam([x,level+.4,0],[x,level-.4,0],i===4 ? 1.3 : .72,steel);
      }
      return;
    }
    if(!state.insulatorType) return;
    const spacing = four ? 1.5 : 2;
    const height = tension ? y : y-drop;
    const directional=active&&!!state.stringSides;
    const splitSuspension=directional&&!tension;
    const splitDepth=four?1.45:2.2;
    const commonCount=state.stringCount||0;
    for(const sign of sides){
      const n=tension||splitSuspension?countFor(sign,active):commonCount;
      if(!n)continue;
      const z=tension?sign*length:splitSuspension?sign*splitDepth:0;
      if(tension || splitSuspension || sign===1){
        const clamp = [x,height,z];
        // Conceptual yoke/clevis geometry, not engineering dimensions.
        const hw=(n-1)*spacing/2;
        if(n>1){
          if(tension){
            beam([x,y-hw,0],[x,y+hw,0],.65,steel);
            beam([x,y-hw,z],[x,y+hw,z],.65,steel);
          }else{
            beam([x-hw,y,z],[x+hw,y,z],.65,steel);
            beam([x,y+.85,0],[x-hw,y,z],.38,steel);
            beam([x,y+.85,0],[x+hw,y,z],.38,steel);
            if(!vShape)beam([x-hw,height,z],[x+hw,height,z],.65,steel);
          }
        }
        beam([x-spread,height,z],[x+spread,height,z],.55,steel);
        if(active&&wires.length===4){
          // Square bundle yoke and four visibly separate clamp points.
          for(const a of [-1,1]){
            beam([x-a*spread,height-spread,z],[x-a*spread,height+spread,z],.45,steel);
            beam([x-spread,height+a*spread,z],[x+spread,height+a*spread,z],.45,steel);
            for(const b of [-1,1])beam([x+a*spread,height+b*spread,z-.55],[x+a*spread,height+b*spread,z+.55],.58,steel);
          }
        }
        for(let i=0;i<n;i++){
          const offset = (i-(n-1)/2)*spacing;
          const start = tension ? [x,y+offset,0] :
            [x+(vShape ? (i===0?-1:1)*length*.62 : offset),y,z];
          const end = tension ? [x,y+offset,z] : [vShape ? x : x+offset,height,z];
          string(start,end,modelApi.visualDiscs(state,four ? 6 : pole ? 9 : tension ? 14 : 11),glass,four ? .57 : .8);
          if(offset||splitSuspension)beam([x,y,0],start,.32,steel);
          if(offset&&!vShape)beam(end,clamp,.32,steel);
          for(let j=0;j<=6;j++) points.push(mix(start,end,j/6));
        }
      }
      const offsets=active?wires:sides.map(i=>[i*spread,0]);
      for(const [dx,dy] of offsets) cable(x+dx,height+dy,z,sign*150,wire);
      // Spacer record is for the forward span, not both directions. Positions are symbolic.
      if(active&&offsets.length===4&&sign===-1&&Number.isSafeInteger(state.spanSpacerCount)&&state.spanSpacerCount>0){
        const visible=Math.min(12,state.spanSpacerCount);
        for(let i=0;i<visible;i++){
          const step=10+(i+1)*48/(visible+1),at=z+sign*step;
          const sy=height-.00046*step**2;
          beam([x-spread,sy-spread,at],[x+spread,sy-spread,at],.28,steel);
          beam([x-spread,sy+spread,at],[x+spread,sy+spread,at],.28,steel);
          for(const dx of [-spread,spread])beam([x+dx,sy-spread,at],[x+dx,sy+spread,at],.28,steel);
          beam([x-spread,sy-spread,at],[x+spread,sy+spread,at],.18,steel);
        }
      }
    }
    if(splitSuspension&&sides.every(sign=>countFor(sign,active))){
      for(const [dx,dy] of wires)beam([x+dx,height+dy,-splitDepth],[x+dx,height+dy,splitDepth],.19,wire);
    }
    if(tension&&sides.every(sign=>countFor(sign,active))){
      const sag = length*.77;
      for(const [dx,dy] of (active?wires:sides.map(i=>[i*spread,0]))){
        const loop = angle => [x+dx,y+dy-sag*Math.sin(angle),-length*Math.cos(angle)];
        let previous = loop(0);
        for(let j=1;j<=18;j++){
          const point = loop(Math.PI*j/18);
          beam(previous,point,.22,wire);
          previous = point;
        }
      }
      if((active?wires.length:2)>1)beam([x-spread,y-sag,0],[x+spread,y-sag,0],.32,steel);
    }
  }
  for(const sign of sides){
    const side = sign===-1?'left':'right';
    const circuit = (state.circuitOneSide||'left')===side?'#1':'#2';
    arms.forEach(([y,span],index)=>{
      const height = four?4:5.8;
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
            if(i%2===0)beam(c,joint((i+1)/5,-depth,true),.17);
            beam(a,joint(i/5,-depth,false),.24);
          }
        }
      }
      beam([tip,y,-.6],[tip,y,.6],.7,selected?gold:steel);
      const points=[[tip,y,0]];
      insulators(tip,y,points,!four||!activePair||selected);
      if(index===(four && activePair==='upper'?3:0)){
        const count=state['supportCount'+circuit.slice(1)];
        for(let j=0;j<count;j++){
          const x=sign*(span-4.7-j*1.95);
          beam([x,y,-1],[x,y,1],.55,steel);
          string([x,y,0],[x,y-4.6,0],6,glass,.8);
          beam([x,y-4.6,-.85],[x,y-4.6,.85],.56,steel);
        }
      }
      if(!four || !activePair || selected){
        // Arms are built from the bottom up, photo slots run from the top down.
        const level=2-index%3;
        targets.push({level,points,count:state.insulatorPhotos?.[level]||0,info:state.insulatorInfoSaved});
      }
      if(state.circuitOneSide&&((!four&&index===1)||(selected&&index%3===1))){
        label([tip,y+2.8,0],circuit,'#194d61');
      }
      if(!four||selected){
        // Render every phase of the selected circuit and preserve supply/load placement.
        if(state.arresterCircuits?.includes(circuit)){
          const key = 'arrester'+circuit.slice(1);
          const positions = sides.filter(z=>state.arresterSides?.includes(key+(z>0?'Supply':'Load')));
          const metal=['#253d47','#506a76','#a5bbc4'];
          const ribs=['#294550','#557781','#a1bfc4'];
          // Photo-inspired silhouette, not electrical dimensions or installation guidance.
          for(const depth of positions.length?positions:[1]){
            if(state.insulatorType==='현수'){
              // In the suspension drawing the two ribbed units follow the hanging string, with an open gap.
              const width=Math.max(0,(countFor(depth)||state.stringCount||1)-1)*(four?1.5:2)/2;
              const sideX=tip+sign*(width+(four?1.35:2.2)),z=depth*(four?1.2:2.1),bottom=y-drop;
              const p=t=>[sideX+sign*Math.sin(Math.PI*t)*(four?.35:.6),y-drop*t,z];
              beam([tip,y,0],p(.1),.36,metal);
              string(p(.12),p(.39),6,ribs,four?.36:.47);
              string(p(.62),p(.88),6,ribs,four?.36:.47);
              beam(p(.39),p(.45),.16,metal);
              beam(p(.55),p(.62),.16,metal);
              beam(p(.9),[tip,bottom,0],.36,metal);
              continue;
            }
            const span=tension?length:four?5.2:8.4;
            const topStringY=tension?y+(Math.max(1,countFor(depth))-1)*(four?1.5:2)/2:y-2.3;
            const bodyY=topStringY+(four?1.1:1.4);
            const p=t=>[tip,bodyY,depth*span*t];
            beam([tip,topStringY,depth*span*.08],p(.15),.36,metal);
            beam([tip,topStringY,depth*span*.94],p(.86),.36,metal);
            string(p(.15),p(.38),6,ribs,four ? .36 : .47);
            string(p(.64),p(.86),6,ribs,four ? .36 : .47);
            beam(p(.38),p(.44),.16,metal);
            beam(p(.58),p(.64),.16,metal);
          }
        }
        // Horn on tower-side, ring on conductor-side. Explicit directions remain separate;
        // legacy unlocated values are illustrative only (original records unchanged).
        if(state.insulatorType){
          const fittings=modelApi?.arcGeometry?.(state,circuit)||[];
          const metal=['#7c6344','#c8aa79','#f8e4b5'];
          for(const a of fittings){
            const depth=a.direction==='Load'?-1:1,z=depth*(four?1.0:1.65);
            const from=tension?[tip,y,0]:[tip,y,0];
            const to=tension?[tip,y,depth*length]:[tip,y-drop,0];
            if(a.horn){
              const arm=tension?[tip+sign*.85,y+.9,depth*1.35]:[tip+sign*1.25,y-1.1,z];
              const end=tension?[tip+sign*1.5,y+1.3,depth*2.15]:[tip+sign*2.0,y-2.3,z];
              beam(from,arm,.36,metal);beam(arm,end,.36,metal);
            }
            if(a.ring){
              const radius=four?.7:1.12;
              // Closed ring perpendicular to the string, with an open centre.
              let prior;for(let j=0;j<=12;j++){const ang=j*Math.PI/6,pt=tension?[to[0]+radius*Math.cos(ang),to[1]+radius*Math.sin(ang),to[2]]:[to[0]+radius*Math.cos(ang),to[1]+.35,to[2]+z+radius*Math.sin(ang)];if(prior)beam(prior,pt,.25,metal);prior=pt;}
              beam(to,tension?[to[0]+radius,to[1],to[2]]:[to[0],to[1]+.35,to[2]+z],.32,metal);
            }
          }
        }
      }
    });
    const tip = crown ? [sign*arms.at(-1)[1],96,0] : [single?0:sign*6,99,0];
    if(pole){
      if(ground && !single) beam([0,96,0],tip,1.25);
    }else if(crown){
      // Inverted truss above the upper crossarm, one ground-wire seat per tip.
      for(const depth of sides){
        const top = [sign*radius(96),96,depth*radius(96)];
        const base = [sign*radius(89),89,depth*radius(89)];
        beam(top,tip,.5);
        beam(base,tip,.46);
        for(let i=0;i<5;i++){
          const a = mix(top,tip,i/5), b = mix(base,tip,i/5);
          beam(a,b,.21);
          beam(i%2?a:b,mix(i%2?base:top,tip,(i+1)/5),.27);
        }
      }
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
      for(const end of sides) cable(tip[0],tip[1],0,end*150,color);
      const number=single?'':root.LedgerModel.groundCircuit(side,state.circuitOneSide);
      if(number)label([tip[0]+sign*7,tip[1]+5,0],number+' '+ground[side],'#284752');
    }
    for(const [level,y] of (state.specialAviationLayout?[]:[['upper',89],['lower',26]])){
      const key=level+(sign>0?'Supply':'Load');
      const intensity=state.lampUnits?.[key];
      if(!['고광도','중광도','저광도'].includes(intensity))continue;
      const z = sign*radius(y);
      beam([0,y,z],[0,y+2,z],.5,steel);
      beam([0,y+2,z],[0,y+3,z],1.9,steel);
      lamps.push({key,intensity,point:[0,y+2.7,z]});
    }
  }
  if(state.specialAviationLayout){
    for(const lamp of root.LedgerModel.specialAviationLamps(state)){
      if(lamp.intensity==='미설치')continue;
      const y=[97,72,48,26][lamp.row];
      const x=lamp.side*(radius(y)+1.4), z=radius(y);
      beam([x,y,z],[x,y+2,z],.5,steel);
      beam([x,y+2,z],[x,y+3,z],1.9,steel);
      lamps.push({key:lamp.key,intensity:lamp.intensity,point:[x,y+2.7,z]});
    }
  }
  return {parts,pole,baseWidth,targets,four,lamps,aviation:state.towerPaintColor==='항공도장'};
}

function draw(canvas,{parts,pole,baseWidth=12,targets,four,lamps=[],aviation=false},view,positionLamps){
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
  const sky=ctx.createLinearGradient(0,0,0,height);
  sky.addColorStop(0,aviation?'#081324':'#a6d4ec');
  sky.addColorStop(.65,aviation?'#253d60':'#d8edf4');
  sky.addColorStop(1,aviation?'#637687':'#e9f1df');
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,width,height);
  if(aviation)for(let i=0;i<31;i++){
    const x=width*((i*73+19)%101)/101,y=height*(.025+((i*37+9)%97)/270);
    ctx.fillStyle=i%5===0?'#e2edfed0':'#adcae870';
    ctx.fillRect(x,y,i%5===0?2:1,i%5===0?2:1);
  }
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
  positionLamps?.(lamps.map(lamp=>({...lamp,xy:project(lamp.point).slice(0,2)})));
  function path(points){
    ctx.beginPath();
    for(const [x,y] of points) ctx.lineTo(x,y);
  }
  const baseY=project([0,0,0])[1];
  const horizon=baseY-scale*(10+view.pitch*.55);
  const noise=x=>Math.sin(x*2.4)+.55*Math.sin(5*x)+.27*Math.cos(11*x)+.14*Math.sin(29*x)+.06*Math.cos(71*x);
  for(const [i,color] of (aviation?['#435871','#354d61','#293f50','#233b42']:['#b5cbd2','#a1bca8','#8fae91','#7a9d77']).entries()){
    ctx.beginPath();
    ctx.moveTo(0,height);
    for(let x=0;x<=width+1;x++){
      const t=(x-width*(.5+view.panX))/(scale*13)+yaw*4+i*12;
      ctx.lineTo(x,horizon+scale*(i*4-7+noise(t)*2+noise(t*13)*.24));
    }
    ctx.lineTo(width,height);
    ctx.fillStyle=color;
    ctx.fill();
  }
  const meadow=ctx.createLinearGradient(0,horizon+scale*7,0,baseY+scale*9);
  meadow.addColorStop(0,aviation?'#364c5000':'#819f7400');
  meadow.addColorStop(.42,aviation?'#354c50':'#91ae82');
  meadow.addColorStop(1,aviation?'#455658':'#c0d0a5');
  ctx.fillStyle=meadow;
  ctx.fillRect(0,horizon+scale*7,width,height);
  let seed=42;
  function random(){seed=seed*16807%2147483647;return seed/2147483647}
  for(let i=0;i<Math.min(1100,Math.round(width*2));i++){
    const x=random()*width,y=baseY+(random()*23-7)*scale;
    ctx.fillStyle=i%2?'#26361d33':'#c5d8ec28';
    ctx.fillRect(x,y,random()*scale,.75);
  }
  const gpu=root.renderSteel?.(ctx,parts,view,scale,width,height);
  if(!gpu){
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

  groundCircle(0,0,23.5,aviation?'#5c7174':'#9fb3a1');
  ctx.save();
  ctx.clip();
  if(!pole){
    for(const [x,z] of legs) groundCircle(x*baseWidth,z*baseWidth,3.6,'#24423938');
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

  }
  const projected = (gpu?parts.filter(p=>p.text):parts).map(part=>{
    const points = part.points.map(project);
    const depth = points.reduce((sum,p)=>sum+p[2],0)/points.length;
    return {part,points,depth};
  });
  projected.sort((a,b)=>a.depth-b.depth);
  for(const {part,points,depth} of projected){
    if(part.text) continue;
    if(part.disc){
      const [[x,y,,factor],[u,v]] = points;
      const radius = part.disc*factor;
      const angle = Math.atan2(v-y,u-x);
      ctx.beginPath();
      ctx.ellipse(x,y,radius*.3,radius,angle,0,2*Math.PI);
      const glaze=ctx.createLinearGradient(x-radius,y-radius,x+radius,y+radius);
      glaze.addColorStop(0,part.color[2]);
      glaze.addColorStop(.48,part.color[1]);
      glaze.addColorStop(1,part.color[0]);
      ctx.fillStyle = glaze;
      ctx.fill();
      ctx.strokeStyle = part.color[1];
      ctx.lineWidth = Math.max(.4,radius*.12);
      ctx.stroke();
      continue;
    }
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
      const [[x,y],[u,v]]=points;
      const half=thickness*.5/(Math.hypot(u-x,v-y)||1);
      const dx=(v-y)*half,dy=(x-u)*half;
      const metal=ctx.createLinearGradient(x-dx,y-dy,x+dx,y+dy);
      metal.addColorStop(0,dark);
      metal.addColorStop(dx+dy>0 ? .72 : .28,light);
      metal.addColorStop(1,mid);
      ctx.strokeStyle = metal;
      ctx.stroke();
    }
  }
  if(view.clean)return [];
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
  // Keep the color-only buttons easy to tap even on four-circuit towers.
  const buttonRadius = four ? clamp(scale*2.0,6,9) : 9;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for(const target of targets){
    const points=target.points.map(project);
    points.forEach(([x,y],i)=>hits.push({x,y,level:target.level,button:i===0}));
    const [x,y]=points[0];
    ctx.beginPath();
    ctx.arc(x,y,buttonRadius,0,Math.PI*2);
    ctx.fillStyle=root.LedgerModel.insulatorPinStatus(target.count,target.info).color;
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
      <button type="button" class="cleanView" aria-pressed="false">표시 숨기기</button>
      <span class="viewAngle"></span>
    </div>
    <div class="pinFrame">
      <canvas tabindex="0" role="img" aria-label="철탑 3D 모형. 방향키로 회전, 더하기와 빼기로 확대 축소, Home으로 초기화"></canvas>
      <div class="aviationLightLayer" aria-hidden="true"></div>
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
  const lightLayer=element.querySelector('.aviationLightLayer');
  let lightNodes=new Map();
  // CSS pulses only the four possible lamp elements, never the entire canvas.
  function placeLights(lamps){
    for(const {key,xy:[x,y]} of lamps){
      const node=lightNodes.get(key);
      if(!node)continue;
      node.style.left=x+'px';
      node.style.top=y+'px';
      node.hidden=x<0||y<0||x>canvas.clientWidth||y>canvas.clientHeight;
    }
  }
  const tools = element.querySelector('.viewTools');
  const angle = element.querySelector('.viewAngle');
  const [orbitButton,frontButton] = element.querySelectorAll('.viewSwitch button');
  const [left,right,reset,minus,plus] = tools.children;
  const clean=element.querySelector(".cleanView");
  clean.onclick=()=>setView({clean:!view.clean});
  const initial = {clean:false,yaw:34,pitch:9,zoom:1,panX:0,panY:0,flat:false};
  const view = {...initial};
  let model;
  let hits=[];
  let frame;
  function schedule(){
    if(frame || view.flat || !model) return;
    frame = requestAnimationFrame(()=>{
      frame = null;
      hits=draw(canvas,model,view,placeLights);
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
      canvas.hidden = tools.hidden = lightLayer.hidden = view.flat;
      front.hidden = !view.flat;
      orbitButton.setAttribute('aria-pressed',String(!view.flat));
      frontButton.setAttribute('aria-pressed',String(view.flat));
    }
    angle.textContent = view.flat ? '1호 → 2호 정방향' :
      '회전 '+(Math.round(view.yaw)%360)+'° · '+view.zoom.toFixed(1)+'배';
    clean.hidden=view.flat;
    clean.textContent=view.clean?'표시 켜기':'표시 숨기기';
    clean.setAttribute('aria-pressed',String(view.clean));
    element.classList.toggle('cleanModel',view.clean&&!view.flat);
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
  let tap, pendingLevel;
  canvas.onpointerdown = event=>{
    pendingLevel=undefined;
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
    // Resolve overlapping tap regions in favour of the closest color button.
    let nearest=28, level;
    for(const point of hits){
      const distance=Math.hypot(x-point.x,y-point.y)+(point.button?0:6);
      if(distance<nearest){
        nearest=distance;
        level=point.level;
      }
    }
    pendingLevel=level;
  };
  // Opening on pointerup lets the subsequent touch click hit a new dialog button.
  canvas.onclick=()=>{
    const level=pendingLevel;
    pendingLevel=undefined;
    if(level!==undefined) onString?.(level);
  };
  return {
    element, setView,
    getView:()=>({...view}),
    reset:()=>setView(initial),
    update(state,activePair,diagram){
      model = buildTower(state,activePair);
      element.classList.toggle('nightTower',model.aviation);
      lightNodes=new Map(model.lamps.map(({key,intensity})=>{
        const node=document.createElement('i');
        node.className='aviationLight aviationPulse '+(key.startsWith('special-')?root.LedgerModel.specialLampClass(intensity):intensity==='미등록'?'unknownLamp':intensity==='고광도'?'whiteLamp':'warmLamp');
        node.dataset.lamp=key;
        node.hidden=true;
        return [key,node];
      }));
      lightLayer.replaceChildren(...lightNodes.values());
      front.replaceChildren(diagram);
      setView(view);
    }
  };
}
root.Tower3D = {mount};
})(window);
