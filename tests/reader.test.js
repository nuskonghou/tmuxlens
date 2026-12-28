'use strict';

// Run with node tests/reader.test.js. All inputs are synthetic terminal screens.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'src', 'ui', 'reading.js'), 'utf8');
test('inline comparisons and short indices in prose leave names and paths alone', () => {
  const {inlineMath}=runInNewContext(source+'\nReader');
  const matches=inlineMath('两层 q_φ ≈ P ≈ Q，时间 m_t、矩阵 B_ij 和 x_{12}。');
  assert.deepEqual(Array.from(matches,e=>e.original),['q_φ ≈ P ≈ Q','m_t','B_ij','x_{12}']);
  assert.equal(matches[0].value.trim(),'q_\\varphi  \\approx  P \\approx  Q');
  assert.equal(matches[2].value,'B_{ij}');
  assert.equal(inlineMath('model_v2 train_loss B_ij.csv /tmp/m_t my_path P_32_test').length,0);
});
test('the active onboarding menu and slash results are separated from older replies', () => {
  const {interaction}=runInNewContext(source+'\nReader');
  const trust=interaction('Trust this folder?\n❯ 1. Yes, I trust this folder\n  2. No\n\nEnter to confirm · Esc to cancel');
  assert.equal(trust.rows[trust.selected],'❯ 1. Yes, I trust this folder');
  const theme=interaction('Choose a theme\n  1. Dark\n❯ 2. Light');
  assert.equal(theme.selected,1);
  assert.equal(interaction('› 1. Update docs\n  2. Run tests\n\n• Done'),null);
  assert.equal(interaction('› 1. Yes\n  2. No\nEnter to confirm\n\n• Finished.\n› Ask Codex to do anything\n? for shortcuts'),null);
  const screen='• Hello\n› /mo\n❯ /model   Choose a model\n  /more   Extra';
  const commands=interaction(screen,true);
  assert.equal(commands.body,'• Hello');
  assert.match(commands.rows[commands.selected],/model/);
  assert.equal(interaction('• Run this file:\n  /tmp/example.txt only',true),null);
});
test('model and effort follow live Codex choices across a cursor change',()=>{
  const {frame}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  const pane={agent:'Codex'};
  const screen='• Earlier reply\n\nSelect Model and Effort\n\n› 1. custom-a (current)   Fast\n  2. custom-b   Extended context\n\n  Press enter to select reasoning effort, or esc to dismiss.';
  const first=frame(screen,pane),next=frame(screen.replace('› 1','  1').replace('  2','› 2'),pane);
  assert.equal(first.menu.choice.kind,'model');
  assert.equal(first.menu.choice.key,next.menu.choice.key);
  assert.equal(next.menu.choice.index,1);
  assert.deepEqual(Array.from(first.menu.choice.rows,r=>[r.label,r.detail].join('|')),['custom-a (current)|Fast','custom-b|Extended context']);
  assert.equal(first.rows.length,1);
  assert.equal(first.rows[0].text,'Earlier reply');
  const second=frame('Select Reasoning Level for custom-b\n  1. Low\n› 2. Medium (current)\n  3. High\nEnter to confirm · Esc to go back',pane);
  assert.equal(second.menu.choice.kind,'effort');
  assert.equal(second.menu.choice.index,1);
});
test('Claude model controls, ANSI-highlighted options, and permission context',()=>{
  const {interaction}=runInNewContext(source+'\nReader');
  const model=interaction('Select model\n  Switch between models.\n\n ❯ 1. Default ✔   Balanced\n   2. Other    Longer context\n\n Effort: high  ← → to adjust\n Enter to confirm · Esc to exit');
  assert.equal(model.choice.kind,'model');
  assert.equal(model.choice.rows[1].detail,'Longer context');
  assert.equal(model.choice.adjust,true);
  const list=interaction('Choose a theme\n  Light\n  \x1b[7mDark\x1b[0m\nEnter to confirm');
  assert.equal(list.choice,undefined);
  assert.equal(list.rows[list.selected],'  Dark');
  const permission='• Earlier\n────────\nWould you like to run the following command?\n\n  Reason: inspect the directory\n\n  $ ls -l\n\n› 1. Yes, proceed (y)\n  2. No (esc)\nPress enter to confirm or esc to cancel';
  const choice=interaction(permission).choice;
  assert.equal(choice.kind,'question');
  assert.match(choice.context,/Reason:[^]*\$ ls -l/);
  assert.doesNotMatch(choice.context,/Earlier/);
  assert.notEqual(choice.key,interaction(permission.replace('ls -l','ls -a')).choice.key);
  assert.equal(interaction(permission+'\n• Finished\n› Ask Codex to do anything\n? for shortcuts'),null);
  assert.equal(interaction('• Example\n  ~~~\n'+permission),null);
});
// Screens of Codex 0.180 and Claude Code 2.1.358 with their colors, made with a local stand-in for the models.
const prompts=JSON.parse(readFileSync(join(__dirname,'prompts.json'),'utf8'));
// Codex shows the cursor in its input line only while no menu is open.
const cursorOf=name=>['codex-start','codex-mention','codex-agents-left'].includes(name)?prompts[name].findLastIndex(l=>l.includes('›')):null;
function screenOf(name,expectModel=false){
  const {frame}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  return frame(prompts[name].join('\n'),{agent:name.startsWith('codex')?'Codex':'Claude'},false,expectModel,cursorOf(name));
}
const labels=choice=>Array.from(choice.rows,r=>r.label);
test('approval prompts of both programs show the command, every answer and room for a note',()=>{
  const bash=screenOf('claude-bash').menu.choice;
  assert.equal(bash.approval,true);
  assert.equal(bash.index,0);
  assert.equal(bash.rows.length,4);
  assert.equal(bash.keys.amend,true);
  assert.equal(bash.blocks.find(b=>b.code).text,'touch qa-file && rm -f qa-file');
  assert.equal(bash.blocks.at(-1).text,'Do you want to proceed?');
  assert.equal(screenOf('claude-bash-typed').menu.choice.keys.amend,false);
  const write=screenOf('claude-write').menu.choice;
  assert.equal(write.approval,true);
  assert.match(write.blocks.find(b=>b.code).text,/print\("world"\)/);
  const plan=screenOf('claude-plan').menu.choice;
  assert.equal(plan.approval,true);
  assert.match(plan.blocks.find(b=>b.code).text,/Write a summary/);
  assert.equal(plan.rows.at(-1).input,true);
  const codex=screenOf('codex-bash').menu.choice;
  assert.equal(codex.approval,true);
  assert.equal(codex.blocks.find(b=>b.code).text,'touch /tmp/qa-file');
  assert.equal(codex.rows.length,3);
});
test('the questions of Claude at its start have rows without numbers',()=>{
  const trust=screenOf('claude-trust').menu.choice,auto=screenOf('claude-auto').menu.choice;
  assert.deepEqual(labels(trust),['No, exit','Yes, I trust this folder']);
  assert.deepEqual([trust.index,trust.approval,auto.approval],[0,true,true]);
  assert.match(trust.context,/^Trust this folder\?[^]*\/tmp\/example/);
  assert.deepEqual(labels(auto),['Yes, set auto mode as my default permission mode','No, keep manual mode']);
});
test('a blinking dot and running tools never change which rows are answers',()=>{
  const {frame}=runInNewContext(source+'\nReader',{tr:zh=>zh}),rule='\x1b[38;5;245m'+'─'.repeat(40)+'\x1b[39m';
  const read=(agent,lines)=>{const f=frame(lines.join('\n'),{agent},false,false,null);return [Array.from(f.rows,r=>r.type+':'+r.text.replace(/\n/g,'|')).join(' '),!!f.activity]};
  // Claude: the dot of a running tool is gray and goes away twice a second. The text beside it can be anything.
  const claude=dot=>read('Claude',['❯ 写交接','','\x1b[38;5;16m●\x1b[39m 先看项目。','','  \x1b[38;5;240mRead \x1b[1m2\x1b[0m\x1b[38;5;240m files, ran \x1b[1m2\x1b[0m\x1b[38;5;240m shell commands\x1b[39m','',
    '\x1b[38;5;16m●\x1b[39m 接着核对版本。','','\x1b[38;5;240m'+dot+'\x1b[39m Check the version · 2s','\x1b[38;5;240m  ⎿  $ sleep 5; python3 --version (3s)','\x1b[39m','\x1b[38;5;174m✻\x1b[39m Pondering… (9s · esc to interrupt)','',rule,'❯ ',rule,'  ⏸ manual mode on · esc to interrupt']);
  assert.deepEqual(claude('●'),claude(' '));
  assert.match(claude(' ')[0],/^user:写交接 reply:先看项目。 tool:Read 2 files, ran 2 shell commands reply:接着核对版本。 tool:Check the version/);
  assert.equal(claude(' ')[1],true);
  // Codex: a command that runs adds notes to the status line and a row of its own.
  const codex=(tool,note)=>read('Codex',['› 写交接','','\x1b[2m•\x1b[0m 先看项目。','','\x1b[2m    ▸ '+tool+'\x1b[0m','','\x1b[1m\x1b[38;2;128;128;128m•\x1b[0m \x1b[2mWorking\x1b[0m \x1b[2m(4s • \x1b[0;1mesc\x1b[0;2m to interrupt)'+note+'\x1b[0m','',
    '─'.repeat(40),'› \x1b[2mAsk Codex to do anything\x1b[0m','─'.repeat(40),'  GPT-6.3 Astra default · ~/project']);
  assert.deepEqual(codex('Running sleep 3; ls',' · 1 background terminal running · /ps to view · /stop to close'),['user:写交接 reply:先看项目。 tool:Running sleep 3; ls',true]);
  assert.deepEqual(codex('Ran 2 commands',''),['user:写交接 reply:先看项目。 tool:Ran 2 commands',true]);
});
test('questions keep descriptions apart from answers and find tabs, checkboxes and free text',()=>{
  const single=screenOf('claude-single').menu.choice;
  assert.deepEqual(labels(single).slice(0,3),['Training','Evaluation','Testing']);
  assert.equal(single.rows[1].detail,'Check evaluation summaries.');
  assert.equal(single.rows.at(-1).input,true);
  assert.equal(single.approval,false);
  assert.notEqual(screenOf('claude-single-typed').menu.choice.rows.at(-1).typed,'');
  const multi=screenOf('claude-multi').menu.choice;
  assert.equal(multi.multi,true);
  assert.equal(multi.rows[0].checked,false);
  assert.equal(multi.rows.at(-1).action,true);
  assert.equal(multi.rows.at(-2).detail,'');
  const second=screenOf('claude-two-second').menu.choice;
  assert.deepEqual(Array.from(second.tabs,t=>[t.label,t.done,t.current].join()),['Reports,true,false','Format,false,true','Submit,false,false']);
  assert.deepEqual(labels(screenOf('claude-two-review').menu.choice),['Submit answers','Cancel']);
  const long=screenOf('claude-long-narrow').menu.choice;
  assert.match(long.rows[0].detail,/其余文件保持不变，之后再单独处理。.*完整显示出来。$/);
  const codex=screenOf('codex-single').menu.choice;
  assert.equal(codex.keys.notes,true);
  assert.equal(codex.rows[0].detail,'Check training logs.');
  const typed=screenOf('codex-single-typed').menu.choice;
  assert.equal(typed.notes.text,'my own');
  assert.equal(typed.index,0);
  const {progress}=screenOf('codex-two-second').menu.choice;
  assert.deepEqual([progress.at,progress.of],[2,2]);
});
test('menus of slash commands get no popup, not even in a window on top of the chat',()=>{
  const {interaction}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  for(const name of ['codex-permissions','codex-review','codex-memories','codex-full-access','codex-full-access-narrow','codex-window','codex-window-delete']){
    const {menu}=screenOf(name);
    assert.ok(menu.rows.some(r=>/^\s*› 1\. /.test(r)),name);
    assert.equal(menu.choice,undefined,name);
  }
  assert.match(screenOf('codex-permissions').menu.rows[0],/Update Model Permissions/);
  // A window over the input line and one in the middle of a full screen read the same.
  for(const name of ['codex-full-access','codex-window']){
    const {rows,selected}=screenOf(name).menu;
    assert.equal(rows[0].trim(),'Enable full access?');assert.match(rows[selected],/^› 1\. Yes/);
    assert.equal(rows.at(-1).trim(),'enter select · esc back');
  }
  // The conversation ends above the window.
  const {rows}=screenOf('codex-full-access');
  assert.ok(rows.some(r=>/第二步/.test(r.text))&&rows.every(r=>!/full access|GPT-/i.test(r.text)));
  assert.ok(screenOf('codex-window-delete').rows.every(r=>!/Delete this|GPT-/.test(r.text)));
  // An input line left in the scrollback is no sign of a window.
  const older=prompts['codex-start'].concat(prompts['codex-bash']).join('\n'),{frame}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  assert.equal(frame(older,{agent:'Codex'},false,false,null).menu.choice.approval,true);
  for(const name of ['codex-start','codex-mention','codex-agents-left'])assert.equal(screenOf(name).menu,null,name);
  assert.equal(interaction('Do you trust the files in this folder?\n❯ 1. Yes\n  2. No\nEnter to confirm').choice.approval,true);
});
test('model and effort pickers of both programs stay readable at every level',()=>{
  const model=screenOf('claude-model',true).menu.choice;
  assert.equal(model.kind,'model');
  assert.equal(model.adjust,true);
  assert.equal(model.keys.session,true);
  assert.equal(model.rows.length,5);
  // The highest level has a different mark and a warning below it.
  const max=screenOf('claude-model-max',true).menu.choice;
  assert.equal(max.effort,'Max effort');
  assert.match(max.note,/^May use excessive tokens/);
  assert.equal(max.rows.length,5);
  const scale=screenOf('claude-effort',true).menu.choice;
  assert.equal(scale.scale,true);
  assert.deepEqual(labels(scale),['low','medium','high','xhigh','max']);
  assert.ok(scale.toggle);
  const scrolled=screenOf('codex-model-scrolled',true).menu.choice;
  assert.equal(scrolled.kind,'model');
  assert.equal(scrolled.more.up,true);
  assert.equal(scrolled.rows.length,8);
  const effort=screenOf('codex-effort',true).menu.choice;
  assert.equal(effort.kind,'effort');
  assert.equal(labels(effort).at(-1),'More reasoning…');
});
test('the text sent along with a key ends the screen, so the bridge can compare it',()=>{
  for(const [name,lines] of Object.entries(prompts)){
    const choice=screenOf(name,/model|effort/.test(name)).menu?.choice;
    if(!choice)continue;
    const plain=lines.map(l=>l.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]/g,'').trimEnd()).join('\n').trimEnd();
    assert.ok(plain===choice.tail||plain.endsWith('\n'+choice.tail),name);
  }
});
test('idle screens have no menu, no leftover prompt and no notices in the conversation',()=>{
  const claude=screenOf('claude-idle'),codex=screenOf('codex-start');
  assert.equal(claude.menu,null);
  assert.equal(codex.menu,null);
  assert.equal(claude.draft+codex.draft,'');
  assert.deepEqual(Array.from(claude.rows,r=>r.type),['splash']);
  assert.ok(codex.rows.every(r=>r.type!=='user'&&!/for shortcuts/.test(r.text)));
  assert.equal(codex.rows.filter(r=>r.type==='splash').length,1);
});
test('text left in the remote composer is reported as a draft, not as a sent message',()=>{
  const {frame}=runInNewContext(source+'\nReader',{tr:zh=>zh}),rule='─'.repeat(40);
  const codex=frame(`• Done\n\n${rule}\n› half a thought\n${rule}\n  gpt high · ~/project\n  ? for shortcuts`,{agent:'Codex'});
  assert.equal(codex.draft,'half a thought');
  assert.ok(codex.rows.every(r=>r.type!=='user'));
});
test('only a verified status line labels the model trigger and multi-select is explicit',()=>{
  const {frame,interaction}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  const pane={agent:'Codex'};
  const title='custom-llm high · ~/project · current task';
  assert.equal(frame('› Ask Codex to do anything\n'+title+'\n? for shortcuts',pane).model,'custom-llm high');
  assert.equal(frame('• '+title,pane).model,'');
  const menu=interaction('Which files?\n❯ 1. [ ] notes\n  2. [x] plan\nSpace to toggle · Enter to submit');
  assert.equal(menu.choice.multi,true);
  const effort=interaction('Select model\n❯ 1. Default\n  2. Fast\n\n  ◐ Medium effort (default) · ← → to adjust\nEnter to confirm · Esc to exit');
  assert.equal(effort.choice.rows[1].label,'Fast');
  assert.equal(effort.choice.adjust,true);
});
test('the input line of each program is told apart from its menus',()=>{
  const {atPrompt}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  const home=name=>atPrompt(prompts[name].join('\n'),name.startsWith('codex')?'Codex':'Claude',cursorOf(name));
  for(const name of Object.keys(prompts))assert.equal(home(name),['claude-idle','claude-context','codex-start','codex-agents-left'].includes(name),name);
  // A second line of a draft holds the cursor too. A text field elsewhere is not the input line.
  const draft='─'.repeat(40)+'\n› one\n  two\n'+'─'.repeat(40)+'\n  GPT-6.3 Astra · /tmp/example';
  assert.equal(atPrompt(draft,'Codex',2),true);
  assert.equal(atPrompt(draft,'Codex',4),false);
  assert.equal(atPrompt('  Name\n'+draft,'Codex',0),false);
  const rule='─'.repeat(40),tail='\n  ⏸ manual mode on · ? for shortcuts';
  assert.equal(atPrompt(rule+'\n❯ half a message\n  second line\n'+rule+tail,'Claude'),true);
  assert.equal(atPrompt(rule+'\n❯ /config\n'+rule+'\n  /config   Open settings','Claude'),false);
  // A custom status line takes the place of the usual hints.
  assert.equal(atPrompt('● Done\n\n'+rule+'\n❯ \n'+rule+'\n  main · 42% left','Claude'),true);
  assert.equal(atPrompt('╭'+rule+'╮\n│ >                                      │\n╰'+rule+'╯\n  ? for shortcuts','Claude'),true);
  assert.equal(atPrompt('user@node:~$','Claude'),false);
});
test('the model and effort come from the names and reports of Claude Code',()=>{
  const {modelName,applyModel,modelLabel,messages}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  for(const [id,name] of [['claude-opus-5-6','Opus 5.6'],['claude-sonnet-4-20250514','Sonnet 4'],['us.anthropic.claude-opus-4-1-20250805-v1:0','Opus 4.1'],
    ['claude-3-5-haiku-20241022','Haiku 3.5'],['claude-opus-5-6[1m]','Opus 5.6 1M'],['Opus 5.6 (1M context)','Opus 5.6 (1M context)'],['glm-5','glm-5']])assert.equal(modelName(id),name);
  const says=(text,known=null)=>modelLabel(applyModel(known,text));
  assert.equal(says('Set model to `Opus 5.6` and saved as your default for new sessions · `max` effort for this session only'),'Opus 5.6 max');
  assert.equal(says('Set model to Sonnet 5.6 for this session only with high effort'),'Sonnet 5.6 high');
  assert.equal(says('Set model to Default (Opus 4.6 · Most capable for complex work)'),'Opus 4.6');
  assert.equal(says('Set model to \n opus (claude-opus-4-6)'),'Opus 4.6');
  // The effort of the previous model says nothing about the next one.
  const before={name:'Opus 5.6',effort:'max'};
  assert.equal(says('Set model to Haiku 5.5 for this session only',before),'Haiku 5.5');
  assert.equal(says('Set effort level to low (this session only): Quick',before),'Opus 5.6 low');
  assert.equal(says('Set Auto-compact to off',before),'Opus 5.6 max');
  assert.equal(modelLabel(applyModel(null,' ▐▛███▛█   Claude Code v2.1.358\n▝▜██████▀  Opus 5.6 with high effort · Claude Max','splash')),'Opus 5.6 high');
  assert.equal(modelLabel(applyModel(null,'▐▛███▛█   Claude Code v2.1.358\n▝▜██████▀  Opus 5.6 · API Usage Billing','splash')),'Opus 5.6');
  const rows=messages('❯ /model\n  ⎿  Set model to Sonnet 5.6 for this session\n     only with high effort\n\n❯ /config\n  ⎿  Set Auto-compact to off',{agent:'Claude'});
  assert.deepEqual(Array.from(rows,r=>r.type),['user','result','user','tool']);
});
test('command suggestions filter locally and include remote commands only once',()=>{
  const {commands}=runInNewContext(source+'\nReader',{tr:(zh,en)=>en});
  const rows=['❯ /mo',' /model  Current model','\x1b[32m› /more:tools  Custom plugin\x1b[0m',' /more:tools  Custom plugin','/src/bin/test  path'];
  assert.deepEqual(Array.from(commands('Claude','/mo',rows),v=>v.name),['/model','/more:tools']);
  assert.equal(commands('Claude','/context')[0].description,'Context usage');
  assert.equal(commands('Codex','/context').length,0);
  assert.equal(commands('Codex','/review')[0].name,'/review');
  assert.equal(commands('Codex','/path/file').length,0);
  // The start of a later word counts too, after every name that starts with it.
  assert.deepEqual(Array.from(commands('Claude','/re',[' /lab-review  Review']),v=>v.name).slice(-1),['/lab-review']);
  assert.equal(commands('Codex','/effort').length,0);
  assert.equal(commands('Claude','/eff')[0].name,'/effort');
});
test('a menu does not take the author, quoted prompts, or ordinary help text with it',()=>{
  const {frame}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  const p={agent:'Claude'};
  const answer='● 说明如下\n  请按 Enter to confirm\n  再按 Esc to cancel';
  assert.equal(frame(answer,p).menu,null);
  assert.equal(frame('❯ Show me how\n'+answer,p).menu,null);
  assert.equal(frame('● 代码示例\n  ~~~\n  ❯ 1. Yes\n  Enter to confirm\n  ~~~',p).menu,null);
  const view=frame('● 请选择\n  ❯ 1. Yes\n    2. No\n  Enter to confirm · Esc to cancel',p);
  assert.equal(view.rows[0].text,'请选择');
  assert.equal(view.rows[0].type,'reply');
  assert.equal(view.menu.selected,0);
  assert.equal(view.menu.rows.length,3);
});
test('the reader keeps progress out of Markdown regardless of the spinner label or wrapping',()=>{
  const {frame}=runInNewContext(source+'\nReader',{tr:zh=>zh});
  const p={agent:'Claude'};
  for(const glyph of '·✢✳✶✻✽'){
    const screen='● 正文\n'+glyph+' Summarizing context (2/4)… (1m 2s · ↓\n  6.7k tokens · esc to interrupt)';
    const f=frame(screen,p);
    assert.equal(f.rows.length,1);
    assert.equal(f.rows[0].text,'正文');
    assert.equal(f.activity,'Summarizing context (2/4)…');
  }
  const codex=frame('• Answer\n• Working (12s • esc to interrupt)',{agent:'Codex'});
  assert.equal(codex.activity,'Working…');
  assert.equal(codex.rows.length,1);
  assert.equal(frame('Unmarked screen fragment',p).rows[0].type,'fragment');
  assert.equal(frame('● 正文\n  ~~~\n  · Compacting conversation… (1s)\n  ~~~',p).activity,'');
});
function loadReader(en) {
  const { messages } = runInNewContext(source + '\nReader', {
    I18n: { en }, tr: (zh, english) => en ? english : zh
  }, { filename: 'reading.js' });
  // Use local arrays so strict comparisons don't depend on the VM's prototypes.
  return (agent, screen) => Array.from(messages(screen, { agent }), b => [b.type, b.text]);
}
const parse = loadReader(false);

