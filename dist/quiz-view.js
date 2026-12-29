(function(root){'use strict';
 root.TowerQuizView={mount(api){
 const $=id=>document.getElementById(id),C=root.TowerQuizCore,enc=new TextEncoder(),dec=new TextDecoder();
 let bank=null,history={},today=null,questions=[],position=0,busy=false,generation=0;
 const mk=(tag,s,cl)=>{const el=document.createElement(tag);if(s!==undefined)el.textContent=s;if(cl)el.className=cl;return el;};
 function setStatus(s){$('quizStatus').textContent=s;}
 async function bankFileText(f){
   if(typeof f.arrayBuffer!=='function')return f.text();
   const bytes=new Uint8Array(await f.arrayBuffer());
   if(bytes[0]!==31||bytes[1]!==139)return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
   if(typeof root.DecompressionStream!=='function'&&typeof DecompressionStream!=='function')throw Error('압축 교재를 지원하지 않는 브라우저입니다. 최신 Safari/Chrome 또는 일반 JSON 파일을 사용하세요.');
   const Inflate=typeof DecompressionStream==='function'?DecompressionStream:root.DecompressionStream;
   const reader=new Blob([bytes]).stream().pipeThrough(new Inflate('gzip')).getReader();
   const decoder=new TextDecoder('utf-8',{fatal:true});let total=0,result='';
   try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>80_000_000){await reader.cancel();throw Error('압축 해제된 교재 용량이 너무 큽니다.');}result+=decoder.decode(value,{stream:true});}return result+decoder.decode();}
   finally{reader.releaseLock();}
 }

 function empty(){api.onBank?.(null);generation++;bank=null;history={};today=null;questions=[];position=0;busy=false;for(const id of ['quizPrompt','quizAnswers','quizFeedback','quizResults','quizHistory','quizProgress','quizBankMeta'])$(id).replaceChildren();$('quizFile').value='';$('quizExam').hidden=true;$('quizImport').hidden=false;$('quizFeedback').hidden=true;setStatus('');}
 async function secureGet(k){const v=await api.get(k),key=api.key();if(!v||!key)return null;return JSON.parse(dec.decode(await api.unseal(key,v)));}
 async function secureSet(k,v){const key=api.key();if(!key)throw Error('학습관이 잠겼습니다.');await api.set(k,await api.seal(key,enc.encode(JSON.stringify(v))));}
 function count(){return today?Object.keys(today.answers).length:0;}
 function begin(){
   if(!bank)return;
   const d=C.day(),date=C.date(d),existing=history[date];
   if(existing&&Array.isArray(existing.ids)&&existing.ids.length===50){
     const map=new Map(bank.questions.map(q=>[q.id,q]));
     if(existing.ids.every(id=>map.has(id))){
       const premium=C.daily(bank,d);
       const unattempted=Object.keys(existing.answers||{}).length===0;
       const upgraded=unattempted&&premium.every(q=>q.difficulty==='advanced')&&existing.ids.some(id=>map.get(id).difficulty!=='advanced');
       if(!upgraded){questions=existing.ids.map(id=>({...map.get(id),order:C.order(d,id)}));today=existing;}
     }
   }
   if(!today||today.date!==date||questions.length!==50){questions=C.daily(bank,d);today={date,bankTitle:bank.title,ids:questions.map(q=>q.id),answers:{}};history[date]=today;}
   position=questions.findIndex(q=>!(q.id in today.answers));if(position<0)position=49;
 }
 function renderHistory(){
   const el=$('quizHistory');el.replaceChildren();
   for(const [date,result] of Object.entries(history).sort(([a],[b])=>b.localeCompare(a)).slice(0,14)){
    const list=Object.values(result.answers||{}),ok=list.filter(v=>v.correct).length;el.append(mk('li',date+'  ·  '+list.length+'/50 응시  ·  정답 '+ok));
   }
 }
 function render(){
   $('quizImport').hidden=!!bank;$('quizExam').hidden=!bank;
   if(!bank||!today)return;
   $('quizBankMeta').textContent=bank.title+' · '+bank.questions.length+'문제 · 실전형 '+questions.filter(q=>q.difficulty==='advanced').length+'/50 · 오늘 '+today.date+' (한국시간)';
   const answered=count(),correct=Object.values(today.answers).filter(x=>x.correct).length;
   $('quizProgress').textContent='진행 '+answered+'/50 · 정답 '+correct+'개 · '+(correct*2)+'점';
   $('quizBar').value=answered;$('quizBar').max=50;
   $('quizResults').replaceChildren();$('quizAnswers').replaceChildren();$('quizFeedback').replaceChildren();$('quizFeedback').hidden=true;
   if(answered===50){
     $('quizPrompt').textContent='오늘의 시험 완료! '+(correct*2)+'점 / 100점';
     $('quizNext').hidden=true;$('quizBack').hidden=true;
     const wrong=questions.filter(q=>!today.answers[q.id]?.correct);
     $('quizResults').append(mk('h3',wrong.length?'오답 복습 · '+wrong.length+'개':'전 문항 정답!'));
     for(const q of wrong){const d=mk('details',undefined,'wrong');d.append(mk('summary',q.question),mk('p','선택: '+q.options[today.answers[q.id].choice]),mk('p','정답: '+q.options[q.answer]),mk('p',q.explanation));const b=mk('button','디지털교재 '+q.page+'쪽');b.onclick=()=>api.jump(q.page);d.append(b);$('quizResults').append(d);}
     renderHistory();return;
   }
   const q=questions[position];if(!q)return;
   $('quizPrompt').textContent=String(position+1).padStart(2,'0')+'. '+q.question;$('quizBack').hidden=false;$('quizBack').disabled=position===0;$('quizNext').hidden=false;
   const answer=today.answers[q.id];
   q.order.forEach((index,i)=>{const b=mk('button',(i+1)+'. '+q.options[index],'quiz-option');if(answer){b.disabled=true;if(index===q.answer)b.classList.add('correct');if(index===answer.choice&&!answer.correct)b.classList.add('incorrect');}b.onclick=async()=>{if(busy||q.id in today.answers)return;busy=true;const date=today.date;if(C.date()!==date){begin();render();busy=false;return;}today.answers[q.id]={choice:index,correct:index===q.answer};try{await secureSet('quiz-history',history);render();}catch(e){delete today.answers[q.id];setStatus('저장 실패: '+e.message);render();}finally{busy=false;}};$('quizAnswers').append(b);});
   $('quizNext').disabled=!answer;
   if(answer){$('quizFeedback').hidden=false;$('quizFeedback').append(mk('strong',answer.correct?'✅ 정답':'❌ 아쉬워요. 정답: '+q.options[q.answer]),mk('p',q.explanation));const b=mk('button','디지털교재 '+q.page+'쪽 확인');b.onclick=()=>api.jump(q.page);$('quizFeedback').append(b);}
   renderHistory();
 }
 async function open(){empty();const stamp=generation;try{const loaded=await secureGet('quiz-bank');if(stamp!==generation||!api.key())return;if(loaded)bank=C.validate(loaded,api.totalPages());history=await secureGet('quiz-history')||{};if(stamp!==generation||!api.key())return;if(bank){begin();render();api.onBank?.(bank);}else setStatus('문제은행 JSON 파일을 한 번 등록하세요.');}catch(e){if(stamp===generation)setStatus('문제은행 로딩 중 오류: 다시 등록하세요.');}}
 $('quizImportForm').onsubmit=async e=>{e.preventDefault();if(busy||!api.key())return;const f=$('quizFile').files[0];if(!f||f.size>10_000_000){setStatus('교재·문제은행 JSON 또는 JSON.GZ 파일을 선택하세요.');return;}busy=true;try{const x=C.validate(JSON.parse(await bankFileText(f)),api.totalPages());if(bank){const map=new Map(x.questions.map(q=>[q.id,q]));for(const old of bank.questions){const newer=map.get(old.id);if(!newer||JSON.stringify(newer)!==JSON.stringify(old))throw Error('기존 문제와 오답 이력 보존을 위해 이전 문제 전체가 그대로 포함된 증보판을 등록하세요.');}}await secureSet('quiz-bank',x);bank=x;today=null;questions=[];begin();await secureSet('quiz-history',history);$('quizFile').value='';setStatus('문제은행 등록 완료. 오늘 시험, 이전 오답과 암기 기록을 유지합니다. 미응시 상태면 실전형 문제로 교체하며, 이미 응시한 시험은 다음날부터 반영합니다.');render();api.onBank?.(bank);}catch(e){setStatus('등록 실패: '+e.message);}finally{busy=false;}};
 $('quizBack').onclick=()=>{if(position>0){position--;render();}};
 $('quizNext').onclick=()=>{if(!today)return;let n=position+1;while(n<questions.length&&questions[n].id in today.answers)n++;if(n>=questions.length)n=questions.findIndex(q=>!(q.id in today.answers));if(n>=0)position=n;render();};
 $('quizReplace').onclick=()=>{$('quizImport').hidden=!$('quizImport').hidden;};
 function checkDay(){if(bank&&api.key()&&today&&C.date()!==today.date){today=null;questions=[];begin();render();setStatus('한국 시간 자정이 지나 오늘의 새 50문제가 준비됐어요.');}}
 setInterval(checkDay,15000);
 return{open,clear:empty,checkDay};
 }};
})(window);
