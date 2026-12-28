'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const source=readFileSync(join(__dirname,'../src/ui/terminal.js'),'utf8');
const Unicode11Addon=require('../vendor/unicode/lib/addon-unicode11.js');
const lines=(start,n)=>Array.from({length:n},(_,i)=>'row '+(start+i));
const tick=()=>new Promise(done=>setImmediate(done));

// Model only xterm's dimensions and writes; wheel events must never become
// remote keys. The actual tmux stream is exercised in test_terminal.py.
function harness(fetch,mac=false){
  let term,stream;
  const timers=new Set();
  function expire(){
    const [next]=timers;
    assert.ok(timers.delete(next));
    next();
  }
  const events={},calls=[],warnings=[],nodes={},wheels=[];
  const $=id=>nodes[id]??={classList:{add(){},remove(){},toggle(){}},style:{}};
  const area=$('terminalScroll'),host=$('terminalHost');
  Object.assign(area,{addEventListener:(k,f)=>events[k]=f,clientHeight:400,clientWidth:970});
  Object.defineProperty(area,'scrollHeight',{get:()=>parseFloat(host.style.paddingTop)+term.rows*20+parseFloat(host.style.paddingBottom)});
  class Terminal {
    constructor(options){term=this;this.options=options;this.unicode={register(){}};this.resize(options.cols,options.rows)}
    element={querySelector:()=>({getBoundingClientRect:()=>({left:0,top:0,height:this.rows*20,width:this.cols*9})})};
    resize(cols,rows){Object.assign(this,{cols,rows})}
    write(s,cb){this.last=s;cb?.()}
    onData(f){this.data=f}
    hasSelection(){return false}
    clearSelection(){} loadAddon(addon){addon.activate(this)} open(){} attachCustomKeyEventHandler(){} focus(){} blur(){}
  }
  const tab={server:{online:true,epoch:0},pane:{cmd:'bash'}};
  const ui=runInNewContext(source+'\nConsolePane',{
    $,mac,setText:(node,value)=>node.textContent=value,document:{getElementById:$,activeElement:{}},Terminal,TextEncoder,Unicode11Addon,
    ResizeObserver:class{observe(){}},devicePixelRatio:1,tr:zh=>zh,typingInUI:()=>false,identity:()=>({}),
    setTimeout:f=>{timers.add(f);return f},clearTimeout:f=>timers.delete(f),refresh(){},
    Recent:{touch(){}},notify:v=>warnings.push(v),rpc:async(_,op,q)=>{
      calls.push(op);
      if(op==='watch')stream=q.stream;
      if(op==='wheel'){wheels.push(q);return true}
      if(op==='scrollback')return fetch(q.before);
    }
  });
  ui.start(tab);
  const frame=data=>ui.frame(tab.server,{stream,w:90,h:24,x:0,y:23,cmd:'bash',visible:true,keep:0,...data});
  function scroll(top){area.scrollTop=top;events.scroll()}
  const wheel=events.wheel;
  events.wheel=e=>wheel({preventDefault(){},stopPropagation(){},...e});
  return {ui,tab,term,area,host,scroll,frame,calls,warnings,events,wheels,nodes,timers,expire};
}

test('a missing first screen retries once, then lets the user recover without sending input',async()=>{
  const {ui,term,frame,calls,nodes,timers,expire}=harness();
  await tick(); // watch acknowledged, but no screen
  expire();
  assert.deepEqual(calls,['watch','unwatch','watch']);
  frame({stream:1,lines:['old screen']});
  frame({keep:2,lines:['delta without first frame']});
  term.data('x\r');
  assert.equal(ui.isReady(),false);
  expire();
  assert.equal(nodes.termRetry.hidden,false);
  assert.equal(timers.size,0);
  assert.ok(!calls.includes('input'));
  nodes.termRetry.onclick();
  frame({lines:['ready']});
  assert.equal(ui.isReady(),true);
  assert.equal(nodes.termRetry.hidden,true);
  assert.equal(timers.size,0);
  assert.match(term.last,/ready/);
  term.data('x\r');
  assert.equal(calls.at(-1),'input');
});

test('stream errors and tab changes cancel the missing-screen timer',()=>{
  const {ui,tab,frame,nodes,timers}=harness();
  frame({error:'pane closed'});
  assert.equal(nodes.termState.textContent,'pane closed');
  assert.equal(nodes.termRetry.hidden,false);
  assert.equal(timers.size,0);
  ui.start(tab);
  ui.stop();
  assert.equal(timers.size,0);
});

