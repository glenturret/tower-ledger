// Coordinates at the UI boundary are always WGS84, independent of the map projection.
function createSkyMap() {
  const overlays = new Set();
  let engine, trailHandle, trailGroups=[];
  function drawTrail(){
    trailHandle?.();
    trailHandle=engine?.drawTrail(trailGroups);
  }
  return {
    use(next) {
      for (const item of overlays) item.marker.remove();
      engine = next;
      for (const item of overlays) item.marker = engine.attach(item);
      drawTrail();
      this.onZoom?.();
    },
    clearTrailRendering(){trailHandle?.();trailHandle=null;},
    trail(groups){trailGroups=groups;drawTrail();},
    fitTrail(points){
      if(!points.length||!engine)return;
      const bounds=points.reduce((b,p)=>({
        south:Math.min(b.south,p.lat),north:Math.max(b.north,p.lat),
        west:Math.min(b.west,p.lng),east:Math.max(b.east,p.lng)
      }),{south:90,north:-90,west:180,east:-180});
      engine.resize();
      engine.fitTrail(bounds);
    },
    getLevel: () => engine.level(),
    show: view => engine.show(view),
    setCenter: point => engine.centerOn(point),
    zoom: delta => engine.zoom(delta),
    overlay(point, content, zIndex) {
      const item = {point, content, zIndex};
      item.marker = engine.attach(item);
      overlays.add(item);
      return {
        setMap() {
          item.marker.remove();
          overlays.delete(item);
        },
        setZIndex(value) {
          item.zIndex = value;
          item.marker.raise(value);
        }
      };
    }
  };
}

