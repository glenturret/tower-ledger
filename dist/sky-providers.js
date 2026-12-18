// Coordinates at the UI boundary are always WGS84, independent of the map projection.
function createSkyMap() {
  const overlays = new Set();
  let engine;
  return {
    use(next) {
      for (const item of overlays) item.marker.remove();
      engine = next;
      for (const item of overlays) item.marker = engine.attach(item);
      this.onZoom?.();
    },
    getLevel: () => engine.level(),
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
      const pin=content.classList.contains('tower-pin');
      const overlay=new api.CustomOverlay({map,position:coord(point),content,
        clickable:pin,xAnchor:.5,yAnchor:.5,zIndex});
      return {remove:()=>overlay.setMap(null),raise:z=>overlay.setZIndex(z)};
    }
  };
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
    centerOn:p=>map.panTo(p,{animate:false}),
    zoom:delta=>map.setZoom(map.getZoom()+delta),
    resize,
    show({center,level}) {
      resize();
      map.setView(center,19-level,{animate:false});
    },
    destroy:()=>map.remove(),
    attach({point,content,zIndex}) {
      const pin=content.classList.contains('tower-pin');
      const icon=L.divIcon({html:content,className:'sky-overlay',
        iconSize:pin?[0,0]:[18,18],iconAnchor:pin?[0,0]:[9,9]});
      const marker=L.marker(point,{icon,interactive:pin,keyboard:false,
        zIndexOffset:zIndex*1000}).addTo(map);
      return {remove:()=>marker.remove(),raise:z=>marker.setZIndexOffset(z*1000)};
    }
  };
}

function loadSkyScript(src) {
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=src;
    script.onload=resolve;
    script.onerror=reject;
    document.head.append(script);
  });
}