test('Shell, Codex and Claude show only native pane output, never conversation records',async()=>{
  for(const [agent,cmd] of [['','bash'],['Codex','codex'],['Claude','claude']]){
    const {tab,frame,events,calls,term}=harness();
    Object.assign(tab.pane,{agent,cmd});
    const native=['  Ran 4 shell commands','● Summary','  ┌──────┬──────┐','  │ File │ Size │','  └──────┴──────┘','  notes.txt'];
    frame({alternate:1,cmd,lines:native,h:6,y:5});
    const first=term.last;
    for(let i=0;i<5;i++)events.wheel({deltaY:-100,stopPropagation(){}});
    await tick();
    assert.deepEqual(calls,['watch']);
    assert.equal(term.last,first);
    for(const row of native)assert.equal(first.split(row).length,2);
    frame({alternate:1,cmd,lines:['next'],h:1,y:0});
    assert.match(term.last,/next/);
  }
});

test('only a full-screen app reporting mouse support gets native wheel events at the edge',async()=>{
  const {frame,events,area,calls,wheels}=harness();
  const scroll=(deltaY,extra)=>events.wheel({deltaY,clientX:25,clientY:44,stopPropagation(){},...extra});
  frame({alternate:1,mouse:true,lines:lines(0,24)});
  area.scrollTop=50;scroll(-1);
  area.scrollTop=0;scroll(-1,{ctrlKey:true});scroll(-1);await tick();
  assert.equal(wheels.length,1);
  assert.equal(wheels[0].up,true);
  assert.equal(wheels[0].x,3);assert.equal(wheels[0].y,3);
  area.scrollTop=area.scrollHeight-area.clientHeight;
  scroll(1);await tick();assert.equal(wheels[1].up,false);
  frame({alternate:1,mouse:false,lines:['prompt']});area.scrollTop=0;scroll(-1);await tick();
  assert.deepEqual(calls,['watch','wheel','wheel']);
});

test('fast wheel bursts survive SSH latency, reverse immediately and stop at the shell',async()=>{
  const {frame,area,events,wheels,calls}=harness();
  const wheel=deltaY=>events.wheel({deltaY,clientX:960,clientY:150});
  frame({alternate:1,mouse:true,h:12,y:11,lines:lines(0,12)});
  area.scrollTop=0;
  for(let i=0;i<12;i++)wheel(-100);
  assert.equal(wheels.length,2);
  await tick();
  assert.deepEqual(wheels.map(q=>q.count),[1,1,10]);
  assert.equal(wheels[1].x,90);
  wheel(-100);wheel(-100);wheel(-100);wheel(100);await tick();
  assert.equal(wheels.at(-1).up,false);assert.equal(wheels.at(-1).count,1);
  wheel(-100);wheel(-100);wheel(-100);
  frame({alternate:0,mouse:false,lines:['shell']});
  const n=wheels.length;await tick();wheel(-100);
  assert.equal(wheels.length,n);
  assert.ok(!calls.includes('input'));
});

test('a Mac trackpad swipe adds up instead of sending one step per event',async()=>{
  const {frame,area,events,wheels}=harness(undefined,true);
  let now=0;
  async function swipe(deltaY,times,gap=16){
    const before=wheels.length;
    for(let i=0;i<times;i++){events.wheel({deltaY,clientX:25,clientY:44,timeStamp:now+=gap});await tick()}
    return wheels.slice(before).reduce((n,q)=>n+q.count,0);
  }
  frame({alternate:1,mouse:true,h:12,y:11,lines:lines(0,12)});
  area.scrollTop=0;
  assert.equal(await swipe(-6,60),6); // 360 px is 18 rows
  now+=500;
  assert.equal(await swipe(-1,1),1);  // a light touch answers at once
  assert.equal(await swipe(1,1),1);   // so does turning back
  assert.equal(wheels.at(-1).up,false);
  assert.equal(await swipe(4,3,300),3); // slow clicks of a mouse wheel
  assert.equal(await swipe(-600,1),10); // a fast flick stays proportional
});

test('a swipe that WebKit already scrolls is not scrolled twice',()=>{
  const {frame,area,events}=harness();
  frame({before:0,lines:lines(0,224)});
  area.scrollTop=2000;
  events.wheel({deltaY:-100,cancelable:false});
  assert.equal(area.scrollTop,2000);
  events.wheel({deltaY:-100,cancelable:true});
  assert.ok(area.scrollTop<2000);
});

