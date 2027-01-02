// A normalized tower model. +Y is up, +Z faces the viewer in the forward view.
(function(root){
'use strict';
const sides = [-1,1];
const degrees = Math.PI / 180;
// Close enough to read the yokes, clamps and arcing horns.
const MAX_ZOOM = 9;
const clamp = (n,min,max) => Math.max(min,Math.min(n,max));
const mix = (a,b,t) => a.map((v,i) => v+(b[i]-v)*t);
const legs = [[-1,1,'A'],[-1,-1,'B'],[1,-1,'C'],[1,1,'D']];

function buildTower(state,activePair){
  const modelApi=root.LedgerModel;
  const parts = [];
  const targets = [];
  const lamps = [];
  const steel = ['#4f5a5e','#98a3a4','#dfe4e2'];
  const eco = ['#769a42','#acd36e','#d9efad'];
  const orange = ['#94351e','#ed5827','#ffb179'];
  const white = ['#8297a0','#f4f7f7','#fff'];
  // Suspension discs are porcelain (경질자기), not glass.
  const porcelain = ['#7d8f99','#cbd8de','#f6fafb'];
  const fitting = ['#465156','#858f92','#ccd2d2'];
  const aluminium = ['#6f7a80','#b9c1c4','#eef1f1'];
  const gold = ['#9e4814','#f59923','#ffe9a5'];
  const wire = ['#395362','#637c8a','#99b1bb'];
  function paint(y){
    if(state.towerPaintColor==='친환경') return eco;
    if(state.towerPaintColor==='항공도장') return Math.floor(y*7/101)%2 ? white : orange;
    return steel;
  }
  function beam(a,b,width=.27,color=paint((a[1]+b[1])/2),extra){
    parts.push({points:[a,b],width,color,...extra});
  }
  // Rolled angle section. `out` is the outward direction of the face it is bolted to;
  // a leg passes both faces so its heel sits on the tower corner.
  const angle=(a,b,width,out)=>beam(a,b,width,undefined,{shape:'angle',out});
  const rod=(a,b,width,color=fitting)=>beam(a,b,width,color,{shape:'round'});
  const bend=(points,width,color)=>points.slice(1).forEach((p,i)=>rod(points[i],p,width,color));
  function face(points,color){ parts.push({points,color}); }
  function label(point,text,color){ parts.push({points:[point],text,color}); }

  const four = state.towerCircuitCount===4;
  const pole = modelApi.poleType(state.towerType);
  const body = modelApi.towerProportions(state);
  const u = body.unit;
  const ground = state.groundWires;
  const single = ground?.count===1;
  const crown = !pole && !single;
  const flanged = pole==='강관주';
  const {steelPoleProfile,tubularPoleProfile} = modelApi;
  const profile = flanged ? steelPoleProfile : tubularPoleProfile;
  // [height, reach] of each crossarm, lowest first. The middle arm is the longest.
  const arms = four ? [[38,13],[47,15],[56,13],[67,13],[76,15],[85,13]]
    : pole ? profile.arms
    : body.kv===345 ? [[52,15],[68.5,18.5],[85,15]] : [[61,11.5],[73.5,14.5],[86,11.5]];
  const armRise = four ? 3 : body.kv===345 ? 5 : 3.8;
  const waistY = arms[0][0];
  function radius(y){
    if(pole) return profile.radius(y);
    return y<waistY ? body.waist+(waistY-y)*body.slope : body.waist*(1-.25*(y-waistY)/(99-waistY));
  }
  const baseWidth = pole ? 12 : radius(2);
  function footing(x,z){
    // 주체부 머리와 주각재: only the chimney top stands above ground.
    const count=12,r0=.5*u,r1=.42*u,at=(i,r,y)=>[x+Math.cos(i*Math.PI/6)*r,y,z+Math.sin(i*Math.PI/6)*r];
    for(let i=0;i<count;i++)face([at(i,r0,0),at(i+1,r0,0),at(i+1,r1,1.5),at(i,r1,1.5)],i%2?'#b3b9b5':'#a6ada9');
    face(Array.from({length:count},(_,i)=>at(i,r1,1.5)),'#cfd3cd');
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
    const main=Math.max(.34,.17*u), brace=main*.5, minor=main*.34;
    const legTop=15;
    // Panels below the waist grow with the body width, as on the guide's drawing.
    const drops=[0];
    while(true){
      const y=waistY-drops.at(-1),next=drops.at(-1)+2*radius(y)*.92;
      if(waistY-next<legTop-3)break;
      drops.push(next);
    }
    const fit=(waistY-legTop)/drops.at(-1);
    const levels=drops.map(d=>waistY-d*fit).reverse();
    const girts=new Set([levels[0],waistY]);
    function addTo(y){
      const from=levels.at(-1),count=Math.max(1,Math.round((y-from)/(2*radius(from)*1.05)));
      for(let i=1;i<=count;i++)levels.push(from+(y-from)*i/count);
      girts.add(levels.at(-1));
    }
    for(const [y] of arms){
      if(y>levels.at(-1))addTo(y);
      addTo(y+armRise);
    }
    if(crown)addTo(97);
    const ring = y => legs.map(([x,z])=>[x*radius(y),y,z*radius(y)]);
    // Outward direction of the face between leg i and the next one.
    const outward=legs.map(([x,z],i)=>{const [nx,nz]=legs[(i+1)%4];return [(x+nx)/2,0,(z+nz)/2];});
    for(const [x,z,name] of legs){
      footing(baseWidth*x,baseWidth*z);
      label([(baseWidth+2.6)*x,1,(baseWidth+2.6)*z],name,'#244857');
    }
    function panel(base,top,y){
      const thick=y<=waistY?main:main*.8;
      for(let i=0;i<4;i++){
        const next=(i+1)%4,out=outward[i],[sx,sz]=legs[i];
        angle(base[i],top[i],thick,[[sx,0,0],[0,0,sz]]);
        const a=[base[i],top[next]],b=[base[next],top[i]];
        angle(...a,brace,out);
        angle(...b,brace,out);
        if(girts.has(y))angle(top[i],top[next],brace,out);
        // 거싯 플레이트 at the panel point.
        const g=Math.min(.16,.9/Math.hypot(top[i][0]-top[next][0],top[i][2]-top[next][2]));
        const plate=[mix(top[i],base[i],.13),mix(top[i],top[next],g),top[i]].map(p=>p.map((v,k)=>v+out[k]*.03));
        face(plate,paint(y)[1]);
        // Redundant members only where the panel is wide enough to need them.
        if(2*radius(y)>7.5){
          const cross=mix(base[i],top[next],radius(base[i][1])/(radius(base[i][1])+radius(y)));
          const mid=mix(base[i],top[i],.5),far=mix(base[next],top[next],.5);
          angle(mid,mix(base[i],cross,.5),minor,out);angle(mid,mix(top[i],cross,.5),minor,out);
          angle(far,mix(base[next],cross,.5),minor,out);angle(far,mix(top[next],cross,.5),minor,out);
        }
      }
    }
    for(let i=1;i<levels.length;i++)panel(ring(levels[i-1]),ring(levels[i]),levels[i]);
    // Open leg section: inverted-V bracing from the lowest girt down to each 주각재.
    const feet=ring(1),top=ring(levels[0]);
    for(let i=0;i<4;i++){
      const next=(i+1)%4,out=outward[i],[sx,sz]=legs[i],apex=mix(top[i],top[next],.5);
      angle(feet[i],top[i],main,[[sx,0,0],[0,0,sz]]);
      angle(top[i],top[next],brace,out);
      for(const [foot,head] of [[feet[i],top[i]],[feet[next],top[next]]]){
        angle(foot,apex,brace*1.15,out);
        for(let j=1;j<4;j++){
          angle(mix(foot,head,j/4),mix(foot,apex,j/4),minor,out);
          angle(mix(foot,head,(j+1)/4),mix(foot,apex,j/4),minor,out);
        }
      }
    }
    // Plan bracing seen from below: 대변재 diamond at the lowest girt and the waist.
    for(const y of [levels[0],waistY]){
      const r=ring(y),mid=r.map((p,i)=>mix(p,r[(i+1)%4],.5));
      mid.forEach((p,i)=>angle(p,mid[(i+1)%4],minor,[0,-1,0]));
    }
    // 발판볼트: A and C legs only, alternating between the two flanges.
    for(const i of [0,2]){
      const [sx,sz]=legs[i];
      for(let y=Math.max(4,1.8*u),j=0;y<(crown?96:arms.at(-1)[0]+armRise);y+=.45*u,j++){
        const r=radius(y),p=[sx*r,y,sz*r],d=.17*u;
        rod(j%2?[p[0],y,p[2]-sz*main*.5]:[p[0]-sx*main*.5,y,p[2]],j%2?[p[0]+sx*d,y,p[2]-sz*main*.5]:[p[0]-sx*main*.5,y,p[2]+sz*d],.1,steel);
      }
    }
  }

  // Parabolic span: 0.08 is the support slope of a 400m span with about 8m of sag.
  const SLOPE=.08;
  const sagAt=s=>SLOPE*s-.0000667*s*s;
  function cable(x,y,start,end,color,width=.17){
    const point = z => [x,y-sagAt(Math.abs(z-start)),z];
    for(let i=0;i<20;i++){
      beam(point(start+(end-start)*i/20),point(start+(end-start)*(i+1)/20),width,color,{shape:'round'});
    }
  }
  const tension = state.insulatorType==='내장';
  const vShape = !state.stringSides&&state.stringArrangement==='V';
  const set = modelApi.insulatorAssembly(state);
  const discs = modelApi.visualDiscs(state,set.discs);
  const pitch = set.pitch*u;
  const gap = Math.min(...arms.slice(1).map(([y],i)=>y-arms[i][0]));
  // A recorded disc count lengthens or shortens the string; keep it clear of the arm below.
  const length = Math.min((set.length+(discs-set.discs)*set.pitch)*u,gap*(tension?1.4:.82));
  const stack = Math.min(discs*pitch,length*.84);
  const discRadius = set.diameter/2*u*1.25;
  const VTILT = .72;
  const drop = vShape ? length*VTILT : length;
  // 소도체 간격: 400mm, or 457mm for the 345kV two-conductor bundle.
  const spread = (body.kv===345&&state.conductorCount!==4?.457:.4)*u/2;
  const wires = state.conductorCount===1?[[0,0]]:state.conductorCount===4?sides.flatMap(i=>sides.map(j=>[i*spread,j*spread])):sides.map(i=>[i*spread,0]);
  const spacing = Math.max((body.kv===345?.5:.4)*u,discRadius*2.25);
  const countFor=(sign,active=true)=>active&&state.stringSides?(state.stringSides[sign>0?'supply':'load']||0):(state.stringCount||0);
  const splitDepth=.3*u;
  // One string of discs with ball/socket hardware at both ends. a is the tower side.
  function string(a,b,count,color,scale,span,kind){
    const total=Math.hypot(...a.map((v,i)=>b[i]-v)),used=Math.min(span??total*.86,total);
    const head=(total-used)*.45/total,each=used/total/count;
    rod(a,b,.13*scale/.5,fitting);
    for(let j=0;j<count;j++){
      const t=head+(j+.5)*each;
      parts.push({points:[mix(a,b,t),mix(a,b,t+.01)],disc:scale,pitch:used/count,color,kind});
    }
    if(head>0){
      rod(mix(a,b,head*.55),mix(a,b,head),.3*scale/.5);
      rod(mix(a,b,head+each*count),mix(a,b,Math.min(1,head+each*count+head*.5)),.3*scale/.5);
    }
  }
  const plate=(points,color=fitting[1])=>face(points,color);
  function yoke(tip,left,right,depth){
    // 삼각요크: flat triangular plate between one link and two strings.
    for(const z of [-depth,depth])plate([tip,left,right].map(p=>[p[0],p[1],p[2]+z]));
    rod(left,right,depth*2.2);rod(tip,left,depth*1.6);rod(tip,right,depth*1.6);
  }
  function damper(x,y,start,sign,n){
    // S.B 댐퍼: first one at the guide's clamp distance, the others repeat that interval.
    for(let i=1;i<=n;i++){
      const s=(body.kv===345?1.5:1.4)*u*i,z=start+sign*s,wy=y-sagAt(s),low=wy-.1*u;
      rod([x,wy+.02*u,z],[x,low,z],.05*u,aluminium);
      rod([x,low,z-.2*u],[x,low,z+.2*u],.022*u);
      for(const e of sides)rod([x,low-.01*u,z+e*.13*u],[x,low-.01*u,z+e*.24*u],.065*u);
    }
  }
  // Points along one side of an insulator set: o = away from the string, t = towards the line.
  const frame=(p,o,axis)=>(out,along,side=0)=>p.map((v,i)=>v+(o[i]*out+axis[i]*along)*u+(i===0?side*u:0));
  const hornMetal=['#7c6344','#a5a397','#e3e0d3'];
  function protection(circuit,circuitNo,x,y,height){
    // Without a registered string type the unit is shown level under the arm.
    const level=!state.insulatorType,along=tension||level;
    const axisFor=sign=>tension?[0,-SLOPE,sign]:level?[0,0,sign]:[0,-1,0];
    const ends=sign=>{
      const from=[x,y,tension?0:splitSuspension?sign*splitDepth:0],axis=axisFor(sign);
      const at=d=>from.map((v,i)=>v+axis[i]*d),head=(length-stack)*.45;
      return {axis,first:at(head),last:at(head+stack),out:along?[0,1,0]:[0,0,sign]};
    };
    if(vShape)return;
    if(state.arresterCircuits?.includes(circuit)){
      const key='arrester'+circuitNo;
      const positions=sides.filter(z=>state.arresterSides?.includes(key+(z>0?'Supply':'Load')));
      const ribs=['#294550','#6d8089','#b4c2c8'];
      // Series-gap line arrester: unit on each end, 직렬갭 630mm (154kV) / 1400mm (345kV).
      const air=(body.kv===345?1.4:.63)*u,far=stack/u;
      for(const sign of positions.length?positions:[1]){
        const e=ends(sign),a=frame(e.first,e.out,e.axis);
        const unit=Math.max(.3,(far-air/u)/2-.08),p1=a(.6,.06),p2=a(.6,.06+unit),p3=a(.6,far-.06-unit),p4=a(.6,far-.06);
        bend([a(0,-.06),a(.26,-.1),p1],.05*u,fitting);
        bend([a(0,far+.06),a(.26,far+.1),p4],.05*u,fitting);
        string(p1,p2,6,ribs,.085*u,unit*u*.9,'rib');
        string(p4,p3,6,ribs,.085*u,unit*u*.9,'rib');
        rod(p2,a(.6,.06+unit+.07),.03*u);rod(p3,a(.6,far-.06-unit-.07),.03*u);
      }
    }
    // 아킹혼은 철탑측, 아킹링은 전선측. Unlocated older records are drawn on both sides.
    if(level)return;
    for(const fit of modelApi.arcGeometry(state,circuit)){
      const signs=fit.direction?[fit.direction==='Load'?-1:1]:sides;
      for(const sign of signs){
        if(tension&&!countFor(sign))continue;
        const e=ends(sign),a=frame(e.first,e.out,e.axis),b=frame(e.last,e.out,e.axis),w=Math.max(.05,.024*u);
        const hw=(Math.max(1,tension?countFor(sign):state.stringCount||1)-1)*spacing/2/u;
        if(fit.horn){
          if(body.kv===345)for(const s of sides)bend([a(0,-.12),a(.3,-.1,s*.02),a(.45,.15,s*.12),a(.59,.45,s*.12),a(.62,.56,0)],w,hornMetal);
          else bend([a(0,-.08),a(.14,-.08),a(.24,.02),a(.3,.2),a(.36,.245),a(.42,.24),a(.48,.18)],w,hornMetal);
        }
        if(fit.ring){
          if(body.kv===345&&tension){
            // Racetrack ring round both strings.
            const loop=[];for(let j=0;j<=20;j++){const t=j*Math.PI/10,c=Math.cos(t);loop.push(b(Math.sin(t)*.3,-.1,Math.sign(c)*hw+c*.3));}
            bend(loop,w*1.5,hornMetal);
            for(const s of sides)rod(b(0,.08,s*hw),b(0,-.1,s*(hw+.3)),w,hornMetal);
          }else{
            const reach=body.kv===345?.68:.45,rise=body.kv===345?.285:.205,half=body.kv===345?.16:.1;
            const side=s=>[b(0,.08,s*half*.6),b(reach*.5,.07,s*half),b(reach*.8,-.03,s*half),b(reach*.96,-rise*.8,s*half*.7)];
            bend([...side(-1),b(reach,-rise,0),...side(1).reverse()],w,hornMetal);
          }
        }
      }
    }
  }
  const splitSuspension=!!state.stringSides&&!tension;
  function insulators(x,y,points,active,circuitNo){
    if(steelPoleProfile.showExample(state)&&!state.stringSides){
      for(let i=1;i<=4;i++){
        const level = y-1.6*i;
        beam([x,level+.4,0],[x,level-.4,0],i===4 ? 1.3 : .72,steel,{shape:'round'});
      }
      return;
    }
    if(!state.insulatorType) return;
    const height = y-drop;
    const split=active&&splitSuspension;
    const link=.045*u;
    const lines=active?wires:sides.map(i=>[i*spread,0]);
    for(const sign of sides){
      const n=tension||split?countFor(sign,active):(state.stringCount||0);
      if(!n)continue;
      const z=tension?sign*length:split?sign*splitDepth:0;
      const end=tension?[x,y-SLOPE*length,z]:[x,height,z];
      if(tension || split || sign===1){
        const from=[x,y,split?z:0],hw=(n-1)*spacing/2,top=(length-stack)*.3;
        // Where the strings themselves begin and finish, inside the link hardware.
        const near=tension?[x,y-SLOPE*top,sign*top]:[x,y-top,z];
        const far=tension?mix(end,from,.1):[x,height+(vShape?0:length*.07),z];
        if(vShape){
          rod([x-length*.69,y,z],[x+length*.69,y,z],link*1.5,steel);
        }else{
          // 앵커쇄클과 링크, then 삼각요크 when the set has more than one string.
          // 154kV 내장: every string has its own 쇄클, 이도조정세트 and dead-end clamp, without yokes.
          const separate=tension&&body.kv===154&&n>1;
          for(let i=0;i<(separate?n:1);i++){
            const dx=separate?(i-(n-1)/2)*spacing:0,shift=p=>[p[0]+dx,p[1],p[2]];
            rod(shift(from),shift(mix(from,near,.55)),link*1.7);
            rod(shift(mix(from,near,.55)),shift(near),link*1.1);
            if(tension&&body.kv===154){
              const a=shift(mix(from,near,.5)),b=shift(mix(from,near,.9)),h=.07*u;
              for(const side of sides)plate([[a[0]+side*link*.6,a[1]+h,a[2]],[b[0]+side*link*.6,b[1]+h*.4,b[2]],[b[0]+side*link*.6,b[1]-h*.4,b[2]],[a[0]+side*link*.6,a[1]-h,a[2]]]);
            }
          }
          if(separate)rod([x-hw,y,z],[x+hw,y,z],.1*u);
          else if(n>1){
            yoke(mix(from,near,.5),[near[0]-hw,near[1],near[2]],[near[0]+hw,near[1],near[2]],link*.5);
            // 4각요크 on the conductor side.
            const a=[far[0]-hw,far[1],far[2]],b=[far[0]+hw,far[1],far[2]],d=tension?[0,0,sign*.1*u]:[0,-.1*u,0];
            plate([a,b,b.map((v,i)=>v+d[i]),a.map((v,i)=>v+d[i])]);
            rod(a,b,link*1.1);rod(a.map((v,i)=>v+d[i]),b.map((v,i)=>v+d[i]),link*1.1);
          }
        }
        for(let i=0;i<n;i++){
          const offset=(i-(n-1)/2)*spacing;
          const start=vShape?[x+(i===0?-1:1)*length*.69,y,z]:[x+offset,near[1],near[2]];
          const stop=vShape?[x,height,z]:[x+offset,far[1],far[2]];
          string(start,stop,discs,porcelain,discRadius,stack);
          for(let j=0;j<=6;j++) points.push(mix(start,stop,j/6));
        }
        if(lines.length===4){
          // 4도체 요크: four separate clamp seats.
          for(const a of sides){
            rod([x-spread,end[1]+a*spread,z],[x+spread,end[1]+a*spread,z],link*1.3);
            rod([x+a*spread,end[1]-spread,z],[x+a*spread,end[1]+spread,z],link*1.1);
          }
          rod(far,[x,end[1]+spread,z],link*1.4);
        }else{
          if(!(tension&&body.kv===154&&n===lines.length))rod([x-Math.max(hw,lines.length>1?spread:0),far[1],far[2]],[x+Math.max(hw,lines.length>1?spread:0),far[1],far[2]],link*1.2);
          for(const [dx] of lines)rod([x+dx,far[1],far[2]],[x+dx,end[1],z],link*1.1);
        }
        for(const [dx,dy] of lines){
          const p=[x+dx,end[1]+dy,z],along=(s,d)=>[p[0],p[1]-sagAt(s)+d,p[2]+sign*s];
          if(tension){
            // 압축인류클램프 with its jumper terminal.
            rod(mix(p,[x+dx,y+dy,0],.06),along(.55*u,0),.06*u,aluminium);
            rod(along(.08*u,0),[p[0],p[1]-.16*u,p[2]],Math.max(.17,.05*u),aluminium);
          }else{
            // 현수클램프 over the 아마로드 wrap.
            for(const s of split?[sign]:sides){
              const q=d=>[p[0],p[1]-sagAt(d),p[2]+s*d];
              rod(p,q(.8*u),Math.max(.23,.075*u),aluminium);
              rod([p[0],p[1]+.03*u,p[2]],[p[0],p[1]-.035*u,p[2]+s*.14*u],.07*u,aluminium);
            }
            rod([p[0],p[1]+.1*u,p[2]],p,link);
          }
        }
      }
      for(const [dx,dy] of lines){
        cable(x+dx,end[1]+dy,z,sign*150,wire);
        const n=state['damper'+circuitNo+(sign>0?'Supply':'Load')];
        if(active&&lines.length<4&&n>0)damper(x+dx,end[1]+dy,z+(tension?sign*.55*u:0),sign,Math.min(5,n));
      }
      // Spacer record is for the forward span, not both directions. Positions are symbolic.
      if(active&&lines.length===4&&sign===-1&&Number.isSafeInteger(state.spanSpacerCount)&&state.spanSpacerCount>0){
        const visible=Math.min(12,state.spanSpacerCount);
        for(let i=0;i<visible;i++){
          const step=10+(i+1)*48/(visible+1),at=z+sign*step;
          const sy=end[1]-sagAt(step),hub=spread*.45;
          // 스페이서 댐퍼: square frame with four clamp arms.
          for(const a of sides){
            rod([x-hub,sy+a*hub,at],[x+hub,sy+a*hub,at],.035*u,aluminium);
            rod([x+a*hub,sy-hub,at],[x+a*hub,sy+hub,at],.035*u,aluminium);
            for(const b of sides)rod([x+a*hub,sy+b*hub,at],[x+a*spread,sy+b*spread,at],.04*u,aluminium);
          }
        }
      }
    }
    if(split&&sides.every(sign=>countFor(sign,active))){
      for(const [dx,dy] of wires)rod([x+dx,height+dy,-splitDepth],[x+dx,height+dy,splitDepth],.17,wire);
    }
    if(tension&&sides.every(sign=>countFor(sign,active))){
      // 점퍼선 hangs clear of the arm tip between the two dead-end clamps.
      const sag=Math.min((body.kv===345?3.6:1.9)*u,gap*.62),startY=y-SLOPE*length-.16*u;
      for(const [dx,dy] of lines){
        const loop=t=>[x+dx,startY+dy-(sag-SLOPE*length)*(1-Math.abs(t)**2.4),length*t];
        for(let j=0;j<20;j++)rod(loop(-1+j/10),loop(-1+(j+1)/10),.17,wire);
      }
      if(lines.length>1)for(const t of [-.45,.45]){
        const jy=startY-(sag-SLOPE*length)*(1-.45**2.4);
        rod([x-spread,jy-(lines.length===4?spread:0),length*t],[x+spread,jy-(lines.length===4?spread:0),length*t],.045*u,aluminium);
      }
    }
  }
  for(const sign of sides){
    const side = sign===-1?'left':'right';
    const circuit = (state.circuitOneSide||'left')===side?'#1':'#2';
    arms.forEach(([y,span],index)=>{
      const selected = four && activePair===(index<3?'lower':'upper');
      const base = radius(y);
      const tip = sign*span;
      if(pole){
        // Each cross section gives the distance from the shaft, bottom, top and half-depth.
        const sections = flanged
          ? [[base+.2,y-.5,y+1.25,1],[span,y,y+.7,.45]]
          : [[base*.85,y-profile.rise,y-profile.rise+1.35,.85],
             [span-profile.tipLength,y,y+.8,.5],[span,y,y+.8,.5]];
        if(flanged) beam([sign*(base+.2),y-.7,0],[sign*(base+.2),y+1.5,0],1.15,steel);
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
        // 3각암: two 암주재 below and two 암조재 above meet at the arm tip.
        const upper=radius(y+armRise),main=Math.max(.26,.11*u),minor=main*.55,nose=.05*u;
        const post=(t,d)=>[sign*(base+(span-base)*t),y,d*(base+(nose-base)*t)];
        const tie=(t,d)=>[sign*(upper+(span-upper)*t),y+armRise+(.1*u-armRise)*t,d*(upper+(nose-upper)*t)];
        const count=clamp(Math.round((span-base)/(armRise*.75)),3,6);
        for(const d of sides){
          angle(post(0,d),post(1,d),main,[0,-1,0]);
          angle(tie(0,d),tie(1,d),main*.85,[0,0,d]);
          for(let i=0;i<count;i++){
            const a=i/count,b=(i+1)/count;
            if(i)angle(post(a,d),tie(a,d),minor,[0,0,d]);
            if(i<count-1)angle(tie(a,d),post(b,d),minor,[0,0,d]);
          }
        }
        for(let i=0;i<count;i++){
          const a=i/count,b=(i+1)/count,d=i%2?1:-1;
          if(i){
            angle(post(a,-1),post(a,1),minor,[0,-1,0]);
            if(i%2===0)angle(tie(a,-1),tie(a,1),minor*.8,[0,1,0]);
          }
          if(i<count-1)angle(post(a,d),post(b,-d),minor,[0,-1,0]);
        }
        // Arm plate that carries the 철탑부착금구.
        plate([[tip-sign*.3*u,y+.06*u,0],[tip+sign*.05*u,y+.06*u,0],[tip+sign*.05*u,y-.08*u,0],[tip-sign*.1*u,y-.08*u,0]],paint(y)[1]);
      }
      beam([tip,y,-.13*u],[tip,y,.13*u],.1*u,selected?gold:fitting,{shape:'round'});
      const points=[[tip,y,0]];
      insulators(tip,y,points,!four||!activePair||selected,circuit.slice(1));
      if(index===(four && activePair==='upper'?3:0)){
        const count=state['supportCount'+circuit.slice(1)];
        for(let j=0;j<count;j++){
          const x=sign*(span-(span-base)*(j+1)/(count+1));
          string([x,y,0],[x,y-1.7*u,0],8,porcelain,discRadius,8*pitch);
          rod([x,y-1.7*u,-.3*u],[x,y-1.7*u,.3*u],.07*u,aluminium);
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
      if(!four||selected)protection(circuit,circuit.slice(1),tip,y);
    });
    const topArm=arms.at(-1),seat=topArm[1]*.78;
    const tip = crown ? [sign*seat,97,0] : [single?0:sign*6,99,0];
    if(pole){
      if(ground && !single) beam([0,96,0],tip,1.25,undefined,{shape:'round'});
    }else if(crown){
      // 가공지선용 암: level top chord, tie rising from the top crossarm.
      const low=topArm[0]+armRise;
      for(const depth of sides){
        const top = [sign*radius(97),97,depth*radius(97)];
        const base = [sign*radius(low),low,depth*radius(low)];
        const end=[tip[0],97,depth*.05*u],out=[0,0,depth];
        angle(top,end,Math.max(.24,.09*u),out);
        angle(base,end,Math.max(.24,.09*u),out);
        for(let i=1;i<4;i++){
          const a = mix(top,end,i/4), b = mix(base,end,i/4);
          angle(a,b,.17,out);
          angle(b,mix(top,end,(i-1)/4),.17,out);
        }
      }
    }else{
      const low=topArm[0]+armRise,r=radius(low);
      for(const depth of sides){
        const base = [sign*r,low,depth*r];
        angle(base,tip,.42,[[sign,0,0],[0,0,depth]]);
        for(let i=1;i<4;i++){
          const a=mix(base,tip,i/4),b=mix([-sign*r,low,depth*r],tip,i/4);
          angle(a,b,.19,[0,0,depth]);
          angle(mix(base,tip,(i-1)/4),b,.19,[0,0,depth]);
          angle(a,mix([sign*r,low,-depth*r],tip,(i-1)/4),.19,[sign,0,0]);
        }
      }
    }
    if(ground && (!single || sign===1)){
      const color = (single?ground.single:ground[side])==='OPGW'?aluminium:wire;
      if(!pole)rod(tip,[tip[0],tip[1]-.25*u,0],.05*u);
      const wy=pole?tip[1]:tip[1]-.25*u;
      for(const end of sides) cable(tip[0],wy,0,end*150,color,.13);
      const number=single?'':modelApi.groundCircuit(side,state.circuitOneSide);
      if(number)label([tip[0]+sign*5,tip[1]+4,0],number+' '+ground[side],'#284752');
    }
    for(const [level,y] of (state.specialAviationLayout?[]:[['upper',89],['lower',26]])){
      const key=level+(sign>0?'Supply':'Load');
      const intensity=state.lampUnits?.[key];
      if(!['고광도','중광도','저광도'].includes(intensity))continue;
      const z = sign*radius(y);
      beam([0,y,z],[0,y+2,z],.3,steel,{shape:'round'});
      beam([0,y+2,z],[0,y+3,z],1.3,steel,{shape:'round'});
      lamps.push({key,intensity,point:[0,y+2.7,z]});
    }
  }
  if(state.specialAviationLayout){
    for(const lamp of modelApi.specialAviationLamps(state)){
      if(lamp.intensity==='미설치')continue;
      const y=[97,72,48,26][lamp.row];
      const x=lamp.side*(radius(y)+1.4), z=radius(y);
      beam([x,y,z],[x,y+2,z],.3,steel,{shape:'round'});
      beam([x,y+2,z],[x,y+3,z],1.3,steel,{shape:'round'});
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
    if(!width || width<.2) continue;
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
    view.zoom = clamp(view.zoom,1,MAX_ZOOM);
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
    plus.disabled = view.zoom>=MAX_ZOOM;
    schedule();
  }
  function zoom(factor,dx=0,dy=0){
    const next = clamp(view.zoom*factor,1,MAX_ZOOM);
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
