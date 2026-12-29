(function(root){'use strict';
 root.TowerDigitalBook={mount(api){
  const $=id=>document.getElementById(id), mk=(tag,text,cl)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cl)e.className=cl;return e;};
  const names={'Ⅰ':'운영업무 기준','Ⅱ':'설계기준','Ⅲ':'시공품질','Ⅳ':'안전관리','Ⅴ':'정비 참고자료'};
  let pack=null,book=null,page=5,zoom=1,activeTopic=null,shownThrough=0,done=new Set(),gen=0,focus=false;
  const enc=new TextEncoder(),dec=new TextDecoder();let saveTail=Promise.resolve(), pageCache=new Map(), cacheTopic=null, searchIndex=null;
  const el=$('bookBody'), result=$('bookResults'), index=$('bookChapter');
  const chapterOf=n=>n<24?'Ⅰ':n<49?'Ⅱ':n<60?'Ⅲ':n<115?'Ⅳ':'Ⅴ';
  function clear(){pageCache.clear();cacheTopic=null;searchIndex=null;gen++;done=new Set();focus=false;$('book').classList.toggle('book-focus',false);$('bookFocus').textContent='집중 읽기';$('bookFocus').setAttribute('aria-pressed','false');pack=null;book=null;activeTopic=null;shownThrough=0;el.replaceChildren();result.replaceChildren();$('bookTopics').replaceChildren();$('bookState').textContent='';$('bookSearch').value='';}
  function valid(raw){return raw&&raw.version===1&&Array.isArray(raw.pages)&&raw.pages.length===pack?.totalPages&&raw.pages.every((p,i)=>p.page===i+1&&Array.isArray(p.blocks));}
  function setPack(p){pageCache.clear();cacheTopic=null;searchIndex=null;pack=p;book=null;done=new Set();page=Math.min(5,p.totalPages);activeTopic=topics(p.chapters[0]?.id)[0]||null;shownThrough=activeTopic?Math.min(activeTopic.end,activeTopic.start+4):page;render();restore();}
  async function restore(){const epoch=++gen,k=api.key?.();if(!k)return;try{const r=await api.get('book-study-progress');if(!r||epoch!==gen)return;const d=JSON.parse(dec.decode(await api.unseal(k,r)));if(epoch!==gen||!pack)return;done=new Set((d.done||[]).filter(Number.isInteger));if(Number.isInteger(d.last)){const ch=chapterOf(d.last),topic=topics(ch).find(t=>t.start===d.last);if(topic){activeTopic=topic;page=topic.start;shownThrough=Math.min(topic.end,Math.max(topic.start,Number(d.through)||topic.start+4));}}render();}catch{}}
  function saveProgress(){const k=api.key?.();if(!k)return Promise.resolve();const bytes=enc.encode(JSON.stringify({done:[...done],last:activeTopic?.start??null,through:shownThrough}));const next=saveTail.catch(()=>{}).then(async()=>api.set('book-study-progress',await api.seal(k,bytes)));saveTail=next;return next;}
  function persist(){saveProgress().catch(()=>{});}

  function setBank(b){const next=valid(b?.digitalBook)?b.digitalBook:null;if(book===next)return;book=next;pageCache.clear();cacheTopic=null;searchIndex=null;refresh();}
  function renderTable(block){
   if(!Array.isArray(block.cells)||!Number.isInteger(block.rows)||block.rows<1||block.rows>250||!Number.isInteger(block.cols)||block.cols<1||block.cols>40)return mk('p','표 구조를 확인할 수 없습니다. 원문을 확인하세요.','book-warning');
   const wrap=mk('div',undefined,'book-table-scroll');const table=mk('table',undefined,'book-table');
   for(let i=0;i<block.rows;i++){
    const tr=mk('tr');for(const c of block.cells.filter(c=>c.row===i).sort((a,b)=>a.col-b.col)){
     const td=mk(i===0?'th':'td',String(c.text||''));
     if(Number.isInteger(c.rowspan)&&c.rowspan>1&&c.rowspan<=block.rows-i)td.setAttribute('rowspan',c.rowspan);
     if(Number.isInteger(c.colspan)&&c.colspan>1&&c.colspan<=block.cols-c.col)td.setAttribute('colspan',c.colspan);
     tr.append(td);
    }table.append(tr);
   }wrap.append(table);return wrap;
  }
  // Draw from validated line/label geometry rather than injecting markup or source bitmap.
  function schematic(d){
   const fallback=()=>mk('p',String(d.title||'원문 기반 새 도식')+' · '+String(d.caption||''));
   if(!d||!Array.isArray(d.shapes)||typeof document.createElementNS!=='function')return fallback();
   const w=Number(d.width),h=Number(d.height);if(!Number.isFinite(w)||!Number.isFinite(h)||w<100||h<100||w>6500||h>6500)return fallback();
   const ns='http://www.w3.org/2000/svg',elem=(tag,attrs)=>{const x=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,String(v));return x;};
   const colors={ink:'#24453e',accent:'#377b61',amber:'#a86a2c',red:'#aa3e39',muted:'#829990',paper:'#ffffff',light:'#e6f1e9',blue:'#416e9b',yellow:'#d2b345',none:'none'};
   const color=(n,def)=>colors[n]||def;
   const num=v=>typeof v==='number'&&Number.isFinite(v)&&v>=-50&&v<=2050;
   const svg=elem('svg',{viewBox:'0 0 '+w+' '+h,role:'img','aria-label':String(d.title||'학습 도식'),class:'book-diagram book-schematic'});
   for(const q of d.shapes.slice(0,1600)){
    if(!q||typeof q!=='object')continue;
    const style={stroke:color(q.stroke,'#24453e'),fill:color(q.fill,'none'),'stroke-width':num(q.sw)?Math.max(.5,Math.min(8,q.sw)):2,'stroke-linejoin':'round','stroke-linecap':'round'};
    if(q.dash)style['stroke-dasharray']='8 6';
    let x;
    if(q.kind==='line'&&[q.x1,q.y1,q.x2,q.y2].every(num))x=elem('line',{...style,x1:q.x1,y1:q.y1,x2:q.x2,y2:q.y2});
    else if(q.kind==='rect'&&[q.x,q.y,q.w,q.h].every(num)&&q.w>0&&q.h>0)x=elem('rect',{...style,x:q.x,y:q.y,width:q.w,height:q.h,rx:num(q.rx)?q.rx:0});
    else if(q.kind==='circle'&&[q.x,q.y,q.r].every(num)&&q.r>0)x=elem('circle',{...style,cx:q.x,cy:q.y,r:q.r});
    else if((q.kind==='polyline'||q.kind==='polygon')&&Array.isArray(q.points)&&q.points.length>1&&q.points.length<=100&&q.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(num)))x=elem(q.kind,{...style,points:q.points.map(p=>p.join(',')).join(' ')});
    else if(q.kind==='path'&&typeof q.d==='string'&&q.d.length<=1500000&&/^[MLZ0-9 ,.\-]+$/.test(q.d))x=elem('path',{d:q.d,fill:color(q.fill,'none'),stroke:color(q.stroke,'none'),'stroke-width':num(q.sw)?Math.max(.08,Math.min(8,q.sw)):1,'fill-rule':q.nonzero?'nonzero':'evenodd','stroke-linecap':'round','stroke-linejoin':'round'});
    else if(q.kind==='text'&&num(q.x)&&num(q.y)&&typeof q.text==='string'){
     x=elem('text',{x:q.x,y:q.y,fill:color(q.fill,'#24453e'),'font-size':num(q.size)?Math.max(10,Math.min(42,q.size)):18,'font-weight':q.bold?750:500,'text-anchor':['start','middle','end'].includes(q.anchor)?q.anchor:'start','dominant-baseline':'middle'});
     const lines=q.text.split('\n').slice(0,8);for(let i=0;i<lines.length;i++){const t=elem('tspan',{x:q.x,dy:i?(num(q.size)?q.size:18)*1.25:0});t.textContent=lines[i];x.append(t);}
    }
    if(x)svg.append(x);
   }
   const f=mk('figure',undefined,'book-figure');f.append(mk('h3',String(d.title||'새 학습 도식')),svg,mk('figcaption',String(d.caption||'2023년 원문에 근거해 다시 그린 학습 개념도. 실제 설계 치수 및 현행 업무 기준을 뜻하지 않습니다.')));
   if(Array.isArray(d.legend)&&d.legend.length){const labels=mk('div',undefined,'book-terms');for(const t of d.legend)if(typeof t==='string')labels.append(mk('span',t));f.append(labels);}
   return f;
  }
  function diagram(d){
   if(Array.isArray(d?.shapes))return schematic(d);
   if(!d||!Array.isArray(d.lines)||!Array.isArray(d.labels)||typeof document.createElementNS!=='function')return mk('p','새 개념도: '+String(d?.title||''));
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
   svg.setAttribute('viewBox','0 0 900 1100');svg.setAttribute('role','img');svg.setAttribute('aria-label',String(d.title));svg.setAttribute('class','book-diagram');
   const shape=(tag,attr)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attr))e.setAttribute(k,String(v));return e;};
   const line=(x1,y1,x2,y2,stroke,width)=>shape('line',{x1,y1,x2,y2,stroke,'stroke-width':width,'stroke-linecap':'round'});
   for(const a of d.lines.slice(0,600)){if(!Array.isArray(a)||a.length<4||!a.slice(0,4).every(v=>Number.isFinite(v)&&v>=-50&&v<=1200))continue;svg.append(line(...a.slice(0,4),a[4]==='foundation'?'#957147':'#254e58',a[4]==='heavy'?4:2.3));}
   for(const l of d.labels.slice(0,100)){if(!l||typeof l.text!=='string'||![l.x,l.y,l.tx,l.ty].every(v=>Number.isFinite(v)&&v>=0&&v<=1200))continue;svg.append(line(l.x,l.y,l.tx,l.ty,'#b77936',1.5));svg.append(shape('circle',{cx:l.x,cy:l.y,r:4,fill:'#b77936'}));const t=shape('text',{x:l.tx+(l.anchor==='end'?-7:7),y:l.ty+5,'text-anchor':l.anchor==='end'?'end':'start','font-size':14,fill:'#17483a','font-weight':650});t.textContent=l.text;svg.append(t);}
   const wrap=mk('figure',undefined,'book-figure');wrap.append(mk('h3',d.title),svg,mk('figcaption','직접 다시 그린 학습 개념도 · 실제 설계 치수와 비율을 나타내지 않습니다.'));
   if(Array.isArray(d.terms)){const list=mk('div',undefined,'book-terms');for(const t of d.terms)list.append(mk('span',String(t)));wrap.append(list);}
   return wrap;
  }
  function flow(d){
   if(typeof document.createElementNS!=='function'||!Array.isArray(d.nodes)||!Array.isArray(d.edges))return mk('p',String(d.title||'절차도'));
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
   svg.setAttribute('viewBox','0 0 930 920');svg.setAttribute('role','img');svg.setAttribute('aria-label',String(d.title));svg.setAttribute('class','book-diagram');
   const shape=(tag,a)=>{let n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(a))n.setAttribute(k,String(v));return n;};
   const nodes=d.nodes.filter(n=>typeof n.id==='string'&&typeof n.text==='string'&&Number.isFinite(n.x)&&Number.isFinite(n.y));const by=new Map(nodes.map(n=>[n.id,n]));const w=185,h=70;
   // Draw the arrow connectors underneath the nodes, using right-angle paths.
   const defs=shape('defs',{}),m=shape('marker',{id:'bookArrow',viewBox:'0 0 10 10',refX:8,refY:5,markerWidth:6,markerHeight:6,orient:'auto-start-reverse'});m.append(shape('path',{d:'M0 0L10 5L0 10Z',fill:'#577b6d'}));defs.append(m);svg.append(defs);
   for(const [from,to,label,style] of d.edges){let a=by.get(from),b=by.get(to);if(!a||!b)continue;let x1=a.x,y1=a.y+h,x2=b.x,y2=b.y;const near=Math.abs(a.x-b.x)<10;
    let path;if(near&&b.y>a.y){path='M'+x1+' '+y1+' V'+y2;}
    else if(near){x1=a.x+w/3;x2=b.x+w/3;path='M'+x1+' '+a.y+' V'+(b.y+h);}
    else if(Math.abs(a.y-b.y)<100){x1=a.x+(a.x<b.x?w/2:-w/2);x2=b.x+(a.x<b.x?-w/2:w/2);y1=a.y+h/2;y2=b.y+h/2;path='M'+x1+' '+y1+' H'+((x1+x2)/2)+' V'+y2+' H'+x2;}
    else{let mid=(y1+y2)/2;path='M'+x1+' '+y1+' V'+mid+' H'+x2+' V'+y2;}
    let q=shape('path',{d:path,stroke:'#577b6d','stroke-width':2.4,fill:'none','marker-end':'url(#bookArrow)'});if(style==='dash')q.setAttribute('stroke-dasharray','6 4');svg.append(q);
    if(label){const t=shape('text',{x:(x1+x2)/2+5,y:(y1+y2)/2-8,'font-size':13,'text-anchor':'middle',fill:'#8a5a24',stroke:'#f9fcfa','stroke-width':4,'paint-order':'stroke'});t.textContent=String(label);svg.append(t);}
   }
   for(const n of nodes){const fill=n.tone==='warning'?'#fff0de':n.tone==='gray'?'#e4e9e7':'#e0f0e8';svg.append(shape('rect',{x:n.x-w/2,y:n.y,width:w,height:h,rx:12,fill,stroke:'#477865','stroke-width':2}));const t=shape('text',{x:n.x,y:n.y+h/2-(n.text.includes('\n')?7:0),'text-anchor':'middle','font-size':15,'dominant-baseline':'middle','font-weight':750,fill:'#244e3f'});n.text.split('\n').forEach((line,i)=>{let x=shape('tspan',{x:n.x,dy:i?20:0});x.textContent=line;t.append(x);});svg.append(t);}
   const f=mk('figure',undefined,'book-figure');f.append(mk('h3',d.title),svg,mk('figcaption','2023년판 원문 연결관계 재편집 · 현장 적용은 승인된 최신 기준 참고'));return f;
  }
  function getText(n){return pack?.pages[n-1]?.text||'';}
  function topics(ch){
   const c=pack?.chapters.find(c=>c.id===ch);if(!c)return[];
   return c.sections.filter(t=>Number.isInteger(t.page)&&t.page>=1&&t.page<=pack.totalPages).map((t,i,a)=>({title:t.title,start:t.page,end:Math.min(pack.totalPages,a[i+1]?.page||c.end),chapter:ch}));
  }
  function showTopics(ch){
   const t=$('bookTopics'),sel=$('bookTopicSelect');t.replaceChildren();sel.replaceChildren();const list=topics(ch);
   if(!list.length){const op=mk('option','대분류 선택');op.value='';sel.append(op);t.append(mk('p','대분류를 선택하면 세부 단원이 나타납니다.'));return;}
   list.forEach((topic,i)=>{
    const op=mk('option',(done.has(topic.start)?'✓ ':'')+String(i+1)+'. '+topic.title);op.value=String(topic.start);sel.append(op);const b=mk('button',undefined,'book-topic');b.dataset.start=String(topic.start);b.setAttribute('aria-pressed',String(activeTopic?.start===topic.start));
    b.append(mk('span',String(i+1).padStart(2,'0'),'book-topic-number'),mk('strong',topic.title),mk('small',(done.has(topic.start)?'정독 완료 · ':'')+'인쇄 '+(topic.start-1)+'~'+(topic.end-1)+'쪽'));
    b.onclick=()=>{selectTopic(topic);el.scrollIntoView({block:'start',behavior:'smooth'});};t.append(b);
   });sel.value=String(activeTopic?.start||list.find(t=>page>=t.start&&page<=t.end)?.start||list[0].start);
  }
  function selectChapter(ch){
   if(!pack)return;const list=topics(ch);if(list.length)selectTopic(list[0]);else show(1);
  }
  function selectTopic(topic){activeTopic=topic;page=topic.start;shownThrough=Math.min(topic.end,topic.start+4);render();persist();}
  function show(n=page){
   if(!pack)return;activeTopic=null;page=Math.max(1,Math.min(pack.totalPages,Math.round(Number(n)||5)));
   // A chapter opening is a table of contents, not a lesson. Open that chapter's first subsection.
   const c=pack.chapters.find(c=>c.start===page);if(c&&topics(c.id).length){selectChapter(c.id);return;}
   render();
  }
  function refresh(){if(pack)render();}
  function renderPage(n,target){
   const p=book?.pages[n-1],ch=p?.chapter||chapterOf(n);
   const meta=mk('div',undefined,'book-page-meta');
   meta.append(mk('span','PDF '+n+'쪽'+(n>1?' · 인쇄 '+(n-1)+'쪽':''),'book-kicker'),mk('span',p?.checked?'원문 대조 완료':'원문 대조 진행 중',p?.checked?'book-verified':'book-review'));target.append(meta);
   if(p){
    for(const b of p.blocks.slice(0,1200)){
     if(!b||typeof b.kind!=='string')continue;
     if(b.kind==='table')target.append(renderTable(b));
     else if(b.kind==='diagram')target.append(diagram(b));
     else if(b.kind==='flow')target.append(flow(b));
     else if(['heading','text','highlight'].includes(b.kind)&&typeof b.text==='string')target.append(mk(b.kind==='heading'?'h3':'p',b.text,b.kind==='highlight'?'book-highlight':'book-'+b.kind));
    }
    if(p.visualReview||p.tableReview||!p.blocks.length||p.textChars<25)target.append(mk('aside','일부 원문 도면·사진 또는 표는 재제작/대조가 아직 필요합니다. 아래 원문에서 누락된 그림·수치·연결 관계를 확인하세요.','book-warning'));
   }else for(const text of getText(n).split('\n').map(x=>x.replace(/[\ue000-\uf8ff]/g,'').trim()).filter(Boolean))target.append(mk('p',text,'book-text'));
   const evidence=mk('details',undefined,'book-evidence');evidence.append(mk('summary','대조용 원문 추출 글자 보기'));evidence.ontoggle=()=>{if(evidence.open&&evidence.children.length===1)evidence.append(mk('pre',getText(n)));};target.append(evidence);
   const source=mk('button','원문 근거 열기 · 인쇄 '+(n-1)+'쪽','book-source');source.onclick=()=>api.jump(n);target.append(source);
  }
  function render(){
   if(!pack)return;const ch=activeTopic?.chapter||chapterOf(page);
   index.value=page<4?'':ch;showTopics(page<4?'':ch);const total=pack.chapters.reduce((n,c)=>n+c.sections.length,0),reviewed=book?.pages.filter(p=>p.checked).length||0;$('bookLearned').textContent=done.size+' / '+total;$('bookLearnedBar').max=total;$('bookLearnedBar').value=done.size;$('bookReviewed').textContent=reviewed+' / '+pack.totalPages;$('bookReviewedBar').max=pack.totalPages;$('bookReviewedBar').value=reviewed;
   $('bookPage').value=page;$('bookPage').max=pack.totalPages;$('bookPrev').disabled=page===1;$('bookNext').disabled=page===pack.totalPages;
   $('bookPageLabel').textContent=activeTopic?'단원 본문 · 인쇄 '+(activeTopic.start-1)+'~'+(shownThrough-1)+'쪽 표시 (전체 '+(activeTopic.end-activeTopic.start+1)+'쪽)':'PDF '+page+' / '+pack.totalPages+'쪽'+(page>1?' · 인쇄 '+(page-1)+'쪽':'');
   $('bookState').textContent=book?'전체 '+book.pages.length+'쪽 본문 재편집 · 표 자동 검증 및 도면 순차 재제작':'기존 자료의 텍스트 읽기 모드 · 교재 업데이트에서 최신 디지털교재 JSON 등록';
   const cacheKey=activeTopic?.start??'single:'+page;
   if(cacheTopic!==cacheKey){pageCache.clear();cacheTopic=cacheKey;}
   el.className='card book-body book-font-'+zoom;el.replaceChildren();el.append(mk('div',ch+' · '+(names[ch]||''),'book-kicker'));
   if(activeTopic){
     el.append(mk('h2',activeTopic.title,'book-topic-title'),mk('p','이 단원의 실제 본문과 표입니다. 원문 페이지가 나뉘는 곳은 누락 방지를 위해 경계 쪽도 포함합니다.','book-note'));
     for(let n=activeTopic.start;n<=shownThrough;n++){let card=pageCache.get(n);if(!card){card=mk('section',undefined,'book-page-section');renderPage(n,card);pageCache.set(n,card);}el.append(card);}
     if(shownThrough<activeTopic.end){
       const more=mk('button','이 단원 이어 읽기 · 다음 '+Math.min(5,activeTopic.end-shownThrough)+'쪽 ↓','book-more');
       more.onclick=()=>{shownThrough=Math.min(activeTopic.end,shownThrough+5);render();persist();};el.append(more);
     }
     if(shownThrough>=activeTopic.end){const studied=mk('button',done.has(activeTopic.start)?'✓ 정독 완료 · 표시 취소':'이 단원 정독 완료','book-done');studied.onclick=async()=>{const id=activeTopic.start,was=done.has(id);if(was)done.delete(id);else done.add(id);try{await saveProgress();render();}catch(e){if(was)done.add(id);else done.delete(id);alert('정독 기록을 저장하지 못했습니다.');}};el.append(studied);}
     const next=topics(ch).find(t=>t.start>activeTopic.start);
     if(next){const b=mk('button','다음 단원: '+next.title+' ›','book-more');b.onclick=()=>{selectTopic(next);el.scrollIntoView({block:'start'});};el.append(b);}
   }else{
    renderPage(page,el);
    if(page<4){for(const c of pack.chapters){const b=mk('button',c.id+' '+c.title+' · 본문 열기','book-more');b.onclick=()=>selectChapter(c.id);el.append(b);}}
   }
   el.append(mk('p','2023년판 학습용입니다. 실제 현장 작업 시 최신 승인 기준과 절차를 확인하세요.','book-note'));
  }
  function search(){const q=$('bookSearch').value.trim().toLowerCase();result.replaceChildren();if(!q||!pack)return;let hits=0;
   if(!searchIndex)searchIndex=pack.pages.map((p,i)=>{
     const digital=(book?.pages[i]?.blocks||[]).flatMap(b=>[b.text,b.caption,b.title,...(Array.isArray(b.cells)?b.cells.map(c=>c.text):[])]).filter(t=>typeof t==='string').join(' ');
     const txt=[digital,p.text||''].filter(Boolean).join(' ');return {txt,lower:txt.toLowerCase()};
   });
   for(let i=1;i<=pack.totalPages;i++){const {txt,lower}=searchIndex[i-1];const at=lower.indexOf(q);if(at>=0){hits++;if(hits<=100){const b=mk('button','PDF '+i+'쪽 · '+txt.slice(Math.max(0,at-22),at+q.length+44).replace(/\s+/g,' '),'result');b.onclick=()=>{show(i);el.scrollIntoView({block:'start'});};result.append(b);}}}
   if(!hits)result.append(mk('p','검색 결과가 없습니다.'));else result.append(mk('p',hits+'쪽에서 검색됨'));
  }
  $('bookPrev').onclick=()=>show(page-1);$('bookNext').onclick=()=>show(page+1);$('bookGo').onclick=()=>show($('bookPage').value);
  index.onchange=()=>selectChapter(index.value);$('bookTopicSelect').onchange=()=>{const t=topics(index.value).find(t=>t.start===Number($('bookTopicSelect').value));if(t){selectTopic(t);el.scrollIntoView({block:'start'});}};
  $('bookFocus').onclick=()=>{focus=!focus;$('book').classList.toggle('book-focus',focus);$('bookFocus').setAttribute('aria-pressed',String(focus));$('bookFocus').textContent=focus?'집중 종료':'집중 읽기';};

  $('bookSearch').oninput=search;$('bookSmaller').onclick=()=>{zoom=Math.max(0,zoom-1);el.className='card book-body book-font-'+zoom;};$('bookLarger').onclick=()=>{zoom=Math.min(2,zoom+1);el.className='card book-body book-font-'+zoom;};
  $('bookImport').onclick=api.quiz;
  return{setPack,setBank,clear,show};
 }};
})(window);