function kakaoEngine(container, view, ui, rotate=()=>{}) {
  // The Kakao web SDK has no rotation. Its map lives on a stage that is turned with CSS,
  // and every gesture is handled here because the SDK's own drag maths assumes north is up.
  const api = window.kakao.maps;
  const coord = p => new api.LatLng(p.lat,p.lng);
  const point = p => ({lat:p.getLat(),lng:p.getLng()});
  const MIN=1, MAX=14, RAD=Math.PI/180;
  const clampLevel=value=>Math.min(MAX,Math.max(MIN,Math.round(value)));
  const stage=document.createElement('div');
  stage.className='kakao-stage';
  container.replaceChildren(stage);
  let bearing=0, scale=1, size=[0,0];
  const turned=()=>bearing!==0;
  function place(){
    const w=container.clientWidth,h=container.clientHeight,d=Math.ceil(Math.hypot(w,h));
    const next=turned()?[d,d]:[w,h];
    const changed=next[0]!==size[0]||next[1]!==size[1];
    size=next;
    stage.style.width=size[0]+'px';stage.style.height=size[1]+'px';
    stage.style.left=(w-size[0])/2+'px';stage.style.top=(h-size[1])/2+'px';
    return changed;
  }
  place();
  const map = new api.Map(stage,{
    center:coord(view.center),level:clampLevel(view.level),mapTypeId:api.MapTypeId.SKYVIEW,
    draggable:false,zoomable:false,disableDoubleClick:true,disableDoubleClickZoom:true
  });
  // The SDK's projection rounds to whole pixels, which drifts during a gesture. Keep the exact
  // centre on Kakao's plane instead: 2.5 units per metre, and one pixel is 2^(level-3) metres.
  const plane=p=>{const c=coord(p).toCoords();return [c.getX(),c.getY()];};
  const coords=([x,y])=>new api.Coords(x,y).toLatLng();
  const unit=()=>2.5*2**(map.getLevel()-3);
  let centre=plane(view.center);
  const recentre=()=>map.setCenter(coords(centre));
  const spin=([x,y],degrees)=>{
    const c=Math.cos(degrees*RAD),s=Math.sin(degrees*RAD);
    return [x*c-y*s,x*s+y*c];
  };
  function paint(){
    stage.style.transform=turned()||scale!==1?'rotate('+(-bearing)+'deg) scale('+scale+')':'';
    stage.style.setProperty('--upright',turned()||scale!==1?'rotate('+bearing+'deg) scale('+1/scale+')':'none');
    // Keep Kakao's scale bar and logo upright in the corner of the screen.
    const logo=stage.children[1];
    if(logo){
      if(turned()){
        const [x,y]=spin([-container.clientWidth/2,container.clientHeight/2],bearing);
        logo.style.transformOrigin='-6px 100%';
        logo.style.transform='translate('+(x/scale+size[0]/2)+'px,'+(y/scale-size[1]/2)+'px) rotate('+bearing+'deg) scale('+1/scale+')';
      }else logo.style.transform='';
    }
  }
  function layout(){
    if(place())map.relayout();
    recentre();
    paint();
  }
  function turn(value){
    const before=turned();
    bearing=((value+180)%360+360)%360-180;
    if(before!==turned())layout();else paint();
    rotate(bearing);
  }
  function shift([x,y]){
    if(!x&&!y)return;
    centre=[centre[0]+x*unit(),centre[1]-y*unit()];
    recentre();
  }
  // Screen offset from the middle of the map -> unscaled stage offset.
  const local=([x,y])=>spin([x/scale,y/scale],bearing);
  const offset=event=>{
    const box=container.getBoundingClientRect();
    return [event.clientX-box.left-box.width/2,event.clientY-box.top-box.height/2];
  };
  const coordsAt=screen=>{
    const [x,y]=local(screen);
    return coords([centre[0]+x*unit(),centre[1]-y*unit()]);
  };
  function setLevel(value){
    const next=clampLevel(value);
    if(next===map.getLevel())return false;
    map.setLevel(next);
    recentre();
    return true;
  }
  function zoomAt(screen,delta){
    const a=local(screen),from=map.getLevel();
    if(!setLevel(from-delta))return;
    const k=2**(from-map.getLevel());
    shift([a[0]*(k-1),a[1]*(k-1)]);
  }
  // Move the map so that what was under `from` is now under `to`.
  function transform(from,to,ratio=1,degrees=0){
    const a=local(from),previous=bearing;
    scale*=ratio;
    const level=map.getLevel();
    // Only whole levels exist, so swap tiles once the picture is stretched far enough.
    if(scale>1.45&&level>MIN){setLevel(level-1);scale/=2;a[0]*=2;a[1]*=2;}
    else if(scale<.7&&level<MAX){setLevel(level+1);scale*=2;a[0]/=2;a[1]/=2;}
    scale=Math.min(2,Math.max(.6,scale));
    if(degrees)turn(previous-degrees);
    const b=local(to);
    shift([a[0]-b[0],a[1]-b[1]]);
    paint();
  }
  const fingers=new Map();
  let moved=false, started=0, origin, velocity=[0,0], lastMove=0, glide=0, twist=0, twisting=false, lastTap;
  let frame=0, pending=null;
  const stop=()=>{cancelAnimationFrame(glide);glide=0;};
  const middle=list=>[(list[0][0]+list[1][0])/2,(list[0][1]+list[1][1])/2];
  const heading=list=>Math.atan2(list[1][1]-list[0][1],list[1][0]-list[0][0])/RAD;
  const reach=list=>Math.max(1,Math.hypot(list[1][0]-list[0][0],list[1][1]-list[0][1]));
  function flush(){
    cancelAnimationFrame(frame);frame=0;
    if(!pending)return;
    const from=pending,to=[...fingers.values()].slice(0,2).map(f=>f.at);
    pending=null;
    if(from.length!==to.length||!to.length)return;
    if(to.length===1){transform(from[0],to[0]);return;}
    const delta=((heading(to)-heading(from)+540)%360)-180;
    twist+=delta;
    // Ignore the small twist that comes with every pinch.
    let degrees=0;
    if(twisting)degrees=delta;
    else if(Math.abs(twist)>9){twisting=true;}
    transform(middle(from),middle(to),reach(to)/reach(from),degrees);
  }
  function remember(){if(!pending)pending=[...fingers.values()].slice(0,2).map(f=>f.at);}
  const onPin=target=>target.closest?.('.tower-pin,.entrance-pin:not(.draft)');
  const controller=new AbortController(), on=(type,fn,options={})=>container.addEventListener(type,fn,{signal:controller.signal,...options});
  on('pointerdown',event=>{
    if(event.pointerType==='mouse'&&event.button!==0&&event.button!==2)return;
    stop();flush();
    if(!fingers.size){moved=false;started=event.timeStamp;origin=offset(event);velocity=[0,0];twist=0;twisting=turned();}
    else moved=true;
    fingers.set(event.pointerId,{at:offset(event),turn:event.pointerType==='mouse'&&event.button===2});
    if(fingers.size===2){twist=0;twisting=turned();for(const id of fingers.keys())hold(id);}
  },{capture:true});
  function hold(id){try{container.setPointerCapture(id);}catch{}}
  on('pointermove',event=>{
    const finger=fingers.get(event.pointerId);
    if(!finger)return;
    const at=offset(event);
    if(!moved){
      if(Math.hypot(at[0]-origin[0],at[1]-origin[1])<(event.pointerType==='mouse'?4:9))return;
      moved=true;finger.at=at;lastMove=event.timeStamp;hold(event.pointerId);return;
    }
    if(finger.turn){turn(bearing-(at[0]-finger.at[0])*.5);finger.at=at;return;}
    remember();
    const elapsed=Math.max(1,event.timeStamp-lastMove);
    velocity=velocity.map((v,i)=>v*.6+(at[i]-finger.at[i])/elapsed*.4);
    lastMove=event.timeStamp;
    finger.at=at;
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;flush();});
  },{capture:true});
  function finish(event){
    const finger=fingers.get(event.pointerId);
    if(!finger)return;
    flush();
    const count=fingers.size;
    fingers.delete(event.pointerId);
    if(count>=2){
      velocity=[0,0];lastMove=event.timeStamp;
      if(count===2)settle();
      return;
    }
    if(event.type==='pointercancel')return;
    if(moved){
      if(!finger.turn&&event.timeStamp-lastMove<60&&Math.hypot(...velocity)>.15)coast();
      if(finger.turn)settle();
      return;
    }
    if(finger.turn||event.timeStamp-started>700||onPin(event.target))return;
    const at=offset(event);
    if(lastTap&&event.timeStamp-lastTap.time<320&&Math.hypot(at[0]-lastTap.at[0],at[1]-lastTap.at[1])<32){
      lastTap=null;zoomAt(at,1);return;
    }
    lastTap={time:event.timeStamp,at};
    ui.onPick(point(coordsAt(at)));
  }
  on('pointerup',finish,{capture:true});
  on('pointercancel',finish,{capture:true});
  on('contextmenu',event=>event.preventDefault());
  let wheel=0;
  on('wheel',event=>{
    event.preventDefault();stop();
    wheel+=event.deltaY*(event.deltaMode===1?30:1);
    if(Math.abs(wheel)<80)return;
    zoomAt(offset(event),wheel<0?1:-1);
    wheel=0;
  },{passive:false});
  function settle(){
    // Two fingers lifted: land on a whole level, and on north when it is close.
    const level=map.getLevel();
    if(scale>1.2&&level>MIN)setLevel(level-1);
    else if(scale<.8&&level<MAX)setLevel(level+1);
    scale=1;
    if(turned()&&Math.abs(bearing)<7)turn(0);else paint();
  }
  function coast(){
    // A flick may arrive as a few crowded events; never let it throw the map further than a screen or so.
    const limit=Math.min(1,2.2/Math.hypot(...velocity));
    velocity=velocity.map(v=>v*limit);
    let last=performance.now();
    const step=now=>{
      const elapsed=Math.min(40,now-last);last=now;
      shift(local([-velocity[0]*elapsed,-velocity[1]*elapsed]));
      velocity=velocity.map(v=>v*.93**(elapsed/16));
      glide=Math.hypot(...velocity)>.03?requestAnimationFrame(step):0;
    };
    glide=requestAnimationFrame(step);
  }
  function moveTo(center,level){
    stop();
    centre=plane(center);
    if(level!==undefined)map.setLevel(clampLevel(level));
    recentre();
  }
  api.event.addListener(map,'zoom_changed',()=>ui.onZoom?.());
  return {
    level: () => map.getLevel(),
    center: () => point(coords(centre)),
    bearing: () => bearing,
    north: () => {stop();turn(0);},
    drawTrail(groups){
      const create=(path, color, weight) => new api.Polyline({map,path:path.map(coord),
        strokeWeight:weight,strokeColor:color,strokeOpacity:1,strokeStyle:'solid',
        endArrow:false,zIndex:0});
      const paths=groups.flatMap(g=>g.paths.map(path=>({path,color:g.color})));
      const layers=[...paths.map(p=>create(p.path,'#fff',8)),...paths.map(p=>create(p.path,p.color,5))];
      return ()=>layers.forEach(layer=>layer.setMap(null));
    },
    fitTrail({south,north,west,east}){
      stop();
      if(turned())turn(0);
      map.setBounds(new api.LatLngBounds(coord({lat:south,lng:west}),coord({lat:north,lng:east})),30,90,30,28);
      if(map.getLevel()<2)map.setLevel(2);
      centre=plane(point(map.getCenter()));
    },
    centerOn: p => moveTo(p),
    zoom: delta => {stop();setLevel(map.getLevel()-delta);},
    resize: layout,
    show({center,level}) {
      if(place())map.relayout();
      moveTo(center,level);
      paint();
    },
    attach({point,content,zIndex}) {
      const pin=content.classList.contains('tower-pin')||(content.classList.contains('entrance-pin')&&!content.classList.contains('draft'));
      const shell=document.createElement('div');
      shell.className='kakao-upright';
      shell.append(content);
      const overlay=new api.CustomOverlay({map,position:coord(point),content:shell,
        clickable:pin,xAnchor:.5,yAnchor:.5,zIndex});
      return {remove:()=>overlay.setMap(null),raise:z=>overlay.setZIndex(z)};
    }
  };
}

