'use strict';

// Classify real ssh prompts with the shipping code. No window or network is needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = name => readFileSync(join(__dirname, '..', 'src', name), 'utf8');
const pure = read('ui/connect.js').split('const Login=')[0];
const evaluate = tr => runInNewContext(pure + '\n({loginQuestion,pythonCommand,connectionView,loginView,setupPose})', { tr });
const ui = evaluate(zh => zh);

test('server groups keep each cluster together in keyboard order as tabs open, move and close',()=>{
  const js=read('ui/app.js');
  const servers={a:{},b:{},c:{}}, {a,b,c}=servers;
  const {addGroupedTab,moveGroup,groupHue}=runInNewContext(
    js.slice(js.indexOf('function addGroupedTab('),js.indexOf('function tabGroup('))+
    '\n({addGroupedTab,moveGroup,groupHue})',{servers});
  const tabs=[],order=()=>tabs.map(t=>t.n).join(',');
  [a,b,b,a,c,a].forEach((server,n)=>addGroupedTab(tabs,{server,n}));
  assert.equal(order(),'0,3,5,1,2,4');
  const hues=[a,b,c].map(groupHue);
  assert.equal(new Set(hues).size,3);
  moveGroup(tabs,a,c);
  assert.equal(order(),'1,2,4,0,3,5');
  moveGroup(tabs,c,b);
  assert.equal(order(),'4,1,2,0,3,5');
  tabs.splice(1,2);addGroupedTab(tabs,{server:b,n:6});
  assert.equal(order(),'4,0,3,5,6');
  assert.deepEqual([a,b,c].map(groupHue),hues);
});
test('one group button toggles repeatedly, including after a redraw while folded',()=>{
  const js=read('ui/app.js'),server={name:'Example'},active={server};
  let reveals=0;
  function el(tag,cls=''){
    const names=new Set(cls.split(' '));
    return {style:{setProperty(){}},setAttribute(k,v){this[k]=v},append(child){this.first=child},
      classList:{toggle(name){if(names.delete(name))return false;names.add(name);return true}}};
  }
  const group=runInNewContext(js.slice(js.indexOf('function tabGroup('),js.indexOf('function drawTabs('))+'\ntabGroup',
    {el,active,tint:n=>n,icon:()=>null,tr:z=>z,AppWindow:{press(){},groupMenu(){}},revealTab(){reveals++}});
  const toggle=group(server,2).first;
  for(const folded of [true,false,true]){
    toggle.onclick();
    assert.equal(server.tabsFolded,folded);
    assert.equal(toggle['aria-expanded'],String(!folded));
  }
  const again=group(server,2).first;
  again.onclick();assert.equal(server.tabsFolded,false);
  again.onclick();assert.equal(server.tabsFolded,true);
  assert.equal(reveals,2);
});
test('header uses only the window name or program, including the Claude display name',()=>{
  const js=read('ui/app.js');
  const title=runInNewContext(js.slice(js.indexOf('function program('),js.indexOf('function windowTitle('))+
    js.match(/function windowTitle\(p\)\{[^}]+\}/)[0]+'\nwindowTitle');
  const p={session:'Project',cmd:'claude',agent:'Claude',windowName:'claude',window:0,index:0};
  assert.equal(title(p),'Claude Code');
  assert.equal(title({...p,windowName:'Training'}),'Training');
  assert.equal(title({...p,windowName:p.session}),'Claude Code');
  assert.equal(title({cmd:'bash'}),'bash');
});

function chatHarness(fetchPage,agent='Claude'){
  const t={server:{online:true},pane:{cmd:agent.toLowerCase(),agent},rev:1,lines:320,tag:'ok'};
  const table={},painted=[],requests=[];
  const $=name=>table[name]??={replaceChildren(){},append(){},scrollTop:0,scrollHeight:680,clientHeight:400,hidden:true};
  let bottom=true;
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const scope={active:t,$,identity:()=>({}),tr:zh=>zh,program:p=>p.agent,pinned:()=>bottom,errorMessage:String,
    setTimeout,clearTimeout,queueMicrotask,selectedOutput:()=>false,setText:(node,value)=>node.textContent=value,
    el:()=>({append(){}}),ChatFind:{refresh(){}},poll(){},AgentChoices:{paint(){}},
    Reader:{paint(rows){painted.push(rows.map(r=>r.text).join('|'))},anchor:()=>({}),restore(){},applyModel:known=>known,modelLabel:()=>''},
    rpc:async(s,op,q)=>{assert.equal(op,'transcript');requests.push(q);return fetchPage(q)}};
  const view=runInNewContext(read('ui/history.js')+'\nConversation',scope);
  return {view,t,painted,requests,$,tick,scope,scroll:top=>{
    bottom=false;$('transcript').scrollTop=top;view.scrolled(t,false);
  }};
}
const user=(id,text)=>({type:'user',text,id:String(id)});
const reply=(id,text)=>({type:'reply',text,id:String(id)});
const page=(fileEnd,cursor,...items)=>({source:'tab',fileEnd,cursor,items});

