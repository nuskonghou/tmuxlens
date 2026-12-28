'use strict';

// Handing a project to another server: the questions, the transfer and what happens when a step fails.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = name => readFileSync(join(__dirname, '..', 'src', 'ui', name), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

class Node {
  constructor(tag='div', cls='', text='') {
    Object.assign(this,{tag,className:cls,kids:[],own:text,dataset:{},style:{},hidden:false,disabled:false,value:'',tagName:tag.toUpperCase(),
      scrollTop:0,scrollLeft:0,offsetTop:0,offsetHeight:0,clientHeight:100,clientWidth:100,offsetLeft:0,offsetWidth:0});
    const names = () => this.className.split(' ').filter(Boolean);
    this.classList = {contains:c=>names().includes(c), add:c=>this.classList.toggle(c,true), toggle:(c,on=!names().includes(c))=>{this.className=[...names().filter(n=>n!==c),...on?[c]:[]].join(' ')}};
  }
  get children() {return this.kids}
  get childElementCount() {return this.kids.length}
  get firstChild() {return this.kids[0]}
  get lastChild() {return this.kids.at(-1)}
  get lastElementChild() {return this.kids.at(-1)||this}
  get nextSibling() {return this.parent.kids[this.parent.kids.indexOf(this)+1]}
  get textContent() {return this.own+this.kids.map(k=>k.textContent).join('')}
  set textContent(text) {this.own=text;this.kids=[]}
  append(...kids) {for(const k of kids)k.parent=this;this.kids.push(...kids)}
  replaceChildren(...kids) {this.own='';this.kids=[];this.append(...kids)}
  replaceWith(node) {node.parent=this.parent;this.parent.kids.splice(this.parent.kids.indexOf(this),1,node)}
  setAttribute(name,value) {this[name]=value}
  contains(node) {return node===this||this.kids.some(k=>k.contains(node))}
  all(test) {return this.kids.flatMap(k=>[...test(k)?[k]:[],...k.all(test)])}
  querySelector(s) {return this.all(k=>s[0]==='.'?k.classList.contains(s.slice(1)):k.tag===s)[0]||null}
  focus() {this.onfocus?.()}
  select() {}
  setSelectionRange(...range) {this.range=range}
}