function leafletTrail(map,groups){
  const coords=p=>[p.lat,p.lng];
  const draw=(group,color,weight)=>L.polyline(group.paths.map(path=>path.map(coords)),
    {color,weight,opacity:1,interactive:false,lineCap:'round',lineJoin:'round'}).addTo(map);
  const layers=[...groups.map(g=>draw(g,'#fff',8)),...groups.map(g=>draw(g,g.color,5))];
  return ()=>layers.forEach(layer=>layer.remove());
}

function esriEngine(container,view,ui,key,report) {
  // Kakao levels decrease as the map zooms in. Leaflet zooms increase.
  const map=L.map(container,{zoomControl:false,minZoom:4,maxZoom:19,zoomAnimation:false});
  map.setView(view.center,19-view.level);
  const tileLayer=L.esri.Vector.vectorBasemapLayer('arcgis/imagery',{apikey:key});
  const reportError=()=>report('Esri 영상을 불러오지 못했습니다. Basemap Styles 권한과 참조 URL을 확인해주세요.');
  tileLayer.on('load-error',reportError);
  tileLayer.on('ready',()=>{
    // Esri Leaflet Vector adds its MapLibre map immediately after this event.
    queueMicrotask(()=>{
      const engine=tileLayer._maplibreGL?.getMaplibreMap();
      engine?.on('error',reportError);
      engine?.once('load',()=>report(''));
    });
  });
  tileLayer.addTo(map);
  map.on('zoomend',()=>ui.onZoom?.());
  map.on('click',event=>ui.onPick(event.latlng));
  const resize=()=>map.invalidateSize({animate:false});
  return {
    level:()=>19-map.getZoom(),
    center:()=>map.getCenter(),
    drawTrail:groups=>leafletTrail(map,groups),
    fitTrail:({south,north,west,east})=>map.fitBounds([[south,west],[north,east]],
      {paddingTopLeft:[28,30],paddingBottomRight:[90,28],maxZoom:17,animate:false}),
    centerOn:p=>map.panTo(p,{animate:false}),
    zoom:delta=>map.setZoom(map.getZoom()+delta),
    resize,
    show({center,level}) {
      resize();
      map.setView(center,19-level,{animate:false});
    },
    destroy:()=>map.remove(),
    attach({point,content,zIndex}) {
      const pin=content.classList.contains('tower-pin')||(content.classList.contains('entrance-pin')&&!content.classList.contains('draft'));
      const icon=L.divIcon({html:content,className:'sky-overlay',
        iconSize:pin?[0,0]:[18,18],iconAnchor:pin?[0,0]:[9,9]});
      const marker=L.marker(point,{icon,interactive:pin,keyboard:false,
        zIndexOffset:zIndex*1000}).addTo(map);
      return {remove:()=>marker.remove(),raise:z=>marker.setZIndexOffset(z*1000)};
    }
  };
}

function esriRasterEngine(container,view,ui,style,report,rotate,enabled){
  const raster=Object.values(style.sources).find(source=>source.type==='raster'&&source.tiles?.[0]);
  if(!raster)throw Error('No Esri imagery source');
  const map=L.map(container,{zoomControl:false,minZoom:4,maxZoom:19,zoomAnimation:false,
    rotate:enabled,touchRotate:enabled,touchZoom:true,bearing:0,rotateControl:false,
    shiftKeyRotate:enabled,pitchDrag:false,touchPitch:false,compassBearing:false});
  map.setView(view.center,19-view.level);
  const attribution=(raster.attribution||'Esri World Imagery').replace(/[<>&]/g,'');
  const tiles=L.tileLayer(raster.tiles[0],{maxZoom:19,maxNativeZoom:Math.min(19,raster.maxzoom??19),tileSize:raster.tileSize||256,
    attribution,referrerPolicy:'origin'}).addTo(map);
  // Raster fallback cannot draw the vector label source. Stack Esri's public
  // transparent reference tiles above imagery, and below trails and tower pins.
  // The legacy reference service is scheduled to retire in December 2029.
  map.createPane('esri-reference-labels',map.getPane('tilePane'));
  const labelPane=map.getPane('esri-reference-labels');
  labelPane.style.zIndex='350';
  labelPane.style.pointerEvents='none';
  L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{
    pane:'esri-reference-labels',maxZoom:19,maxNativeZoom:19,tileSize:256,
    attribution:'Reference: Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS user community'
  }).addTo(map);
  let loaded=false, failure;
  tiles.on('tileload',()=>{loaded=true;clearTimeout(failure);report('');});
  tiles.on('tileerror',()=>{if(!loaded&&!failure)failure=setTimeout(()=>{
    failure=null;
    if(!loaded)report('Esri 위성 영상을 불러오지 못했습니다. 다시 연결하거나 카카오 지도로 전환해 주세요.');
  },1000);});
  map.on('zoomend',()=>ui.onZoom?.());
  map.on('moveend',()=>ui.onMove?.());
  map.on('click',event=>ui.onPick(event.latlng));
  if(enabled)map.on('rotate',()=>rotate(-map.getBearing()));
  const resize=()=>map.invalidateSize({animate:false});
  return {
    level:()=>19-map.getZoom(),
    center:()=>map.getCenter(),
    drawTrail:groups=>leafletTrail(map,groups),
    fitTrail:({south,north,west,east})=>map.fitBounds([[south,west],[north,east]],
      {paddingTopLeft:[28,30],paddingBottomRight:[90,28],maxZoom:17,animate:false}),
    centerOn:p=>map.panTo(p,{animate:false}),
    zoom:delta=>map.setZoom(map.getZoom()+delta),
    show({center,level}){resize();map.setView(center,19-level,{animate:false});},
    resize,
    ...(enabled?{bearing:()=>-map.getBearing(),north:()=>map.setBearing(0)}:{}),
    bounds(){const b=map.getBounds();return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];},
    destroy(){clearTimeout(failure);map.remove();},
    attach({point,content,zIndex}){
      const pin=content.classList.contains('tower-pin')||(content.classList.contains('entrance-pin')&&!content.classList.contains('draft'));
      const icon=L.divIcon({html:content,className:'sky-overlay',iconSize:pin?[0,0]:[18,18],iconAnchor:pin?[0,0]:[9,9]});
      const marker=L.marker(point,{icon,interactive:pin,keyboard:false,rotateWithView:false,zIndexOffset:zIndex*1000}).addTo(map);
      return {remove:()=>marker.remove(),raise:z=>marker.setZIndexOffset(z*1000)};
    }
  };
}

