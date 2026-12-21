const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('dist/structure.html','utf8'),script=fs.readFileSync('dist/clearance-notes.js','utf8');
const stored=new Map(),key='tower-ledger:personal-clearance-notes:v1';
const payload='예시 항목 하나\n예시 항목 둘', initial='기존 메모';
stored.set(key,initial);stored.set('tower-ledger:personal-field-notes:v1','다른 메모');
function load(hash=''){
  const els=Object.fromEntries(['clearanceInput','saveClearance','clearanceStatus','diagramContent','clearance','diagramCategory','clearanceCategory'].map(id=>[id,{disabled:true,value:'',setAttribute(name,v){this[name]=v;}}]));
  const location={pathname:'/tower-ledger/structure.html',search:'?v=144',hash};
  vm.runInNewContext(script,{document:{getElementById:id=>els[id]},URLSearchParams,location,history:{replaceState(s,t,url){location.hash=new URL(url,'https://example.org').hash;}},window:{addEventListener(){},confirm(){return false;}},localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)}});
  return {els,location};
}
assert.match(html,/대분류/);
assert.match(html,/활선 접근 가능 여부 판단에 사용하지 말고/);
assert.match(html,/const nav=\$\('nav'\)/);
let {els,location}=load('#clearance-note='+encodeURIComponent(payload));
assert.equal(els.clearance.hidden,false);
assert.equal(els.diagramContent.hidden,true);
assert.equal(location.hash,'#clearance');
assert.equal(els.clearanceInput.value,initial+'\n'+payload);
assert.equal(stored.get(key),initial,'do not persist link input automatically');
assert.equal(els.saveClearance.disabled,false);els.saveClearance.onclick();
assert.equal(stored.get(key),initial+'\n'+payload);
({els}=load('#clearance-note='+encodeURIComponent(payload)));
assert.equal(els.saveClearance.disabled,true,'re-opening payload does not duplicate entries');
els.diagramCategory.onclick();assert.equal(els.diagramContent.hidden,false);assert.equal(els.clearance.hidden,true);
assert.equal(stored.get('tower-ledger:personal-field-notes:v1'),'다른 메모');
console.log('clearance category, private prefill, existing text and deduplication passed');