test('streaming keeps the same reply header and copies the latest body; prepending preserves duplicate replies',async()=>{
  // Only model node identity and ordering. Markdown itself runs in WebView2.
  class Node {
    constructor(tag,cls=''){this.tag=tag;this.className=cls;this.children=[]}
    get childNodes(){return this.children}
    get firstChild(){return this.children[0]}
    get lastElementChild(){return this.children.at(-1)}
    get nextSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1]}
    append(...nodes){for(const n of nodes)this.insertBefore(n,null)}
    remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null}
    insertBefore(node,before){
      node.remove();
      this.children.splice(before?this.children.indexOf(before):this.children.length,0,node);
      node.parent=this;
    }
    querySelectorAll(){return []}
    classList={add(){}};
  }
  let copied;
  const output=new Node('output');
  const {paint}=runInNewContext(source+'\nReader',{
    $:()=>output,tr:zh=>zh,program:p=>p.agent,el:(tag,cls)=>new Node(tag,cls),
    mark:()=>new Node('svg'),action:(_,__,onclick)=>Object.assign(new Node('button'),{onclick}),
    crypto:{randomUUID:()=>''},local:async(_,data)=>{copied=data.text},notify(){}
  });
  const p={agent:'Claude'},row=(text,id)=>({type:'reply',text,id});
  paint([row('开始')],p);
  const heading=output.firstChild.firstChild;
  for(let i=0;i<50;i++)paint([row('开始 '+i)],p);
  assert.equal(output.firstChild.firstChild,heading);
  await heading.lastElementChild.onclick();
  assert.equal(copied,'开始 49');
  paint([row('重复','20'),row('重复','30')],p,'chat');
  const saved=output.firstChild;
  paint([row('重复','10'),row('重复','20'),row('重复','30')],p,'chat');
  assert.equal(output.children.length,3);
  assert.equal(output.children[1],saved);
  paint([row('重复','20')],p,'other-chat');
  assert.notEqual(output.firstChild,saved);
  paint([{...row('分析','pending'),provisional:true}],p,'chat');
  const preview=output.firstChild.firstChild;
  paint([{...row('分析中','known-prompt'),provisional:true}],p,'chat');
  paint([row('分析结果','130')],p,'chat');
  assert.equal(output.firstChild.firstChild,preview);
  await preview.lastElementChild.onclick();
  assert.equal(copied,'分析结果');
  // The live line of running tools keeps its place while its text changes.
  const tool=text=>({type:'tool',text,id:'live/130/0',provisional:true});
  for(const text of ['Running ls','Ran ls','2 tool calls'])paint([row('分析结果','130'),tool(text)],p,'chat');
  assert.deepEqual(output.children.map(r=>r._block.text),['分析结果','2 tool calls']);
});

