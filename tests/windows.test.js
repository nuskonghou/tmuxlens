'use strict';

// Several windows of one app: request ids, moving tabs, dragging and closing, with the shipping code.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = name => readFileSync(join(__dirname, '..', 'src', 'ui', name), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));

test('every request id names its window, and an answer from another server is ignored', async () => {
  const js = read('app.js'), sent = [];
  let receive;
  const scope = {window:{deskWindow:{slot:5}}, tr:z=>z, $:()=>({}), setTimeout, clearTimeout,
    web:{postMessage:m=>sent.push(m), addEventListener:(type,f)=>receive=f}, Tasks:{}, ConsolePane:{}};
  const part = (from,to) => js.slice(js.indexOf(from),js.indexOf(to));
  const {newServer,servers,rpc} = runInNewContext(part('const windowSlot=','function short(')+
    part("web.addEventListener('message'",'function showServer(')+'\n({newServer,servers,rpc})',scope);
  const one = servers.one = newServer('one',''), two = servers.two = newServer('two','');
  await assert.rejects(rpc(one,'list'));
  one.online = two.online = true;
  const answer = rpc(one,'list');
  const other = rpc(two,'list');
  assert.deepEqual(sent.map(m=>m.id%64),[5,5]);
  assert.notEqual(sent[0].id,sent[1].id);
  receive({data:{source:'two',response:{id:sent[0].id,ok:true,value:'wrong'}}});
  receive({data:{source:'one',response:{id:sent[0].id,ok:true,value:'right'}}});
  assert.equal(await answer,'right');
  receive({data:{source:'two',response:{id:sent[1].id,ok:true,value:'theirs'}}});
  assert.equal(await other,'theirs');
});

function harness(answer=true) {
  const listeners = {}, nodes = {}, sent = [], calls = [], notes = [], asked = [];
  const listen = (type,f) => (listeners[type] ??= []).push(f);
  const node = () => ({hidden:false,value:'',style:{},classList:{toggle(){}},querySelectorAll:()=>[],contains:()=>false,
    addEventListener:()=>{},append(...c){this.children=[...this.children||[],...c]},setAttribute(){},remove(){},setPointerCapture(){},
    getBoundingClientRect:()=>({top:0,bottom:40,left:0,right:900})});
  const $ = id => nodes[id] ??= node();
  const a = {name:'A',command:'ssh a',tabsFolded:true}, b = {name:'B',command:'ssh b',tabsFolded:true}, servers = {A:a,B:b};
  const tab = (server,n) => ({server,pane:{token:n,session:n},label:'',draft:'',uploaded:[],files:false,dir:'',follow:true});
  const tabs = [tab(a,'a1'),tab(a,'a2'),tab(b,'b1')];
  const scope = {$, tabs, servers, transfer:null, active:tabs[0], current:a, lastClick:null, mac:false, innerWidth:900, innerHeight:600,
    window:{addEventListener:listen}, Math, setTimeout, tr:z=>z, el:node, textButton:(label,run)=>({label,run,setAttribute(){}}),
    document:{addEventListener:listen,body:node(),elementFromPoint:()=>scope.under},
    web:{postMessage:m=>sent.push(m), addEventListener:(type,f)=>listen('packet',f)},
    local:async(type,data)=>{calls.push([type,plain(data)]);return answer}, notify:m=>notes.push(m), errorMessage:String,
    confirm:text=>{asked.push(text);return scope.agree}, mod:e=>e.ctrlKey, modalOpen:()=>false,
    newServer:(name,command)=>({name,command}), PageZoom:{sync(){}}, Handoff:{pending:t=>!!t.handoff}, ConsolePane:{focus(){}}, drawTabs(){}, revealTab(){},
    moveGroup(list,server,over){calls.push(['group',server.name,over.name])},
    openTab(server,pane){let t=tabs.find(t=>t.pane.token===pane.token);if(!t)tabs.push(t=tab(server,pane.token));return t},
    selectTab(t){scope.active=t}, showServer(s){calls.push(['server',s.name])},
    dropTabs(gone){for(const t of gone)tabs.splice(tabs.indexOf(t),1)}};
  scope.AppWindow = runInNewContext(read('windows.js')+'\nAppWindow',scope);
  const fire = (type,event={}) => {for(const f of listeners[type]||[])f({preventDefault(){},stopPropagation(){},...event})};
  const pointer = (type,x,y) => fire(type,{type,pointerId:1,clientX:x,clientY:y,buttons:type==='pointerup'?0:1});
  const pick = (open,label) => {open();const item=scope.document.body.children.at(-1).children.find(i=>i.label===label);assert.ok(!item.disabled);item.run()};
  return {scope,tabs,a,b,$,sent,calls,notes,asked,fire,pointer,pick,names:()=>tabs.map(t=>t.pane.token).join()};
}
const click = {preventDefault(){},clientX:5,clientY:5};

