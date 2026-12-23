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

function kakaoEngine(container, view, ui) {
  const api = window.kakao.maps;
  const coord = p => new api.LatLng(p.lat,p.lng);
  const point = p => ({lat:p.getLat(),lng:p.getLng()});
  const map = new api.Map(container,{
    center:coord(view.center),level:view.level,mapTypeId:api.MapTypeId.SKYVIEW,
    draggable:true,zoomable:true
  });
  api.event.addListener(map,'click',event=>ui.onPick(point(event.latLng)));
  api.event.addListener(map,'zoom_changed',()=>ui.onZoom?.());
  return {
    level: () => map.getLevel(),
    center: () => point(map.getCenter()),
    drawTrail(groups){
      const create=(path, color, weight) => new api.Polyline({map,path:path.map(coord),
        strokeWeight:weight,strokeColor:color,strokeOpacity:1,strokeStyle:'solid',
        endArrow:false,zIndex:0});
      const paths=groups.flatMap(g=>g.paths.map(path=>({path,color:g.color})));
      const layers=[...paths.map(p=>create(p.path,'#fff',8)),...paths.map(p=>create(p.path,p.color,5))];
      return ()=>layers.forEach(layer=>layer.setMap(null));
    },
    fitTrail({south,north,west,east}){
      map.setBounds(new api.LatLngBounds(coord({lat:south,lng:west}),coord({lat:north,lng:east})),30,90,30,28);
      if(map.getLevel()<2)map.setLevel(2);
    },
    centerOn: p => map.setCenter(coord(p)),
    zoom: delta => map.setLevel(map.getLevel()-delta),
    resize() {
      const saved=map.getCenter();
      map.relayout();
      map.setCenter(saved);
    },
    show({center,level}) {
      map.relayout();
      map.setLevel(level);
      map.setCenter(coord(center));
    },
    attach({point,content,zIndex}) {
      const pin=content.classList.contains('tower-pin')||(content.classList.contains('entrance-pin')&&!content.classList.contains('draft'));
      const overlay=new api.CustomOverlay({map,position:coord(point),content,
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
    attributionControl:false,renderWorldCopies:false,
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
    destroy(){disposed=true;map.remove();},
    attach({point,content,zIndex}){
      const pin=content.classList.contains('tower-pin')||(content.classList.contains('entrance-pin')&&!content.classList.contains('draft'));
      const shell=document.createElement('div');
      shell.className='sky-native-marker';
      shell.style.pointerEvents=pin?'auto':'none';
      shell.style.zIndex=String(zIndex);
      shell.append(content);
      if(pin)shell.addEventListener('click',e=>e.stopPropagation());
      const marker=new api.Marker({element:shell,anchor:'center',rotationAlignment:'viewport',pitchAlignment:'viewport'})
        .setLngLat(lngLat(point)).addTo(map);
      return {remove:()=>marker.remove(),raise:z=>{shell.style.zIndex=String(z);}};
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

function setupProviders(lines) {
  const el=id=>document.getElementById(id);
  const form=document.querySelector('form');
  const viewer=el('viewer'), go=el('go'), notice=el('mapNotice');
  const engines={}, ui=createSkyMap();
  const defaultPoint={lat:36.3,lng:127.8};
  const esriFallback={center:{lat:35.18,lng:128.11},level:5}; // Jinju overview, not a GPS fix.
  function firstView(id){
    if(id!=='esri')return {center:defaultPoint,level:12};
    try{
      const {point,accuracy}=locationPoint(window.frameElement?.peekLedgerPosition?.());
      return {center:point,level:esriLocationLevel(accuracy)};
    }catch{return esriFallback;}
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
      }else engines[id]=id==='esri'?esriEngine(containers[id],view,ui,key,report):kakaoEngine(containers[id],view,ui);
    }else engines[id].show(view);
    active=id;
    north.hidden=!engines[id].north;
    showBearing(engines[id].bearing?.()??0);
    ui.use(engines[id]);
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
      initialized=true;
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
  configure('esri');
}
