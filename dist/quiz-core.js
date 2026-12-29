(function(root){'use strict';
 const QUOTA={'Ⅰ':12,'Ⅱ':8,'Ⅲ':5,'Ⅳ':5,'Ⅴ':20};
 const day=(now=Date.now())=>Math.floor((now+9*3600000)/86400000);
 const date=(d=day())=>new Date(d*86400000).toISOString().slice(0,10);
 function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;}
 function shuffle(a,seed){a=[...a];let s=hash(String(seed));for(let i=a.length-1;i>0;i--){s=(Math.imul(s,1664525)+1013904223)>>>0;const j=s%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
 function validate(bank,maxPage=297){
  if(!bank||bank.format!=='tower-study-quiz-bank'||bank.version!==1||typeof bank.title!=='string'||!Array.isArray(bank.questions)||bank.questions.length<50||bank.questions.length>10000)throw Error('문제은행 파일 형식이 올바르지 않습니다.');
  const ids=new Set();for(const q of bank.questions){if(!q||typeof q.id!=='string'||ids.has(q.id)||typeof q.concept!=='string'||!(q.chapter in QUOTA)||typeof q.question!=='string'||!Array.isArray(q.options)||q.options.length!==5||q.options.some(x=>typeof x!=='string'||!x.trim())||new Set(q.options).size!==5||!Number.isInteger(q.answer)||q.answer<0||q.answer>4||typeof q.explanation!=='string'||!Number.isInteger(q.page)||q.page<1||q.page>maxPage)throw Error('잘못된 문제 또는 중복 문제가 포함되어 있습니다.');ids.add(q.id);}
  for(const [ch,n] of Object.entries(QUOTA)){const count=new Set(bank.questions.filter(q=>q.chapter===ch).map(q=>q.concept)).size;if(count<n)throw Error(ch+' 분류의 문제가 부족합니다.');}
  return bank;
 }
 function daily(bank,d=day()){
  const result=[];
  for(const [ch,n] of Object.entries(QUOTA)){
   const all=bank.questions.filter(q=>q.chapter===ch);
   const hard=all.filter(q=>q.difficulty==='advanced');
   const eligible=new Set(hard.map(q=>q.concept)).size>=n?hard:all;
   const by=new Map();for(const q of eligible){if(!by.has(q.concept))by.set(q.concept,[]);by.get(q.concept).push(q);}
   const list=shuffle([...by.keys()].sort(),'concept-v1-'+ch);
   // Stable cyclic concept order; cycle through variants before revisiting a question.
   const start=d*n;
   for(let i=0;i<n;i++){const at=start+i,concept=list[((at%list.length)+list.length)%list.length],variants=by.get(concept).sort((a,b)=>a.id.localeCompare(b.id));result.push(variants[((Math.floor(at/list.length)%variants.length)+variants.length)%variants.length]);}
  }
  return shuffle(result,'daily-'+d).map(q=>({...q,order:shuffle([0,1,2,3,4],'options-'+d+'-'+q.id)}));
 }
 root.TowerQuizCore={day,date,validate,daily,QUOTA,order:(d,id)=>shuffle([0,1,2,3,4],'options-'+d+'-'+id)};
 if(typeof module!=='undefined')module.exports=root.TowerQuizCore;
})(typeof window!=='undefined'?window:globalThis);