test('Chat and Terminal are the only output modes and the composer is always present in Chat',()=>{
  const modes=read('ui/index.html').match(/<div id="modes".*?<\/div>/)[0];
  assert.deepEqual([...modes.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(m=>m[1]),['对话','终端']);
  assert.doesNotMatch(read('ui/app.js'),/browsing|historyMode|HistoryView|\$\('bottom'\)\.hidden/);
});
test('one scrollable chat loads the active file first and prepends by id without losing repeated prompts',async()=>{
  const {view,t,painted,$,requests,tick,scroll}=chatHarness(q=>q.cursor==null?
    page(900,350,user(350,'继续'),reply(600,'第二组训练还在运行')):
    q.cursor===350?page(900,200):page(900,0,user(0,'继续'),reply(99,'首组训练已经结束')));
  await view.enter(t);
  view.receive(t,{rows:[reply(1,'首组训练已经结束')]});
  assert.equal(painted.at(-1),'继续|第二组训练还在运行');
  scroll(10);await tick();
  assert.equal(painted.at(-1),'继续|首组训练已经结束|继续|第二组训练还在运行');
  assert.deepEqual(requests.map(q=>q.cursor),[undefined,350,200]);
  assert.ok(requests.every(q=>q.auto));
  assert.equal(t.chat.cursor,0);
  assert.equal($('earlier').hidden,true);
});
test('progress ticks and cursor movement leave the conversation alone until text changes',async()=>{
  const {view,t,painted}=chatHarness(()=>page(100,0,user(0,'work')));
  await view.enter(t);
  const show=(i,text)=>view.receive(t,{rows:[user(0,'work'),reply(1,text)],activity:'Working '+i,menu:{selected:i%2}});
  show(0,'preview');
  const paints=painted.length;
  for(let i=1;i<=40;i++)show(i,'preview');
  assert.equal(painted.length,paints);
  show(41,'more text');
  assert.equal(painted.length,paints+1);
  assert.equal(painted.at(-1),'work|more text');
});
test('only new saved records confirm sends; live text gives way to saved Markdown',async()=>{
  const pages=[page(200,0,user(0,'继续'),reply(90,'之前的回复')),
    page(220,200,user(200,'继续')),page(340,220,reply(220,'**新回复**')),page(380,340,user(340,'继续'))];
  const {view,t,painted}=chatHarness(()=>pages.shift());
  await view.enter(t);
  const echo=[user(0,'继续'),reply(1,'之前的回复')];
  view.receive(t,{rows:echo});view.sent(t,'继续');
  assert.equal(painted.at(-1),'继续|之前的回复|继续');
  await view.sync(t,true);
  assert.equal(painted.at(-1),'继续|之前的回复|继续');
  view.receive(t,{rows:[...echo,user(2,'继续'),reply(3,'新回')]});
  assert.equal(painted.at(-1),'继续|之前的回复|继续|新回');
  t.chat.due=0;await view.sync(t,false);
  view.receive(t,{rows:[user(2,'继续'),reply(3,'新回复')]});
  assert.equal(painted.at(-1),'继续|之前的回复|继续|**新回复**');
  await view.sync(t,true);
  assert.equal(t.chat.items.length,5);
  assert.equal(painted.at(-1),'继续|之前的回复|继续|**新回复**|继续');
});
test('unfinished text stays while it scrolls out of a small pane, without the rest of a long prompt',async()=>{
  const prompt='写一份交接文档\n先看项目，再核对环境。';
  const {view,t,painted}=chatHarness(()=>page(200,0,user(0,prompt),reply(100,'先看项目。')));
  const show=(...rows)=>{view.receive(t,{rows:rows.map((r,i)=>({...r,id:i})),activity:'Working'});return painted.at(-1).slice(prompt.length+1)};
  const tool=text=>({type:'tool',text}),rest={type:'fragment',text:'先看项目，再核对环境。'};
  await view.enter(t);
  assert.equal(show(user(0,prompt),reply(1,'先看项目。'),tool('Ran ls'),reply(2,'文档包括')),'先看项目。|Ran ls|文档包括');
  assert.equal(show(rest,reply(1,'先看项目。'),tool('Ran ls'),reply(2,'文档包括目标')),'先看项目。|Ran ls|文档包括目标');
  assert.equal(show(tool('Ran ls'),reply(2,'文档包括目标和环境')),'先看项目。|Ran ls|文档包括目标和环境');
  assert.equal(show(tool('Running cat')),'先看项目。|Ran ls|文档包括目标和环境');
});
test('a sent message appears once, even if the log words it in another way',async()=>{
  const pages=[page(100,0,user(0,'开始')),page(200,100,user(100,'改写过的长消息')),page(300,200,reply(200,'好的')),
    page(500,300,user(300,'第三条'),reply(400,'都做完了'))];
  const {view,t,painted}=chatHarness(()=>pages.shift());
  await view.enter(t);
  view.sent(t,'很长的\n消息');
  await view.sync(t,true);await view.sync(t,true);
  assert.equal(painted.at(-1),'开始|改写过的长消息|好的');
  // The second message was taken in along with the third and has no record of its own.
  view.sent(t,'第二条');view.sent(t,'第三条');
  await view.sync(t,true);
  assert.equal(painted.at(-1),'开始|改写过的长消息|好的|第三条|都做完了');
});
test('a long message is recognized inside marks of the agent',async()=>{
  const long='请整理这个项目。'.repeat(20)+'\n最后保存。';
  const pages=[page(100,0,user(0,'开始')),page(500,100,user(100,'<note id="1">\n'+long+'\n</note>'))];
  const {view,t}=chatHarness(()=>pages.shift());
  await view.enter(t);view.sent(t,long);
  assert.equal(t.chat.pending.length,1);
  await view.sync(t,true);
  assert.equal(t.chat.pending.length,0);
});
// Runs the shipping steps against a scripted pane. `screens` answers each look at it.
function choiceHarness(first,screens,index,extra={}){
  const js=read('ui/choices.js');
  const fragment=js.slice(js.indexOf('const sleep='),js.indexOf('function handle('));
  const Reader=runInNewContext(read('ui/reading.js')+'\nReader');
  const t={rev:1,tag:'',lines:320,pane:{cmd:'codex'},server:{epoch:1,online:true}};
  const view={tab:t,menu:Reader.interaction(first).choice,index,queue:[],...extra};
  const sent=[],notes=[];
  const ctx={active:t,current:view,Reader,canWrite:()=>!t.writing,live:()=>true,identity:()=>({command:'codex'}),
    setTimeout:fn=>fn(),tr:zh=>zh,Recent:{touch(){}},beginWrite(){t.writing=true},notify:text=>notes.push(text),
    errorMessage:e=>e.message,poll(){},paint(){},inputState(){},highlight(){},takesNote:v=>!!v.note,
    rpc:async(s,op,q)=>{
      const screen=sent.length?screens(sent):first;
      if(op==='snapshot')return {text:screen,command:'codex'};
      assert.equal(op,'menu-key');
      // Every key carries the prompt it was meant for.
      assert.equal(screen.endsWith(q.tail),true);
      sent.push(q.text??q.key);
      return true;
    }};
  return {sent,notes,t,ctx,run:code=>runInNewContext(fragment+'\n'+code,ctx)};
}
const settled=()=>new Promise(resolve=>setTimeout(resolve,20));
test('a remote menu needs the intended row and the original prompt before Enter',async()=>{
  const question='Allow access to example?\n❯ 1. Yes\n  2. No\nEnter to confirm';
  const moved=question.replace('❯ 1','  1').replace('  2','❯ 2');
  async function check(after,expected,switched=false){
    const h=choiceHarness(question,()=>{if(switched)h.ctx.active=null;return after},1);
    h.run('confirmChoice("Enter")');await settled();
    assert.deepEqual(h.sent,expected);
    assert.equal(h.t.writing,false);
    assert.equal(h.notes.length,expected.length===1&&!switched?1:0);
  }
  await check(moved,['Down','Enter']);
  await check(question,['Down']);
  await check(moved.replace('example','other'),['Down']);
  await check(moved,['Down'],true);
});
test('a typed answer is on the remote screen before Enter confirms it',async()=>{
  const ask=typed=>'─'.repeat(30)+'\n Ask · Reports\n\nWhich reports?\n\n  1. Training\n❯ 2. '+(typed||'Type something else')+'\n\nenter to submit · esc to cancel';
  const start=ask(''),pane={agent:'Claude',cmd:'codex'};
  async function check(shown,expected){
    const h=choiceHarness(start,()=>shown,1,{text:'my own answer'});
    h.t.pane=pane;h.ctx.current.menu=h.ctx.Reader.interaction(start,false,false,'Claude').choice;
    assert.equal(h.ctx.current.menu.rows[1].input,true);
    h.run('confirmChoice("Enter")');await settled();
    assert.deepEqual(h.sent,expected);
  }
  await check(ask('my own answer'),['my own answer','Enter']);
  await check(ask('my'),['my own answer']);
});
test('menus keep an approval description without overwriting stored responses',async()=>{
  const {view,t,painted}=chatHarness(()=>page(90,0,user(0,'run'),reply(5,'**ok**')));
  await view.enter(t);
  const frame=runInNewContext(read('ui/reading.js')+'\nReader.frame',{tr:zh=>zh});
  view.receive(t,frame('Allow access to /tmp/demo?\n❯ 1. Yes\n  2. No\nEnter to confirm',t.pane));
  assert.equal(painted.at(-1),'run|**ok**|Allow access to /tmp/demo?');
});
// Follows a slash command through the pictures of the pane that a poll would bring.
function visitHarness(state={}){
  const js=read('ui/app.js'),screens=JSON.parse(read('../tests/prompts.json'));
  const Reader=runInNewContext(read('ui/reading.js')+'\nReader',{tr:zh=>zh});
  const t={pane:{agent:'Claude'},preferTerminal:false,visit:false,get raw(){return this.preferTerminal||this.visit},...state};
  const timers=[],ctx={active:t,Reader,saveTab(){},drawView(){},ConsolePane:{stop(){},label(){}},Date:{now:()=>0},
    setTimeout:fn=>timers.push(fn),clearTimeout:()=>timers.length=0};
  const api=runInNewContext(js.slice(js.indexOf('// A visit is a stay'),js.indexOf("$('chat').onclick"))+'\n({setMode,followCommand,followVisit})',ctx);
  const text=name=>screens[name].join('\n'),cursor=name=>name==='codex-start'?screens[name].findLastIndex(l=>l.includes('›')):null;
  return {t,ctx,timers,text,cursor,...api,
    see:name=>api.followCommand(t,text(name),Reader.frame(text(name),t.pane,false,false,cursor(name)),cursor(name)),
    show:name=>api.followVisit(t,text(name),cursor(name))};
}
test('a menu opened by a slash command moves to the terminal and back once it is done',()=>{
  const h=visitHarness({command:{until:9,busy:false,away:0}}),{t}=h;
  assert.equal(h.see('claude-idle'),false);assert.equal(t.raw,false);
  assert.equal(h.see('claude-permissions'),true);
  assert.equal(t.raw,true);assert.equal(t.visit,true);assert.equal(t.preferTerminal,false);assert.equal(t.command,null);
  h.show('claude-help');assert.equal(h.timers.length,0);
  h.show('claude-idle');assert.equal(h.timers.length,1);
  // A second menu right after the first one keeps the terminal open.
  h.show('claude-permissions');assert.equal(h.timers.length,0);
  h.show('claude-context');h.timers[0]();
  assert.equal(t.raw,false);assert.equal(t.visit,false);
});
test('a second step in a window keeps the terminal open, with the input line in view',()=>{
  for(const step of ['codex-window','codex-full-access','codex-window-delete','codex-side-panel']){
    const h=visitHarness({pane:{agent:'Codex'},command:{until:9,busy:false,away:0}}),{t}=h;
    assert.equal(h.see('codex-permissions'),true);assert.equal(t.visit,true);
    h.show(step);assert.equal(h.timers.length,0,step);
    h.show('codex-start');h.timers[0]();assert.equal(t.raw,false);
  }
});
test('a second step that comes late moves to the terminal again',()=>{
  const h=visitHarness({pane:{agent:'Codex'},visit:true}),{t}=h;
  h.show('codex-start');h.timers[0]();assert.equal(t.raw,false);
  assert.equal(h.see('codex-start'),false);assert.equal(t.raw,false);
  assert.equal(h.see('codex-window'),true);assert.equal(t.visit,true);
  // The agent started to work: whatever it asks now is its own.
  h.show('codex-start');h.timers[0]();
  h.followCommand(t,h.text('codex-start'),{activity:'Working…'},h.cursor('codex-start'));assert.equal(t.command,null);
});
test('the diff panel keeps the terminal open until it is closed again',()=>{
  const wide='─'.repeat(90),input='\n'+wide+'\n❯ \n'+wide+'\n  ? for shortcuts';
  const shown=('  text'.padEnd(50)+'│ + line\n').repeat(9).trimEnd()+input,hidden='  Diff panel hidden\n'.repeat(9)+input;
  const h=visitHarness({command:{until:9,busy:false,away:0,panel:true}}),{t}=h,frame={};
  assert.equal(h.followCommand(t,hidden,frame),false);assert.equal(t.raw,false);
  assert.equal(h.followCommand(t,shown,frame),true);assert.equal(t.raw,true);assert.equal(t.aside,true);
  h.followVisit(t,shown);assert.equal(h.timers.length,0);
  h.followVisit(t,hidden);h.timers[0]();assert.equal(t.raw,false);assert.equal(t.aside,false);
  // The panel was open before: this command closes it.
  t.command={until:9,busy:false,away:0,panel:false};
  assert.equal(h.followCommand(t,shown,frame),false);assert.equal(t.raw,false);
});
test('commands without a menu, questions of the agent and a chosen Terminal view stay where they are',()=>{
  const plain=visitHarness({command:{until:9,busy:false,away:0}});
  assert.equal(plain.see('claude-context'),false);assert.equal(plain.t.raw,false);
  // The answer to a running task keeps its popup.
  const asked=visitHarness({command:{until:9,busy:true,away:0}});
  assert.equal(asked.see('claude-bash'),false);assert.equal(asked.t.command,null);assert.equal(asked.t.raw,false);
  // An unknown screen has to be there twice.
  const odd=visitHarness({pane:{agent:'Codex'},command:{until:9,busy:false,away:0}});
  assert.equal(odd.see('codex-status'),true);assert.equal(odd.t.raw,false);
  assert.equal(odd.see('codex-status'),true);assert.equal(odd.t.raw,true);
  const stay=visitHarness({visit:true});
  stay.setMode(true);assert.equal(stay.t.visit,false);assert.equal(stay.t.raw,true);
  stay.show('claude-idle');assert.equal(stay.timers.length,0);
});
test('the model button follows the saved replies and the changes logged after them',async()=>{
  const result=(id,text)=>({type:'result',text,id:String(id)});
  const pages=[{...page(100,0,user(0,'hi'),reply(20,'hello')),model:{name:'claude-opus-5-6',effort:'medium',at:20}},
    page(160,100,result(110,'Set model to `Sonnet 5.6` for this session only with `high` effort')),
    page(200,160,result(170,'Set model to `Haiku 5.5` for this session only')),
    {...page(300,200,user(200,'next'),reply(260,'ok')),model:{name:'claude-haiku-5-5',effort:null,at:260}}];
  const h=chatHarness(()=>pages.shift()),{view,t}=h;
  Object.assign(h.scope.Reader,runInNewContext('const {modelName,applyModel,modelLabel}='+'(()=>{'+read('ui/reading.js')+'\nreturn Reader})();({modelName,applyModel,modelLabel})',{tr:zh=>zh}));
  h.scope.AgentChoices.paint=()=>{};
  await view.enter(t);assert.equal(t.modelLabel,'Opus 5.6 medium');
  const next=async()=>{t.chat.due=0;await view.sync(t,true);return t.modelLabel};
  assert.equal(await next(),'Sonnet 5.6 high');
  // The list had shown an effort that the report left out.
  t.picked={before:'Sonnet 5.6',effort:'low'};
  assert.equal(await next(),'Haiku 5.5 low');
  t.picked=null;
  assert.equal(await next(),'Haiku 5.5 low');
  assert.ok(h.painted.at(-1).includes('Set model to `Sonnet 5.6`'));
});
test('the start banner names the model of a saved chat without a reply',async()=>{
  const h=chatHarness(()=>page(60,0,{type:'result',text:'Set effort level to max (this session only)',id:'9'})),{view,t}=h;
  const Reader=runInNewContext(read('ui/reading.js')+'\nReader',{tr:zh=>zh});
  Object.assign(h.scope.Reader,{modelName:Reader.modelName,applyModel:Reader.applyModel,modelLabel:Reader.modelLabel});
  await view.enter(t);assert.equal(t.modelLabel,'模型 · max');
  view.screenModel(t,{rows:[{type:'splash',text:'▝▜██████▀  Opus 5.6 · API Usage Billing'}]});
  assert.equal(Reader.modelLabel(t.known),'Opus 5.6 max');
  view.screenModel(t,{rows:[{type:'splash',text:'▝▜██████▀  Haiku 5.5 · API Usage Billing'}]});
  assert.equal(Reader.modelLabel(t.known),'Opus 5.6 max');
});
test('reconnect joins newest deltas to old pages, a different file starts a fresh conversation',async()=>{
  const pages=[page(200,0,reply(0,'first')),page(400,300,reply(300,'last')),page(450,200,reply(200,'next')),
    {changed:true},{...page(80,0,reply(0,'new conversation')),source:'new'}];
  const {view,t,requests,painted,tick}=chatHarness(()=>pages.shift());
  await view.enter(t);
  view.leave(t);t.rev++;await view.enter(t);
  assert.deepEqual(requests.map(q=>q.since),[0,200,200]);
  assert.equal(t.chat.fileEnd,400);
  assert.equal(t.chat.cursor,0);
  assert.equal(painted.at(-1),'first|next|last');
  await view.sync(t,true);await tick();
  assert.equal(painted.at(-1),'new conversation');
  assert.equal(t.chat.source,'new');
});
test('tab switches cancel stale replies and a failed page preserves messages and cursor',async()=>{
  let resolve;
  const {view,t,painted,tick}=chatHarness(()=>new Promise(done=>resolve=done));
  view.enter(t);view.leave(t);t.rev++;
  resolve(page(100,0,reply(0,'stale')));await tick();
  assert.equal(painted.length,0);
  view.enter(t);resolve(page(100,50,reply(50,'one')));await tick();
  const loading=view.older(t);
  resolve({unavailable:true,reason:'access'});await loading;
  assert.equal(t.chat.cursor,50);
  assert.equal(painted.at(-1),'one');
  assert.match(t.chat.error,/无法读取/);
});
test('large incremental updates do not create a gap across multiple requests',async()=>{
  const {view,t,requests}=chatHarness(q=>{
    if(!q.since)return page(100,0,reply(0,'0'));
    const cursor=(q.cursor??700)-100;
    return page(700,cursor,reply(cursor,String(cursor)));
  });
  await view.enter(t);await view.sync(t,true);
  assert.equal(t.chat.fileEnd,100);
  assert.equal(t.chat.items.length,1);
  await view.sync(t);
  assert.equal(t.chat.fileEnd,700);
  assert.equal(t.chat.items.map(v=>v.text).join(','),'0,100,200,300,400,500,600');
  assert.deepEqual(requests.slice(1).map(q=>q.since),[100,100,100,100,100,100]);
});
test('a scroll during refresh queues exactly one older page including the new turn',async()=>{
  let resume;
  const {view,t,painted,tick,requests}=chatHarness(q=>{
    if(q.cursor!=null)return page(300,0,user(0,'older'),reply(11,'one'));
    if(q.since)return new Promise(done=>resume=done);
    return page(200,90,user(95,'middle'),reply(120,'two'));
  });
  await view.enter(t);
  const refresh=view.sync(t,true);
  view.older(t);view.older(t);
  resume(page(300,200,user(201,'new'),reply(225,'three')));await refresh;await tick();
  assert.deepEqual(requests.map(q=>q.cursor),[undefined,undefined,90]);
  assert.equal(t.chat.fileEnd,300);
  assert.equal(painted.at(-1),'older|one|middle|two|new|three');
});
test('no silent project chat selection when the active log is unknown',async()=>{
  const {view,t,$,requests,painted}=chatHarness(q=>q.auto?{unavailable:true,reason:'session'}:
    {options:[{id:'candidate',time:1,title:'Example'}]});
  await view.enter(t);
  view.receive(t,{rows:[reply(0,'visible output')]});
  assert.equal(requests.length,1);
  assert.equal($('matchChat').hidden,false);
  await view.match(t);
  assert.equal(requests[1].auto,false);
  assert.equal($('pastThreads').hidden,false);
  assert.equal(painted.at(-1),'visible output');
  await view.match(t);assert.equal($('pastThreads').hidden,true);
  assert.equal(requests.length,2);
});
test('terminal fallback starts at the last ten prompts and loads further scrollback after a busy poll',async()=>{
  const js=read('ui/app.js'),app=js.slice(js.indexOf('function resetLive('),js.indexOf('setInterval(()=>poll(active)'));
  const {t,view,scope,painted,tick,$}=chatHarness(()=>({unavailable:true,reason:'session'}));
  await view.enter(t);
  const rows=Array.from({length:13},(_,i)=>[user(i,'Q'+i),reply(i,'A'+i)]).flat();
  view.receive(t,{rows});assert.ok(painted.at(-1).startsWith('Q3|'));
  await view.older(t);assert.ok(painted.at(-1).startsWith('Q0|'));
  t.available=620;
  const calls=[];let resume;
  const run=runInNewContext(app+'\npoll',{...scope,Conversation:view,document:{hidden:false},
    window:{getSelection:()=>({isCollapsed:true})},updateTitle(){},inputState(){},paintMenu(){},notify(){},
    Reader:{frame:()=>({rows:[reply(1,'older results')]}),modelLabel:()=>'',sidePanel:()=>false},
    rpc:(_server,_op,q)=>{
      calls.push(q.lines);
      const data={history:620,command:'claude'};
      if(calls.length===1)return new Promise(resolve=>resume=()=>resolve(data));
      return Promise.resolve({...data,tag:'older',text:'older results'});
    }
  });
  const pending=run(t);
  $('earlier').onclick();$('earlier').onclick();
  assert.equal($('earlier').disabled,true);
  resume();await pending;await tick();
  assert.deepEqual(calls,[320,820]);
  assert.equal($('earlier').hidden,true);
  assert.equal($('matchChat').hidden,false);
  assert.equal(painted.at(-1),'older results');
});
test('menu and blank redraws cannot erase a reply in a terminal-only chat or take over scrolling',async()=>{
  const {view,t,painted,scroll}=chatHarness(()=>({unavailable:true,reason:'session'}));
  await view.enter(t);
  const frame=runInNewContext(read('ui/reading.js')+'\nReader.frame',{tr:zh=>zh});
  view.receive(t,frame('● first reply',t.pane));
  for(const text of ['','✻ Compacting conversation… (1s)','❯ 1. Yes\n  2. No\nEnter to confirm'])
    view.receive(t,frame(text,t.pane));
  assert.equal(painted.at(-1),'first reply');
  scroll(50);view.receive(t,frame('● later reply',t.pane));
  assert.equal(painted.at(-1),'first reply');assert.equal(t.paused,true);
});
test('finding text still counts and closes on a macOS without highlight ranges', () => {
  const navigation=read('ui/navigation.js');
  const nodes={},$=id=>nodes[id]??={hidden:false,value:'',focus(){},select(){}};
  $('findBar').hidden=true;
  const text={data:'gpu 0, GPU 1',parentElement:{closest:()=>null}};
  const rect={top:0,bottom:0,left:0,right:0,height:0,width:0};
  $('transcript').getBoundingClientRect=()=>rect;$('transcript').scrollTop=0;
  let step=0;
  const find=runInNewContext(navigation.slice(navigation.indexOf('const ChatFind='),navigation.indexOf('(()=>{\n  const box='))+'\nChatFind',{
    $,CSS:{},NodeFilter:{SHOW_TEXT:4},tr:zh=>zh,modalOpen:()=>false,selectedOutput:()=>false,setTimeout,clearTimeout,
    window:{getSelection:()=>({})},document:{createTreeWalker:()=>(step=0,{get currentNode(){return text},nextNode:()=>!step++})},
    Range:class{setStart(){this.startContainer=text}setEnd(){}getBoundingClientRect(){return rect}}
  });
  find.open();
  $('findText').value='gpu';find.refresh();
  assert.equal($('findCount').textContent,'1 / 2');
  $('findDown').onclick();
  assert.equal($('findCount').textContent,'2 / 2');
  find.close();
  assert.equal($('findBar').hidden,true);
});
test('sign-in zoom defaults to 125% and stays independent of the workspace', () => {
  const navigation=read('ui/navigation.js');
  const start={hidden:false}, saved=new Map(), sent=[], notices=[];
  let receive, press;
  const zoom=runInNewContext(navigation.slice(navigation.indexOf('const PageZoom='))+'\nPageZoom', {
    $:()=>start, mod:()=>true, notify:value=>notices.push(value),
    localStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)},
    document:{addEventListener:(_,fn)=>{press=key=>fn({key,preventDefault(){},stopPropagation(){}})}},
    web:{
      addEventListener:(_,fn)=>{receive=zoom=>fn({data:{zoom}})},
      postMessage:({factor})=>{sent.push(factor);receive(factor)}
    }
  });
  assert.deepEqual(sent,[1.25]);
  start.hidden=true;zoom.sync();zoom.sync();
  assert.deepEqual(sent,[1.25,1]);
  assert.deepEqual(notices,[]);
  receive(1.5);
  assert.equal(saved.get('panedesk.zoom'),1.5);
  start.hidden=false;zoom.sync();press('-');
  assert.equal(saved.get('panedesk.startZoom'),1.1);
  start.hidden=true;zoom.sync();
  assert.equal(sent.at(-1),1.5);
  press('0');
  start.hidden=false;zoom.sync();
  assert.equal(sent.at(-1),1.1);
  press('0');
  assert.equal(saved.get('panedesk.zoom'),1);
  assert.equal(saved.get('panedesk.startZoom'),1.25);
});

