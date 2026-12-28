'use strict';
(() => {
const $=id=>document.getElementById(id), enc=new TextEncoder(), dec=new TextDecoder();
let db, manifest, pack, key, deviceKey, page=1, cardIndex=0, selectedTerm=null, angle=.38, known=new Set(), working=false;
const req=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
const get=k=>req(db.transaction('vault').objectStore('vault').get(k));
const setMany=(entries)=>new Promise((res,rej)=>{const tx=db.transaction('vault','readwrite'),store=tx.objectStore('vault');for(const [k,v] of entries)store.put(v,k);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error||Error('저장이 중단되었습니다.'));});
const set=(k,v)=>setMany([[k,v]]);
const status=s=>{$('status').textContent=s;};
const mk=(tag,text,cl)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cl)e.className=cl;return e;};
function validate(x){
 if(!x||x.format!=='tower-study-pack'||x.version!==1||!Array.isArray(x.pages)||x.pages.length!==x.totalPages||x.pages.length<1||x.pages.length>800||!Array.isArray(x.chapters)||!Array.isArray(x.cards)||!Array.isArray(x.terms))throw Error('학습자료 파일 형식이 올바르지 않아요.');
 if(x.pages.some((p,i)=>p.page!==i+1||typeof p.text!=='string'||typeof p.image!=='string'||!/^[A-Za-z0-9+/=]+$/.test(p.image)||p.image.length>4000000))throw Error('페이지 데이터가 올바르지 않아요.');
 if(x.chapters.some(c=>typeof c.title!=='string'||!Array.isArray(c.sections)||c.start<1||c.end>x.totalPages)||x.cards.some(c=>typeof c.question!=='string'||typeof c.answer!=='string'||!Number.isInteger(c.page)||c.page<1||c.page>x.totalPages)||x.terms.some(t=>typeof t.name!=='string'||typeof t.description!=='string'||!Number.isInteger(t.page)||t.page<1||t.page>x.totalPages))throw Error('목차·암기 자료를 확인하세요.');
 return x;
}
async function derive(pass,salt){const raw=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:250000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function seal(k,bytes){const iv=crypto.getRandomValues(new Uint8Array(12));const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,bytes);return {iv,cipher};}
async function unseal(k,record){return crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv},k,record.cipher);}
function busy(x){working=x;for(const b of document.querySelectorAll('#gate button'))b.disabled=x;}
function lock(){quiz?.clear();lesson?.clear();digital?.clear();pack=null;key=null;known=new Set();selectedTerm=null;$('pageImage').removeAttribute('src');for(const id of ['pageText','pageHeading','pageState','bookTitle','bookMeta','chapters','results','question','answer','termTitle','termDesc','termButtons'])$(id).textContent='';$('chapterFilter').replaceChildren(new Option('전체 분류',''));$('search').value='';const ctx=$('tower').getContext('2d');ctx.clearRect(0,0,$('tower').width,$('tower').height);$('academy').hidden=true;$('gate').hidden=false;$('lock').hidden=true;$('unlockForm').hidden=!manifest||!!deviceKey;$('openLocal').hidden=!manifest||!deviceKey;$('unlockPass').value='';$('packFile').value='';$('importDetails').open=!manifest;status('학습관을 닫았습니다. 저장된 자료와 학습 기록은 유지됩니다.');}
async function progress(){if(!key)return;const saved=await seal(key,enc.encode(JSON.stringify([...known])));await set('progress',saved);}
function tab(id){for(const p of document.querySelectorAll('.panel'))p.hidden=p.id!==id;for(const b of $('tabs').children)b.setAttribute('aria-selected',String(b.dataset.tab===id));if(id==='model')drawTower();if(id==='quiz')quiz?.checkDay();}
function showPage(n){if(!pack)return;page=Math.min(pack.totalPages,Math.max(1,Math.round(Number(n)||1)));const p=pack.pages[page-1];$('pageNum').value=page;$('pageNum').max=pack.totalPages;$('prev').disabled=page===1;$('next').disabled=page===pack.totalPages;$('pageHeading').textContent='PDF '+page+'쪽'+(p.printed==null?' · 표지':' · 인쇄 '+p.printed+'쪽');$('pageState').textContent=p.hasText?'원문 이미지와 추출 텍스트를 함께 확인하세요.':'도면·이미지 중심 페이지입니다. 아래 원문 이미지를 확인하세요.';$('pageImage').src='data:image/jpeg;base64,'+p.image;$('pageText').textContent=p.text||'자동 추출된 텍스트 없음';}
function jump(n){tab('contents');showPage(n);$('reader').scrollIntoView({block:'start',behavior:'smooth'});}
function jumpDigital(n){tab('book');digital?.show(n);$('bookBody').scrollIntoView({block:'start',behavior:'smooth'});}
function renderChapters(){const root=$('chapters');root.replaceChildren();for(const c of pack.chapters){const d=mk('details',undefined,'chapter'),s=mk('summary',c.id+'. '+c.title);d.append(s);for(const t of c.sections){const b=mk('button',t.title+' · '+t.page+'쪽');b.onclick=()=>jump(t.page);d.append(b);}root.append(d);}}
function search(){const q=$('search').value.trim().toLowerCase(),root=$('results');root.replaceChildren();$('chapters').hidden=!!q;if(!q||!pack)return;let results=[];for(const c of pack.chapters)for(const t of c.sections)if(t.title.toLowerCase().includes(q))results.push([t.page,'목차: '+t.title]);for(const t of pack.terms)if((t.name+' '+t.description).toLowerCase().includes(q))results.push([t.page,'용어: '+t.name]);for(const p of pack.pages){const idx=p.text.toLowerCase().indexOf(q);if(idx>=0)results.push([p.page,p.text.slice(Math.max(0,idx-28),idx+q.length+55).replace(/\s+/g,' ')]);}root.append(mk('p',results.length+'건 발견'));for(const [n,t] of results.slice(0,150)){const b=mk('button','PDF '+n+'쪽 · '+t,'result');b.onclick=()=>jump(n);root.append(b);}if(results.length>150)root.append(mk('p','검색어를 좁혀 나머지 결과를 확인하세요.'));}
function cards(){if(!pack)return[];return pack.cards.filter(c=>(!$('chapterFilter').value||c.chapter===$('chapterFilter').value)&&(!$('unknownOnly').checked||!known.has(c.id)));}
function showCard(){const list=cards();$('knownCount').textContent=known.size;if(!list.length){$('cardIndex').textContent='';$('question').textContent='이 조건의 카드가 없습니다.';for(const i of ['reveal','known','cardNext','sourcePage'])$(i).disabled=true;$('answer').hidden=true;return;}cardIndex=(cardIndex+list.length)%list.length;const c=list[cardIndex];$('cardIndex').textContent=(cardIndex+1)+' / '+list.length+' · '+c.chapter;$('question').textContent=c.question;$('answer').textContent=c.answer;$('answer').hidden=true;for(const i of ['reveal','known','cardNext','sourcePage'])$(i).disabled=false;$('known').textContent=known.has(c.id)?'✅ 완료 표시됨':'✅ 외웠어요';$('sourcePage').onclick=()=>jumpDigital(c.page);}
function selectTerm(t){selectedTerm=t.id;$('termTitle').textContent=t.name;$('termDesc').textContent=t.description+' · PDF '+t.page+'쪽';$('termSource').hidden=false;$('termSource').onclick=()=>jumpDigital(t.page);for(const b of $('termButtons').children)b.classList.toggle('active',b.dataset.term===t.id);drawTower();}
function drawTower(){if(!pack)return;const c=$('tower'),ctx=c.getContext('2d'), W=c.width,H=c.height;ctx.clearRect(0,0,W,H);const lines=[];
 const beam=(a,b,id,w=3)=>lines.push({a,b,id,w});
 const rings=[0,55,110,165,220,275,330,385,440,495].map(y=>{let w=74-(y/495)*54;return [[-w,y,-w],[w,y,-w],[w,y,w],[-w,y,w]]});
 for(let i=0;i<rings.length;i++){const r=rings[i];for(let j=0;j<4;j++){let k=(j+1)%4;beam(r[j],r[k],i===0?'foundation':'horizontal',3);if(i<rings.length-1){const s=rings[i+1];beam(r[j],s[j],i===0?'leg':'mainpost',5);beam(r[j],s[k],'diagonal',2);beam(r[k],s[j],'diagonal',2);}}}
 for(const y of [330,400,465]){const w=74-y/495*54;for(const sign of [-1,1]){const tip=[sign*145,y,0];beam([sign*w,y,0],tip,'armpost',5);beam([sign*w,y+40,0],tip,'armtie',4);beam([sign*w,y,-w],tip,'armpost',2);beam([sign*w,y,w],tip,'armpost',2);}}
 for(const sign of [-1,1]){beam([sign*20,495,0],[sign*105,495,0],'groundarm',5);beam([sign*20,455,0],[sign*105,495,0],'groundarm',3);}
 beam([-20,495,0],[0,530,0],'crown',4);beam([0,530,0],[20,495,0],'crown',4);
 for(const r of rings[0]){beam(r,[r[0],-22,r[2]],'anchor',6);beam([r[0]-10,-23,r[2]],[r[0]+10,-23,r[2]],'foundation',10);}
 for(let i=1;i<rings.length-1;i++)for(const r of rings[i])beam([r[0]-5,r[1]+2,r[2]],[r[0]+5,r[1]+2,r[2]],i%2?'joint':'gusset',7);
 const proj=p=>{const x=p[0]*Math.cos(angle)-p[2]*Math.sin(angle),z=p[0]*Math.sin(angle)+p[2]*Math.cos(angle);return [W/2+x*1.35,H-55-p[1]*1.02+z*.21,z];};
 lines.sort((l,r)=>(proj(l.a)[2]+proj(l.b)[2])-(proj(r.a)[2]+proj(r.b)[2]));ctx.lineCap='round';for(const l of lines){const a=proj(l.a),b=proj(l.b),on=l.id===selectedTerm;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=on?'#e56925':(l.id==='foundation'?'#9caaa1':'#355967');ctx.lineWidth=on?l.w+4:l.w;ctx.stroke();}
 ctx.font='bold 19px system-ui';ctx.fillStyle='#204e41';ctx.fillText('2회선 격자 철탑 · 학습 개념도',20,30);
 c._segments=lines.map(l=>({id:l.id,a:proj(l.a),b:proj(l.b)}));
}
function showPack(x){pack=validate(x);$('bookTitle').textContent=x.title;$('bookMeta').textContent=x.edition+' · 개인 학습용 · 원본 PDF와 쪽수 대조';$('pagesCount').textContent=x.totalPages;$('cardCount').textContent=x.cards.length;renderChapters();$('chapterFilter').replaceChildren(new Option('전체 분류',''));for(const c of x.chapters)$('chapterFilter').append(new Option(c.id+' '+c.title,c.id));$('termButtons').replaceChildren();for(const t of x.terms){const b=mk('button',t.name);b.dataset.term=t.id;b.onclick=()=>selectTerm(t);$('termButtons').append(b);}$('gate').hidden=true;$('academy').hidden=false;$('lock').hidden=false;page=1;cardIndex=0;digital?.setPack(x);tab('book');showPage(1);showCard();quiz?.open();}
async function openStored(k){
 const x=validate(JSON.parse(dec.decode(await unseal(k,manifest))));
 key=k;known=new Set();
 try{const p=await get('progress');if(p)known=new Set(JSON.parse(dec.decode(await unseal(k,p))));}catch{}
 showPack(x);
}
$('openLocal').onclick=async()=>{if(working||!deviceKey)return;busy(true);try{await openStored(deviceKey);}catch(err){status('이 기기에서 자료를 열 수 없습니다: '+err.message);}finally{busy(false);}};
$('importForm').onsubmit=async e=>{
 e.preventDefault();if(working)return;
 const f=$('packFile').files[0];if(!f||f.size>85000000){status('개인용 가이드북 JSON 파일을 선택하세요(85MB 이하).');return;}
 if(manifest&&!deviceKey&&!key){status('기존 자료를 보존하려면 저장된 비밀번호로 먼저 한 번 열어주세요.');return;}
 if(manifest&&!confirm('이 기기의 학습자료를 교체할까요? 기존 암기·시험 기록과 기별대장은 유지됩니다.'))return;
 busy(true);
 try{
  status('자료 검증 및 이 기기에 저장 중…');const x=validate(JSON.parse(await f.text()));
  const k=deviceKey||key||await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const encrypted=await seal(k,enc.encode(JSON.stringify(x)));
  const salt=manifest?.salt||crypto.getRandomValues(new Uint8Array(16));
  const next={salt,...encrypted};
  await setMany([['pack',next],['device-key',k]]);
  manifest=next;deviceKey=k;await openStored(k);$('packFile').value='';
 }catch(err){status('등록 실패: '+err.message);}finally{busy(false);}
};
$('unlockForm').onsubmit=async e=>{
 e.preventDefault();if(working||!manifest)return;busy(true);
 try{status('기존 자료 열기 중…');const k=await derive($('unlockPass').value,manifest.salt);
 const decrypted=await unseal(k,manifest);validate(JSON.parse(dec.decode(decrypted)));
 // Reuse the same nonextractable CryptoKey: existing encrypted progress and quiz records remain readable.
 await set('device-key',k);deviceKey=k;$('unlockPass').value='';await openStored(k);
 }catch(err){status(err.name==='OperationError'?'비밀번호가 맞지 않거나 암호화 자료를 읽을 수 없습니다.':'자동 열기 등록 실패: '+err.message);}finally{busy(false);}
};
$('lock').onclick=$('closeStudy').onclick=lock;$('tabs').onclick=e=>{const id=e.target.dataset.tab||e.target.closest?.('button[data-tab]')?.dataset.tab;if(id)tab(id);};$('search').oninput=search;$('prev').onclick=()=>showPage(page-1);$('next').onclick=()=>showPage(page+1);$('go').onclick=()=>showPage($('pageNum').value);$('chapterFilter').onchange=$('unknownOnly').onchange=()=>{cardIndex=0;showCard();};$('reveal').onclick=()=>$('answer').hidden=false;$('cardNext').onclick=()=>{cardIndex++;showCard();};$('known').onclick=async()=>{const c=cards()[cardIndex];if(!c)return;known.add(c.id);try{await progress();showCard();}catch{alert('완료 표시 저장 실패');}};$('resetStudy').onclick=async()=>{if(!confirm('암기 완료 표시만 초기화할까요?'))return;known.clear();await progress();showCard();};
$('rotLeft').onclick=()=>{angle-=.22;drawTower();};$('rotRight').onclick=()=>{angle+=.22;drawTower();};
$('tower').onclick=e=>{if(!pack)return;const c=$('tower'),r=c.getBoundingClientRect(),x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;let match,near=16;for(const s of c._segments||[]){const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],t=Math.max(0,Math.min(1,((x-s.a[0])*dx+(y-s.a[1])*dy)/(dx*dx+dy*dy||1))),dist=Math.hypot(x-s.a[0]-t*dx,y-s.a[1]-t*dy);if(dist<near){near=dist;match=s.id;}}const term=pack.terms.find(t=>t.id===match);if(term)selectTerm(term);};
document.addEventListener('visibilitychange',()=>{if(!deviceKey&&document.hidden&&pack)lock();});
const lesson=window.TowerLessonView?.mount({get,set,seal,unseal,key:()=>key,jump:jumpDigital,model:()=>tab('model'),quiz:()=>tab('quiz')});
const digital=window.TowerDigitalBook?.mount({jump,get,set,seal,unseal,key:()=>key,quiz:()=>{tab('quiz');$('quizImport').hidden=false;}});
const quiz=window.TowerQuizView?.mount({get,set,seal,unseal,key:()=>key,totalPages:()=>pack?.totalPages||297,jump:jumpDigital,onBank:bank=>{lesson?.setBank(bank);digital?.setBank(bank);}});
(async()=>{try{if(!crypto.subtle)throw Error('보안 연결(HTTPS)에서 열어주세요.');const open=indexedDB.open('tower-study-private-v1',1);open.onupgradeneeded=()=>open.result.createObjectStore('vault');db=await req(open);manifest=await get('pack');deviceKey=await get('device-key');$('unlockForm').hidden=!manifest||!!deviceKey;$('openLocal').hidden=!manifest||!deviceKey;$('importDetails').open=!manifest;if(manifest&&deviceKey){try{await openStored(deviceKey);}catch(err){status('자동으로 열 수 없습니다. 기존 자료 파일을 보관하고 문의하세요.');}}else status(manifest?'기존 비밀번호로 마지막 한 번 열면 이후 자동으로 열립니다.':'아직 등록된 학습자료가 없습니다.');}catch(err){status(err.message);busy(true);}})();
})();