test('a tab moves with its draft only after the other window has it', async () => {
  const h = harness();
  h.$('draft').value = '半句话';
  h.pick(()=>h.scope.AppWindow.tabMenu(click,h.tabs[0]),'移到新窗口');
  assert.equal(h.names(),'a1,a2,b1');
  await tick();
  const [[type,{open,all}]] = h.calls;
  assert.equal(type,'newWindow');
  assert.equal(all,false);
  assert.deepEqual(open.tabs.map(t=>[t.server,t.command,t.pane.token,t.state.draft,t.front]),[['A','ssh a','a1','半句话',true]]);
  assert.equal(h.names(),'a2,b1');

  const other = harness();
  other.$('draft').value = '已有';
  other.fire('packet',{data:{adopt:open}});
  assert.equal(other.names(),'a1,a2,b1');
  assert.equal(other.$('draft').value,'已有\n半句话');
});
test('a tab with a running transfer or a half-typed command stays', async () => {
  const h = harness();
  h.scope.transfer = {tab:h.tabs[1]};
  h.pick(()=>h.scope.AppWindow.groupMenu(click,h.a,{}),'整组移到新窗口');
  await tick();
  assert.equal(h.calls.length,0);
  assert.equal(h.notes.length,1);
});
test('dragging: a small move is a click, inside reorders, outside asks the program', async () => {
  const h = harness();
  h.scope.AppWindow.press({button:0,pointerId:1,clientX:100,clientY:20},h.a,h.tabs[0]);
  h.pointer('pointermove',103,21);h.pointer('pointerup',103,21);
  assert.equal(h.names(),'a1,a2,b1');

  h.scope.under = {closest:s=>s==='.tab'?{tabRef:h.tabs[1]}:null};
  h.scope.AppWindow.press({button:0,pointerId:1,clientX:100,clientY:20},h.a,h.tabs[0]);
  h.pointer('pointermove',250,21);h.pointer('pointerup',250,21);
  assert.equal(h.names(),'a2,a1,b1');

  // Another server's tab is no place to drop on.
  h.scope.under = {closest:s=>s==='.tab'?{tabRef:h.tabs[2]}:null};
  h.scope.AppWindow.press({button:0,pointerId:1,clientX:100,clientY:20},h.a,h.tabs[0]);
  h.pointer('pointermove',400,21);h.pointer('pointerup',400,21);
  assert.equal(h.names(),'a2,a1,b1');

  h.scope.AppWindow.press({button:0,pointerId:1,clientX:100,clientY:20},h.b);
  h.pointer('pointermove',400,300);
  assert.deepEqual(plain(h.sent),[{type:'drag',name:'B',all:false}]);
  h.pointer('pointerup',400,300);await tick();
  assert.equal(h.sent.at(-1).type,'dragEnd');
  assert.equal(h.calls.at(-1)[0],'drop');
  assert.equal(h.names(),'a2,a1');
});
test('a quick drop on a Mac counts, though the last move comes without a button', async () => {
  for (const mac of [true,false]) {
    const h = harness();
    h.scope.mac = mac;
    h.scope.AppWindow.press({button:0,pointerId:1,clientX:100,clientY:20},h.a,h.tabs[0]);
    h.pointer('pointermove',250,21);
    h.fire('pointermove',{type:'pointermove',pointerId:1,clientX:-30,clientY:20,buttons:0});
    h.pointer('pointerup',-30,20);await tick();
    assert.deepEqual(h.calls.map(c=>c[0]),mac?['drop']:[]);
  }
});
test('Esc cancels a drag, and a refused drop keeps the tabs', async () => {
  const h = harness(false);
  h.scope.AppWindow.press({button:0,pointerId:1,clientX:100,clientY:20},h.a,h.tabs[0]);
  h.pointer('pointermove',-30,20);
  h.fire('keydown',{key:'Escape'});
  h.pointer('pointerup',-30,20);await tick();
  assert.equal(h.calls.length,0);
  assert.deepEqual(h.sent.map(m=>m.type),['drag','dragEnd']);
  h.scope.AppWindow.press({button:0,pointerId:1,clientX:100,clientY:20},h.a,h.tabs[0]);
  h.pointer('pointermove',-30,20);h.pointer('pointerup',-30,20);await tick();
  assert.equal(h.calls.length,1);
  assert.equal(h.names(),'a1,a2,b1');
});
test('a window ends with its last tab, and asks before it closes with a draft', async () => {
  const h = harness();
  h.tabs.splice(1);
  h.scope.AppWindow.press({button:0,pointerId:1,clientX:100,clientY:20},h.a,h.tabs[0]);
  h.pointer('pointermove',-30,20);
  assert.equal(h.sent[0].all,true);
  h.pointer('pointerup',-30,20);await tick();
  assert.equal(h.sent.at(-1).type,'closeWindow');

  const d = harness();
  d.fire('packet',{data:{closing:true}});
  assert.equal(d.asked.length,0);
  assert.equal(d.sent.at(-1).type,'closeWindow');
  d.tabs[2].draft = '没发';
  d.scope.agree = false;d.fire('packet',{data:{closing:true}});
  assert.equal(d.sent.at(-1).type,'keepWindow');
  d.scope.agree = true;d.fire('packet',{data:{closing:true}});
  assert.equal(d.sent.at(-1).type,'closeWindow');
  assert.equal(d.asked.length,2);

  const busy = harness();
  busy.tabs[1].handoff = {};busy.scope.agree = false;busy.fire('packet',{data:{closing:true}});
  assert.equal(busy.sent.at(-1).type,'keepWindow');
  assert.match(busy.asked[0],/交接/);
});
test('the shortcut opens a window on the current server, except plain Ctrl+N in the terminal', async () => {
  const h = harness();
  h.$('terminalPanel').contains = () => true;
  h.fire('keydown',{code:'KeyN',ctrlKey:true});
  assert.equal(h.calls.length,0);
  h.fire('keydown',{code:'KeyN',ctrlKey:true,shiftKey:true});await tick();
  assert.deepEqual(h.calls,[['newWindow',{open:{server:'A'}}]]);
  h.fire('packet',{data:{adopt:{server:'B'}}});
  assert.deepEqual(h.calls.at(-1),['server','B']);
});