test('prompts fold by measured line height and preserve their text through expansion and resize',()=>{
  function el(tag,cls,text){
    const classes=new Set();
    return {tag,cls,textContent:text,clientWidth:210,hidden:false,
      classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name),contains:name=>classes.has(name)},
      append(body,button){this.body=body;body.nextElementSibling=button;this.button=button},
      setAttribute(k,v){this[k]=v},getBoundingClientRect(){return {top:10}}};
  }
  const fns=source.slice(source.indexOf('  function measurePrompts'),source.indexOf('  function createRow'));
  const {promptRow,measurePrompts}=runInNewContext(fns+'\n({promptRow,measurePrompts})',{
    el,tr:zh=>zh,$:()=>el('div'),getComputedStyle:()=>({lineHeight:'25.5px'})
  });
  const text='一段没有手动换行的文字'.repeat(100);
  const {body,button}=promptRow(text);
  body.scrollHeight=77;measurePrompts([body]);assert.equal(button.hidden,true);
  body.scrollHeight=102;measurePrompts([body]);assert.equal(button.hidden,false);
  assert.equal(button['aria-expanded'],'false');
  button.onclick();assert.equal(button['aria-expanded'],'true');
  button.onclick();assert.equal(button['aria-expanded'],'false');
  body.scrollHeight=51;measurePrompts([body]);assert.equal(button.hidden,true);
  assert.equal(body.textContent,text);
});