function harness() {
  const nodes = {}, calls = [], notes = [], timers = [], opened = [];
  const $ = id => nodes[id] ??= new Node();
  const el = (tag,cls='',text='') => new Node(tag,cls,text);
  const textButton = (text,run,cls='') => {const b=el('button',cls,text);b.onclick=run;return b};
  const server = (name,online,panes=[]) => ({name,online,tmux:true,epoch:1,home:'/home/me',machine:'me@'+name,panes,command:'ssh '+name});
  const pane = (token,agent,path) => ({token,agent,path,id:'%'+token,sid:'$'+token,session:token,cmd:agent.toLowerCase(),window:'0',index:'0'});
  const a = server('A',true,[pane('train','Claude','/home/me/grasp')]);
  const b = server('B',true,[pane('paper','Codex','/home/me/paper')]);
  const c = server('C',false);
  const files = [{path:'src',dir:true,size:40,reason:'训练代码',must:true},{path:'run.sh',dir:false,size:2,reason:'启动脚本',must:false}];
  const folders = {'/home/me':['papers','projects','.cache'],'/home/me/projects':['old'],'/home/me/grasp':['data','src','.env','run.sh','log.txt'],'/home/me/grasp/data':['a.npy']};
  // Six bytes per read, and three reads until the end.
  const packed = Buffer.from('abcdefghijklmnopqr');
  const h = {a,b,c,$,calls,notes,timers,opened,packed,state:{doc:'',pack:''},written:Buffer.alloc(0),saved:Buffer.alloc(0),fail:{}};
  const answer = {
    begin:()=>({root:'/home/me/grasp',folder:'/home/me/grasp/.tmuxlens/ab12'}),
    note:({text})=>{h.note=text;return '# 交接\n\n<!-- tmuxlens -->\n'+text+'\n<!-- /tmuxlens -->\n'},
    state:()=>({...h.state}), look:()=>({ok:true,exists:false,items:0,free:0}),
    agents:()=>({claude:{installed:true,signed:true,models:[{id:'opus',name:'Opus',efforts:['low','high']}],efforts:['low','high']},
      codex:{installed:true,signed:true,models:[{id:'gpt-6-sol',name:'GPT-6-Sol',efforts:['low','xhigh']}],efforts:[]}}),
    contents:({added})=>added?added[0]==='.env'?{items:[],left:['.env']}:{items:[{path:added[0],dir:!added[0].includes('.'),size:900,reason:''}],left:[]}:{items:files,left:['.env']},
    last:()=>h.last||null,
    files:({path})=>{const p=path.replace('~','/home/me').replace(/(.)\/$/,'$1');if(!folders[p])throw Error('missing');
      return {path:p,parent:p.replace(/\/[^/]+$/,'')||'/',items:folders[p].map(n=>[n,!n.includes('.',1)&&n!=='.env',5])}}, receive:()=>'/home/me/grasp', pack:()=>true,
    read:({offset})=>{const at=offset/196608*6,part=packed.subarray(at,at+6);return {data:part.toString('base64'),done:at+part.length,end:at+6>=packed.length}},
    unpack:()=>({files:3,kept:[],more:0}),
    send:()=>true, create:()=>'%new', list:()=>[...b.panes,pane('new','','/home/me/grasp')],
    write:({offset,data})=>{assert.equal(offset,h.written.length);h.written=Buffer.concat([h.written,Buffer.from(data,'base64')])},
    snapshot:()=>({text:'',mode:0,command:'codex',cursor:0}), cancel:()=>true, shell:()=>pane('window','Codex','/home/me/grasp')
  };
  const run = async (s,op,data) => {
    const name = op==='handoff'?data.action:op;
    if(!['state','read','write','last','files'].includes(name))calls.push([s.name,name,plain(data||{})]);
    if(!s.online)throw Error('offline');
    if(h.fail[name])throw Error(h.fail[name]);
    return h.replace?.[name]?.(data)??answer[name](data);
  };
  const tab = {server:a,pane:a.panes[0],draft:''}, tabs = [tab];
  const scope = {$, el, textButton, tabs, servers:{A:a,B:b,C:c}, active:tab, transfer:null, block:196608, crypto:{randomUUID:()=>'key'}, Buffer,
    tr:z=>z, icon:()=>el('svg'), windowTitle:p=>p.title||(p.agent==='Codex'?'Codex':'Claude Code'), action:(n,t,run)=>textButton('',run), setText:(n,v)=>{n.textContent=v}, document:{body:new Node()}, Date, JSON, Math, Map, Set,
    setTimeout:f=>{const id={};Promise.resolve().then(()=>id.gone||f());return id}, clearTimeout:id=>{if(id)id.gone=true}, setInterval:f=>timers.push(f),
    request:(m,s)=>run(s,m.op,m), rpc:(s,op,data)=>run(s,op,data), errorMessage:e=>e.message, notify:text=>notes.push(text), confirm:()=>true,
    local:async(type,data)=>{calls.push(['computer',type,plain({...data,data:undefined})]);
      if(type==='append')h.saved=Buffer.concat([h.saved,Buffer.from(data.data,'base64')]);return true},
    download:async(name,path)=>{calls.push(['computer','download',{name,path}]);return true},
    identity:p=>({pane:p.id}), program:p=>p.agent==='Codex'?'Codex':'Claude Code', short:(p)=>p.replace('/home/me','~'), human:n=>n+' B',
    Recent:{age:()=>0,label:()=>'刚刚',touch(){}}, Cluster:{spare:()=>2}, Conversation:{sent(){}}, modalOpen:()=>false,
    Reader:{renderMarkdown:t=>el('div','',t), frame:()=>({...h.busy}), atPrompt:()=>true}, ensureActive:r=>{if(r.cancelled)throw Error('已取消')},
    canWrite:()=>true, beginWrite:t=>{t.writing=true}, inputState(){}, requestMenu(){}, progress(){}, setMode(){}, refresh(){}, selectTab:t=>opened.push(t),
    connect:s=>{s.connecting=true}, syncPanes:(s,panes)=>{s.panes=panes}, openTab:(s,p)=>{const t={server:s,pane:p};tabs.push(t);return t}};
  $('choiceOverlay').hidden = $('handoffOverlay').hidden = true;$('handoff').append(new Node('span','','交接'));
  const choices = read('choices.js');
  const Handoff = runInNewContext(choices.slice(0,choices.indexOf('// All choices'))+read('handoff.js')+'\nHandoff',scope);
  const box = $('handoffOverlay').kids[0], [,,,rows,extra,foot] = box.kids;
  const settle = async () => {for(let i=0;i<60;i++)await Promise.resolve();await new Promise(setImmediate)};
  return Object.assign(h,{scope,tab,Handoff,box,rows,extra,foot,settle,
    title:()=>box.querySelector('b').textContent,
    text:()=>box.kids[2].textContent,
    open:()=>{$('handoff').onclick()},
    next:async()=>{const b=foot.kids.at(-1);assert.equal(b.disabled||b.hidden,false,'next is available');b.onclick();await settle()},
    pick:async label=>{const b=[rows,extra].flatMap(n=>n.all(k=>k.tag==='button')).find(k=>k.textContent.includes(label));assert.ok(b,label);b.onclick();await settle()},
    listed:()=>[rows,extra].flatMap(n=>n.all(k=>k.className.includes('handoffPath')&&k.tag==='button')).map(k=>k.textContent),
    press:async (key,node=box)=>{node.onkeydown({key,target:node===box?{tagName:'DIV'}:{tagName:'INPUT'},preventDefault(){},stopPropagation(){}});await settle()},
    type:async value=>{const i=rows.querySelector('input');i.value=value;i.oninput();await settle()},
    wish:async text=>{extra.querySelector('textarea').value=text;await settle()},
    tick:async()=>{for(const f of timers)f();await settle()},
    // The agent saves both files, and they stay the same for a while.
    write:async()=>{tab.task='reply';h.state={doc:'1',pack:String(Number(h.state.pack)+1)};await h.tick();await h.tick()},
    did:()=>calls.map(([where,what])=>where+' '+what)});
}

