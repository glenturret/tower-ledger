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
        clickable:pin,xAnchor:.5,yAnchor:pin ? .76 : .5,zIndex});
      return {remove:()=>overlay.setMap(null),raise:z=>overlay.setZIndex(z)};
    }
  };
}

function esriEngine(container,view,ui,key,report) {
  // Kakao levels decrease as the map zooms in. Leaflet zooms increase.
  const map=L.map(container,{zoomControl:false,minZoom:4,maxZoom:19,zoomAnimation:false});
  map.setView(view.center,19-view.level);
  const tileLayer=L.esri.basemapLayer({
    urlTemplate:'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    options:{
      maxZoom:19,referrerPolicy:'origin',token:encodeURIComponent(key),
      attribution:'Esri, Maxar, Earthstar Geographics, and the GIS User Community',
      attributionUrl:'https://static.arcgis.com/attribution/World_Imagery'
    }
  });
  let received=false;
  tileLayer.on('loading',()=>{received=false;});
  tileLayer.on('tileload',()=>{received=true;report('');});
  tileLayer.on('load',()=>{
    if(!received)report('Esri 영상을 불러오지 못했습니다. 키의 베이스맵 권한, 참조 URL, 네트워크를 확인하세요.');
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
        iconSize:pin?[82,97]:[18,18],iconAnchor:pin?[41,97]:[9,9]});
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
  const demoPoint={lat:37.5663,lng:126.9779};
  const containers={kakao:el('map'),esri:el('esriMap')};
  const inputs={kakao:el('token'),esri:el('esriKey')};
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
    el('domainLabel').textContent=esri?'ArcGIS 참조 URL':'등록할 JavaScript SDK 도메인';
    el('mapHelp').textContent=active?'현재 지도 위치를 이어서 봅니다.':'서울시청 주변에서 시작합니다. 한 손가락으로 이동하고 두 손가락으로 확대·축소하세요.';
    el('domain').textContent=location.origin+(esri?'/':'');
    for(const [id,input] of Object.entries(inputs)){
      el(id+'Tab').setAttribute('aria-pressed',String(id===choice));
      input.value='';
      input.disabled=id!==choice||Boolean(engines[id]&&!force);
      input.parentElement.hidden=input.disabled;
    }
    go.textContent=names[choice]+' 열기';
  }
  function report(text){
    if(active!=='esri')return;
    notice.textContent=text;
    if(text){
      const button=document.createElement('button');
      button.textContent='ArcGIS 키 다시 입력';
      button.onclick=()=>configure('esri',true);
      notice.append(button);
    }
  }
  function display(id,key,replace=false){
    const previous=engines[active];
    const view=previous?{center:previous.center(),level:previous.level()}:{center:demoPoint,level:4};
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
      setupSearch(ui,locations);
      initialized=true;
    }
    const next=id==='esri'?'kakao':'esri';
    el('changeMap').textContent=names[next]+' 전환';
    el('changeMap').onclick=()=>engines[next]?display(next):configure(next);
  }
  async function load(id,key){
    if(id==='esri'){
      if(!window.L)await loadSkyScript('vendor/leaflet/leaflet.js');
      if(!window.L.esri)await loadSkyScript('vendor/esri-leaflet/esri-leaflet.js');
    }else{
      await loadSkyScript('https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey='+encodeURIComponent(key));
      await new Promise(resolve=>window.kakao.maps.load(resolve));
    }
  }
  el('plus').onclick=()=>ui.zoom(1);
  el('minus').onclick=()=>ui.zoom(-1);
  new ResizeObserver(()=>{if(!viewer.hidden)engines[active]?.resize();}).observe(el('mapArea'));
  el('kakaoTab').onclick=()=>configure('kakao');
  el('esriTab').onclick=()=>configure('esri');
  el('returnMap').onclick=()=>display(active);
  form.onsubmit=async event=>{
    event.preventDefault();
    const input=inputs[choice], key=input.value.trim();
    if(go.disabled||(!input.disabled&&!key))return;
    input.blur();
    input.value='';
    const buttons=form.querySelectorAll('button');
    buttons.forEach(button=>button.disabled=true);
    el('msg').textContent='지도를 불러오는 중입니다…';
    let timer;
    try{
      if(!engines[choice]||retry){
        const timeout=new Promise((_,reject)=>{timer=setTimeout(reject,18000);});
        await Promise.race([load(choice,key),timeout]);
      }
      display(choice,key,retry);
    }catch{
      configure(choice,true);
      el('msg').textContent=names[choice]+' 연결에 실패했습니다. 키와 등록 주소를 확인해주세요.';
    }finally{
      clearTimeout(timer);
      buttons.forEach(button=>button.disabled=false);
    }
  };
  configure('kakao');
}
