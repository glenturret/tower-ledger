const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const app=fs.readFileSync('dist/app.js','utf8'),html=fs.readFileSync('dist/index.html','utf8'),key='tower-ledger:personal-field-notes:v1';
const saved=new Map(), sample='첫 참고 메모\n둘째 참고 메모';
function open({deny=false,confirm=false}={}){
  const nodes={fieldNotesSave:{disabled:true},fieldNotesInput:{value:''},fieldNotesStatus:{}};
  vm.runInNewContext(app.slice(app.indexOf('const fieldNotesKey'),app.indexOf("$('appVersion').textContent")),{
    $:id=>nodes[id],ask:async()=>confirm,localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>{if(deny)throw Error();saved.set(k,v);}}
  });
  const {fieldNotesInput:input,fieldNotesSave:button,fieldNotesStatus:status}=nodes;
  return {input,button,status,edit(s){input.value=s;input.oninput();}};
}
(async()=>{
  assert.match(html,/현장 참고 메모/);assert.match(html,/개인 메모 · 미검증/);
  assert.match(app,/const busy=.*fieldNotesDirty\(\)/);
  let n=open();assert.equal(n.input.value,'');assert.equal(n.button.disabled,true);
  n.edit(sample);assert.equal(n.button.disabled,false);await n.button.onclick();
  assert.equal(saved.get(key),sample);assert.equal(n.button.disabled,true);
  n=open();assert.equal(n.input.value,sample);n.edit(sample+'\n추가');await n.button.onclick();
  n=open({deny:true}); n.edit('다른 값');await n.button.onclick();assert.match(n.status.textContent,/저장하지 못했습니다/);assert.equal(n.button.disabled,false);
  n=open();n.edit('');await n.button.onclick();assert.equal(saved.get(key),sample+'\n추가');
  n=open({confirm:true});n.edit('');await n.button.onclick();assert.equal(open().input.value,'');
  console.log('field notes: private, multiline append, persistence, denied writes, and deliberate clearing passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