function esriRotatingEngine(container,view,ui,style,key,report,rotate){
  const api=window.maplibregl;
  const lngLat=p=>[p.lng,p.lat];
  // A 512 px MapLibre tile corresponds to the previous 256 px zoom plus one.
  const zoomFor=level=>18-level;
  const map=new api.Map({
    container,style,center:lngLat(view.center),zoom:zoomFor(view.level),minZoom:3,maxZoom:18,
    minPitch:0,maxPitch:0,touchZoomRotate:true,touchPitch:false,dragRotate:true,pitchWithRotate:false,
    attributionControl:false,renderWorldCopies:false,fadeDuration:0,
    // A phone with a 3x screen would otherwise draw over twice the pixels for no visible gain.
    pixelRatio:Math.min(2,window.devicePixelRatio||1),
    transformRequest(url){
      const target=new URL(url,location.href);
      if(target.protocol==='https:'&&/^(i?basemaps-api|basemapstyles-api)\.arcgis\.com$/.test(target.hostname)&&!target.searchParams.has('token')){
        target.searchParams.set('token',key);
        return {url:target.href};
      }
      return {url};
    }
  });
  map.addControl(new api.AttributionControl({compact:true,customAttribution:'Powered by <a href="https://www.esri.com/">Esri</a>'}),'bottom-left');
  const routeSource='ledger-inspection-trail';
  let routeData, disposed=false;
  function renderRoute(){
    if(disposed||!routeData)return;
    const existing=map.getSource(routeSource);
    if(existing){existing.setData(routeData);return;}
    if(!map.isStyleLoaded())return;
    map.addSource(routeSource,{type:'geojson',data:routeData});
    for(const [suffix,color,width] of [['border','#fff',8],['color',['get','color'],5]]){
      if(!map.getLayer(routeSource+'-'+suffix))map.addLayer({
        id:routeSource+'-'+suffix,source:routeSource,type:'line',
        layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':color,'line-width':width}
      });
    }
  }
  map.on('load',renderRoute);
  map.on('idle',()=>{if(routeData&&!map.getSource(routeSource))renderRoute();});
  let ready=false;
  map.on('load',()=>{ready=true;report('');});
  map.on('error',()=>{if(!ready)report('Esri 회전 지도를 불러오지 못했습니다. 기본 모드로 열 수 있어요.');});
  map.on('rotate',()=>rotate(map.getBearing()));
  map.on('zoomend',()=>ui.onZoom?.());
  // MapLibre repositions every attached marker on every frame, so attach only the nearby ones.
  const markers=new Set();
  let cullTimer;
  function nearby(entry,b=map.getBounds()){
    const w=b.getWest(),e=b.getEast(),s=b.getSouth(),n=b.getNorth(),x=(e-w)*.3,y=(n-s)*.3;
    return entry.lng>=w-x&&entry.lng<=e+x&&entry.lat>=s-y&&entry.lat<=n+y;
  }
  function refresh(entry,bounds){
    const show=nearby(entry,bounds);
    if(show===entry.shown)return;
    entry.shown=show;
    if(show)entry.marker.addTo(map);else entry.marker.remove();
  }
  function cull(){
    clearTimeout(cullTimer);cullTimer=undefined;
    if(disposed)return;
    const bounds=map.getBounds();
    for(const entry of markers)refresh(entry,bounds);
  }
  map.on('move',()=>{cullTimer??=setTimeout(cull,120);});
  map.on('moveend',()=>{cull();ui.onMove?.();});
  map.on('resize',cull);
  map.on('click',e=>{if(!e.originalEvent?.target?.closest?.('.sky-native-marker'))ui.onPick(e.lngLat.wrap());});
  return {
    level:()=>18-map.getZoom(),
    center:()=>map.getCenter().wrap(),
    drawTrail(groups){
      if(disposed)return ()=>{};
      const set=featureList=>{
        routeData={type:'FeatureCollection',features:featureList};
        renderRoute();
      };
      set(groups.map(g=>({type:'Feature',properties:{color:g.color},geometry:{
        type:'MultiLineString',coordinates:g.paths.map(path=>path.map(lngLat))
      }})));
      return ()=>{if(!disposed)set([]);};
    },
    fitTrail:({south,north,west,east})=>map.fitBounds([[west,south],[east,north]],
      {padding:{left:28,top:30,right:90,bottom:28},maxZoom:16,bearing:map.getBearing(),duration:0}),
    centerOn:p=>map.jumpTo({center:lngLat(p)}),
    zoom:delta=>map.zoomTo(map.getZoom()+delta,{duration:160}),
    resize:()=>map.resize(),
    show({center,level}){map.resize();map.jumpTo({center:lngLat(center),zoom:zoomFor(level)});},
    bearing:()=>map.getBearing(),
    north:()=>map.resetNorth({duration:220}),
    bounds(){const b=map.getBounds();return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];},
    destroy(){disposed=true;clearTimeout(cullTimer);map.remove();},
    attach({point,content,zIndex}){
      const pin=content.classList.contains('tower-pin')||(content.classList.contains('entrance-pin')&&!content.classList.contains('draft'));
      const shell=document.createElement('div');
      shell.className='sky-native-marker';
      shell.style.pointerEvents=pin?'auto':'none';
      shell.style.zIndex=String(zIndex);
      shell.append(content);
      if(pin)shell.addEventListener('click',e=>e.stopPropagation());
      const marker=new api.Marker({element:shell,anchor:'center',rotationAlignment:'viewport',pitchAlignment:'viewport'})
        .setLngLat(lngLat(point));
      const entry={marker,lat:point.lat,lng:point.lng,shown:false};
      markers.add(entry);
      refresh(entry);
      return {remove:()=>{markers.delete(entry);marker.remove();},raise:z=>{shell.style.zIndex=String(z);}};
    }
  };
}