test('the agent starts to write after the first answer, and the rest follows step by step', async () => {
  const h = harness();
  h.open();
  assert.equal(h.title(),'交给谁？');
  assert.equal(h.calls.length,0);
  await h.next();
  assert.deepEqual(h.did(),['A begin','A send','B agents']);
  const {text,submit} = h.calls[1][2];
  assert.equal(submit,true);
  assert.match(text,/ab12 里写下面两个文件[^]*不要写密码、密钥和 token[^]*最后写 pack\.json/);
  assert.doesNotMatch(text,/另外/);
  assert.equal(h.title(),'在 B 上怎么接？');
  assert.equal(h.Handoff.pending(h.tab),true);
  await h.next();
  assert.equal(h.rows.querySelector('input').value,'~/grasp');
  await h.next();
  await h.pick('Codex');await h.pick('GPT-6-Sol');await h.pick('很高');
  await h.next();
  assert.equal(h.rows.querySelector('input').value,'grasp');
  await h.type('paper');
  assert.equal(h.foot.kids.at(-1).disabled,true);
  await h.type('夹爪');await h.next();
  assert.equal(h.title(),'正在等 Claude Code 写完');
  await h.write();
  assert.equal(h.title(),'除了 HANDOFF.md，还带哪些？');
  // Only what the agent highly recommends is ticked.
  assert.match(h.rows.textContent,/src\/非常推荐训练代码[^]*run\.sh推荐启动脚本/);
  assert.deepEqual(h.rows.kids.map(r=>r.classList.contains('checked')),[true,false]);
  assert.match(h.extra.textContent,/HANDOFF\.md 和 1 项 · 40 B[^]*不会带走：\.env/);
  await h.next();
  assert.match(h.note,/带走的文件[^]*- `src\/`：训练代码\n\n没有带走[^]*- `run\.sh`：启动脚本\n- `\.env`$/);
  assert.equal(h.rows.textContent,'# 交接\n\n'+h.note+'\n');
  // Another choice changes the document, so it leads through the list again.
  h.box.kids[1].kids.at(-2).onclick();await h.settle();await h.pick('run.sh');
  assert.equal(h.box.kids[1].kids.at(-1).disabled,true);
  await h.next();
  assert.match(h.note,/- `run\.sh`：启动脚本\n\n没有带走[^]*：\n\n- `\.env`$/);
  h.calls.length = 0;await h.next();
  assert.deepEqual(h.did(),['A note','B receive','A pack','B unpack','B cancel','A cancel','B create','B list']);
  assert.deepEqual(h.calls[2][2].picked,['src','run.sh']);
  assert.equal(h.calls[2][2].name,'.tmuxlens/ab12/HANDOFF.md');
  assert.deepEqual(h.written,h.packed);
  const made = h.calls[6][2];
  assert.deepEqual([made.name,made.path,made.launch,made.first.model,made.first.effort],['夹爪','/home/me/grasp','codex','gpt-6-sol','xhigh']);
  // Everybody on a cluster can read command lines.
  assert.match(made.first.text,/先不要动手。[^]*完整读完 \.tmuxlens\/ab12\/HANDOFF\.md[^]*在我说开始之前，不要[^]*然后等我的指示。$/);
  assert.doesNotMatch(h.note,/接手要求/);
  assert.doesNotMatch(made.first.text,/grasp|\/home/);
  assert.equal(h.title(),'已经交给 B');
  assert.equal(h.scope.transfer,null);
  assert.equal(h.Handoff.pending(h.tab),false);
  await h.next();
  assert.equal(h.opened[0].pane.token,'new');
  assert.equal(h.tab.handoff,null);
});
test('only the document is saved unless more is ticked', async () => {
  const h = harness();
  h.open();await h.pick('存到我的电脑');await h.next();await h.write();
  assert.equal(h.title(),'除了 HANDOFF.md，还要保存哪些？');
  assert.ok(h.rows.kids.every(r=>!r.classList.contains('checked')));
  await h.next();h.calls.length=0;await h.next();
  assert.deepEqual(h.calls,[['computer','download',{name:'grasp-HANDOFF.md',path:'/home/me/grasp/.tmuxlens/ab12/HANDOFF.md'}]]);
  assert.match(h.note,/只有这份文档[^]*没有带走[^]*src\//);
  assert.equal(h.title(),'已经保存好了');

  const more = harness();
  more.open();await more.pick('存到我的电脑');await more.next();await more.write();
  await more.pick('src/');await more.next();more.calls.length=0;await more.next();
  assert.deepEqual(more.did(),['computer choose','A pack','computer append','computer append','computer append','computer commit','computer abort','A cancel']);
  assert.equal(more.calls[0][2].length,-1);
  assert.equal(more.calls[5][2].length,more.packed.length);
  assert.deepEqual(more.saved,more.packed);
});
test('a failed start keeps the files, and another folder sends them again', async () => {
  const h = harness();
  h.open();for(let i=0;i<5;i++)await h.next();
  await h.write();await h.next();
  h.fail.create = '端口被占用';await h.next();
  assert.equal(h.title(),'没有交接成功');
  assert.match(h.text(),/端口被占用[^]*不用再传/);
  h.fail = {};h.calls.length = 0;await h.next();
  assert.deepEqual(h.did(),['B create','B list']);
  assert.equal(h.title(),'已经交给 B');

  const other = harness();
  other.open();for(let i=0;i<5;i++)await other.next();
  await other.write();await other.next();
  other.fail.unpack = '磁盘满了';await other.next();
  assert.match(other.text(),/磁盘满了[^]*没有改动/);
  other.fail = {};other.calls.length = 0;other.written = Buffer.alloc(0);await other.next();
  assert.equal(other.did()[1],'B receive');
  assert.equal(other.title(),'已经交给 B');
});
test('a conversation that is busy gets nothing', async () => {
  const h = harness();
  h.open();await h.next();
  await h.pick('已经开着');await h.next();
  // The only session is open and its only conversation chosen.
  assert.deepEqual(h.rows.kids.map(r=>r.textContent),['paper1 个对话 · 刚刚','0.0Codex~/paper']);
  await h.next();
  assert.equal(h.rows.querySelector('input').value,'~/paper/grasp');
  await h.next();await h.write();await h.next();
  h.busy = {activity:'Working'};h.calls.length = 0;await h.next();
  assert.deepEqual(h.did(),['B snapshot']);
  assert.match(h.text(),/正忙/);
  h.busy = null;await h.next();
  const sent = h.calls.filter(c=>c[1]==='send');
  assert.equal(sent.length,1);
  assert.match(sent[0][2].text,/^项目放在 \/home\/me\/grasp。你要接手/);
  assert.equal(h.did().includes('B create'),false);
});
test('canceling goes back to the last question and leaves nothing open', async () => {
  const h = harness();
  h.open();for(let i=0;i<5;i++)await h.next();
  await h.write();await h.next();
  h.replace = {pack:()=>{h.scope.transfer.cancelled=true}};await h.next();
  assert.equal(h.title(),'看一眼，没问题就发送');
  assert.deepEqual(h.notes,['已取消发送。']);
  assert.deepEqual(h.did().slice(-2),['B cancel','A cancel']);
  assert.equal(h.scope.transfer,null);
});
test('sessions come first, and each opens to its numbered conversations', async () => {
  const h = harness(), pane = (token,sid,window,index,agent,title) => ({token,sid:'$'+sid,session:sid,window,index,agent,title,path:'/home/me/'+token,id:'%'+token,cmd:'x'});
  h.b.panes = [pane('p2','vla','1','0','Codex'),pane('p1','vla','0','1','Claude','评测'),pane('sh','vla','2','0',''),pane('q','demo','0','0','Codex'),pane('z','logs','0','0','')];
  h.open();await h.next();await h.pick('已经开着');await h.next();
  assert.deepEqual(h.rows.kids.map(r=>r.textContent),['vla2 个对话 · 刚刚','demo1 个对话 · 刚刚']);
  assert.equal(h.foot.kids.at(-1).disabled,true);
  await h.pick('vla');
  assert.deepEqual(h.rows.kids.map(r=>r.textContent),['vla2 个对话 · 刚刚','0.1评测 · Claude Code~/p1','1.0Codex~/p2','demo1 个对话 · 刚刚']);
  assert.equal(h.foot.kids.at(-1).disabled,true);
  await h.press('ArrowDown');await h.press('ArrowDown');
  assert.equal(h.rows.kids[2].classList.contains('selected'),true);
  assert.equal(h.foot.kids.at(-1).disabled,false);
  // On a session, Enter opens it instead of going on.
  await h.press('ArrowDown');assert.equal(h.foot.kids.at(-1).disabled,true);
  await h.press('Enter');
  assert.deepEqual(h.rows.kids.map(r=>r.classList.contains('selected')),[false,false,true]);
  await h.press('Enter');
  assert.equal(h.rows.querySelector('input').value,'~/q/grasp');
  // The list of panes is renewed all the time.
  h.b.panes = h.b.panes.map(p=>({...p}));await h.pick('').catch(()=>{});
  await h.next();await h.write();await h.next();
  assert.match(h.box.kids[2].textContent,/B · demo 0\.0 · Codex/);
});
test('folders are offered while a path is typed, and the project keeps its own folder', async () => {
  const h = harness();
  h.open();await h.next();await h.next();
  const input = () => h.rows.querySelector('input');
  assert.deepEqual(h.listed(),['..上一级','papers/','projects/']);
  await h.pick('projects/');
  assert.equal(input().value,'~/projects/grasp');
  assert.deepEqual(input().range,[11,16]);
  assert.deepEqual(h.listed(),['..上一级','old/']);
  await h.pick('..');
  assert.equal(input().value,'~/grasp');
  // Only names that start with the typed part.
  await h.type('~/ject');assert.deepEqual(h.listed(),[]);
  assert.match(h.rows.textContent,/没有以这些字开头的文件夹/);
  await h.type('~/pro');assert.deepEqual(h.listed(),['projects/']);
  await h.press('Tab',input());
  assert.equal(input().value,'~/projects/grasp');
  await h.type('/nowhere/x');assert.deepEqual(h.listed(),[]);
  await h.type('~/pa');await h.press('ArrowDown',input());await h.press('Enter',input());
  assert.equal(input().value,'~/papers/grasp');
  await h.press('Enter',input());
  assert.equal(h.title(),'用哪个 agent 接手？');
});
test('only the recommended files are listed, and others are added by their path', async () => {
  const h = harness();
  h.open();for(let i=0;i<5;i++)await h.next();
  await h.write();
  assert.equal(h.rows.kids.length,2);
  assert.deepEqual(h.listed(),[]);
  const field = () => h.extra.querySelector('input'), enter = async text => {field().value=text;field().oninput();await h.settle()};
  field().focus();await h.settle();
  assert.deepEqual(h.listed(),['data/','src/已在上面','run.sh已在上面','log.txt5 B']);
  await h.pick('data/');
  assert.equal(field().value,'data/');
  assert.deepEqual(h.listed(),['带上整个 data/','..上一级','a.npy5 B']);
  await h.press('Enter',field());
  assert.match(h.rows.textContent,/data\/你添加的/);
  assert.deepEqual(h.rows.kids.map(r=>r.classList.contains('checked')),[true,false,true]);
  await enter('data/a');await h.press('Enter',field());
  assert.match(h.notes.at(-1),/data\/ 已经包含它了/);
  await enter('.e');assert.deepEqual(h.listed(),['.env5 B']);
  await h.press('Enter',field());
  assert.match(h.notes.at(-1),/\.env 不能带走/);
  assert.equal(h.rows.kids.length,3);
  await enter('none');await h.press('Enter',field());
  assert.match(h.notes.at(-1),/没有这个文件/);
  await enter('');await h.press('Enter',field());
  // A change to the document reads the list again. What the user chose stays, and so does the list in the document.
  await h.wish('x');await h.next();
  assert.match(h.notes.at(-1),/还没有交给 Claude Code/);
  h.note='';await h.pick('让它修改');await h.write();
  assert.equal(h.title(),'看一眼，没问题就发送');
  assert.match(h.note,/- `src\/`：训练代码\n- `data\/`\n\n没有带走/);
  h.calls.length=0;await h.next();
  assert.deepEqual(h.calls.find(c=>c[1]==='pack')[2].picked,['src','data']);
});
test('leaving a handoff keeps the document and the answers', async () => {
  const h = harness(), label = () => h.$('handoff').lastElementChild.textContent;
  h.open();await h.next();await h.next();await h.type('~/projects/grasp');await h.next();
  for(let i=0;i<3;i++){h.foot.kids[2].onclick();await h.settle()}
  assert.equal(h.title(),'交给谁？');
  h.foot.kids[2].onclick();await h.settle();
  assert.equal(h.$('handoffOverlay').hidden,true);
  assert.equal(h.Handoff.pending(h.tab),false);
  assert.equal(label(),'交接');
  assert.match(h.notes[0],/会把文档写完，下次点「交接」可以接着来/);
  await h.write();
  assert.equal(h.notes.length,1);
  h.last = {root:'/home/me/grasp',folder:'/home/me/grasp/.tmuxlens/ab12',age:300};
  h.calls.length=0;h.open();await h.settle();
  assert.match(h.extra.textContent,/^文档用刚刚写好的重新写一份修改意见$/);
  await h.next();await h.next();
  assert.equal(h.rows.querySelector('input').value,'~/projects/grasp');
  for(let i=0;i<3;i++)await h.next();
  assert.equal(h.title(),'除了 HANDOFF.md，还带哪些？');
  assert.equal(h.did().includes('A send'),false);
});
test('wishes from the first question go to the agent, for a new document and for an old one', async () => {
  const h = harness();
  h.open();await h.pick('存到我的电脑');await h.wish('先别管 wandb');await h.next();
  assert.match(h.calls.at(-1)[2].text,/以这里为准：\n先别管 wandb$/);
  await h.write();
  h.foot.kids[2].onclick();await h.settle();
  assert.equal(h.extra.querySelector('textarea').value,'');
  await h.wish('写上数据集版本');h.calls.length=0;await h.next();
  assert.deepEqual(h.did(),['A send']);
  assert.match(h.calls[0][2].text,/意见修改[^]*写上数据集版本$/);
  assert.equal(h.title(),'正在等 Claude Code 写完');
  await h.write();
  assert.equal(h.title(),'除了 HANDOFF.md，还要保存哪些？');
  // Closing it now and coming back offers the changed document only.
  for(let i=0;i<2;i++){h.foot.kids[2].onclick();await h.settle()}
  h.last = {root:'/home/me/grasp',folder:'/home/me/grasp/.tmuxlens/ab12',age:0};
  h.open();await h.settle();
  assert.match(h.extra.textContent,/^文档用刚刚写好的重新写一份修改意见$/);
});
test('requests for the new agent travel in the document, not on the command line', async () => {
  const h = harness();
  h.open();for(let i=0;i<5;i++)await h.next();
  await h.write();await h.next();
  const [,task] = h.extra.all(k=>k.tag==='textarea');
  task.value = '直接先跑小测试';
  h.fail.unpack = '磁盘满了';await h.next();
  assert.match(h.note,/## 接手要求\n\n直接先跑小测试$/);
  h.fail = {};h.written = Buffer.alloc(0);h.calls.length = 0;await h.next();
  const {text} = h.calls.find(c=>c[1]==='create')[2].first;
  assert.match(text,/文档末尾的“接手要求”里，和上面不一致时以它为准。$/);
  assert.doesNotMatch(text,/跑小测试/);
  assert.match(h.text(),/按你的接手要求来/);
  // The document for this computer has no new agent.
  const mine = harness();
  mine.open();await mine.pick('存到我的电脑');await mine.next();await mine.write();await mine.next();
  assert.equal(mine.extra.all(k=>k.tag==='textarea').length,1);
});
test('a document from before the tab was closed can be used again or written anew', async () => {
  const last = age=>({root:'/home/me/grasp',folder:'/home/me/grasp/.tmuxlens/ab12',age});
  const h = harness();h.last=last(600);
  h.open();await h.pick('存到我的电脑');await h.next();
  assert.deepEqual(h.did(),['A contents']);
  assert.equal(h.title(),'除了 HANDOFF.md，还要保存哪些？');
  h.foot.kids[2].onclick();await h.settle();await h.pick('重新写一份');h.calls.length=0;await h.next();
  assert.deepEqual(h.did(),['A begin','A send']);
  assert.equal(h.title(),'正在等 Claude Code 写完');
  // After a day the project has probably moved on.
  const old = harness();old.last=last(200000);
  old.open();await old.settle();await old.next();
  assert.deepEqual(old.did().slice(0,2),['A begin','A send']);
});
test('the document of an earlier conversation is named, and stays at hand when a new one is not written', async () => {
  const h = harness();h.last={root:'/home/me/grasp',folder:'/home/me/grasp/.tmuxlens/20261228-065510',age:600,title:'交接：抓取策略'};
  h.open();await h.pick('存到我的电脑');
  assert.match(h.extra.textContent,/来自这个目录里之前的对话：《交接：抓取策略》/);
  await h.pick('重新写一份');
  assert.doesNotMatch(h.extra.textContent,/之前的对话/);
  await h.next();
  h.tab.task = 'reply';for(let i=0;i<5;i++)await h.tick();
  assert.equal(h.title(),'文档还没写好');
  const other = h.foot.kids.find(b=>b.textContent==='用之前那份');
  h.calls.length = 0;other.onclick();await h.settle();
  assert.deepEqual(h.did(),['A contents']);
  assert.match(h.calls[0][2].folder,/20261228-065510$/);
  assert.equal(h.title(),'除了 HANDOFF.md，还要保存哪些？');
});
test('a server that connects at once can be used at once', async () => {
  const h = harness();
  h.open();await h.pick('C');
  await h.next();
  assert.equal(h.foot.kids.at(-1).textContent,'正在连接…');
  Object.assign(h.c,{connecting:false,online:true});
  await h.tick();
  assert.equal(h.foot.kids.at(-1).textContent,'下一步');
  await h.next();
  assert.equal(h.title(),'在 C 上怎么接？');
});
test('an agent that stops early can be asked again, and an addition can be skipped', async () => {
  const h = harness();
  h.tab.remoteDraft = '半句话';
  h.open();await h.pick('存到我的电脑');await h.next();
  assert.equal(h.calls.length,0);
  assert.match(h.notes[0],/没发的文字/);
  h.tab.remoteDraft = '';await h.next();
  h.tab.task = 'busy';for(let i=0;i<9;i++)await h.tick();
  assert.equal(h.title(),'正在等 Claude Code 写完');
  h.tab.task = 'reply';for(let i=0;i<5;i++)await h.tick();
  assert.equal(h.title(),'文档还没写好');
  h.calls.length = 0;await h.next();
  assert.deepEqual(h.did(),['A send']);
  // One file alone, or a file that still grows, is not enough.
  h.tab.task = 'busy';h.state = {doc:'1',pack:''};await h.tick();await h.tick();
  h.state = {doc:'2',pack:'1'};await h.tick();
  assert.equal(h.title(),'正在等 Claude Code 写完');
  // Nor is a pause while the agent still works on its turn, unless it is a long one.
  await h.tick();
  assert.equal(h.title(),'正在等 Claude Code 写完');
  for(let i=0;i<4;i++)await h.tick();
  await h.next();
  assert.equal(h.title(),'看一眼，没问题就保存');
  await h.wish('写上 wandb 项目名');
  await h.pick('让它修改');
  assert.match(h.calls.at(-1)[2].text,/pack\.json 重新保存一遍[^]*写上 wandb 项目名$/);
  h.tab.task = 'reply';for(let i=0;i<5;i++)await h.tick();
  assert.equal(h.title(),'文档还没有改');
  await h.next();
  assert.equal(h.title(),'看一眼，没问题就保存');
});
test('a question of the agent comes first, and another model than chosen is reported', async () => {
  const h = harness(), overlay = h.$('handoffOverlay');
  h.open();
  assert.equal(overlay.hidden,false);
  h.$('choiceOverlay').hidden = false;h.Handoff.paint(h.tab);
  assert.equal(overlay.hidden,true);
  h.$('choiceOverlay').hidden = true;h.Handoff.paint(h.tab);
  assert.equal(overlay.hidden,false);
  const says = (model,effort,modelLabel) => {h.notes.length=0;h.Handoff.paint({expect:{model,effort},modelLabel});return h.notes.length};
  assert.equal(says('gpt-6-sol','xhigh','GPT-6 Sol xhigh'),0);
  assert.equal(says('gpt-6-sol','xhigh','GPT-6 Sol medium'),1);
  assert.equal(says('opus','high','Opus 5.6'),0);
  assert.equal(says('opus','','Sonnet 5.6'),1);
  assert.equal(says('opus','high',''),0);
});