test('Codex keeps a submitted prompt but removes the live placeholder and wrapped footer', () => {
  const screen = '› Ask Codex to do anything\n• \x1b[1mDone\x1b[0m\n› Ask Codex to do anything\n' +
    'Model v1 · ~/demo · Title\n← for agents · ? for shortcuts\n⚠ 2 warnings ·\nf2 to view';
  assert.deepEqual(parse('Codex', screen), [['user', 'Ask Codex to do anything'], ['reply', 'Done']]);
});

test('Claude spinner frames produce a stable row without update notices', () => {
  const footer = '\n────────\n❯\n────────\n⏵⏵ auto mode on\n        ✔ Update installed · Restart\n        to update';
  for (const frame of ['· Thinking... (1s)', '✻ Thinking… (3s · 123 tokens)']) {
    assert.deepEqual(parse('Claude', frame + footer), [['activity', 'Thinking…']]);
  }
  assert.deepEqual(parse('Claude', '✻ Cooked for 3s' + footer), [['status', '✻ Cooked for 3s']]);
});

test('Claude compaction keeps a single activity row through every spinner frame', () => {
  const label='Compacting conversation…';
  const prefix='● 已确认实验结果。\n\n';
  const expected=[['reply','已确认实验结果。'],['activity',label]];
  for(const glyph of '·✢✳✶✻✽✦✴✺◦⠹*'){
    const frame=glyph+' '+label+' (1m 56s · ↓ 6.7k tokens)';
    assert.deepEqual(parse('Claude',frame),[['activity',label]]);
    assert.deepEqual(parse('Claude',prefix+frame+'\n────────\n❯\n────────\n? for shortcuts'),expected);
  }
  for(const frame of ['\x1b[2m·\x1b[0m Compacting conversation... (2m 1s · ↓ 7k tokens)',
    '✳️ Compacting conversation…\n  (2m 2s · ↓ 7.1k tokens)',
    '✻ Compacting conversation… (2m 3s ·\n  ↓ 7.2k tokens)']){
    assert.deepEqual(parse('Claude',prefix+frame),expected);
  }
  assert.deepEqual(parse('Claude','* Compacting conversation…'),[['reply','* Compacting conversation…']]);
  assert.deepEqual(parse('Claude','● Compacting conversation…'),[['reply',label]]);
  assert.deepEqual(parse('Claude','● 例子\n\n'+'~~~\n· Compacting conversation…\n~~~'),
    [['reply','例子\n\n~~~\n· Compacting conversation…\n~~~']]);
});