function loadSkyScript(src,integrity) {
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=src;
    if(integrity){script.integrity='sha384-'+integrity;script.crossOrigin='anonymous';}
    script.onload=resolve;
    script.onerror=reject;
    document.head.append(script);
  });
}

// Levels count down as the map zooms in. Do not imply street-level GPS precision for coarse fixes.
// Course over ground, not the direction the phone is facing. Avoid guessing from GPS jitter.
function locationCourse(fix, anchor){
  const c=fix.coords;
  if(!Number.isFinite(c.accuracy)||c.accuracy>50||c.speed===0)return null;
  if(Number.isFinite(c.heading)&&c.heading>=0&&c.heading<360)return c.heading;
  if(!anchor||fix.timestamp<=anchor.timestamp||fix.timestamp-anchor.timestamp>30000)return null;
  const a=anchor.coords, rad=Math.PI/180;
  const p1=a.latitude*rad,p2=c.latitude*rad,dlat=p2-p1,dlng=(c.longitude-a.longitude)*rad;
  const hav=Math.sin(dlat/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dlng/2)**2;
  const metres=12742000*Math.asin(Math.sqrt(Math.min(1,Math.max(0,hav))));
  if(metres<Math.max(8,Math.hypot(a.accuracy,c.accuracy)))return null;
  const y=Math.sin(dlng)*Math.cos(p2);
  const x=Math.cos(p1)*Math.sin(p2)-Math.sin(p1)*Math.cos(p2)*Math.cos(dlng);
  return (Math.atan2(y,x)/rad+360)%360;
}

function esriLocationLevel(accuracy){
  if(accuracy<=35)return 0;
  if(accuracy<=100)return 2;
  if(accuracy<=200)return 3;
  return accuracy<=1000?5:7;
}

function imageDateText(results,today){
  const raw=String((results||[]).map(r=>r.attributes?.['DATE (YYYYMMDD)']).find(v=>/^\d{8}$/.test(v))||'');
  if(!raw)return '';
  const year=Number(raw.slice(0,4)),month=Number(raw.slice(4,6));
  const age=(today.getFullYear()-year)*12+today.getMonth()+1-month;
  return '촬영 '+year+'.'+String(month).padStart(2,'0')+(age>=12?' · '+Math.floor(age/12)+'년 전 사진':'');
}