test('both agents page native tmux rows without reformatting or reading chat logs',async()=>{
  for(const agent of ['Claude','Codex']){
    const {tab,frame,events,calls,term}=harness(()=>({before:0,lines:['\x1b[32mold text\x1b[0m'],anchor:['visible']}));
    const cmd=agent.toLowerCase();
    Object.assign(tab.pane,{cmd,agent});
    frame({cmd,before:1,lines:['visible'],h:1,y:0});
    events.wheel({deltaY:-10,stopPropagation(){}});await tick();
    assert.match(term.last,/\x1b\[32mold text\x1b\[0m.*visible/);
    assert.deepEqual(calls,['watch','scrollback']);
  }
});

test('a prepend or a tab restore cannot fetch another page without moving up',async()=>{
  const {tab,ui,frame,scroll,area,term,calls}=harness(before=>({
    before:before-200,anchor:lines(before,4),lines:lines(before-200,200)
  }));
  const data={before:400,lines:lines(400,224)};
  frame(data);scroll(20);await tick();
  const y=area.scrollTop;scroll(y);await tick();
  assert.equal(y,4020);assert.deepEqual(calls,['watch','scrollback']);
  ui.stop();ui.start(tab);frame(data);scroll(y);await tick();
  assert.equal(area.scrollTop,y);assert.match(term.last,/row 401/);
  assert.deepEqual(calls,['watch','scrollback','unwatch','watch']);
  scroll(5);await tick();assert.match(term.last,/row 200/);
  assert.equal(area.scrollTop,4005);
  scroll(0);assert.match(term.last,/row 0\x1b/);
});

test('warm scrollback survives bottom, new output, typing and switching tabs',async()=>{
  const {ui,tab,frame,scroll,area,term,calls,events}=harness(before=>({
    before:before-200,anchor:lines(before,4),lines:lines(before-200,200)
  }));
  frame({before:400,lines:lines(400,224)});
  const top=area.scrollTop;
  events.wheel({deltaY:-100});
  assert.ok(area.scrollTop<=top-120);
  scroll(700);await tick(); // two viewports of headroom, before hitting the edge
  scroll(40);await tick();
  const bottom=()=>scroll(area.scrollHeight-area.clientHeight);
  for(let i=0;i<3;i++){
    bottom();scroll(0);await tick();
    assert.equal(area.scrollHeight,624*20);
    assert.match(term.last,/row 0\x1b/);
  }
  frame({before:401,drop:1,keep:223,lines:['row 624']});
  term.data('a\r');
  assert.match(term.last,/row 624/);
  ui.stop();ui.start(tab);frame({before:401,lines:lines(401,224)});
  scroll(0);await tick();
  assert.match(term.last,/row 0\x1b/);
  assert.equal(area.scrollHeight,625*20);
  assert.equal(calls.filter(op=>op==='scrollback').length,2);
  bottom();frame({before:0,lines:['clear'],h:1,y:0});
  assert.ok(area.scrollHeight<=area.clientHeight);
  assert.match(term.last,/clear/);
});

test('a pending page can join both the frozen and the advancing screen',async()=>{
  let finish;
  const {frame,scroll,area,term,calls}=harness(()=>new Promise(resolve=>finish=resolve));
  frame({before:200,lines:lines(200,224)});
  scroll(50);
  frame({before:201,drop:1,keep:223,lines:['new output']});
  finish({before:0,lines:lines(0,200),anchor:lines(200,4)});
  await tick();
  assert.equal(area.scrollTop,4050);
  assert.equal(area.scrollHeight,424*20);
  scroll(area.scrollHeight-area.clientHeight);
  assert.match(term.last,/new output/);
  assert.equal(area.scrollHeight,425*20);
  scroll(0);await tick();
  assert.match(term.last,/row 0\x1b/);
  assert.deepEqual(calls,['watch','scrollback']);
});

test('a new watch with a different anchor discards the old prefix',async()=>{
  const {ui,tab,frame,scroll,area,term}=harness(()=>({
    before:0,lines:lines(0,200),anchor:lines(200,4)
  }));
  frame({before:200,lines:lines(200,224)});
  scroll(10);await tick();
  scroll(area.scrollHeight-area.clientHeight);
  ui.stop();ui.start(tab);
  frame({before:200,lines:lines(900,224)});
  assert.equal(area.scrollHeight,224*20);
  assert.match(term.last,/row 1123/);
});

test('leading SGR colors may be repeated at tmux capture boundaries',async()=>{
  const {frame,scroll,area,warnings}=harness(()=>({before:0,lines:lines(0,500),anchor:lines(500,4)}));
  frame({before:500,lines:['\x1b[32mrow 500',...lines(501,523)]});
  scroll(0);await tick();
  assert.deepEqual(warnings,[]);
  assert.equal(area.scrollHeight,1024*20);
});

test('scroll up beyond 3200 rows, keep the viewport anchored, then type into the live pane',async()=>{
  const {frame,scroll,area,host,term,calls,ui,tab}=harness(before=>({
    before:before-500,lines:lines(before-500,500),anchor:lines(before,4)
  }));
  frame({before:4000,lines:lines(4000,524)});
  for(let i=0;i<8;i++){
    scroll(20);scroll(20);
    await tick();
    assert.equal(area.scrollTop,10020);
    assert.ok(term.rows<=640);
  }
  scroll(0);
  assert.equal(area.scrollHeight,4524*20);
  assert.match(term.last,/row 0\x1b/);
  const old=term.last;
  frame({before:4001,drop:1,keep:523,lines:['latest']});
  assert.equal(term.last,old);
  scroll(46000);
  assert.ok(parseFloat(host.style.paddingTop)>0);
  assert.match(term.last,/row 2300\x1b/);
  ui.stop();ui.start(tab);
  frame({before:4001,lines:[...lines(4001,523),'latest']});
  assert.equal(area.scrollTop,46000);
  assert.match(term.last,/row 2300\x1b/);
  assert.equal(calls.filter(op=>op==='scrollback').length,8);
  assert.ok(!calls.includes('input'));
  term.data('command\r');
  assert.equal(calls.at(-1),'input');
  assert.match(term.last,/latest/);
  assert.equal(area.scrollHeight,4525*20);
  assert.ok(area.scrollTop>area.scrollHeight-area.clientHeight-20);
});

test('late pages, changing history, and full-screen programs do not mix old and live output',async()=>{
  let release;
  const {frame,scroll,term,area,calls,warnings,events}=harness(()=>new Promise(resolve=>release=resolve));
  frame({before:500,lines:lines(500,524)});
  scroll(0);scroll(area.scrollHeight-area.clientHeight);
  release({anchor:lines(500,4),lines:lines(0,500),before:0});await tick();
  assert.equal(area.scrollHeight,524*20);
  scroll(0);
  release({anchor:['different'],lines:['older'],before:499});await tick();
  assert.equal(warnings.length,1);
  assert.equal(area.scrollHeight,524*20);
  scroll(area.scrollHeight-area.clientHeight);
  frame({before:500,alternate:true,lines:['\x1b[32mcolored\x1b[39m\x1b]52;c;secret\x07',...lines(1,23)]});
  scroll(0);events.wheel({deltaY:-1,stopPropagation(){}});
  assert.match(term.last,/\x1b\[32mcolored/);
  assert.doesNotMatch(term.last,/secret/);
  assert.deepEqual(calls,['watch','scrollback','scrollback']);
});

test('a terminal delta inherits the previous color without processing unchanged lines',()=>{
  const {frame,term}=harness();
  let scanned=0;
  const prefix=Array.from({length:523},(_,i)=>({
    trim:()=>String(i),
    replace(...args){scanned++;return (i===522?'\x1b[32mgreen':String(i)).replace(...args)}
  }));
  frame({lines:[...prefix,'first']});
  assert.equal(scanned,term.rows-1);
  assert.ok(scanned<=160);
  scanned=0;
  frame({keep:523,lines:['second']});
  assert.equal(scanned,0);
  assert.match(term.last,/\x1b\[32msecond/);
  frame({keep:524,lines:[],x:5});
  assert.doesNotMatch(term.last,/second/);
  frame({keep:0,lines:['plain']});
  assert.match(term.last,/plain/);
  assert.doesNotMatch(term.last,/\x1b\[32m/);
});

test('tracking a moving full-screen cursor does not freeze the mirrored screen',()=>{
  const {frame,term,events}=harness();
  frame({alternate:true,h:70,y:40,lines:lines(0,70)});
  events.scroll();
  frame({alternate:true,h:70,y:42,lines:['updated',...lines(1,69)]});
  assert.match(term.last,/updated/);
});
