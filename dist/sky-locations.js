// Golden-angle steps keep neighbouring lines in the list far apart in hue.
function lineColor(index){
  const hue=Math.round((18+index*137.508)%360);
  return 'hsl('+hue+' 95% '+(hue>40&&hue<200?34:hue>215&&hue<285?52:44)+'%)';
}
const TOWER_ICON='<svg class="tower-pin-icon" viewBox="0 0 30 40" width="30" height="40" aria-hidden="true">'+
  ['#fff','currentColor'].map((color,i)=>'<path d="M15 2L11 12 6 38M15 2L19 12 24 38M4 12H26M2 19H28M11 12L20 19M19 12L10 19M10 19L22 29M20 19L8 29M8 29H22" fill="none" stroke="'+color+'" stroke-width="'+(i?2.6:6.5)+'" stroke-linecap="round" stroke-linejoin="round"/>').join('')+'</svg>';
function setupLocations(map, lines) {
  const el = id => document.getElementById(id);
  const line = el('regLine'), number = el('regNumber'), status = el('regStatus');
  const pick = el('pick'), confirm = el('confirmPoint'), save = el('savePoint'), cancel = el('cancelPoint');
  const prefix = 'tower-ledger:preview:location:v1:';
  const key = (id, n) => prefix + JSON.stringify([id, n]);
  const pins = new Map();
  const remove = el('deletePoint'), confirmRemove = el('confirmDeletePoint');
  let draft, dot, phase;
  const visibilityKey = 'tower-ledger:map:line-visibility:v1';
  const knownLines = new Set(lines.map(l=>l.id));
  const byLine = new Map(lines.map(l=>[l.id,new Set()]));
  const controls = new Map();
  const displaySummary = el('lineDisplaySummary');
  const displayRows = el('lineDisplayRows');
  let hiddenLines = new Set();
  try {
    const stored=JSON.parse(localStorage.getItem(visibilityKey)||'[]');
    if (Array.isArray(stored)) hiddenLines = new Set(stored.filter(id=>knownLines.has(id)));
  } catch {}
  let selectedKey;
  function isVisible(id){return !hiddenLines.has(id);}
  function refreshPin(pin,visible=isVisible(pin.id)){
    if(visible && !pin.overlay)
      pin.overlay=map.overlay(pin.point,pin.node,pin.key===selectedKey?4:2);
    else if(!visible && pin.overlay){
      pin.overlay.setMap(null);
      pin.overlay=null;
    }
  }
  const hooks={};
  function select(id,n) {
    pins.get(selectedKey)?.overlay?.setZIndex(2);
    pins.get(selectedKey)?.node.classList.remove('selected');
    selectedKey = key(id,n);
    pins.get(selectedKey)?.node.classList.add('selected');
    pins.get(selectedKey)?.overlay?.setZIndex(4);
    hooks.onSelect?.(id,n);
  }
  function refreshControls(){
    let shown=0, total=0, shownTowers=0;
    for(const [id,{checkbox,badge}] of controls){
      const count=byLine.get(id).size;
      checkbox.checked=isVisible(id);
      badge.textContent=count+'기';
      if(count){
        ++total;
        if(checkbox.checked){++shown;shownTowers+=count;}
      }
    }
    displaySummary.textContent=total?'선로 표시 · '+shown+'/'+total+'개 ('+shownTowers+'기)':'선로 표시 · 등록 위치 없음';
  }
  function setVisibility(ids,visible){
    let changed=false;
    for(const id of ids){
      if(!knownLines.has(id)||isVisible(id)===visible)continue;
      changed=true;
      if(visible)hiddenLines.delete(id);else hiddenLines.add(id);
      for(const pin of byLine.get(id))refreshPin(pin,visible);
    }
    if(!changed)return;
    try {localStorage.setItem(visibilityKey,JSON.stringify([...hiddenLines]));} catch {}
    refreshControls();
    document.dispatchEvent(new Event('ledger:line-visibility'));
  }
  function removePin(k){
    const pin=pins.get(k);
    if(!pin)return;
    refreshPin(pin,false);
    byLine.get(pin.id).delete(pin);
    pins.delete(k);
  }
  for(const l of lines){
    const row=document.createElement('label'),checkbox=document.createElement('input');
    const name=document.createElement('span'),badge=document.createElement('small');
    checkbox.type='checkbox';
    row.style.setProperty('--line',lineColor(lines.indexOf(l)));
    checkbox.onchange=()=>setVisibility([l.id],checkbox.checked);
    name.textContent=l.name;
    row.append(checkbox,name,badge);
    displayRows.append(row);
    controls.set(l.id,{checkbox,badge});
  }
  el('showAllLines').onclick=()=>setVisibility(knownLines,true);
  el('hideAllLines').onclick=()=>setVisibility(knownLines,false);

  function pinAt(id, n, point) {
    const k = key(id, n);
    removePin(k);
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'tower-pin';
    const fullName = lines.find(l => l.id === id).name.replace(/^(\d+)\s*kv\s*/i,'$1kV ');
    const index = lines.findIndex(l => l.id === id);
    pin.style.setProperty('--line',lineColor(index));
    pin.innerHTML = TOWER_ICON;
    if (n % 5 === 0 || n === lines[index].first || n === lines[index].last) pin.classList.add('major');
    if (k === selectedKey) pin.classList.add('selected');
    const label = document.createElement('span');
    label.className = 'tower-pin-number';
    label.textContent = String(n);
    const owner = document.createElement('small');
    owner.textContent = lines[index].name.replace(/^\d+\s*kv\s*/i,'');
    label.append(owner);
    label.setAttribute('aria-hidden','true');
    pin.append(label);
    pin.title = fullName + ' ' + n + '호';
    pin.setAttribute('aria-label', fullName + ' ' + n + '호 선택');
    pin.onclick = event => {
      event.stopPropagation();
      if (phase !== 'idle' || hooks.blockTowerOpen?.()) return;
      select(id,n);
      if(hooks.previewOnly?.())return;
      parent.postMessage({type:'sky:edit', lineId:id, tower:n}, location.origin);
    };
    const entry={id,key:k,point,node:pin,overlay:null};
    pins.set(k,entry);
    byLine.get(id).add(entry);
    refreshPin(entry);
  }
  function clearDraft() {
    phase = 'idle';
    draft = null;
    dot?.setMap(null);
    dot = null;
    pick.hidden = false;
    pick.disabled = !number.value;
    remove.hidden = false;
    remove.disabled = !pins.has(key(line.value, Number(number.value)));
    confirmRemove.hidden = true;
    confirm.hidden = save.hidden = cancel.hidden = true;
    status.textContent = '선로와 번호를 선택하세요.';
  }
  line.add(new Option('선로 선택',''));
  for (const l of lines) line.add(new Option(l.name,l.id));
  line.onchange = () => {
    const l = lines.find(item => item.id === line.value);
    number.replaceChildren(new Option('철탑 번호 선택',''));
    if (l) for (let n = l.first; n <= l.last; n++) number.add(new Option(n+'호', String(n)));
    number.disabled = !l;
    clearDraft();
  };
  line.onchange();
  number.onchange = () => { clearDraft(); select(line.value,Number(number.value)); };
  cancel.onclick = clearDraft;
  remove.onclick = () => {
    if (phase !== 'idle' || !pins.has(key(line.value, Number(number.value)))) return;
    phase = 'delete';
    pick.hidden = remove.hidden = true;
    confirmRemove.hidden = cancel.hidden = false;
    status.textContent = line.selectedOptions[0].text + ' ' + number.value + '호의 지도 위치를 삭제할까요?';
  };
  confirmRemove.onclick = () => {
    if (phase !== 'delete') return;
    const k = key(line.value, Number(number.value));
    const pin = pins.get(k);
    if (!pin) return;
    try {
      localStorage.removeItem(k);
    } catch {
      status.textContent = '위치 삭제를 저장하지 못했습니다. 다시 시도해주세요.';
      return;
    }
    removePin(k);
    refreshControls();
    clearDraft();
    status.textContent = line.selectedOptions[0].text + ' ' + number.value + '호 · 위치 미등록';
  };
  pick.onclick = () => {
    clearDraft();
    phase = 'pick';
    remove.hidden = true;
    pick.hidden = true;
    cancel.hidden = false;
    status.textContent = '지도에서 철탑 위치를 눌러주세요.';
  };
  map.onPick = point => {
    if (phase !== 'pick') return;
    draft = point;
    dot?.setMap(null);
    const marker = document.createElement('span');
    marker.className = 'pick-dot';
    dot = map.overlay(draft,marker,3);
    status.textContent = line.selectedOptions[0].text + ' ' + number.value + '호 · ' +
      draft.lat.toFixed(6) + ', ' + draft.lng.toFixed(6);
    confirm.hidden = false;
  };
  confirm.onclick = () => {
    if (!draft || phase !== 'pick') return;
    phase = 'confirmed';
    status.textContent += ' · 이 위치를 저장할까요?';
    confirm.hidden = true;
    save.hidden = false;
  };
  save.onclick = () => {
    if (phase !== 'confirmed') return;
    const id = line.value, n = Number(number.value);
    try {
      localStorage.setItem(key(id,n), JSON.stringify([draft.lat, draft.lng]));
    } catch {
      status.textContent = '브라우저 저장 공간을 확인한 뒤 다시 저장해주세요.';
      return;
    }
    pinAt(id,n,draft);
    refreshControls();
    clearDraft();
    status.textContent = line.selectedOptions[0].text + ' ' + n + '호 · 저장했습니다.' +
      (isVisible(id)?'':' 선로 표시를 켜면 지도에서 볼 수 있습니다.');
  };
  try {
    for (const k of Object.keys(localStorage).filter(k => k.startsWith(prefix))) {
      try {
        const [id,n] = JSON.parse(k.slice(prefix.length));
        const coords = JSON.parse(localStorage.getItem(k));
        if (!Array.isArray(coords)) continue;
        const [lat,lng] = coords;
        const l = lines.find(item => item.id === id);
        if (l && Number.isInteger(n) && n >= l.first && n <= l.last &&
            Number.isFinite(lat) && Math.abs(lat)<=90 && Number.isFinite(lng) && Math.abs(lng)<=180)
          pinAt(id,n,{lat,lng});
      } catch { continue; }
    }
  } catch { status.textContent = '브라우저 저장 공간을 사용할 수 없습니다.'; }
  setupCoordinateBackup({lines,prefix,key,onRestore(id,n,lat,lng){
    pinAt(id,n,{lat,lng});
  },onFinish(){clearDraft();refreshControls();}});
  refreshControls();
  // The ledger screen can save a position while this map is open in another frame.
  window.addEventListener('storage',event=>{
    if(!event.key?.startsWith(prefix))return;
    try{
      const [id,n]=JSON.parse(event.key.slice(prefix.length)), l=lines.find(item=>item.id===id);
      if(!l||!Number.isInteger(n)||n<l.first||n>l.last)return;
      const coords=JSON.parse(event.newValue);
      if(!coords)removePin(event.key);
      else if(Array.isArray(coords)&&coords.slice(0,2).every(Number.isFinite))pinAt(id,n,{lat:coords[0],lng:coords[1]});
      refreshControls();
    }catch{}
  });
  function mark(id,n){
    line.value=id;line.onchange();
    number.value=String(n);number.onchange();
    pick.onclick();
    status.textContent=line.selectedOptions[0].text+' '+n+'호 · 지도에서 철탑 위치를 눌러주세요.';
  }
  function near(id,n){
    let best;
    for(const pin of byLine.get(id)||[]){
      const gap=Math.abs(JSON.parse(pin.key.slice(prefix.length))[1]-n);
      if(!best||gap<best.gap)best={gap,point:pin.point};
    }
    return best?.point;
  }
  return Object.assign(hooks,{mark, near, point:(id,n) => pins.get(key(id,n))?.point, isVisible, showLine:id=>setVisibility([id],true), select, cancel:clearDraft});
}