test('role-prefixed code and math protect prompt, tool and table lookalikes', () => {
  const screen = '› ```text\n  ● Bash(test)\n  › Ask Codex to do anything\n  ```\n' +
    '• $$\n  |a| = 1\n  |b| = 2\n  $$\n› next\n• ok';
  assert.deepEqual(parse('Codex', screen), [
    ['user', '```text\n● Bash(test)\n› Ask Codex to do anything\n```'],
    ['reply', '$$\n|a| = 1\n|b| = 2\n$$'], ['user', 'next'], ['reply', 'ok']
  ]);
});

test('Markdown and terminal tables retain their first row as the header', () => {
  const table = [['reply', '| x | y |\n| --- | --- |\n| 1 | 2 |']];
  assert.deepEqual(parse('Codex', '• | x | y |\n  | --- | --- |\n  | 1 | 2 |'), table);
  assert.deepEqual(parse('Claude', '● ┌───┬───┐\n  │ x │ y │\n  ├───┼───┤\n  │ 1 │ 2 │\n  └───┴───┘'), table);
});

test('permission choices stay visible and separate from unsent drafts', () => {
  const menu = '  1. Yes\n› 2. No\nPress enter to confirm or esc to cancel';
  assert.deepEqual(parse('Codex', menu), [['choices', menu]]);
  const composer = text => '────────\n❯ ' + text + '\n────────\n? for shortcuts';
  assert.deepEqual(parse('Claude', composer('1. Yes\n  2. No')), [['choices', '❯ 1. Yes\n  2. No']]);
  assert.deepEqual(parse('Claude', composer('draft')), [['draft', 'draft']]);
});