test('the connection view distinguishes waiting, retrying, cancellation and a usable session', () => {
  const s={name:'Atlas',online:false,attempts:0,panes:[],connecting:true};
  assert.equal(ui.connectionView(s).pose,'connecting');
  s.connecting=false;s.retry=10;s.attempts=2;s.error='offline';
  assert.equal(ui.connectionView(s).pose,'retry');
  assert.match(ui.connectionView(s).title,/Atlas.*2\/3/);
  s.retry=null;
  assert.equal(ui.connectionView(s).pose,'fail');
  s.canceled=true;s.error='';
  assert.equal(ui.connectionView(s).pose,'info');
  s.online=true;s.canceled=false;
  assert.equal(ui.connectionView(s).pose,'ready');
  assert.notEqual(ui.connectionView(s,true).pose,'ready');
  const en=evaluate((zh,text)=>text);
  assert.equal(en.connectionView(s).title,'Connected to Atlas');
  assert.match(en.connectionView(s).text,/No tmux sessions/);
  s.panes.push({});
  assert.match(en.connectionView(s).text,/sidebar/);
});

test('verification and setup portraits reflect the action, including repeated prompts', () => {
  for(const [kind,pose] of Object.entries({host:'trust',password:'secret',passphrase:'secret',code:'code',other:'code'}))
    assert.equal(ui.loginView(kind,false)[0],pose);
  assert.equal(ui.loginView('password',true)[0],'retry');
  assert.equal(ui.loginView('host',true)[0],'trust');
  assert.equal(ui.setupPose({}),'setup');
  assert.equal(ui.setupPose({busy:'check'}),'connecting');
  assert.equal(ui.setupPose({busy:'install'}),'working');
  assert.equal(ui.setupPose({message:'download failed'}),'retry');
  assert.equal(ui.setupPose({skipped:true,message:'download failed'}),'info');
});

