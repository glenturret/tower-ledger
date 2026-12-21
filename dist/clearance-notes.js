'use strict';
(()=>{
  const element=id=>document.getElementById(id),input=element('clearanceInput'),save=element('saveClearance'),
    status=element('clearanceStatus'),storeKey='tower-ledger:personal-clearance-notes:v1';
  let saved='';
  try{saved=localStorage.getItem(storeKey)||'';input.value=saved;}catch{
    status.textContent='저장된 메모를 열 수 없습니다.';
  }
  function setCategory(clearance){
    element('diagramContent').hidden=clearance;
    element('clearance').hidden=!clearance;
    element('diagramCategory').setAttribute('aria-pressed',String(!clearance));
    element('clearanceCategory').setAttribute('aria-pressed',String(clearance));
  }
  const resetHash=hash=>history.replaceState(history.state,'',location.pathname+location.search+hash);
  element('diagramCategory').onclick=()=>{setCategory(false);resetHash('');};
  element('clearanceCategory').onclick=()=>{setCategory(true);resetHash('#clearance');};
  function refreshSave(){
    save.disabled=input.value===saved;
  }
  input.oninput=refreshSave;
  save.onclick=()=>{
    const draft=input.value;
    if(draft===saved)return;
    if(!draft.trim()&&!window.confirm('저장된 활선 이격거리 개인 메모를 비울까요?'))return;
    try{
      localStorage.setItem(storeKey,draft);
      saved=draft;
      status.textContent='이 브라우저에 저장했습니다. 전체 기록 백업에는 포함되지 않습니다.';
    }catch{status.textContent='메모를 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.';}
    refreshSave();
  };
  function openFromHash(){
    const hash=location.hash;
    if(hash==='#clearance'){setCategory(true);return;}
    if(!hash.startsWith('#clearance-note='))return;
    setCategory(true);
    const passed=new URLSearchParams(hash.slice(1)).get('clearance-note');
    resetHash('#clearance');
    if(!passed||passed.length>12000)return;
    const current=input.value;
    const existing=new Set(current.split(/\r?\n/).map(v=>v.trim()));
    const newLines=passed.split(/\r?\n/).map(v=>v.trim()).filter(v=>{
      if(!v||existing.has(v))return false;
      existing.add(v);return true;
    });
    const draft=[current,newLines.join('\n')].filter(Boolean).join(current.endsWith('\n')?'':'\n');
    if(!newLines.length)return;
    if(draft.length>12000){status.textContent='메모 길이 한도를 초과해서 붙여넣지 못했습니다.';return;}
    input.value=draft;
    status.textContent='메모를 채웠습니다. 내용을 확인한 뒤 「내 메모로 저장」을 눌러 주세요.';
    refreshSave();
  }
  window.addEventListener('hashchange',openFromHash);
  openFromHash();
})();
