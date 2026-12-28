(function(root){'use strict';
 root.TowerDigitalBook={mount(api){
  const $=id=>document.getElementById(id), mk=(tag,text,cl)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cl)e.className=cl;return e;};
  const names={'Ⅰ':'운영업무 기준','Ⅱ':'설계기준','Ⅲ':'시공품질','Ⅳ':'안전관리','Ⅴ':'정비 참고자료'};
  let pack=null,book=null,page=5,zoom=1;
  const el=$('bookBody'), result=$('bookResults'), index=$('bookChapter');
  const chapterOf=n=>n<24?'Ⅰ':n<49?'Ⅱ':n<60?'Ⅲ':n<115?'Ⅳ':'Ⅴ';
  function clear(){pack=null;book=null;el.replaceChildren();result.replaceChildren();$('bookState').textContent='';$('bookSearch').value='';}
  function valid(raw){return raw&&raw.version===1&&Array.isArray(raw.pages)&&raw.pages.length===pack?.totalPages&&raw.pages.every((p,i)=>p.page===i+1&&Array.isArray(p.blocks));}
  function setPack(p){pack=p;book=null;page=Math.min(5,p.totalPages);show();}
  function setBank(b){book=valid(b?.digitalBook)?b.digitalBook:null;show();}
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
  function diagram(d){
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
  function show(n=page){
   if(!pack)return;page=Math.max(1,Math.min(pack.totalPages,Math.round(Number(n)||5)));const p=book?.pages[page-1];const ch=p?.chapter||chapterOf(page);
   $('bookPage').value=page;$('bookPage').max=pack.totalPages;$('bookPrev').disabled=page===1;$('bookNext').disabled=page===pack.totalPages;
   index.value=page<4?'':ch;$('bookPageLabel').textContent='PDF '+page+' / '+pack.totalPages+'쪽'+(page>1?' · 인쇄 '+(page-1)+'쪽':'');
   $('bookState').textContent=book?'전체 '+book.pages.length+'쪽 본문 재편집 · 표 자동 검증 및 도면 순차 재제작':'기존 자료의 텍스트 읽기 모드 · 새 디지털교재 JSON을 등록하면 표와 새 도면이 나타납니다.';
   el.className='card book-body book-font-'+zoom;el.replaceChildren();
   el.append(mk('div',ch+' · '+(names[ch]||''),'book-kicker'),mk('div',p?.checked?'원문 대조 완료':'자동 재편집 · 원문 대조 진행 중',p?.checked?'book-verified':'book-review'));
   if(p){
    let count=0;for(const b of p.blocks.slice(0,1200)){
     if(!b||typeof b.kind!=='string')continue;
     if(b.kind==='table'){el.append(renderTable(b));count++;}
     else if(b.kind==='diagram')el.append(diagram(b));
     else if(b.kind==='flow')el.append(flow(b));
     else if(['heading','text','highlight'].includes(b.kind)&&typeof b.text==='string')el.append(mk(b.kind==='heading'?'h3':'p',b.text,b.kind==='highlight'?'book-highlight':'book-'+b.kind));
    }
    if(p.visualReview||p.tableReview||!p.blocks.length||p.textChars<25)el.append(mk('aside','일부 원문 도면·사진 또는 표는 재제작/대조가 아직 필요합니다. 아래 원문에서 누락된 그림·수치·연결 관계를 확인하세요.','book-warning'));
   }else for(const text of getText(page).split('\n').map(x=>x.replace(/[\ue000-\uf8ff]/g,'').trim()).filter(Boolean))el.append(mk('p',text,'book-text'));
   const evidence=mk('details',undefined,'book-evidence');evidence.append(mk('summary','대조용 원문 추출 글자 보기'),mk('pre',getText(page)));el.append(evidence);
   const source=mk('button','원문 근거 열기 · '+page+'쪽','book-source');source.onclick=()=>api.jump(page);el.append(source);
   const note=mk('p','2023년판 학습용입니다. 실제 현장 작업 시 최신 승인 기준과 절차를 확인하세요.','book-note');el.append(note);
  }
  function search(){const q=$('bookSearch').value.trim().toLowerCase();result.replaceChildren();if(!q||!pack)return;let hits=0;
   for(let i=1;i<=pack.totalPages;i++){const txt=getText(i);if((txt||'').toLowerCase().includes(q)){hits++;if(hits<=100){const at=txt.toLowerCase().indexOf(q),b=mk('button','PDF '+i+'쪽 · '+txt.slice(Math.max(0,at-22),at+q.length+44).replace(/\s+/g,' '),'result');b.onclick=()=>{show(i);el.scrollIntoView({block:'start'});};result.append(b);}}}
   if(!hits)result.append(mk('p','검색 결과가 없습니다.'));else result.append(mk('p',hits+'쪽에서 검색됨'));
  }
  $('bookPrev').onclick=()=>show(page-1);$('bookNext').onclick=()=>show(page+1);$('bookGo').onclick=()=>show($('bookPage').value);
  index.onchange=()=>show(({'Ⅰ':4,'Ⅱ':24,'Ⅲ':49,'Ⅳ':60,'Ⅴ':115})[index.value]||1);
  $('bookSearch').oninput=search;$('bookSmaller').onclick=()=>{zoom=Math.max(0,zoom-1);show();};$('bookLarger').onclick=()=>{zoom=Math.min(2,zoom+1);show();};
  $('bookImport').onclick=api.quiz;
  return{setPack,setBank,clear,show};
 }};
})(window);
