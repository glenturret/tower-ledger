/* Front-oriented illustrative elevation, not a site-specific engineering drawing. */
(function(root){
const {towerDesignClass,recordedDiscs,visualDiscs,damperSummary,arcGeometry,towerDesign,towerProportions,designVoltage,insulatorAssembly,specialAviationLamps,specialLampClass,specialLampLabel,insulatorPinStatus,conductorLabel,insulatorLayoutLabel,poleType,tubularPoleProfile,steelPoleProfile,groundCircuit} = root.LedgerModel || require('./model.js');
let seq=0;
function lineKey(name){
  return (name||'').trim().replace(/^\d+\s*kV\s*/i,'').replace(/[\s\u2010-\u2014\u2212-]/g,'').toLowerCase().replace(/^의령신청양수$/,'의령산청양수');
}
function activePosition(s){
  if(s.towerCircuitCount!==4)return;
  const key=lineKey(s.activeLineName);
  const matches=['upper','lower'].filter(position=>key&&lineKey(s.pairedLines?.[position])===key);
  if(matches.length===1)return matches[0];
}
// Oblique span view. The two rails terminate at matching arms on both towers.
const ecoSteel={shade:'#769a42',base:'#acd36e',light:'#d9efad'};
function markerSpan(s,id){
  const hasBalls=!!s.ballCircuits||s.ballCount!==undefined;
  const showSpacers=s.conductorCount===4&&Number.isSafeInteger(s.towerNumber)&&!!s.nextTower;
  if(!hasBalls&&!showSpacers)return '';
  const current=s.towerNumber,start=current?current+'호':'현재 철탑';
  const end=s.nextTower||(current?(current+1)+'호':'다음 철탑');
  const span=start+' → '+end;
  const header=span+(showSpacers?' 구간':' 항공장애표시구');
  const hasSpacerCount=Number.isSafeInteger(s.spanSpacerCount)&&s.spanSpacerCount>=0;
  const spacerText='스페이서 '+(hasSpacerCount?s.spanSpacerCount.toLocaleString('ko-KR')+'개':'미등록');
  const height=showSpacers?(hasBalls?326:280):272;
  const tower=(x,y,k,eco=false)=>`<g transform="translate(${x} ${y}) scale(${k})" fill="none" stroke-linejoin="round">
    <path d="M-21 115 -7 0 2 -7 19 108 11 115Z" fill="${eco?ecoSteel.light:'#d6e1df'}" fill-opacity=".5" stroke="${eco?ecoSteel.base:'#708b91'}"/>
    <path d="M-21 115 -7 0 11 115 M-15 74 5 40 -10 40 6 74 -21 115 M-11 42 -3 18 -7 0 M-21 115 6 74 -15 74 11 115" stroke="${eco?ecoSteel.shade:'#4c6977'}" stroke-width="2.5"/>
    <path d="M-7 0 2 -7 19 108 11 115 M0 40 9 35 M4 74 14 67" stroke="${eco?ecoSteel.base:'#829aa3'}" stroke-width="2"/>
    <path d="M-25 25 -6 9 23 3 10 17 -25 25Z M-29 47 -5 32 26 25 10 40 -29 47Z" stroke="${eco?ecoSteel.shade:'#466471'}" fill="${eco?ecoSteel.light:'#b9cbd0'}" stroke-width="2"/>
    </g>`;
  let svg=`<svg data-kind="marker-span" viewBox="0 0 640 ${height}" role="img" aria-label="${header} 개념도${showSpacers?' · '+spacerText:''}" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="${id}-span-bg" x2="0" y2="1"><stop stop-color="#e4f1f4"/><stop offset="1" stop-color="#fafaf2"/></linearGradient></defs>
    <rect width="640" height="${height}" rx="16" fill="url(#${id}-span-bg)"/>
    <text x="20" y="32" font-size="23" font-weight="700" fill="#233f49">${header}</text>
    <path d="M20 201 Q210 174 300 184 T620 166 L620 210 H20Z" fill="#d7e5da"/>
    ${tower(544,44,.96)}`;
  const rows=s.ballCircuits||[];
  const summaries=[];
  for(let i=0;i<2;i++){
    // Coordinates correspond to the two tips of the upper crossarm.
    const [x1,y1,x2,y2]=i===0?[96,67,566.08,46.88]:[48,89,520,68];
    const mid=(x1+x2)/2,control=(y1+y2)/2+72,row=rows[i]||{};
    svg+=`<path data-circuit="#${i+1}" d="M${x1} ${y1} Q${mid} ${control} ${x2} ${y2}" fill="none" stroke="${i?'#536e78':'#8299a0'}" stroke-width="2"/>`;
    const count=row.presence==='no'?0:row.count??(row.presence==='yes'?1:0);
    const color=row.color==='white'?'#ffffff':row.color==='orange'?'#dc854a':'#a6b6bc';
    for(let j=0;j<count;j++){
      const t=(j+1)/(count+1),x=x1+(x2-x1)*t,y=(1-t)*(1-t)*y1+2*(1-t)*t*control+t*t*y2;
      const radius=Math.min(10,210/(count+1));
      svg+=`<circle class="marker-ball" data-circuit="#${i+1}" cx="${x}" cy="${y}" r="${radius}" fill="${color}" stroke="#455f68" stroke-width="1.3"/>`;
      if(radius>=5)svg+=`<ellipse cx="${x-radius*.28}" cy="${y-radius*.35}" rx="${radius*.3}" ry="${radius*.2}" fill="white" opacity=".7"/>`;
    }
    svg+=`<text x="${x2-53}" y="${y2+9}" fill="#334f58" font-size="16">#${i+1}</text>`;
    summaries.push('#'+(i+1)+' '+(row.presence==='no'?'무':row.count!==undefined?row.count+'개':row.presence==='yes'?'유 · 수량 미확인':'미확인'));
  }
  const caption=!s.ballCircuits&&Number.isInteger(s.ballCount)?'기존 '+s.ballCount+'개 · 회선별 미지정':summaries.join('　　 ');
  if(showSpacers&&hasSpacerCount&&s.spanSpacerCount>0){
    // Count markers are symbolic; spacing from a count alone is not surveyed.
    const visible=Math.min(12,s.spanSpacerCount);
    for(let j=0;j<visible;j++){
      const t=(j+1)/(visible+1),sx=94+430*t,sy=120+Math.sin(Math.PI*t)*28;
      svg+=`<g data-kind="span-spacer-symbol" transform="translate(${sx} ${sy})"><rect width="10" height="10" x="-5" y="-5" rx="1.5" fill="#f5f5f0" stroke="#486470" stroke-width="1.5"/><path d="M-5 -5L5 5 M-5 5L5 -5" stroke="#486470" stroke-width="1"/></g>`;
    }
  }
  const spacerY=hasBalls?269:223;
  const spacerBadge=showSpacers?`<g data-kind="span-spacer-count"><rect x="20" y="${spacerY}" width="600" height="44" rx="12" fill="#d1ece5"/><text x="35" y="${spacerY+30}" fill="#143f3d" font-size="25" font-weight="700">${spacerText}</text></g>`:'';
  return svg+(poleType(s.towerType)?'<path d="M73 61V178 M48 89L73 77L96 67" fill="none" stroke="'+(s.towerPaintColor==='친환경'?ecoSteel.base:'#647c86')+'" stroke-width="6"/>':tower(73,64,1,s.towerPaintColor==='친환경'))+`<g fill="#24414a" font-size="21" text-anchor="middle"><text x="73" y="204">${start}</text><text x="544" y="184">${end}</text></g>
    ${hasBalls?`<text x="20" y="251" fill="#24414a" font-size="21">${showSpacers?'항공장애표시구 · ':''}${caption}</text>`:''}${spacerBadge}</svg>`;
}
function damperCountPanel(s){
  if(s.conductorCount===4)return '';
  const rows=damperSummary(s);
  if(!rows.length)return '';
  const h=45+rows.length*42+22;
  let svg='<svg data-kind="damper-count-panel" viewBox="0 0 640 '+h+'" role="img" aria-label="S.B 댐퍼 기록 수량 개념도" xmlns="http://www.w3.org/2000/svg"><rect width="640" height="'+h+'" rx="16" fill="#edf5f4"/><text x="20" y="30" font-weight="700" font-size="22" fill="#243e4b">S.B 댐퍼 · 등록 수량</text>';
  for(let i=0;i<rows.length;i++){
    const row=rows[i],y=48+i*42;
    svg+='<g data-damper-key="'+row.key+'"><text x="20" y="'+(y+19)+'" font-size="20" fill="#243e4b">'+row.label+'</text><text x="570" y="'+(y+19)+'" text-anchor="end" font-weight="700" font-size="20" fill="#243e4b">'+row.count+'개</text>';
    for(let j=0;j<Math.min(5,row.count);j++){
      const x=246+j*44;
      svg+='<g data-kind="damper-count-symbol" transform="translate('+x+' '+(y+5)+')"><path d="M-12 4 H12 M0 -7 V4" fill="none" stroke="#536d77" stroke-width="3"/><rect x="-13" y="0" width="8" height="8" rx="3" fill="#789197"/><rect x="5" y="0" width="8" height="8" rx="3" fill="#789197"/></g>';
    }
    svg+='</g>';
  }
  return svg+'<text x="20" y="'+(h-10)+'" font-size="15" fill="#627980">위치·상별 배분을 나타내지 않는 수량 기호</text></svg>';
}
function diagram(s,id='tower',showTargets=false){
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const installedLamp=intensity=>['고광도','중광도','저광도'].includes(intensity);
const aviation=s.towerPaintColor==='항공도장';
let x='<svg class="'+(aviation?'nightElevation':'dayElevation')+'" viewBox="0 0 640 570" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="철탑 입체 개념도"><defs><linearGradient id="'+id+'-sky" x1="0" y1="0" x2="0" y2="100%"><stop stop-color="#b9dff2"/><stop offset="1" stop-color="#edf5f1"/></linearGradient><linearGradient id="'+id+'-steel"><stop stop-color="#486777"/><stop offset=".5" stop-color="#9eb6bf"/><stop offset="1" stop-color="#405e6b"/></linearGradient><linearGradient id="'+id+'-glass"><stop stop-color="#f2f7f9"/><stop offset=".45" stop-color="#c6d5dc"/><stop offset="1" stop-color="#8399a4"/></linearGradient></defs><rect width="640" height="570" rx="20" fill="url(#'+id+'-sky)"/>';
// Only aviation-painted towers use night scenery. Other finishes use daylight.
if(aviation){
  x=x.replace('#b9dff2','#091525').replace('#edf5f1','#425c76').replace('#486777','#526773').replace('#9eb6bf','#eef4f6').replace('#405e6b','#718894');
  x+='<g data-kind="stars" fill="#dceaff" opacity=".64" aria-hidden="true">';
  for(let i=0;i<34;i++)x+='<circle cx="'+(18+(i*137)%602)+'" cy="'+(13+(i*43)%285)+'" r="'+(i%5===0?1.55:.75)+'"/>';
  x+='</g>';
}
const pole=poleType(s.towerType);
const flanged=pole==='강관주';
const profile=flanged ? steelPoleProfile : tubularPoleProfile;
const poleScale=4.08;
const poleY=height=>501-height*poleScale;
const poleRadius=y=>profile.radius((501-y)/poleScale)*poleScale;
let paintingSteel=false;
if(aviation){
  const stops=[];
  for(let i=0;i<7;i++){
    const color=i%2?'#fffaf0':'#df5129';
    stops.push('<stop offset="'+i/7+'" stop-color="'+color+'"/><stop offset="'+(i+1)/7+'" stop-color="'+color+'"/>');
  }
  x+='<defs><linearGradient id="'+id+'-aviation" gradientUnits="userSpaceOnUse" x1="0" y1="93" x2="0" y2="512">'+stops.join('')+'</linearGradient></defs>';
}
const eco=s.towerPaintColor==='친환경';
if(eco){
  x+='<defs><linearGradient id="'+id+'-eco" gradientUnits="userSpaceOnUse" x1="200" y1="100" x2="440" y2="490"><stop stop-color="'+ecoSteel.light+'"/><stop offset=".46" stop-color="'+ecoSteel.base+'"/><stop offset="1" stop-color="'+ecoSteel.shade+'"/></linearGradient></defs>';
}
const finish=aviation?'aviation':eco?'eco':'';
const paint=color=>finish&&paintingSteel&&color!=='none'?'url(#'+id+'-'+finish+')':color;
const path=(d,c,w=2,fill='none')=>{x+='<path d="'+d+'" stroke="'+paint(c)+'" stroke-width="'+w+'" fill="'+paint(fill)+'" stroke-linecap="round" stroke-linejoin="round"/>';};
const text=(xx,y,t,c='#536c77',size=20)=>{x+='<text x="'+xx+'" y="'+y+'" text-anchor="middle" fill="'+c+'" font-size="'+size+'" font-family="system-ui,sans-serif">'+esc(t)+'</text>';};
const circle=(xx,y,r,c,cls='')=>{x+='<circle '+(cls?'class="'+cls+'"':'')+' cx="'+xx+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';};
const terrain=(s.terrain||'').split(' · ')[0];
x+='<g class="'+(aviation?'nightTerrain':'dayTerrain')+'">';
if(terrain==='산악지'){path('M0 490 L65 380 L125 446 L190 351 L290 490Z','none',0,'#dce9e2');path('M410 490 L480 375 L550 433 L596 368 L640 440 V540 H0 V500Z','none',0,'#c4dbcc');for(const xx of [45,92,540,590]){path('M'+xx+' 481 v30','#728d7e',3);path('M'+(xx-17)+' 485 L'+xx+' 446 L'+(xx+17)+' 485Z','none',0,'#83aa91');}}
else if(terrain==='논'||terrain==='밭'){path('M0 480 H640 V570 H0Z','none',0,'#dce6c9');for(let y=495;y<565;y+=19)path('M0 '+y+' H640','#aec29b',2);for(let xx=-100;xx<800;xx+=110)path('M320 470 L'+xx+' 570','#f7f5db',5);}
else if(terrain==='비닐하우스단지'){
  path('M0 491 Q320 478 640 491 V570 H0Z','none',0,'#b1c79d');
  for(const [left,top,width] of [[15,480,58],[82,490,64],[156,503,57],[430,494,58],[497,482,64],[570,495,56]]){
    const floor=top+29;
    path('M'+left+' '+floor+' V'+(top+15)+' Q'+(left+width/2)+' '+(top-11)+' '+(left+width)+' '+(top+15)+' V'+floor+' Z','#789597',1.6,'#eaf4ed');
    for(const offset of [width*.28,width*.55,width*.8])path('M'+(left+offset)+' '+floor+' V'+(top+10),'#b7cdca',1.2);
  }
}
else if(terrain==='도심지'){for(const [xx,y,w] of [[25,410,65],[105,441,40],[485,420,55],[556,390,65]]){x+='<rect x="'+xx+'" y="'+y+'" width="'+w+'" height="'+(515-y)+'" rx="3" fill="#d1dee2"/>';for(let yy=y+14;yy<500;yy+=18)for(let a=xx+10;a<xx+w-6;a+=16)x+='<rect x="'+a+'" y="'+yy+'" width="6" height="8" fill="#9ab2bd"/>';}path('M0 524 H640','#b3c5cb',24);path('M0 524 H640','#f9fbf9',2);}
else path('M0 515 Q320 495 640 515 V570 H0Z','none',0,'#e4ece6');
x+='<ellipse cx="350" cy="527" rx="'+(pole?65:134)+'" ry="17" fill="#365160" opacity=".16"/>';
x+='</g>';
// The front attachment points stay fixed so left and right remain easy to compare.
// Widths follow the same design table as the 3D model; the drawing is widened evenly for touch.
const body=towerProportions(s),WIDEN=8;
const waistY=s.towerCircuitCount===4?392:344;
const bodyWidth=y=>WIDEN*(y>waistY?body.waist+(y-waistY)/4.01*body.slope:body.waist*(1-.25*(waistY-y)/(waistY-111)));
const levels=(s.towerCircuitCount===4?[512,446,392,346,300,245,199,153,111]:[512,446,392,344,305,267,228,190,150,111]).map(y=>[y,bodyWidth(y)]);
const front=([y,w],side)=>[320+side*w,y];
const rear=([y,w],side)=>[320+side*w*.76+13+w*.28,y-5-w*.20];
const point=([px,py])=>px.toFixed(1)+' '+py.toFixed(1);
const segment=(from,to,color,width)=>path('M'+point(from)+' L'+point(to),color,width);
const face=(vertices,color)=>path('M'+vertices.map(point).join(' L')+' Z','none',0,color);
function foundation([xx,yy]){
  x+='<g data-kind="concrete-foundation">';
  face([[xx-15,yy],[xx+6,yy-8],[xx+23,yy-1],[xx+1,yy+8]],'#e0e3df');
  face([[xx-15,yy],[xx+1,yy+8],[xx+1,yy+22],[xx-15,yy+13]],'#8f9d9f');
  face([[xx+1,yy+8],[xx+23,yy-1],[xx+23,yy+13],[xx+1,yy+22]],'#b2bebd');
  path('M'+(xx-8)+' '+(yy-1)+' l15 2','#576b76',3);
  for(const dx of [-5,7])circle(xx+dx,yy,1.6,'#eef2ef');
  x+='</g>';
}
if(pole){
  const fill='url(#'+id+'-'+(finish||'steel')+')';
  x+='<g data-kind="pole" aria-label="'+pole+'">';
  path('M286 522 L291 502 H349 L354 522 Z','#829397',2,'#b4c0c2');
  function shaft(top,bottom,r1,r2){
    face([[320-r1,top],[320+r1,top],[320+r2,bottom],[320-r2,bottom]],fill);
    segment([320-r1,top],[320-r2,bottom],'#4c6372',1.4);
    segment([320+r1,top],[320+r2,bottom],'#4c6372',1.4);
  }
  shaft(93,501,poleRadius(93),poleRadius(501));
  if(flanged){
    for(const height of steelPoleProfile.joints){
      const y=poleY(height), r=poleRadius(y);
      for(const sign of [-1,1]){
        const edge=320+sign*r;
        face([[edge,y-6],[edge+sign*5,y],[edge,y+6]],'#465e6c');
      }
      segment([316-r,y],[324+r,y],'#354e5c',4);
    }
  }else{
    segment([313,93],[327,93],'#405e6b',3);
    segment([319,113],[316,501],'#ffffffaa',1.5);
    segment([325,342],[328,501],'#526773',1);
  }
  segment([296,501],[344,501],'#485e69',6);
  if(s.groundWires?.count===2) path('M268 93 L320 115 L372 93',fill,7);
  x+='</g>';
  paintingSteel=true;
}else{
  for(const side of [-1,1]){
    foundation(rear(levels[0],side));
  }
  paintingSteel=true;
  for(let i=0;i<levels.length-1;i++){
    const lower=levels[i],upper=levels[i+1];
    // Open lattice: both faces and the opposite legs remain visible.
    for(const side of [-1,1]){
      segment(rear(lower,side),rear(upper,side),'#8ca4ae',3);
      segment(rear(lower,side),rear(upper,-side),'#b5c8ce',1.6);
      segment(front(lower,side),rear(lower,side),'#78939e',2.5);
      segment(front(lower,side),rear(upper,side),'#7f9ba5',2);
    }
    segment(rear(lower,-1),rear(lower,1),'#9eb4bc',1.8);
    const middle=[(lower[0]+upper[0])/2,(lower[1]+upper[1])/2];
    segment(front(middle,-1),front(middle,1),'#91a4ae',1.5);
    for(const side of [-1,1]){
      segment(front(lower,side),front(upper,-side),'#536d7b',2.8);
      const a=front(lower,side),b=front(upper,-side);
      segment([a[0]+.7,a[1]-1],[b[0]+.7,b[1]-1],'#cad7dc',.8);
      segment(front(lower,side),front(upper,side),'#4d626e',6);
      segment([a[0]-1,a[1]],front(upper,side),'url(#'+id+'-steel)',3.5);
      const mid=front(middle,side);
      segment(mid,[320,middle[0]+(lower[0]-upper[0])*.25],'#8298a3',1.2);
      face([[a[0]-4,a[1]-7],[a[0]+4,a[1]-7],[a[0]+5,a[1]+3],[a[0]-5,a[1]+3]],'#82949d');
      for(const dy of [-4,0])circle(a[0],a[1]+dy,1.1,'#e8eff2');
    }
    segment(front(lower,-1),front(lower,1),'#627f8d',2.6);
  }
  segment(front(levels.at(-1),-1),front(levels.at(-1),1),'#526f7e',5);
  // 발판볼트는 A각과 C각 주주재에만 설치한다.
  for(let i=0;i<levels.length-1;i++){
    for(const [foot,side] of [[front,-1],[rear,1]]){
      const a=foot(levels[i],side),b=foot(levels[i+1],side),n=Math.max(2,Math.round((a[1]-b[1])/9));
      for(let j=i?0:2;j<n;j++){
        const px=a[0]+(b[0]-a[0])*j/n,py=a[1]+(b[1]-a[1])*j/n;
        path('M'+px.toFixed(1)+' '+py.toFixed(1)+' h'+side*6,'#667e8b',1.3);
      }
    }
  }
}
const fourCircuits=s.towerCircuitCount===4;
const armLevels=fourCircuits ? [[153,110],[199,126],[245,110],[300,110],[346,126],[392,110]]
  : pole ? profile.arms.map(([height,span])=>[poleY(height),span*poleScale]).reverse()
  : [[190,106],[267,134],[344,106]];
const armDepth=fourCircuits?16:23;
const highlighted=activePosition(s);
if(highlighted){
  const top=highlighted==='upper'?119:266;
  x+='<rect data-highlight="'+highlighted+'" x="62" y="'+top+'" width="516" height="135" rx="13" fill="#493b22" fill-opacity=".25" stroke="#ffd477" stroke-width="2"/>';
}
function bodyHalfWidth(y){
  for(let i=0;i<levels.length-1;i++){
    const [low,wide]=levels[i], [high,narrow]=levels[i+1];
    if(y>=high&&y<=low)return narrow+(wide-narrow)*(y-high)/(low-high);
  }
  return levels.at(-1)[1];
}
for(const [i,[y,width]] of armLevels.entries()){
  const lit=highlighted===(i<3?'upper':'lower');
  x+='<g data-kind="crossarm-level">';
  for(const side of [-1,1]){
    if(pole){
      const tip=320+side*width;
      const color=lit?'#ffd477':'url(#'+id+'-steel)';
      if(flanged){
        const start=320+side*(poleRadius(y)+1);
        face([[start,y-5],[tip,y-3],[tip,y],[start,y+2]],color);
        segment([start,y-6],[start,y+3],'#354e5c',4);
      }else{
        const base=y+profile.rise*poleScale;
        const start=320+side*poleRadius(base);
        const bend=tip-side*profile.tipLength*poleScale;
        const armColor=lit ? '#ffd477' : '#435e6e';
        face([[start,base-5.5],[bend,y-3.3],[tip,y-3.3],[tip,y],[bend,y],[start,base]],armColor);
        if(!s.insulatorType) segment([tip-side*7,y+3.5],[tip-side*2,y+3.5],'#405e6b',3.5);
      }
      if(flanged) circle(tip,y,3,'#405e6b');
      continue;
    }
    const rootX=320+side*bodyHalfWidth(y);
    const tipX=320+side*width;
    const lower=t=>[rootX+(tipX-rootX)*t,y];
    const upper=t=>[rootX+(tipX-rootX)*t,y-armDepth+(armDepth-4)*t];
    const back=([xx,yy])=>[xx+10,yy-8];
    segment(back(lower(0)),back(lower(1)),'#9db7c5',2.3);
    segment(back(upper(0)),back(upper(1)),'#a8c0ca',2.3);
    for(let i=0;i<4;i++){
      const t=i/4,next=(i+1)/4;
      segment(back(lower(t)),back(upper(next)),'#85a5b6',1.4);
      segment(upper(t),back(upper(t)),'#b1c9d4',1.5);
      segment(lower(t),upper(t),'#789cac',1.7);
      segment(i%2?upper(t):lower(t),i%2?lower(next):upper(next),'#b7ced9',2.1);
    }
    segment(upper(0),upper(1),lit?'#ffe6a3':'#c2d5dd',lit?4:3.2);
    segment(lower(0),lower(1),lit?'#ffd477':'#abc4d0',lit?4.8:3.4);
    segment(upper(1),lower(1),'#89a9ba',2.3);
    segment(lower(1),back(lower(1)),'#b3cad6',2.3);
    circle(tipX,y,3.4,'#d3e3e9');
    for(const t of [0,.5,1]){
      const [bx,by]=lower(t);
      circle(bx,by,2.3,'#6d818b');circle(bx-.5,by-.7,.9,'#f5f8f9');
    }
  }
  x+='</g>';
}
paintingSteel=false;
if(fourCircuits){
  if(highlighted){
    const y=highlighted==='upper'?115:262;
    const name=s.activeLineName.replace(/^\d+\s*kV\s*/i,'');
    const label=highlighted==='upper'?'\uc0c1\ubd80':'\ud558\ubd80';
    x+='<rect x="62" y="'+(y-23)+'" width="216" height="30" rx="8" fill="#ffdc86"/>';
    text(170,y,label+' \u00b7 '+name,'#302410',23);
  }
  for(const [label,top,bottom] of [['상부',153,245],['하부',300,392]]){
    path('M56 '+top+' H45 V'+bottom+' H56','#d6e5ee',2);
    text(24,(top+bottom)/2+5,label,'#263f50',15);
  }
}
text(517,115,s.towerCircuitCount?s.towerCircuitCount+'회선':'2회선 예시','#263f50',19);
const g=s.groundWires;
const groundSpan=pole?52:armLevels[0][1];
if(!pole){
  paintingSteel=true;
  if(g?.count===1){
    path('M305 145 L320 93 L335 145 M312 120 H328','#567385',3);
  }else{
    path('M312 111 V93 H328 V111 M312 93 L328 111 M328 93 L312 111','#567385',3);
    for(const side of [-1,1]){
      const tip=[320+side*groundSpan,93];
      const top=[320+side*8,93];
      const base=[320+side*15,145];
      segment(top,tip,'#425f70',3.5);
      segment(base,tip,'#526e7c',3);
      const joint=(i,upper)=>{
        const a=upper?top:base;
        return a.map((v,k)=>v+(tip[k]-v)*i/5);
      };
      for(let i=0;i<5;i++){
        segment(joint(i,true),joint(i,false),'#6b8794',1.5);
        segment(joint(i,i%2),joint(i+1,!(i%2)),'#587581',2);
      }
    }
  }
  paintingSteel=false;
  for(const side of [-1,1])foundation(front(levels[0],side));
}
const slots=g?(g.count===1?[[320,g.single,'중앙']]:[[320-groundSpan,g.left,['좌',groundCircuit('left',s.circuitOneSide)].filter(Boolean).join(' ')],[320+groundSpan,g.right,['우',groundCircuit('right',s.circuitOneSide)].filter(Boolean).join(' ')]]):[];
for(const [xx,type,pos] of slots){const c=type==='OPGW'?'#387d9e':'#8d7862';path('M'+(xx-26)+' 62 L'+xx+' 93 L'+(xx+12)+' 119',c,3);circle(xx,93,5,c);text(xx<320?xx-90:xx>320?xx+90:320,76,pos+' '+type,c,22);}
if(!g)text(320,62,'가공지선 미등록','#8ca0a8',20);
const count=s.stringSides?Math.max(0,s.stringSides.supply||0,s.stringSides.load||0):s.stringCount||0;
const wireOffsets=s.conductorCount===1?[0]:s.conductorCount===4?[-4.5,-1.5,1.5,4.5]:[-2,2];
const stringScale=fourCircuits || pole ? .68 : 1;
if(steelPoleProfile.showExample(s)){
  for(const [y,w] of armLevels){
    for(const side of [-1,1]){
      const xx=320+side*w;
      x+='<path d="M'+xx+' '+(y+4)+' v23" stroke="#516b79" stroke-width="3.5" stroke-dasharray="4 4"/>';
      circle(xx,y+28,3.5,'#516b79');
    }
  }
}
if(s.insulatorType && count){
  const horizontal=s.insulatorType==='내장';
  const vShape=!s.stringSides&&s.stringArrangement==='V';
  const length=48*stringScale;
  const angle=36;
  const halfWidth=length*Math.sin(angle*Math.PI/180);
  const drop=vShape ? length*Math.cos(angle*Math.PI/180) : length;
  for(const [y,w] of armLevels){
    for(const side of [-1,1]){
      const xx=320+side*w;
      const ex=horizontal ? xx+side*length : xx;
      const ey=horizontal ? y : y+drop;
      const oldLayout=!s.stringSides;
      // In the 2D elevation, tension is illustrated looking sideways:
      // screen left is the previous tower (supply), right is the next tower (load).
      const rows=horizontal?[-1,1].map(d=>[d,oldLayout?count:s.stringSides[d<0?'supply':'load']||0]):[[side,count]];
      const stringId=id+'-arm-'+y+'-'+(side<0?'left':'right');
      if(horizontal&&oldLayout)x+='<g id="'+stringId+'">';
      for(const [d,quantity] of (horizontal&&oldLayout?[[side,count]]:rows)){
        if(!quantity)continue;
        const end=horizontal?xx+d*length:ex;
        for(let n=0;n<quantity;n++){
          const offset=(n-(quantity-1)/2)*18*stringScale;
          const direction=n===0 ? -1 : 1;
          const startX=xx+(vShape ? direction*halfWidth : horizontal ? 0 : offset);
          const startY=y+(horizontal ? offset : 0);
          const endX=horizontal || vShape ? end : startX;
          const endY=horizontal ? startY : ey;
          const rotation=horizontal ? 90 : vShape ? direction*angle : 0;
          segment([xx,y],[startX,startY],'#435e69',2);
          if(!vShape) segment([end,ey],[endX,endY],'#435e69',2);
          const center=[(startX+endX)/2,(startY+endY)/2];
          x+='<g data-kind="insulator-string"'+(horizontal&&!oldLayout?' data-string-side="'+(d<0?'supply':'load')+'"':'')+' transform="translate('+point(center)+') rotate('+rotation+') scale('+stringScale+')">';
          path('M0 -24 V24','#58777c',2.5);
          for(let k=1,n=visualDiscs(s,insulatorAssembly(s).discs);k<=n;k++){
            const j=-24+48*k/(n+1);
            x+='<ellipse data-kind="insulator-disc" cx="0" cy="'+j+'" rx="8" ry="2.7" fill="url(#'+id+'-glass)" stroke="#5d727c" stroke-width=".8"/>';
          }
          x+='</g>';
        }
        // Visible top fitting, two-string yoke and conductor clamp: conceptual only.
        x+='<g data-kind="insulator-fitting" data-layout="'+(horizontal?'tension':vShape?'V':'suspension')+'" data-strands="'+quantity+'">';
        if(quantity>1){
          const spread=(quantity-1)*9*stringScale;
          if(horizontal){
            path('M'+xx+' '+(y-spread)+' V'+(y+spread)+' M'+end+' '+(y-spread)+' V'+(y+spread),'#405862',3.2);
          }else{
            path('M'+(xx-spread)+' '+y+' L'+xx+' '+(y-6*stringScale)+' L'+(xx+spread)+' '+y,'#405862',2.8);
            if(!vShape)path('M'+(xx-spread)+' '+ey+' L'+xx+' '+(ey+5*stringScale)+' L'+(xx+spread)+' '+ey,'#405862',2.8);
          }
        }
        circle(xx,y,3.3*stringScale,'#536b76');
        circle(end,ey,4,'#45616d');
        if(s.conductorCount===4){
          const k=5*stringScale;
          x+='<rect x="'+(end-k)+'" y="'+(ey-k)+'" width="'+(2*k)+'" height="'+(2*k)+'" rx="1" fill="none" stroke="#466470" stroke-width="2"/>';
          for(const a of [-1,1])for(const b of [-1,1])circle(end+a*k,ey+b*k,1.8*stringScale,'#486775');
        }else if(s.conductorCount===2){
          path('M'+(end-4*stringScale)+' '+ey+' h'+(8*stringScale),'#466470',2.5);
        }
        x+='</g>';
      }
      if(horizontal&&oldLayout)x+='</g><use href="#'+stringId+'" transform="translate('+(2*xx)+' 0) scale(-1 1)"/>';
      if(horizontal && rows.every(([,n])=>n)){
        x+='<g data-kind="jumper">';
        for(const offset of wireOffsets){
          const low=y+length*.86+offset;
          path('M'+(xx-length)+' '+(y+offset)+' C'+(xx-length)+' '+low+' '+(xx+length)+' '+low+' '+(xx+length)+' '+(y+offset),'#385867',1.8);
        }
        x+='</g>';
      }
      if(!horizontal||rows.some(([d,n])=>d===side&&n))for(const offset of wireOffsets){
        path('M'+ex+' '+(ey+offset)+' Q'+(ex+side*60)+' '+(ey+30+offset)+' '+(side<0?0:640)+' '+(ey+13+offset),'#637e8d',1.1);
      }

    }
  }
}
function drawLamp(xx,y,intensity){
  const high=intensity==='고광도';
  const unknown=intensity==='미등록';
  const color=unknown?'#ffd67c':high?'#ffffff':'#ff542f';
  circle(xx,y,high?8:6,'#34485d');
  x+='<g class="aviationPulse '+(unknown?'unknownLamp':high?'whiteLamp':'warmLamp')+'">';
  circle(xx,y,high?24:intensity==='중광도'?20:17,color,'aviationHalo');
  circle(xx,y,high?8.5:6.5,color,'aviationLens');
  if(!high)circle(xx,y,2.7,'#ffe2b0');
  x+='</g>';
}
text(320,558,s.terrain||'지형 미등록','#5b786b',22);
// A and D are the near feet, B and C the far feet in the forward view.
const corners=pole?[]:[
  ['A',front(levels[0],-1),[-48,24]],
  ['B',rear(levels[0],-1),[-62,-14]],
  ['C',rear(levels[0],1),[47,-9]],
  ['D',front(levels[0],1),[56,24]]
].map(([name,foot,[dx,dy]])=>[name,foot,[foot[0]+dx,foot[1]+dy]]);
for(const [name,foot,[labelX,labelY]] of corners){
  segment(foot,[labelX,labelY-8],'#d1e0e8',1.5);
  text(labelX,labelY,name,'#263f50',23);
}

// In this projection, the near lamp is lower and to the left of the far lamp.
const lampPositions=[
  ['upperSupply',307,115,'상부등 전원측'],
  ['upperLoad',333,99,'상부등 부하측'],
  ['lowerSupply',329,457,'하부등 전원측'],
  ['lowerLoad',360,437,'하부등 부하측']
];
if(s.specialAviationLayout){
  // Four levels: one central light, then three pairs; positions are illustrative.
  for(const lamp of specialAviationLamps(s)){
    const y=[96,204,308,426][lamp.row];
    const xx=320+lamp.side*(pole?18:Math.max(22,bodyHalfWidth(y)+4));
    const label=specialLampLabel(lamp.key);
    x+='<g data-lamp="'+lamp.key+'" data-lamp-row="'+(lamp.row+1)+'" aria-label="'+label+' '+lamp.intensity+'"><title>'+label+' · '+lamp.intensity+'</title>';
    if(lamp.intensity!=='미설치'){
      const cls=specialLampClass(lamp.intensity),strength=({'저광도':0,'중광도':1,'고광도':2})[lamp.intensity]??0;
      x+='<g class="aviationPulse '+cls+'">';
      circle(xx,y,[13,22,32][strength],'#ff572b','aviationHalo');
      circle(xx,y,[4.5,7,10][strength],'#ff4826','aviationLens');
      circle(xx,y,[1.7,3,4.2][strength],'#ffb35c');
      x+='</g>';
    }else circle(xx,y,4,'#64717a');
    x+='</g>';
  }
}else if(s.lampUnits){
  for(const [key,xx,y,label] of lampPositions){
    const intensity=s.lampUnits[key];
    if(!installedLamp(intensity))continue;
    x+='<g data-lamp="'+key+'" aria-label="'+label+' '+intensity+'"><title>'+label+' · '+intensity+'</title>';
    drawLamp(pole?(key.endsWith('Supply')?310:330):xx,y,intensity);
    x+='</g>';
  }
}else if(installedLamp(s.lightIntensity)){
  text(320,134,'기존 항공장애등 · 위치 미확인','#294559',16);
}
const oneSide=s.circuitOneSide;
for(const n of [1,2]){
  const count=s['supportCount'+n];
  const sign=(oneSide==='right'?1:-1)*(n===1?1:-1);
  const [y,w]=armLevels[fourCircuits&&highlighted==='upper'?2:armLevels.length-1];
  for(let i=0;i<count;i++){
    const cx=320+sign*(w-34-i*14);
    x+=`<g data-support="${n}" transform="translate(${cx} ${y})" stroke-linecap="round">
      <path d="M0 0V31" stroke="#344e59" stroke-width="5"/>
      <path d="M-5 6h10M-5 11h10M-5 16h10M-5 21h10M-5 26h10" stroke="#9fb4bd" stroke-width="4"/>
      <path d="M-4 32h8" stroke="#314656" stroke-width="3"/></g>`;
  }
}
if(['left','right'].includes(oneSide)&&(!fourCircuits||highlighted)){
  const y=fourCircuits?(highlighted==='upper'?199:346):armLevels[1][0];
  for(const [side,cx] of [['left',105],['right',548]]){
    const number=side===oneSide?1:2;
    const sideLabel=side==='left'?'좌측':'우측';
    x+='<g data-circuit-side="'+side+'" aria-label="'+sideLabel+' #'+number+'">';
    x+='<rect x="'+(cx-31)+'" y="'+(y-21)+'" width="62" height="42" rx="10" fill="#243d51" stroke="#ffdc86" stroke-width="2"/>';
    text(cx,y+9,'#'+number,'#fff3ce',27);
    x+='</g>';
  }
}
const arresters=Array.isArray(s.arresterCircuits)?s.arresterCircuits.filter(value=>['#1','#2'].includes(value)):[];
if(arresters.length&&(!fourCircuits||highlighted)){
  const firstArm=fourCircuits&&highlighted==='lower'?3:0;
  const phaseArms=armLevels.slice(firstArm,firstArm+3);
  for(const circuit of arresters){
    const number=Number(circuit.slice(1));
    const side=['left','right'].includes(oneSide)?(number===1?oneSide:oneSide==='left'?'right':'left'):(number===1?'left':'right');
    for(const [phase,[y,w]] of phaseArms.entries()){
      const sign=side==='left'?-1:1;
      const tip=320+sign*w;
      const scale=stringScale;
      const tension=s.insulatorType==='내장';
      const topStringY=y-(tension?((Math.max(1,count)-1)*9*scale):0);
      const positions=['Supply','Load'].filter(direction=>s.arresterSides?.includes('arrester'+number+direction));
      const rows=positions.length?positions:[''];
      x+='<g data-kind="surge-arrester" data-circuit="'+circuit+'" data-side="'+side+'" data-phase="'+phase+'" aria-label="'+circuit+' '+'상중하'[phase]+'단 피뢰기"><title>'+circuit+' 피뢰기 · 형상 참고용</title>';
      rows.forEach((direction,i)=>{
        if(s.insulatorType==='현수'){
          const gap=18+Math.max(0,count-1)*9+i*12,outer=tip+sign*gap*scale;
          x+='<g data-arrester-direction="'+direction+'" data-profile="suspension-gap" transform="translate('+outer+' '+y+') scale('+sign*scale+' '+scale+')">';
          path('M'+(-gap)+' 0 H0 L2 5 M2 44 L0 48 H'+(-gap),'#49616e',1.8);
          for(const [a,b] of [[6,19],[29,42]]){
            path('M2 '+a+' V'+b,'#4b6269',2.3);
            for(let j=a+2;j<b;j+=2.6)x+='<ellipse cx="2" cy="'+j+'" rx="3.6" ry=".95" fill="#54727e" stroke="#2a4451" stroke-width=".45"/>';
          }
          path('M2 19 V22 M2 26 V29','#778992',1.2);
          x+='</g>';return;
        }
        const ty=topStringY-(6+i*10)*scale;
        const dsign=tension&&direction?(direction==='Supply'?-1:1):sign;
        x+='<g data-arrester-direction="'+direction+'" data-profile="tension-gap" transform="translate('+tip+' '+ty+') scale('+dsign*scale+' '+scale+')">';
        // Match the pictured profile: short ribbed ends above the long main string.
        const foot=6+i*10;
        path('M4 '+foot+' L7 0 H9 M37 0 H40 L45 '+foot,'#49616e',2);
        for(const [a,b] of [[8,19],[31,41]]){
          path('M'+a+' 0 H'+b,'#4b6269',3);
          for(let j=a+2;j<b-1;j+=2.8){
            x+='<ellipse cx="'+j+'" cy="0" rx=".95" ry="3.9" fill="#54727e" stroke="#2a4451" stroke-width=".45"/>';
          }
        }
        path('M19 0 H22 M28 0 H31','#778992',1.25);
        x+='</g>';
      });
      const cx=tip+sign*24*scale;
      if(phase===1)text(cx,topStringY-(13+10*(rows.length-1))*scale,circuit+' 피뢰기','#345260',10);
      x+='</g>';
    }
  }
  if(!['left','right'].includes(oneSide))text(320,phaseArms[1][0]+60,'피뢰기 회선 좌우 배치 미지정','#66421e',14);
}
// Explicit protection choices are rendered on every phase without changing equipment data.
if(s.insulatorType && (!fourCircuits||highlighted)){
  const firstArm=fourCircuits&&highlighted==='lower'?3:0;
  const phaseArms=armLevels.slice(firstArm,firstArm+3);
  for(const circuit of ['#1','#2']){
    const a=arcGeometry?.(s,circuit)||[];if(!a.length)continue;
    const number=Number(circuit.slice(1));
    const side=['left','right'].includes(oneSide)?(number===1?oneSide:oneSide==='left'?'right':'left'):(number===1?'left':'right');
    const sign=side==='left'?-1:1,scale=stringScale;
    for(const [phase,[y,w]] of phaseArms.entries()){
      const tip=320+sign*w;
      x+='<g data-kind="arcing-horn-ring" data-circuit="'+circuit+'" data-side="'+side+'" data-phase="'+phase+'">';
      for(const [i,part] of a.entries()){
        const d=s.insulatorType==='내장'?(part.direction==='Supply'?-1:part.direction==='Load'?1:sign):sign;
        const color='#8a6950';
        x+='<g data-arc-direction="'+part.direction+'">';
        if(s.insulatorType==='내장'){
          if(part.horn)path('M'+tip+' '+y+' l'+(d*9*scale)+' '+(-5*scale)+' q'+(d*6*scale)+' '+(-6*scale)+' '+(d*11*scale)+' '+(-4*scale),color,2.2);
          if(part.ring){const end=tip+d*48*scale;x+='<ellipse cx="'+end+'" cy="'+y+'" rx="'+(3*scale)+'" ry="'+(7*scale)+'" fill="none" stroke="'+color+'" stroke-width="2"/>';}
        }else{
          const off=(12+Math.max(0,count-1)*9+i*8)*scale,base=tip+d*off;
          if(part.horn)path('M'+tip+' '+y+' H'+base+' q'+(d*4*scale)+' '+(3*scale)+' '+(d*5*scale)+' '+(9*scale),color,2.2);
          if(part.ring){const yy=y+48*scale;x+='<ellipse cx="'+(tip+d*(i*4)*scale)+'" cy="'+yy+'" rx="'+(8*scale)+'" ry="'+(3*scale)+'" fill="none" stroke="'+color+'" stroke-width="2"/>';}
        }
        x+='</g>';
      }
      x+='</g>';
    }
  }
}
if(showTargets){
  const buttonRadius=fourCircuits ? 11 : 15;
  const tapRadius=fourCircuits ? 19 : 27;
  armLevels.forEach(([y,width],index)=>{
    if(highlighted && highlighted!==(index<3?'upper':'lower')) return;
    const level=index%3;
    const {color,label}=insulatorPinStatus(s.insulatorPhotos?.[level]||0,s.insulatorInfoSaved);
    for(const sign of [-1,1]){
      const tip=320+sign*width;
      const length=s.insulatorType && count ? 48*stringScale : 0;
      const reach=s.insulatorType==='내장'?sign*length:0;
      const endX=tip+reach;
      const endY=y+(s.insulatorType==='현수'?length:0);
      x+='<g data-level="'+level+'" role="button" tabindex="0" aria-label="'+['상단','중단','하단'][level]+' 애자련 사진 · '+label+'" style="cursor:pointer"><path d="M'+(tip-reach)+' '+y+' L'+endX+' '+endY+'" stroke="transparent" stroke-width="56" vector-effect="non-scaling-stroke" stroke-linecap="round"/>';
      x+='<circle class="levelTapArea" cx="'+tip+'" cy="'+y+'" r="'+tapRadius+'" fill="transparent" aria-hidden="true"/>';
      x+='<circle class="levelDot" cx="'+tip+'" cy="'+y+'" r="'+buttonRadius+'" fill="'+color+'" stroke="white" stroke-width="2.5"/>';
      x+='</g>';
    }
  });
}
x+='</svg>';return markerSpan(s,id)+x+damperCountPanel(s);
}
function directionalStrings(s){
  if(!s.suspensionUnified&&!s.stringSides&&!s.conductorCount)return '';
  const label=conductorLabel(s.conductorCount)||'도체 구성 미확인';
  const common=s.suspensionUnified&&s.insulatorType==='현수';
  let svg='<svg data-kind="insulator-layout" viewBox="0 0 640 180" role="img" aria-label="'+insulatorLayoutLabel(s)+'" xmlns="http://www.w3.org/2000/svg"><rect width="640" height="180" rx="15" fill="#f0f7f6"/><text x="320" y="28" text-anchor="middle" font-size="22" font-weight="700" fill="#243d51">'+(common?'현수 애자련 개념도':'애자련 양측 개념도')+' · '+label+'</text>'+(common?'':'<path d="M320 46V155" stroke="#97b5b9" stroke-width="2" stroke-dasharray="5 5"/>');
  for(const [side,name,x] of common?[['common','현수',320]]:[['supply','전원측',155],['load','부하측',485]]){
    const n=common?s.stringCount:s.stringSides?.[side];
    svg+='<g data-string-side="'+side+'"><text x="'+x+'" y="63" text-anchor="middle" font-size="24" font-weight="700" fill="#245261">'+name+' '+(n?n+'련':'미확인')+'</text>';
    if(n)for(let j=0;j<n;j++){
      const y=104+(j-(n-1)/2)*22;
      svg+='<path data-kind="side-string" d="M'+(x-52)+' '+y+'h104" stroke="#496674" stroke-width="3"/>';
      for(let i=-36;i<=36;i+=12)svg+='<ellipse cx="'+(x+i)+'" cy="'+y+'" rx="4" ry="8" fill="#4d9c94"/>';
    }
    svg+='</g>';
  }
  if(s.conductorCount){
    for(let j=0;j<s.conductorCount;j++){
      const y=140+j*6;
      svg+='<path data-kind="conductor-wire" d="M112 '+y+'H528" stroke="#527182" stroke-width="2"/>';
    }
  }
  return svg+'</svg>';
}
function mount(el,{interactive=false,onString}={}){
  const viewer = interactive ? root.Tower3D?.mount(onString) : null;
  const id='elevation-'+(++seq);
  let lastState;
  return {update(s){
  const state=JSON.stringify(s);
  if(state===lastState)return;
  lastState=state;
  el.innerHTML=diagram(s,id,!!onString)+directionalStrings(s);
  if(interactive){
    const front = el.querySelector('svg:not([data-kind])');
    front.onkeydown=event=>{
      const target=event.target.closest('[data-level]');
      if(!target||!['Enter',' '].includes(event.key))return;
      event.preventDefault();onString?.(Number(target.dataset.level));
    };
    front.onclick=event=>{
      const target=event.target.closest('[data-level]');
      if(!target) return;
      // A wide invisible touch area can overlap the next row on a small phone.
      // Compare in screen pixels so the nearest label wins regardless of SVG scale.
      let nearest=Infinity, chosen=target;
      for(const group of front.querySelectorAll('[data-level]')){
        const box=group.querySelector('.levelTapArea').getBoundingClientRect();
        const distance=Math.hypot(event.clientX-box.left-box.width/2,event.clientY-box.top-box.height/2);
        if(distance<nearest && distance<=Math.max(28,box.width/2)){
          nearest=distance;
          chosen=group;
        }
      }
      onString?.(Number(chosen.dataset.level));
    };
    if(viewer){
      front.replaceWith(viewer.element);
      viewer.update(s,activePosition(s),front);
    }else{
      const frame = document.createElement('div');
      frame.className = 'pinFrame';
      front.replaceWith(frame);
      frame.append(front);
    }
  }
  const type=towerDesignClass(s.towerType);
  const discs=recordedDiscs(s);
  const caption=document.createElement('p');
  caption.className='caption';
  caption.textContent=(type?type.code+'형 · '+type.label+'철탑':s.towerType?'등록 형태 '+s.towerType+' (개념 형상)':'철탑 형태 미등록 · 일반 예시')+
    ' · '+(s.conductorCount?[1,2,4].includes(s.conductorCount)?conductorLabel(s.conductorCount):'도체 미등록':'도체 미등록')+
    ' · '+(discs?'애자 1련당 '+discs+'장'+(discs>60?' (모형은 최대 60장)':''):'애자 장수 미등록 · 1련 '+insulatorAssembly(s).discs+'장으로 예시')+
    ' · 표준 비율의 개념 모형 (실측 도면 아님)'+(s.conductorCount===4&&Number.isSafeInteger(s.spanSpacerCount)?' · 스페이서 '+s.spanSpacerCount+'개 (최대 12개 기호, 위치 예시)':'');
  el.append(caption);
  const spec=!poleType(s.towerType)&&towerDesign(s.towerType);
  if(spec){
    const note=document.createElement('p'),kv=designVoltage(s);
    note.className='caption';
    note.textContent='표준철탑 설계조건 '+type.code+'형('+kv+'kV): '+(spec.angle==='인류'?'인류':'수평각 '+spec.angle)+' · 주주재기울기 '+spec.slope+'% · 최하단암 위치 탑체폭 '+(spec.waist[kv]*1000).toLocaleString('ko-KR')+'mm';
    el.append(note);
  }
  const dampers=damperSummary(s);
  if(s.conductorCount!==4&&(dampers.length||Number.isInteger(s.damperCount))){
    const note=document.createElement('p');note.className='caption';
    note.textContent='S.B 댐퍼: '+(dampers.length?dampers.map(d=>d.label+' '+d.count+'개').join(' / '):'기존 '+s.damperCount+'개 (회선·방향 미지정)')+' · 개별 설치 위치 미등록';
    el.append(note);
  }
  if(s.supportCount1||s.supportCount2){
    const note=document.createElement('p');
    note.className='caption';
    note.textContent='점퍼지지애자는 회선별 수량을 하단 암에 예시로 표시합니다.'+(!s.circuitOneSide?' 좌우 미지정 시 왼쪽이 #1입니다.':'');
    el.append(note);
  }
  if(steelPoleProfile.showExample(s)){
    const hint=document.createElement('p');
    hint.className='caption';
    hint.textContent='암 끝 점선은 애자련 예시입니다. 애자련을 등록하면 입력한 형태와 수량이 표시됩니다.';
    el.append(hint);
  }
  if(s.arresterCircuits?.length){
    const directions=s.arresterCircuits.map(circuit=>{
      const position=[['Supply','전원측'],['Load','부하측']].filter(([key])=>s.arresterSides?.includes('arrester'+circuit.slice(1)+key)).map(([,name])=>name);
      return circuit+' '+(position.join('·')||'방향 미지정');
    }).join(' / ');
    const note=document.createElement('p');
    note.className='caption';
    note.textContent='피뢰기: '+directions+
      (s.towerCircuitCount===4&&!activePosition(s)?' · 상·하부 선로를 지정하면 모형에 표시됩니다.':
        !s.circuitOneSide?' · 좌우 미지정: #1 왼쪽, #2 오른쪽에 임시 표시.':'');
    el.append(note);
  }
  if(s.towerCircuitCount===4){
    const layout=document.createElement('div');
    layout.className='pairedLineKey';
    for(const [position,title] of [['upper','상부 2회선'],['lower','하부 2회선']]){
      const row=document.createElement('div');
      if(position===activePosition(s))row.className='current';
      const label=document.createElement('strong');
      label.textContent=title;
      const value=document.createElement('span');
      value.textContent=s.pairedLines?.[position]||'선로 미지정';
      row.append(label,value);
      layout.append(row);
    }
    el.append(layout);
  }
  el.setAttribute('aria-label','철탑 개념도. '+(s.insulatorType||'애자련 미등록')+' '+(insulatorLayoutLabel(s))+' / '+(s.terrain||'지형 미등록'));},
  reset(){viewer?.reset();},
  getView:viewer?.getView,
  setView:viewer?.setView
  };
}
if(typeof module!=='undefined')module.exports={diagram,directionalStrings};else root.TowerScene={mount};
})(globalThis);
