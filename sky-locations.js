function setupLocations(map, lines) {
  const el = id => document.getElementById(id);
  const line = el('regLine'), number = el('regNumber'), status = el('regStatus');
  const pick = el('pick'), confirm = el('confirmPoint'), save = el('savePoint'), cancel = el('cancelPoint');
  const prefix = 'tower-ledger:preview:location:v1:';
  const key = (id, n) => prefix + JSON.stringify([id, n]);
  const pins = new Map();
  const remove = el('deletePoint'), confirmRemove = el('confirmDeletePoint');
  let draft, dot, phase;
  let selectedKey;
  function refreshLabels() {
    const closeUp = map.getLevel() <= 3;
    for (const [k, pin] of pins) {
      pin.lineLabel.hidden = !closeUp && k !== selectedKey;
      pin.overlay.setZIndex(k === selectedKey ? 4 : 2);
    }
  }
  function select(id,n) {
    selectedKey = key(id,n);
    refreshLabels();
  }
  map.onZoom = refreshLabels;

  function pinAt(id, n, point) {
    const k = key(id, n);
    pins.get(k)?.overlay.setMap(null);
    const pin = document.createElement('button');
    pin.className = 'tower-pin';
    pin.innerHTML = '<img src="sky-tower.svg" draggable="false" alt=""><span></span>';
    const fullName = lines.find(l => l.id === id).name.replace(/^(\d+)\s*kv\s*/i,'$1kV ');
    const caption = pin.lastElementChild;
    const lineLabel = document.createElement('small');
    lineLabel.className = 'pin-line';
    lineLabel.textContent = fullName;
    lineLabel.hidden = map.getLevel() > 3 && selectedKey !== k;
    caption.append(lineLabel, n + '호');
    pin.setAttribute('aria-label', fullName + ' ' + n + '호 3D');
    pin.onclick = () => {
      if (phase !== 'idle') return;
      select(id,n);
      parent.postMessage({type:'sky:edit', lineId:id, tower:n}, location.origin);
    };
    const overlay = map.overlay(point,pin,2);
    pins.set(k, {point, overlay, lineLabel});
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
    pin.overlay.setMap(null);
    pins.delete(k);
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
    clearDraft();
    status.textContent = line.selectedOptions[0].text + ' ' + n + '호 · 이 브라우저에 저장했습니다.';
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
  },onFinish(){clearDraft();refreshLabels();}});
  return {point:(id,n) => pins.get(key(id,n))?.point, select, cancel:clearDraft};
}