test('ssh prompts open the right kind of question', () => {
  const host = ui.loginQuestion("The authenticity of host '[gpu.example.com]:2222 ([192.0.2.7]:2222)' can't be established.\nED25519 key fingerprint is SHA256:AbC/123+x.\nThis key is not known by any other names\nAre you sure you want to continue connecting (yes/no/[fingerprint])? ");
  assert.deepEqual([host.kind, host.host, host.print], ['host', '[gpu.example.com]:2222 ([192.0.2.7]:2222)', 'SHA256:AbC/123+x']);
  for (const prompt of ["root@gpu.example.com's password: ", '(root@gpu.example.com) Password: ']) {
    const q = ui.loginQuestion(prompt);
    assert.deepEqual([q.kind, q.account], ['password', 'root@gpu.example.com']);
  }
  const key = ui.loginQuestion("Enter passphrase for key 'C:\\Users\\me/.ssh/id_ed25519': ");
  assert.deepEqual([key.kind, key.file], ['passphrase', 'id_ed25519']);
  for (const prompt of ['(u@h) Verification code: ', 'One-time password (OATH) for `u\': ', 'Duo two-factor login', '请输入动态口令：']) {
    assert.equal(ui.loginQuestion(prompt).kind, 'code', prompt);
  }
  assert.equal(ui.loginQuestion('Continue? ').kind, 'other');
});

test('the Python command fits the account and unknown systems get none', () => {
  assert.equal(ui.pythonCommand('apt-get', false), 'sudo apt-get update && sudo apt-get install -y python3');
  assert.equal(ui.pythonCommand('dnf', true), 'dnf install -y python3');
  assert.equal(ui.pythonCommand('', true), '');
});

test('remote.sh survives being joined into one single-quoted argument', () => {
  const lines = read('remote/remote.sh').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  assert.ok(lines.length > 10);
  for (const line of lines) {
    assert.ok(!line.includes("'"), line);
    assert.ok(!/\\"/.test(line) && !line.endsWith('\\'), line);
    assert.match(line, /(?:;|\{|&&|\bthen|\bdo)$/, line);
  }
});
