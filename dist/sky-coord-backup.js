function setupCoordinateBackup({lines,prefix,key,onRestore,onFinish}) {
  const el = id => document.getElementById(id);
  const file = el('coordFile'), status = el('backupStatus'), apply = el('applyCoords');
  const format = 'tower-ledger-map-coordinates';
  const byId = new Map(lines.map(line => [line.id,line]));
  let pending = null, revision = 0;

  function validate(rows) {
    if (!Array.isArray(rows)) throw Error('좌표 목록을 확인해주세요.');
    const seen = new Set();
    return rows.map(({lineId,tower,latitude,longitude}) => {
      const line = byId.get(lineId);
      if (!line || !Number.isInteger(tower) || tower < line.first || tower > line.last)
        throw Error('선로 또는 철탑 번호가 대장과 일치하지 않습니다.');
      if (!Number.isFinite(latitude) || Math.abs(latitude)>90 ||
          !Number.isFinite(longitude) || Math.abs(longitude)>180)
        throw Error('위도와 경도 범위를 확인해주세요.');
      const k = key(lineId,tower);
      if (seen.has(k)) throw Error('같은 선로와 번호의 좌표가 중복됩니다.');
      seen.add(k);
      return {lineId,tower,latitude,longitude};
    });
  }
  el('exportCoords').onclick = () => {
    try {
      const rows = [];
      for (const k of Object.keys(localStorage).filter(k=>k.startsWith(prefix))) {
        const value = JSON.parse(localStorage.getItem(k));
        if (value === null) continue;
        const [lineId,tower] = JSON.parse(k.slice(prefix.length));
        const [latitude,longitude] = value;
        rows.push({lineId,tower,latitude,longitude});
      }
      const json = JSON.stringify({format,version:1,locations:validate(rows)},null,2);
      const url = URL.createObjectURL(new Blob([json],{type:'application/json'}));
      const link = document.createElement('a');
      link.href=url;
      link.download='철탑-지도좌표-'+new Date().toISOString().slice(0,10)+'.json';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      status.textContent='좌표 '+rows.length+'건을 내보냈습니다.';
    } catch(error){status.textContent='내보내기 실패 · '+error.message;}
  };
  el('chooseCoords').onclick = () => file.click();
  file.onchange = async () => {
    const chosen=file.files[0], token=++revision;
    file.value='';
    pending=null;
    apply.hidden=true;
    if (!chosen) return;
    try {
      const data=JSON.parse(await chosen.text());
      if (token!==revision) return;
      if (data?.format!==format || data.version!==1) throw Error('좌표 전용 JSON 파일을 선택해주세요.');
      const rows=validate(data.locations);
      const existing=rows.filter(row=>{
        const value=localStorage.getItem(key(row.lineId,row.tower));
        return value!==null && value!=='null';
      }).length;
      pending=rows;
      status.textContent='추가 '+(rows.length-existing)+'건 · 같은 선로·번호의 좌표 갱신 '+existing+'건';
      apply.hidden=!rows.length;
    } catch(error){if(token===revision)status.textContent='복원 준비 실패 · '+error.message;}
  };
  apply.onclick = () => {
    if (!pending) return;
    const undo=[];
    try {
      for (const row of pending) {
        const k=key(row.lineId,row.tower), old=localStorage.getItem(k);
        localStorage.setItem(k,JSON.stringify([row.latitude,row.longitude]));
        undo.push([k,old]);
      }
    } catch(error){
      for (const [k,old] of undo.reverse()) {
        if (old===null) localStorage.removeItem(k);
        else localStorage.setItem(k,old);
      }
      status.textContent='복원 실패 · 브라우저 저장 공간을 확인해주세요.';
      return;
    }
    for (const row of pending) onRestore(row.lineId,row.tower,row.latitude,row.longitude);
    status.textContent='좌표 '+pending.length+'건을 복원했습니다.';
    pending=null;
    apply.hidden=true;
    onFinish();
  };
}