function setupProviders(lines) {
  const el=id=>document.getElementById(id);
  const form=document.querySelector('form');
  const viewer=el('viewer'), go=el('go'), notice=el('mapNotice');
  const engines={}, ui=createSkyMap();
  const jinju={lat:35.18,lng:128.11}; // Overview when there is no GPS fix.
  function firstView(id){
    try{
      const {point,accuracy}=locationPoint(window.frameElement?.peekLedgerPosition?.());
      return {center:point,level:id==='esri'?esriLocationLevel(accuracy):accuracy<=200?4:7};
    }catch{return {center:jinju,level:id==='esri'?5:7};}
  }
  const containers={kakao:el('map'),esri:el('esriMap')};
  const names={kakao:'카카오 스카이뷰',esri:'Esri 위성지도'};
  let active, choice, initialized=false, retry=false, basicMode=false, trails;
  const north=el('mapNorth'), northArrow=el('mapNorthArrow');
  function showBearing(value){
    northArrow.style.transform='rotate('+(-value)+'deg)';
    paintLocationCourse(value);
    north.setAttribute('aria-label','북쪽 위로 돌리기 · 지도 방향 '+Math.round((value+360)%360)+'도');
  }
  north.onclick=()=>engines[active]?.north?.();
  function configure(provider,force=false) {
    choice=provider;
    retry=force;
    const esri=choice==='esri';
    viewer.hidden=true;
    form.hidden=false;
    el('returnMap').hidden=!active;
    el('msg').textContent='';
    el('mapHelp').textContent=active?'현재 지도 위치를 이어서 봅니다.':(esri?'위치 접근을 허용하면 내 위치 주변을 확대해 시작합니다. 위치를 못 받으면 진주 주변을 먼저 보여줍니다.':'위치 접근을 허용하면 현재 위치에서 시작합니다.');
    el('esriTab').setAttribute('aria-pressed',String(esri));
    el('kakaoTab').setAttribute('aria-pressed',String(!esri));
    go.textContent=names[choice]+' 열기';
  }
  function report(text){
    if(active!=='esri')return;
    notice.textContent=text;
    if(text){
      const button=document.createElement('button');
      button.textContent='Esri 다시 연결';
      button.onclick=()=>openProvider('esri',true);
      notice.append(button);
      if(engines.esri?.north){
        const basic=document.createElement('button');
        basic.textContent='회전 없이 기본 모드로 열기';
        basic.onclick=()=>openProvider('esri',true,true);
        notice.append(basic);
      }
    }
  }
  // Esri imagery is a mosaic: neighbouring areas can be years apart, so say how old this spot is.
  const imageDate=el('imageDate');
  let dateTimer, dateRequest;
  function showImageDate(){
    clearTimeout(dateTimer);
    dateRequest?.abort();
    imageDate.textContent='';
    const engine=engines.esri;
    if(active!=='esri'||!engine?.bounds||engine.level()>7)return;
    dateTimer=setTimeout(async()=>{
      const request=dateRequest=new AbortController();
      const box=engines.esri?.bounds?.(), center=engines.esri?.center();
      if(!box)return;
      try{
        const query=new URLSearchParams({geometry:center.lng+','+center.lat,geometryType:'esriGeometryPoint',sr:'4326',
          mapExtent:box.join(','),imageDisplay:'400,400,96',tolerance:'0',returnGeometry:'false',layers:'all:0',f:'json'});
        const response=await fetch('https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/identify?'+query,{signal:request.signal});
        const text=imageDateText((await response.json()).results,new Date());
        if(!request.signal.aborted&&active==='esri')imageDate.textContent=text;
      }catch{}
    },700);
  }
  ui.onMove=showImageDate;
  function display(id,key,replace=false,style=null){
    const previous=engines[active];
    const view=previous?{center:previous.center(),level:previous.level()}:firstView(id);
    form.hidden=true;
    viewer.hidden=false;
    notice.replaceChildren();
    for(const [name,container] of Object.entries(containers))container.hidden=name!==id;
    if(replace){
      if(id===active)ui.clearTrailRendering();
      engines[id]?.destroy();
      delete engines[id];
    }
    if(!engines[id]){
      const rotate=value=>{if(active==='esri')showBearing(value);};
      if(id==='esri'&&style){
        engines[id]=style.mode==='native'?esriRotatingEngine(containers[id],view,ui,style.value,key,report,rotate):
          esriRasterEngine(containers[id],view,ui,style.value,report,rotate,style.mode==='raster-rotate');
      }else engines[id]=id==='esri'?esriEngine(containers[id],view,ui,key,report):kakaoEngine(containers[id],view,ui,value=>{if(active==='kakao')showBearing(value);});
    }else engines[id].show(view);
    active=id;
    north.hidden=!engines[id].north;
    showBearing(engines[id].bearing?.()??0);
    ui.use(engines[id]);
    showImageDate();
    if(!initialized){
      const locations=setupLocations(ui,lines);
      trails=setupTrails(ui,lines,locations,()=>{
        if(!mayWatch&&!locate.hasAttribute('aria-busy'))void locateUser(true);
        else startLiveLocation();
      },async()=>{
        const fix=await requestPosition({enableHighAccuracy:true,maximumAge:0,timeout:12000},false);
        if(!Number.isFinite(fix.timestamp)||Math.abs(Date.now()-fix.timestamp)>30000)throw Error('stale GPS');
        return locationPoint(fix);
      });
      const towerPick=ui.onPick;
      ui.onPick=point=>{if(!trails.pickEntrance(point))towerPick(point);};
      locations.cancelEntrance=trails.cancelEntrance;
      locations.onSelect=trails.select;
      locations.previewOnly=trails.isBrowsing;
      locations.blockTowerOpen=()=>trails.isBusy();
      if(window.frameElement)window.frameElement.hasUnsavedTrail=trails.isBusy;
      setupSearch(ui,locations,ensureKakao);
      // Far out, shrink the towers to dots and thin the numbers so neighbours stay readable.
      const trailZoom=ui.onZoom;
      ui.onZoom=()=>{
        const level=ui.getLevel();
        el('mapArea').setAttribute('data-detail',level<=4?'near':level<=6?'middle':'far');
        trailZoom?.();
      };
      ui.onZoom();
      initialized=true;
      const target=window.frameElement?.markTarget;
      if((!target||target.kind.startsWith('trail'))&&trails.restore())cancelAutoMove();
      else if(target?.kind.startsWith('trail')){
        locations.showLine(target.lineId);
        if(target.kind==='trail-view'){cancelAutoMove();void trails.view(target.lineId,target.tower);}
        else if(target.kind==='trail-import')trails.importFor(target.lineId,target.tower);
        else void trails.record(target.lineId,target.tower);
      }else if(target){
        const {kind,lineId,tower}=target;
        locations.showLine(lineId);
        if(kind==='entrance')trails.mark(lineId,tower);
        else{
          document.querySelector('#searchModes [aria-controls=register]').click();
          locations.mark(lineId,tower);
        }
        const near=locations.near(lineId,tower);
        if(near){cancelAutoMove();ui.setCenter(near);if(ui.getLevel()>4)ui.zoom(ui.getLevel()-4);}
      }
      locateUser(true);
    }
    const next=id==='esri'?'kakao':'esri';
    el('changeMap').textContent=names[next]+' 전환';
    el('changeMap').onclick=()=>{
      if(engines[next])display(next);
      else openProvider(next);
    };
  }
  async function configKey(id,signal){
    const response=await fetch(id+'-config.json',{cache:'no-store',signal});
    if(!response.ok)throw Error('config');
    const config=await response.json();
    const key=typeof config.apiKey==='string'?config.apiKey.trim():'';
    if(!key)throw Error('config');
    return key;
  }
  const glBundle='vendor/maplibre/maplibre-gl.js?v=5.16.0';
  const styleEndpoint='https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/styles/arcgis/imagery';
  let rotationScript, leafletRotate;
  async function readEsriStyle(key,signal){
    const result=await fetch(styleEndpoint+'?language=ko&places=all&token='+encodeURIComponent(key),{signal});
    if(!result.ok)throw Error('Esri style');
    const style=await result.json();
    if(style.version!==8||!style.sources||!Array.isArray(style.layers))throw Error('Esri style');
    return style;
  }
  async function loadRasterRotation(enable){
    if(!window.L)await loadSkyScript('vendor/leaflet/leaflet.js');
    if(!enable)return 'raster';
    if(!leafletRotate)leafletRotate=loadSkyScript('vendor/leaflet-rotate/leaflet-rotate.js?v=116').catch(error=>{leafletRotate=null;throw error;});
    try{
      await leafletRotate;
      return typeof window.L.Map.prototype.setBearing==='function'?'raster-rotate':'raster';
    }catch{return 'raster';}
  }
  async function canRotateNatively(){
    const probe=document.createElement('canvas').getContext('webgl2');
    if(!probe)return false;
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    if(!rotationScript){
      rotationScript=loadSkyScript(glBundle,'5uuCMpJARJvc0qchRj0Pde4DdOKngxlNuLm0fOVAnr3Pa7WpHN9/fnrwZVXomOGe')
        .catch(err=>{rotationScript=null;throw err;});
    }
    let timeout;
    try{
      await Promise.race([rotationScript,new Promise((_,reject)=>{timeout=setTimeout(reject,6500);})]);
      return !!window.maplibregl?.Map;
    }catch{return false;}finally{clearTimeout(timeout);}
  }
  async function loadEsri(){
    if(!window.L)await loadSkyScript('vendor/leaflet/leaflet.js');
    if(!window.L.esri)await loadSkyScript('vendor/esri-leaflet/esri-leaflet.js');
    if(!window.L.esri.Vector)await loadSkyScript('vendor/esri-leaflet-vector/esri-leaflet-vector.js');
  }
  let kakaoReady;
  function ensureKakao(){
    if(window.kakao?.maps?.services?.Places&&window.kakao.maps.Map)return Promise.resolve();
    if(kakaoReady)return kakaoReady;
    const controller=new AbortController();
    let timer;
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Kakao timeout'));},14000);});
    const ready=(async()=>{
      const key=await configKey('kakao',controller.signal);
      await loadSkyScript('https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey='+encodeURIComponent(key));
      await new Promise(resolve=>window.kakao.maps.load(resolve));
      if(!window.kakao.maps.services?.Places||!window.kakao.maps.Map)throw Error('Kakao SDK');
    })();
    kakaoReady=Promise.race([ready,timeout]).catch(error=>{kakaoReady=null;throw error;}).finally(()=>clearTimeout(timer));
    return kakaoReady;
  }
  const locate=el('myLocation'), locationStatus=el('locationStatus');
  let locationMarker, locationDot, headingMarker, course=null, courseAnchor;
  let locationMessageTimer, autoMoveCancelled=false;
  const cancelAutoMove=()=>{autoMoveCancelled=true;};
  for(const id of ['map','esriMap','plus','minus','found','pick','trailMapBar','trailBox','searchModes','placeSearch','towerSearch']){
    for(const event of ['pointerdown','wheel','click','keydown']){
      el(id).addEventListener(event,cancelAutoMove,{capture:true,passive:true});
    }
  }
  function showLocationStatus(message, temporary=false){
    clearTimeout(locationMessageTimer);
    locationStatus.textContent=message;
    if(temporary)locationMessageTimer=setTimeout(()=>{locationStatus.textContent='';},5000);
  }
  let locationAttempt=0, watchEpoch=0, stopWatch, mayWatch=false, lastFixTime=0;
  function stopLiveLocation(){
    ++watchEpoch;
    stopWatch?.();
    stopWatch=undefined;
    course=null;
    courseAnchor=undefined;
    paintLocationCourse();
  }
  function locationPoint(fix){
    const {latitude:lat,longitude:lng,accuracy}=fix.coords;
    if(![lat,lng,accuracy].every(Number.isFinite))throw {code:2};
    return {point:{lat,lng},accuracy};
  }
  function paintLocationCourse(bearing=engines[active]?.bearing?.()??0){
    if(!headingMarker)return;
    headingMarker.hidden=course===null;
    locationDot.style.transform=course===null?'':'rotate('+(course-bearing)+'deg)';
    locationDot.setAttribute('aria-label',course===null?'내 현재 위치':'내 현재 위치 및 이동 방향');
  }
  function plotPosition(point,fix){
    course=locationCourse(fix,courseAnchor);
    if(fix.coords.accuracy>50)courseAnchor=undefined;
    else if(course!==null||!courseAnchor||fix.coords.speed===0||fix.timestamp-courseAnchor.timestamp>30000)courseAnchor=fix;
    locationMarker?.setMap(null);
    locationDot=document.createElement('span');
    locationDot.className='my-location-dot';
    locationDot.setAttribute('role','img');
    headingMarker=document.createElement('span');
    headingMarker.className='my-location-course';
    headingMarker.setAttribute('aria-hidden','true');
    headingMarker.innerHTML='<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><path d="M7 1.5L12.5 11.5 7 9.2 1.5 11.5Z" fill="#f04438" stroke="white" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    locationDot.append(headingMarker);
    paintLocationCourse();
    locationMarker=ui.overlay(point,locationDot,5);
  }
  function locationRadius(accuracy){
    return accuracy>=1000?(accuracy/1000).toFixed(1)+'km':Math.max(1,Math.round(accuracy))+'m';
  }
  function focusLocation(point,accuracy){
    const level=ui.getLevel();
    const target=active==='esri'?esriLocationLevel(accuracy):(accuracy<=200?4:7);
    if(active==='esri')ui.show({center:point,level:target});
    else{
      if(level>target)ui.zoom(level-target);
      ui.setCenter(point);
    }
  }
  function startLiveLocation(refineAccuracy=null){
    if(!mayWatch||stopWatch||document.hidden)return;
    const epoch=++watchEpoch;
    const options={enableHighAccuracy:true,maximumAge:0,timeout:15000};
    const receive=fix=>{
      if(epoch!==watchEpoch||document.hidden||fix.timestamp<lastFixTime)return;
      try{
        const {point,accuracy}=locationPoint(fix);
        lastFixTime=fix.timestamp;
        trails?.receive(fix);
        plotPosition(point,fix);
        if(autoMoveCancelled)refineAccuracy=null;
        if(refineAccuracy!==null&&accuracy<refineAccuracy){
          focusLocation(point,accuracy);
          refineAccuracy=active==='esri'&&accuracy>100?accuracy:null;
        }
        showLocationStatus((accuracy>200?'대략적인 위치':'내 위치 실시간 갱신')+' · 오차 약 '+locationRadius(accuracy),true);
      }catch{}
    };
    const fail=error=>{
      if(epoch!==watchEpoch)return;
      trails?.signal(error?.code===1?'위치 접근을 허용해야 기록할 수 있어요.':'GPS 신호를 기다리는 중입니다.');
      if(error?.code===0||error?.code===1){
        mayWatch=false;
        stopLiveLocation();
        showLocationStatus(error.code===1?'위치 권한이 꺼져 있어요. 아이폰에서 위치 접근을 허용해 주세요.':'이 브라우저에서는 위치를 사용할 수 없어요.');
      }else{
        course=null;
        courseAnchor=undefined;
        paintLocationCourse();
        showLocationStatus('GPS 신호를 기다리는 중입니다.'+(locationMarker?' 빨간 점은 마지막 위치입니다.':''));
      }
    };
    try{
      if(typeof window.frameElement?.startLedgerWatch==='function'){
        const cancel=window.frameElement.startLedgerWatch(receive,fail,options);
        if(epoch===watchEpoch)stopWatch=cancel;
        else cancel?.();
      }else if(navigator.geolocation){
        const id=navigator.geolocation.watchPosition(receive,fail,options);
        if(epoch===watchEpoch)stopWatch=()=>navigator.geolocation.clearWatch(id);
        else navigator.geolocation.clearWatch(id);
      }else fail({code:0});
    }catch{
      showLocationStatus('실시간 위치를 시작하지 못했어요. ‘내 위치’를 다시 눌러 주세요.');
    }
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){stopLiveLocation();clearTimeout(locationMessageTimer);}
    else startLiveLocation();
  });
  window.addEventListener('pagehide',stopLiveLocation);
  window.addEventListener('pageshow',()=>startLiveLocation());
  function requestPosition(options,initial){
    if(typeof window.frameElement?.readLedgerPosition==='function'){
      return window.frameElement.readLedgerPosition(options,initial);
    }
    return new Promise((resolve,reject)=>{
      if(!navigator.geolocation){reject({code:0});return;}
      const timer=setTimeout(()=>reject({code:3}),options.timeout+3500);
      navigator.geolocation.getCurrentPosition(
        position=>{clearTimeout(timer);resolve(position);},
        error=>{clearTimeout(timer);reject(error);},options
      );
    });
  }
  async function locateUser(automatic=false){
    if(!active)return;
    const attempt=++locationAttempt;
    stopLiveLocation();
    mayWatch=false;
    const fast={enableHighAccuracy:false,timeout:7500,maximumAge:30000};
    const precise={enableHighAccuracy:true,timeout:10000,maximumAge:0};
    locate.setAttribute('aria-busy','true');
    showLocationStatus('현재 위치를 확인하는 중입니다…');
    try{
      let fix;
      try{
        fix=await requestPosition(automatic?fast:precise,automatic);
      }catch(error){
        if(error?.code===0||error?.code===1||attempt!==locationAttempt)throw error;
        fix=await requestPosition(automatic?precise:fast,false);
      }
      if(attempt!==locationAttempt)return;
      const {point,accuracy}=locationPoint(fix);
      lastFixTime=fix.timestamp;
      plotPosition(point,fix);
      if(!automatic||!autoMoveCancelled)focusLocation(point,accuracy);
      showLocationStatus('내 위치 · 오차 약 '+locationRadius(accuracy),true);
      mayWatch=true;
      startLiveLocation(automatic&&active==='esri'&&accuracy>100?accuracy:null);
    }catch(error){
      if(attempt!==locationAttempt)return;
      const message=error?.code===0?'이 브라우저에서는 위치를 사용할 수 없어요.'
        :error?.code===1?'위치 접근이 차단돼 있어요. 아이폰의 위치 서비스와 이 사이트의 위치 권한을 확인해 주세요.'
        :error?.code===3?'위치 확인이 지연됐어요. 잠시 후 ‘내 위치’를 다시 눌러 주세요.'
        :'현재 위치를 확인하지 못했어요. 잠시 후 ‘내 위치’를 다시 눌러 주세요.';
      showLocationStatus(message);
      trails?.signal(message);
      if(error?.code!==0&&error?.code!==1){mayWatch=true;startLiveLocation(automatic?Infinity:null);}
    }finally{
      if(attempt===locationAttempt)locate.removeAttribute('aria-busy');
    }
  }
  locate.onclick=()=>locateUser();
  el('plus').onclick=()=>ui.zoom(1);
  el('minus').onclick=()=>ui.zoom(-1);
  new ResizeObserver(()=>{if(!viewer.hidden)engines[active]?.resize();}).observe(el('mapArea'));
  function openProvider(provider,force=false,withoutRotation=false){
    if(go.disabled)return;
    basicMode=withoutRotation;
    configure(provider,force);
    form.requestSubmit(go);
  }
  el('kakaoTab').onclick=()=>openProvider('kakao');
  el('esriTab').onclick=()=>openProvider('esri');
  el('returnMap').onclick=()=>display(active);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(go.disabled)return;
    let key='',style=null;
    const provider=choice;
    const replace=retry;
    const buttons=form.querySelectorAll('button');
    buttons.forEach(button=>button.disabled=true);
    el('msg').textContent='지도를 불러오는 중입니다…';
    let timer;
    try{
      if(!engines[provider]||replace){
        const controller=new AbortController();
        const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject();},18000);});
        await Promise.race([(async()=>{
          if(provider==='kakao'){
            await ensureKakao();
          }else{
            key=await configKey('esri',controller.signal);
            const detailed=basicMode?Promise.resolve(false):canRotateNatively().catch(()=>false);
            let styleTimer;
            try{
              const value=await Promise.race([readEsriStyle(key,controller.signal),new Promise((_,reject)=>{
                styleTimer=setTimeout(reject,9000);
              })]);
              const native=await detailed;
              style={value,mode:native?'native':await loadRasterRotation(!basicMode)};
            }catch{}finally{clearTimeout(styleTimer);}
            if(!style)await loadEsri();
          }
        })(),timeout]);
      }
      try{display(provider,key,replace,style);}
      catch(error){
        if(provider!=='esri'||style?.mode!=='native')throw error;
        containers.esri.replaceChildren();
        display(provider,key,false,{value:style.value,mode:await loadRasterRotation(!basicMode)});
      }
    }catch{
      // The user can retry or return to the other map, without typing credentials.
      configure(provider,provider==='esri'&&replace);
      el('msg').textContent=names[provider]+'에 연결하지 못했습니다. 다시 시도하거나 다른 지도를 선택해주세요.';
    }finally{
      clearTimeout(timer);
      buttons.forEach(button=>button.disabled=false);
    }
  };
  configure('kakao');
}
