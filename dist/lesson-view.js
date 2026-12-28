(function(root){'use strict';
 root.TowerLessonView={mount(api){
 const $=id=>document.getElementById(id),enc=new TextEncoder(),dec=new TextDecoder();
 const chapters=[['Ⅰ','운영업무'],['Ⅱ','설계기준'],['Ⅲ','시공품질'],['Ⅳ','안전관리'],['Ⅴ','정비·참고자료']];
 let lessons=[],done=new Set(),chapter='',query='',selected=null,generation=0;
 const mk=(tag,t,cl)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cl)n.className=cl;return n;};
 function safe(raw){
   if(!Array.isArray(raw))return[];
   return raw.filter(l=>l&&typeof l.id==='string'&&typeof l.title==='string'&&typeof l.overview==='string'&&chapters.some(x=>x[0]===l.chapter)&&Array.isArray(l.entries)&&Array.isArray(l.pages)&&Array.isArray(l.keypoints)).map(l=>({...l,entries:l.entries.filter(e=>e&&typeof e.term==='string'&&typeof e.meaning==='string'&&Number.isInteger(e.page)&&e.page>=1&&e.page<=297),pages:l.pages.filter(p=>Number.isInteger(p)&&p>=1&&p<=297),keypoints:l.keypoints.filter(p=>typeof p==='string')}));
 }
 function fallback(bank){
   const by=new Map();for(const q of bank?.questions||[]){if(q.variant!==0)continue;const title=q.question.split(' — ')[0];if(!by.has(title))by.set(title,{id:'F'+q.concept,chapter:q.chapter,title,overview:'가이드북의 용어와 개념을 구분해서 기억하세요.',keypoints:[],memory:'서로 다른 핵심 개념을 구분하여 외우세요.',trap:'현장 적용은 최신 승인 기준을 확인하세요.',entries:[],pages:[]});
    const l=by.get(title),term=q.options[q.answer],meaning=q.question.split('\n').slice(1).join('\n');l.entries.push({term,meaning,page:q.page});l.pages.push(q.page);
   }
   return [...by.values()];
 }
 function empty(){generation++;lessons=[];done=new Set();selected=null;chapter='';query='';$('lessonSearch').value='';$('lessonList').replaceChildren();$('lessonDetail').replaceChildren();$('lessonDetail').hidden=true;$('lessonChapters').replaceChildren();$('lessonEmpty').hidden=false;$('lessonReady').hidden=true;}
 async function save(){const key=api.key();if(!key)return;await api.set('lesson-progress',await api.seal(key,enc.encode(JSON.stringify([...done]))));}
 function renderTabs(){
   const el=$('lessonChapters');el.replaceChildren();for(const [c,name] of [['','전체'],...chapters]){
    const b=mk('button',name+(c?' '+lessons.filter(l=>l.chapter===c).length:''));b.dataset.chapter=c;b.setAttribute('aria-pressed',String(chapter===c));b.onclick=()=>{chapter=c;renderTabs();renderList();};el.append(b);
   }
 }
 function filtered(){const q=query.toLowerCase();return lessons.filter(l=>(!chapter||l.chapter===chapter)&&(!q||[l.title,l.overview,l.memory,...l.keypoints,...l.entries.flatMap(e=>[e.term,e.meaning])].join(' ').toLowerCase().includes(q)));}
 function renderList(){const el=$('lessonList');el.replaceChildren();$('lessonCount').textContent='핵심 단원 '+lessons.length+'개 · 학습 완료 '+done.size+'개';const a=filtered();
   if(!a.length){el.append(mk('p','조건에 맞는 단원이 없습니다.'));return;}
   for(const l of a){const b=mk('button',undefined,'lesson-unit');b.dataset.chapter=l.chapter;b.append(mk('span',l.chapter,'lesson-chip'),mk('span',l.title,'lesson-name'),mk('small',(done.has(l.id)?'✅ 완료':'학습 시작')+' · '+l.entries.length+'개 개념'));b.onclick=()=>select(l);el.append(b);}
 }
 function jump(n){api.jump(n);}
 function select(l,scroll=true){
   selected=l;const el=$('lessonDetail');el.replaceChildren();el.hidden=false;
   el.append(mk('div',l.chapter+' · '+(chapters.find(x=>x[0]===l.chapter)?.[1]||''),'lesson-kicker'),mk('h2',l.title),mk('p',l.overview,'lesson-overview'));
   if(l.keypoints.length){const core=mk('section',undefined,'lesson-core');core.append(mk('h3','한눈에 핵심'));for(const p of l.keypoints)core.append(mk('div',p,'lesson-key'));el.append(core);}
   if(l.memory){const mem=mk('section',undefined,'lesson-memory');mem.append(mk('small','암기 공식'),mk('p',l.memory));el.append(mem);}
   if(l.trap){const trap=mk('section',undefined,'lesson-trap');trap.append(mk('h3','시험에서 헷갈리는 부분'),mk('p',l.trap));el.append(trap);}
   const h=mk('h3','용어·비교 정리');el.append(h);const grid=mk('div',undefined,'lesson-entry-grid');for(const e of l.entries){const card=mk('article',undefined,'lesson-entry');card.append(mk('strong',e.term),mk('p',e.meaning));const b=mk('button','디지털교재 · 인쇄 '+(e.page-1)+'쪽 ›');b.onclick=()=>jump(e.page);card.append(b);grid.append(card);}el.append(grid);
   const row=mk('div',undefined,'row');if(/철탑|애자|금구|기초|장치/.test(l.title)){const model=mk('button','철탑 학습 모형 보기');model.onclick=api.model;row.append(model);}
   const b=mk('button',done.has(l.id)?'✅ 학습 완료 취소':'✅ 이 단원 학습 완료','primary');b.onclick=async()=>{if(done.has(l.id))done.delete(l.id);else done.add(l.id);try{await save();renderList();select(l,false);}catch(e){if(done.has(l.id))done.delete(l.id);else done.add(l.id);alert('학습 기록 저장에 실패했습니다.');}};row.append(b);el.append(row);
   if(scroll)el.scrollIntoView({block:'start',behavior:'smooth'});
 }
 async function setBank(bank){empty();if(!bank)return;const stamp=generation,provided=safe(bank.lessons);lessons=provided.length?provided:fallback(bank);try{const p=await api.get('lesson-progress');if(p&&api.key())done=new Set(JSON.parse(dec.decode(await api.unseal(api.key(),p))));}catch{}if(stamp!==generation||!api.key())return;$('lessonEmpty').hidden=!!lessons.length;$('lessonReady').hidden=!lessons.length;$('lessonType').textContent=provided.length?'원문을 재구성한 핵심 교재 · 2023년 학습용':'기존 문제은행에서 정리한 개념 요약 · 교재 증보판을 등록하면 해설이 추가됩니다.';renderTabs();renderList();if(lessons.length)select(lessons[0],false);}
 $('lessonSearch').oninput=()=>{query=$('lessonSearch').value.trim();renderList();};$('lessonGoQuiz').onclick=api.quiz;return{setBank,clear:empty};
 }};
})(window);