function setupProviders(lines) {
  const el=id=>document.getElementById(id);
  const form=document.querySelector('form');
  const viewer=el('viewer'), go=el('go'), notice=el('mapNotice');
  const engines={}, ui=createSkyMap();
  const defaultPoint={lat:36.3,lng:127.8};
  const containers={kakao:el('map'),esri:el('esriMap')};
  const names={kakao:'카카오 스카이뷰',esri:'Esri 위성지도'};
  let active, choice, initialized=false, retry=false;
  function configure(provider,force=false) {
    choice=provider;
    retry=force;
    const esri=choice==='esri';
    viewer.hidden=true;
    form.hidden=false;
    el('returnMap').hidden=!active;
    el('msg').textContent='';
    el('mapHelp').textContent=active?'현재 지도 위치를 이어서 봅니다.':'위치 접근을 허용하면 현재 위치에서 시작합니다.';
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
    }
  }
  function display(id,key,replace=false){
    const previous=engines[active];
    const view=previous?{center:previous.center(),level:previous.level()}:{center:defaultPoint,level:12};
    form.hidden=true;
    viewer.hidden=false;
    notice.replaceChildren();
    for(const [name,container] of Object.entries(containers))container.hidden=name!==id;
    if(replace){
      engines[id]?.destroy();
      delete engines[id];
    }
    if(!engines[id]){
      engines[id]=id==='esri'?esriEngine(containers[id],view,ui,key,report):kakaoEngine(containers[id],view,ui);
    }else engines[id].show(view);
    active=id;
    ui.use(engines[id]);
    if(!initialized){
      const locations=setupLocations(ui,lines);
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
  let locationMarker, locationMessageTimer, autoMoveCancelled=false;
  const cancelAutoMove=()=>{autoMoveCancelled=true;};
  for(const id of ['map','esriMap','plus','minus','found','pick']){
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
  }
  function locationPoint(fix){
    const {latitude:lat,longitude:lng,accuracy}=fix.coords;
    if(![lat,lng,accuracy].every(Number.isFinite))throw {code:2};
    return {point:{lat,lng},accuracy};
  }
  function plotPosition(point){
    locationMarker?.setMap(null);
    const dot=document.createElement('span');
    dot.className='my-location-dot';
    dot.setAttribute('role','img');
    dot.setAttribute('aria-label','내 현재 위치');
    locationMarker=ui.overlay(point,dot,5);
  }
  function locationRadius(accuracy){
    return accuracy>=1000?(accuracy/1000).toFixed(1)+'km':Math.max(1,Math.round(accuracy))+'m';
  }
  function startLiveLocation(centerFirst=false){
    if(!mayWatch||stopWatch||document.hidden)return;
    const epoch=++watchEpoch;
    const options={enableHighAccuracy:true,maximumAge:0,timeout:15000};
    const receive=fix=>{
      if(epoch!==watchEpoch||document.hidden||fix.timestamp<lastFixTime)return;
      try{
        const {point,accuracy}=locationPoint(fix);
        lastFixTime=fix.timestamp;
        plotPosition(point);
        if(centerFirst&&!autoMoveCancelled){
          const level=ui.getLevel(), targetLevel=accuracy<=200?4:7;
          if(level>targetLevel)ui.zoom(level-targetLevel);
          ui.setCenter(point);
        }
        centerFirst=false;
        showLocationStatus((accuracy>200?'대략적인 위치':'내 위치 실시간 갱신')+' · 오차 약 '+locationRadius(accuracy),true);
      }catch{}
    };
    const fail=error=>{
      if(epoch!==watchEpoch)return;
      if(error?.code===0||error?.code===1){
        mayWatch=false;
        stopLiveLocation();
        showLocationStatus(error.code===1?'위치 권한이 꺼져 있어요. 아이폰에서 위치 접근을 허용해 주세요.':'이 브라우저에서는 위치를 사용할 수 없어요.');
      }else{
        showLocationStatus('GPS 신호를 기다리는 중입니다.'+(locationMarker?' 파란 점은 마지막 위치입니다.':''));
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
      plotPosition(point);
      if(!automatic||!autoMoveCancelled){
        const level=ui.getLevel();
        const targetLevel=accuracy<=200?4:7;
        if(level>targetLevel)ui.zoom(level-targetLevel);
        ui.setCenter(point);
      }
      showLocationStatus('내 위치 · 오차 약 '+locationRadius(accuracy),true);
      mayWatch=true;
      startLiveLocation();
    }catch(error){
      if(attempt!==locationAttempt)return;
      const message=error?.code===0?'이 브라우저에서는 위치를 사용할 수 없어요.'
        :error?.code===1?'위치 접근이 차단돼 있어요. 아이폰의 위치 서비스와 이 사이트의 위치 권한을 확인해 주세요.'
        :error?.code===3?'위치 확인이 지연됐어요. 잠시 후 ‘내 위치’를 다시 눌러 주세요.'
        :'현재 위치를 확인하지 못했어요. 잠시 후 ‘내 위치’를 다시 눌러 주세요.';
      showLocationStatus(message);
      if(error?.code!==0&&error?.code!==1){mayWatch=true;startLiveLocation(automatic);}
    }finally{
      if(attempt===locationAttempt)locate.removeAttribute('aria-busy');
    }
  }
  locate.onclick=()=>locateUser();
  el('plus').onclick=()=>ui.zoom(1);
  el('minus').onclick=()=>ui.zoom(-1);
  new ResizeObserver(()=>{if(!viewer.hidden)engines[active]?.resize();}).observe(el('mapArea'));
  function openProvider(provider,force=false){
    if(go.disabled)return;
    configure(provider,force);
    form.requestSubmit(go);
  }
  el('kakaoTab').onclick=()=>openProvider('kakao');
  el('esriTab').onclick=()=>openProvider('esri');
  el('returnMap').onclick=()=>display(active);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(go.disabled)return;
    let key='';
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
            await loadEsri();
          }
        })(),timeout]);
      }
      display(provider,key,replace);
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