test('numbered requests beginning with action verbs remain user messages', () => {
  assert.deepEqual(parse('Codex', '› 1. 继续训练\n  2. 汇报结果\n\n• 开始执行'), [
    ['user', '1. 继续训练\n2. 汇报结果'], ['reply', '开始执行']
  ]);
  assert.deepEqual(parse('Codex', '› 1. Update the docs\n\n• Done'), [
    ['user', '1. Update the docs'], ['reply', 'Done']
  ]);
});

test('approval and update menus can appear without a keyboard hint', () => {
  for (const menu of ['› 1. Yes, continue', '› 1. Update now\n  2. Skip\n  3. Skip until next version']) {
    assert.deepEqual(parse('Codex', menu), [['choices', menu]]);
  }
  const approval = '❯ 1. 允许\n  2. 拒绝';
  assert.deepEqual(parse('Claude', approval), [['choices', approval]]);
});

test('a blank line inside tool output does not turn its closing fence into a new code block', () => {
  const screen = '• Ran cat example.md\n  └ ```sh\n    echo a\n\n    echo b\n    ```\n\n' +
    '• Read this first:\n    1. Open the file.';
  const blocks = parse('Codex', screen);
  assert.deepEqual(blocks.map(b => b[0]), ['tool', 'reply']);
  assert.match(blocks[0][1], /echo a\n\n +echo b\n +```$/);
  assert.match(blocks[1][1], /^Read this first:/);
});

test('switching UI language translates only the generated tool hint', () => {
  const screen = '❯ 连接\n● Bash(echo 终端)\n  ⎿  终端\n     … +7 lines (ctrl+o to expand)\n\n' +
    '● 我的服务器\n  • 重连\n  • 新建 tmux 会话';
  for (const [read, hint] of [[parse, '… 另有 7 行（见终端）'], [loadReader(true), '… 7 more lines (see terminal)']]) {
    assert.deepEqual(read('Claude', screen), [
      ['user', '连接'], ['tool', 'Bash(echo 终端)\n⎿  终端\n' + hint],
      ['reply', '我的服务器\n- 重连\n- 新建 tmux 会话']
    ]);
  }
});
