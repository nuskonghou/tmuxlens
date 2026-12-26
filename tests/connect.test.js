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

test('history clicks queue behind automatic refresh and keep the old scroll anchor', async () => {
  const js=read('ui/app.js');
  const app=js.slice(js.indexOf('function historyButton('),js.indexOf('setInterval(()=>poll(active)'));
  const active={server:{online:true},pane:{cmd:'codex',agent:'Codex'},lines:320,rev:0,tag:'last'};
  const table={earlier:{},transcript:{scrollTop:16,scrollHeight:680},latest:{},findBar:{hidden:true}};
  const calls=[];
  let resume;
  const poll=runInNewContext(app+'\npoll',{
    active,$:name=>table[name],document:{hidden:false},window:{getSelection:()=>({isCollapsed:true})},
    identity:()=>({}),tr:zh=>zh,updateTitle(){},inputState(){},paintMenu(){},notify(){},
    Reader:{interaction:()=>null,draw(){table.transcript.scrollHeight+=500}},
    pinned:()=>false,ChatFind:{refresh(){}},
    rpc:(_server,_op,q)=>{
      calls.push(q.lines);
      const data={history:620,command:'codex'};
      if(calls.length===1)return new Promise(resolve=>resume=()=>resolve(data));
      return Promise.resolve({...data,tag:'older',text:'older results'});
    }
  });
  const pending=poll(active);
  table.earlier.onclick();table.earlier.onclick();
  assert.equal(table.earlier.disabled,true);
  resume();await pending;await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[320,820]);
  assert.equal(table.transcript.scrollTop,516);
  assert.equal(table.earlier.disabled,true);
  assert.match(table.earlier.textContent,/tmux/);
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
