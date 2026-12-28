'use strict';
// Hand a project over to an agent on another server. The agent in this conversation writes
// HANDOFF.md while the popup asks where it should go. The files then travel through this
// computer, because the two servers may not reach each other.
const Handoff=(()=>{
  const overlay=$('handoffOverlay'),trigger=$('handoff');
  const {box,art,caption,title,close,tabs:chips,context,rows,extra,foot,help}=promptBox('handoffTitle',()=>hide());
  const back=textButton('',()=>retreat()),other=textButton('',()=>shown?.view.other[1](),'outline'),next=textButton('',()=>advance(),'primary');
  foot.append(el('span','spacer'),back,other,next);
  box.setAttribute('role','dialog');overlay.append(box);
  let shown=null,links='';

  const names={to:['交给谁','Who'],how:['怎么接','How'],place:['接在哪','Where'],dir:['目录','Folder'],
    agent:['Agent','Agent'],name:['名字','Name'],files:['文件','Files'],check:['确认','Check']};
  const programs={claude:'Claude Code',codex:'Codex'};
  const ask=(server,step,data={},ms=45000)=>request({type:'call',cluster:server.name,op:'handoff',action:step,...data},server,ms);
  const visible=job=>shown===job&&active===job.tab&&!$('stage').hidden;
  const noteOf=job=>'.tmuxlens/'+job.folder.split('/').pop()+'/HANDOFF.md';
  const flat=text=>text.toLowerCase().replace(/[^a-z0-9]/g,'');

  function writePrompt({root,folder},wish){
    return tr(`这个项目要交给另一台服务器上的 agent 接着做。它看不到我们的对话，也访问不了这台机器。请在 ${folder} 里写下面两个文件，已有旧的就更新成现在的情况。不要改动其他内容，也不要停止或提交任务。

先写 HANDOFF.md，让没参与过的人读完就知道要做什么、做到哪了、从哪里接着做。不适用的写“无”：
1. 目标：做成什么样，用什么指标判断成功
2. 现状：做到哪；这次为什么没跑成，附关键报错和作业号
3. 下一步：按先后列；第一步是几分钟能跑完的小测试，写明命令和正常输出
4. 代码：仓库、分支、提交号、未提交或未推送的改动、主要文件的作用
5. 环境：系统、Python、CUDA、关键包版本，从零安装的命令；环境变量只写名字
6. 数据和模型：位置、大小、来源、下载方法、预处理、数据划分
7. 运行：完整的训练和评测命令、超参数、随机种子、GPU 型号和数量、显存、耗时、Slurm 参数
8. 结果：已有数字，各来自哪条命令、哪个 checkpoint
9. 决定和教训：关键选择的理由；试过但失败的做法和原因
10. 换机器要改的：写死的路径、账号、分区、module、指向项目外的链接

把握好详略。普通的技术细节不用逐条写清，一句话带过或指明看哪个文件就行。但每台服务器的环境都不一样，凡是换了机器会跑不起来、或者会悄悄改变结果的关键设置，都要仔细想一遍，比如版本搭配、显存和批大小、精度、并行方式、数据路径、调度参数。写明现在的值和原因，以及换机器后是必须保持，还是要按那边的情况调整。
先用命令核对，不要凭记忆；分清“已核实”和“推测”。不要写密码、密钥和 token。

最后写 pack.json，列出建议一起带走的文件和文件夹，格式是 [{"path":"相对 ${root} 的路径","level":"high 或 normal","reason":"它是什么，那边为什么需要"}]。high 只给缺了就没法接着做的，normal 给带上更方便、没有也能继续的。能列文件夹就不逐个列文件，一般不超过 10 项，理由各用一句话写清楚。数据、checkpoint、虚拟环境和缓存不要列，在 HANDOFF.md 里写怎么重新获取。这份清单会给用户勾选，选定后软件会把实际带走的文件附在 HANDOFF.md 末尾，正文里不用再列。`,
`An agent on another server will continue this project. It cannot see our conversation or reach this machine. Write the two files below into ${folder}. If old ones are there, bring them up to date. Change nothing else, and do not stop or submit any job.

First write HANDOFF.md, so that somebody new knows what to do, how far it got and where to continue. Put “none” where a point does not apply:
1. Goal: what the result should be and which metric decides success
2. Status: how far it got, and why it did not run this time, with the key errors and job ids
3. Next steps in order. The first is a small test of a few minutes, with its command and expected output
4. Code: repository, branch, commit, uncommitted or unpushed changes, what the main files do
5. Environment: system, Python, CUDA, key package versions, commands to install from scratch. Name environment variables without their values
6. Data and models: location, size, source, how to download, preprocessing, splits
7. Running: full training and evaluation commands, hyperparameters, seeds, GPU model and count, memory, duration, Slurm options
8. Results: numbers so far, each with its command and checkpoint
9. Decisions and lessons: reasons for key choices, what was tried and failed, and why
10. What to change on a new machine: fixed paths, accounts, partitions, modules, links that lead out of the project

Balance the level of detail. Ordinary technical details need no full account: one sentence, or the file to look at, is enough. But every server is set up differently, so think carefully about each key setting that could stop the project from running elsewhere or quietly change its results, such as version combinations, GPU memory and batch size, precision, parallelism, data paths and scheduler options. Give its current value and the reason, and say whether it must stay the same or should be adapted to the new machine.
Check with commands instead of relying on memory, and tell verified facts from guesses. Leave out passwords, keys and tokens.

Last, write pack.json with the files and folders to take along, as [{"path":"path relative to ${root}","level":"high or normal","reason":"what it is and why it is needed there"}]. Use high only for what the work cannot continue without, and normal for what helps but is not essential. Prefer whole folders to single files, keep to about 10 entries, and give each reason in one clear sentence. Leave out data, checkpoints, environments and caches, and explain in HANDOFF.md how to get them again. The user picks from this list. The app then adds the files that really travel to the end of HANDOFF.md, so do not list them in the text.`)+
      (wish?tr('\n\n另外，这次还有下面的要求，和上面不一致时以这里为准：\n','\n\nThis time there are also the requests below. They win where they differ from the above:\n')+wish:'');
  }
  const amendPrompt=(job,text)=>tr(`请按下面的意见修改 ${job.folder}/HANDOFF.md，先核对再写，其他内容保持不变。改完后把同一文件夹里的 pack.json 重新保存一遍，要带的文件有变化就一起更新。\n\n${text}`,
    `Change ${job.folder}/HANDOFF.md as asked below. Check the facts first and leave the rest as it is. Then save pack.json in the same folder again, and update it if other files should travel.\n\n${text}`);
  // Other users of a cluster can see command lines, so this names no project and the words of
  // the user travel inside the document.
  const takePrompt=job=>(job.how==='agent'?tr(`项目放在 ${job.placed.path}。`,`The project is in ${job.placed.path}. `):'')+
    tr(`你要接手一个从别的服务器转来的项目。这一步只需要读懂它，先不要动手。

完整读完 ${noteOf(job)}，再看里面提到的关键文件。文档末尾的清单写了哪些文件带过来了。需要时可以用只读命令看看这台机器的情况，比如 GPU、CUDA、磁盘和 Slurm，和文档里的环境对比。

在我说开始之前，不要修改文件、安装环境、下载数据，也不要运行或提交任何任务。文档里的“下一步”是上一个 agent 的建议，不是让你现在就执行。文档也可能过时，和实际不一样的地方以你核对到的为准，并告诉我。

读完后简短地告诉我：
1. 你理解的目标和目前的进展
2. 这台机器有哪些不同会影响这个项目，各打算怎么处理
3. 你建议先做什么，还有哪些事需要我决定

然后等我的指示。`+(said(job,'task')?'\n\n我对接手还有具体的要求，写在文档末尾的“接手要求”里，和上面不一致时以它为准。':''),
`You are taking over a project from another server. For now, only understand it and do not start working on it.

Read ${noteOf(job)} completely, then look at the key files it mentions. The list at its end says which files came along. If it helps, use read-only commands to look at this machine, such as its GPUs, CUDA, disks and Slurm, and compare it with the environment in the document.

Until I tell you to start, do not change files, install anything, download data, or run or submit any job. The “next steps” in the document are advice from the previous agent, not something to carry out now. The document may also be out of date. Where it differs from what you find, trust what you verified and tell me.

When you are done, tell me briefly:
1. The goal and the progress so far, as you understand them
2. What is different on this machine that affects the project, and how you would deal with it
3. What you suggest to do first, and what I need to decide

Then wait for my instructions.`+(said(job,'task')?'\n\nI also have requests of my own, under “Requests for the new agent” at the end of the document. They win where they differ from the above.':''));
  // One step follows from the answers before it.
  function route(job){
    if(job.to==='local')return ['to','files','check'];
    return ['to','how',...job.how==='session'?[]:['place'],'dir',...job.how==='agent'?[]:['agent'],...job.how==='session'?['name']:[],'files','check'];
  }
  function create(t){
    const rest=Object.values(servers).filter(s=>s!==t.server);
    return {tab:t,from:t.server,who:program(t.pane),step:'to',reached:0,index:0,open:false,phase:'ask',
      to:rest.find(s=>s.online&&s.tmux)||rest.find(s=>!s.online)||'local',how:'session',place:null,path:'',name:'',
      agent:t.pane.agent==='Codex'?'codex':'claude',model:'',effort:'',folder:'',writing:null,items:null,added:[],picked:new Set(),kind:'',
      last:null,use:'new',seen:new Map()};
  }
  const sessions=s=>[...new Map([...s.panes].sort((a,b)=>Recent.age(s,a)-Recent.age(s,b)).map(p=>[p.sid,p])).values()];
  const agents=s=>s.panes.filter(p=>p.agent);
  // Sessions with an agent in them, each with its agents in the order of their numbers.
  const groups=s=>sessions(s).map(p=>({sid:p.sid,name:p.session,when:Recent.label(Recent.age(s,p)),
    list:agents(s).filter(v=>v.sid===p.sid).sort((a,b)=>a.window-b.window||a.index-b.index)})).filter(g=>g.list.length);
  // The list of panes is renewed all the time, so keep the id and look the pane up.
  const spot=job=>job.spot=job.to.panes.find(p=>(job.how==='agent'?p.token:p.sid)===job.place)||job.spot;
  const everything=job=>[...job.items,...job.added.filter(a=>!job.items.some(i=>i.path===a.path))];
  function serverNote(s){
    if(!s.online)return s.connecting?tr('正在连接…','Connecting…'):s.error?tr('没有连上，可以再试一次','Not connected. You can try again'):tr('还没有连接','Not connected yet');
    if(!s.tmux)return tr('还没有装 tmux，请先安装','Install tmux there first');
    const free=Cluster.spare(s);
    return s.machine+(free==null?'':tr(` · 空余 GPU ${free} 张`,` · ${free} free GPUs`));
  }
  const connections=()=>JSON.stringify(Object.values(servers).map(s=>[s.name,serverNote(s)]));
  function placeText(job){
    const {to,how,name}=job,place=spot(job);
    return to.name+' · '+(how==='session'?tr('新会话 ','new session ')+name:how==='window'?tr(`会话 ${place.session} 里的新窗口`,`new window in ${place.session}`):place.session+' '+place.window+'.'+place.index+' · '+program(place));
  }
  function facts(job){
    const s=job.to;
    if(s.agentFacts?.epoch===s.epoch)return s.agentFacts;
    const found=s.agentFacts={epoch:s.epoch,value:null,error:''};
    ask(s,'agents',{},60000).then(value=>found.value=value,e=>found.error=errorMessage(e)).then(()=>{if(shown?.to===s&&shown.step==='agent')draw()});
    return found;
  }
  // Codex lists levels per model. Without a chosen model, offer what all of them take.
  function levels(job,fact){
    const model=fact.models.find(m=>m.id===job.model);
    if(model)return model.efforts;
    return job.agent==='claude'?fact.efforts:(fact.models[0]?.efforts||[]).filter(e=>fact.models.every(m=>m.efforts.includes(e)));
  }
  const taken=job=>everything(job).filter(i=>job.picked.has(i.path));
  function total(job){
    const all=taken(job);
    return all.filter(i=>!all.some(o=>i.path.startsWith(o.path+'/'))).reduce((sum,i)=>sum+i.size,0);
  }
  function picks(job){
    const kind=job.to==='local'?'local':'server';
    if(job.kind!==kind){
      job.kind=kind;
      job.picked=new Set(everything(job).filter(i=>kind==='server'&&i.must||job.added.includes(i)).map(i=>i.path));
    }
    return job.picked;
  }
  // The last step shows the document with its list of files, so other choices lead through that list again.
  const recheck=job=>job.reached=Math.min(job.reached,route(job).indexOf('files'));
  // The app writes this end of the document, because only the user decides what really travels.
  function ending(job){
    const picked=picks(job),line=i=>`- \`${i.path+(i.dir?'/':'')}\``+(i.reason?tr('：',': ')+i.reason.replace(/\s+/g,' '):'');
    const stays=[...everything(job).filter(i=>!picked.has(i.path)&&!taken(job).some(o=>i.path.startsWith(o.path+'/'))).map(line),...job.left.slice(0,30).map(path=>`- \`${path}\``)];
    return [tr('## 随这份文档带走的文件','## Files that came with this document'),
      picked.size?tr('由用户选定，路径相对项目目录：','Chosen by the user. Paths are relative to the project:')+'\n\n'+everything(job).filter(i=>picked.has(i.path)).map(line).join('\n'):
        tr('只有这份文档，没有带其他文件。','Only this document. No other files came along.'),
      ...stays.length?[tr('没有带走，需要时按上面的说明重新准备：','These stayed behind. Prepare them again as described above if they are needed:')+'\n\n'+stays.join('\n')]:[],
      ...job.to!=='local'&&said(job,'task')?[tr('## 接手要求','## Requests for the new agent'),said(job,'task')]:[]].join('\n\n');
  }
  const note=async job=>{job.doc=await ask(job.from,'note',{folder:job.folder,text:ending(job)})};
  function chipRow(label,value,choices,change){
    const line=el('div','handoffPick');
    line.append(el('span','',label),...choices.map(([id,text])=>{
      const chip=textButton(text,()=>{change(id);draw()},'choiceChip');
      chip.setAttribute('aria-current',String(id===value));return chip;
    }));
    return line;
  }
  function field(value,label,change,submit=advance){
    const input=el('input');
    input.type='text';input.spellcheck=false;input.maxLength=1000;input.value=value;
    input.setAttribute('aria-label',label);
    input.oninput=()=>change(input.value);
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!e.repeat){e.preventDefault();e.stopPropagation();submit()}};
    return input;
  }
  // What the user asks of an agent: wish is about the document, task is for the new agent.
  // The field stays the same while the popup is drawn again.
  function requestRow(job,id,label,hint,submit,...more){
    const area=job[id]||=el('textarea'),line=el('div','handoffPick');
    area.maxLength=4000;area.spellcheck=false;area.placeholder=hint;area.setAttribute('aria-label',label);
    area.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();e.stopPropagation();if(!e.repeat)submit()}};
    line.append(el('span','',label),area,...more);
    return line;
  }
  const said=(job,id)=>job[id]?.value.trim()||'';
  // What is in the folder being typed, right below the field. Picking goes one level deeper, as in a shell.
  function pathField(job,{server,value,label,change,at,options,caption,first=-1,none='',leave=()=>hide(),submit=advance}){
    const input=field(value,label,()=>{change(input.value);fill()}),drop=el('div','handoffDrop'),head=el('small'),list=el('div','handoffPaths scroll');
    let items=[],index=-1,turn=0;
    const mark=()=>highlightRow(list,index,'aria-current');
    const set=(text,keep=0)=>{input.value=text;change(text);input.focus({preventScroll:true});input.setSelectionRange(text.length-keep,text.length);fill()};
    async function fill(){
      const now=++turn,{dir,query}=at(input.value),key=server.name+' '+dir;
      if(!job.seen.has(key))job.seen.set(key,rpc(server,'files',{path:dir,hidden:true}).catch(()=>({path:dir,parent:dir,items:[]})));
      const found=await job.seen.get(key);
      if(now!==turn)return;
      const fits=found.items.filter(([name])=>name.toLowerCase().startsWith(query.toLowerCase())&&(name[0]!=='.'||query[0]==='.'));
      items=options({found,fits:fits.slice(0,300),query,set});
      setText(head,caption(found));
      list.replaceChildren(...items.map(o=>{
        const row=textButton('',()=>o.run(),'handoffPath');
        row.append(icon(o.icon),el('span','',o.label));
        if(o.detail)row.append(el('small','',o.detail));
        return row;
      }),...none&&!items.length?[hint(none)]:[]);
      drop.hidden=!none&&!items.length;index=input.value?Math.min(first,items.length-1):-1;list.scrollTop=0;mark();
    }
    // Keep the cursor in the field while the list is used.
    drop.onmousedown=e=>e.preventDefault();
    input.onkeydown=e=>{
      if(e.isComposing||e.keyCode===229||e.ctrlKey||e.altKey||e.metaKey)return;
      const by={ArrowDown:1,ArrowUp:-1}[e.key];
      let run=null;
      if(by&&items.length)run=()=>{index=Math.max(Math.min(first,0),Math.min(items.length-1,index+by));mark()};
      else if(e.key==='Enter')run=()=>e.repeat||(items[index]?items[index].run():submit());
      else if(e.key==='Tab'&&!e.shiftKey&&at(input.value).query){
        const o=items[index]||items.find(o=>!o.up);
        if(o)run=()=>o.run();
      }else if(e.key==='Escape')run=leave;
      if(run){e.preventDefault();e.stopPropagation();run()}
    };
    drop.hidden=!none;drop.append(head,list);
    return {input,drop,fill};
  }
  const hint=(text,bad)=>el('p','handoffNote'+(bad?' bad':''),text);
  function cargo(job,tag,cls=''){
    const {size}=picks(job),line=el(tag,cls,size?tr(`HANDOFF.md 和 ${size} 项 · `,`HANDOFF.md and ${size} more · `):tr('只有 HANDOFF.md','HANDOFF.md only'));
    if(size)line.append(el('b','handoffTotal',human(total(job))));
    return line;
  }

  const views={
    to(job){
      const rest=Object.values(servers).filter(s=>s!==job.from),s=job.to,linked=s==='local'||s.online;
      const old=job.last&&!job.writing,keep=old&&job.use==='old',age=old&&Recent.label(job.last.age);
      return {title:tr('交给谁？','Who takes over?'),key:'to',
        extra:[...old?[chipRow(tr('文档','Document'),job.use,[['old',tr(`用${age.replace(/^\d/,' $&')}写好的`,`Use the one from ${age.toLowerCase()}`)],['new',tr('重新写一份','Write a new one')]],id=>job.use=id)]:[],
          ...keep&&job.last.title?[hint(tr(`来自这个目录里之前的对话：《${job.last.title}》`,`From an earlier conversation in this folder: “${job.last.title}”`))]:[],
          ...job.writing?[]:[requestRow(job,'wish',...keep?[tr('修改意见','Changes'),tr(`想让 ${job.who} 改哪里？可以不填`,`What should ${job.who} change? Optional`)]:
            [tr('写作要求','Requests'),tr(`想让 ${job.who} 特别写明什么？可以不填`,`What should ${job.who} pay attention to? Optional`)],advance)]],
        text:(rest.length?'':tr('想交给另一台服务器，请先在左侧添加它的连接。','To hand over to another server, add its connection on the left first.')+'\n')+
          (job.writing||keep?'':tr(`${job.who} 会先写一份 HANDOFF.md，同时你回答几个问题。`,`${job.who} writes a HANDOFF.md first, while you answer a few questions.`)),
        items:[...rest.map(v=>({value:v,label:v.name,detail:serverNote(v),off:v.online&&!v.tmux})),
          {value:'local',label:tr('先不交，只把文档存到我的电脑','Nobody yet, only save the document on my computer')}],
        next:linked?'':s.connecting?tr('正在连接…','Connecting…'):tr('连接','Connect'),off:!linked&&s.connecting};
    },
    how(job){
      const {to}=job;
      return {title:tr(`在 ${to.name} 上怎么接？`,`How should ${to.name} take it?`),key:'how',items:[
        {value:'session',label:tr('新建一个 tmux 会话','Start a new tmux session'),detail:tr('和那边已有的工作互不影响','Separate from everything already running there')},
        {value:'window',label:tr('在已有的会话里新开一个窗口','Open a window in an existing session'),detail:to.panes.length?'':tr('那边还没有会话','No sessions there yet'),off:!to.panes.length},
        {value:'agent',label:tr('交给一个已经开着的 agent 对话','Give it to an agent that is already open'),
          detail:agents(to).length?tr('沿用它现在的模型和上下文','Keeps its model and context'):tr('那边还没有开着的 Codex 或 Claude Code','No Codex or Claude Code open there'),off:!agents(to).length}]};
    },
    place(job){
      const {to}=job;
      if(job.how==='window')return {title:tr('开在哪个会话里？','Which session?'),key:'place',
        items:sessions(to).map(p=>({value:p.sid,label:p.session,detail:Recent.label(Recent.age(to,p))}))};
      return {title:tr('交给哪个对话？','Which conversation?'),key:'place',off:!job.place,
        text:tr('先点开会话，再选里面的对话。','Open a session, then choose a conversation in it.'),
        help:tr('↑ ↓ 选择 · Enter 打开','↑ ↓ Navigate · Enter to open'),
        items:groups(to).flatMap(g=>{
          const open=job.unfolded===g.sid;
          return [{value:g.sid,head:g,open,label:g.name,detail:tr(`${g.list.length} 个对话 · ${g.when}`,`${g.list.length} conversation${g.list.length>1?'s':''} · ${g.when}`)},
            ...open?g.list.map(p=>({value:p.token,code:p.window+'.'+p.index,label:(windowTitle(p)===program(p)?'':windowTitle(p)+' · ')+program(p),detail:short(p.path,to)})):[]];
        })};
    },
    dir(job){
      return {title:tr('项目放在哪个目录？','Which folder should the project go into?'),
        text:job.how==='agent'?tr('最好放在那个 agent 的工作目录里，别处它可能没有权限。','Best inside the folder that agent works in. It may lack access elsewhere.'):'',
        body:[...folderField(job),lookNote(job)],off:!job.path.trim()};
    },
    agent(job){
      const {value,error}=facts(job),items=['claude','codex'].map(id=>({value:id,label:programs[id]}));
      if(!value)return {title:tr('用哪个 agent 接手？','Which agent takes over?'),pose:error?'retry':'working',
        text:error||tr(`正在看 ${job.to.name} 上装了哪些 agent…`,`Checking which agents ${job.to.name} has…`),next:error?tr('重试','Try again'):'',off:!error,go(){job.to.agentFacts=null;draw()}};
      if(!value[job.agent].installed){
        job.agent=items.map(i=>i.value).find(id=>value[id].installed)||job.agent;job.model=job.effort='';
      }
      for(const item of items){
        const fact=value[item.value];
        item.off=!fact.installed;
        item.detail=item.off?tr('那边还没有安装','Not installed there'):fact.signed===false?tr('那边可能还没登录，启动后先登录','It may need a sign-in first'):'';
      }
      const fact=value[job.agent],same=['',tr('默认','Default')];
      if(!fact.installed)return {title:tr('那边还没有 agent','No agent there yet'),pose:'retry',items,
        text:tr(`请先在 ${job.to.name} 上安装并登录 Claude Code 或 Codex，再点「重新检测」。`,`Install and sign in to Claude Code or Codex on ${job.to.name}, then check again.`),
        next:tr('重新检测','Check again'),go(){job.to.agentFacts=null;draw()}};
      const list=levels(job,fact);
      return {title:tr('用哪个 agent 接手？','Which agent takes over?'),key:'agent',items,extra:[
        ...fact.models.length?[chipRow(tr('模型','Model'),job.model,[same,...fact.models.map(m=>[m.id,m.name])],id=>{
          job.model=id;if(!levels(job,fact).includes(job.effort))job.effort='';
        })]:[],
        ...list.length?[chipRow(tr('强度','Effort'),job.effort,[same,...list.map(e=>[e,effortName(e)])],id=>job.effort=id)]:[],
        hint(tr('「默认」沿用那台服务器自己的设置。','“Default” keeps the settings of that server.'))]};
    },
    name(job){
      const wrong=nameProblem(job),line=hint(wrong,true);
      return {title:tr('新的 tmux 会话叫什么？','What should the new tmux session be called?'),
        body:[field(job.name,tr('会话名','Session name'),value=>{job.name=value.trim();setText(line,nameProblem(job));next.disabled=!!nameProblem(job)}),line],off:!!wrong};
    },
    files(job){
      const {left}=job,items=everything(job),picked=picks(job),mine=job.to==='local',sum=total(job);
      const notes=[cargo(job,'p','handoffNote')];
      if(sum>1e9)notes.push(hint(tr('文件经你的电脑中转，这么大可能要传很久。','The files pass through your computer, so this may take a while.')));
      if(left.length)notes.push(hint(tr('不会带走：','Stays here: ')+left.slice(0,5).join(tr('、',', '))+(left.length>5?tr(` 等 ${left.length} 项`,` and ${left.length-5} more`):'')+
        tr('（密钥、环境或项目外的内容）',' (keys, environments, or outside the project)')));
      return {title:mine?tr('除了 HANDOFF.md，还要保存哪些？','What else should be saved with HANDOFF.md?'):tr('除了 HANDOFF.md，还带哪些？','What else goes along with HANDOFF.md?'),multi:true,
        text:!job.items.length?tr(`${job.who} 没有推荐要带的文件，可以自己添加。`,`${job.who} recommends no files. You can add some.`):
          !mine&&job.items.some(i=>i.must)?tr(`${job.who} 非常推荐的已经勾上，其余按需要选。`,`What ${job.who} highly recommends is ticked. Choose from the rest as you need.`):
            tr(`下面是 ${job.who} 推荐的，按需要勾选。`,`${job.who} recommends these. Tick what you need.`),
        items:items.map(i=>({value:i.path,label:i.path+(i.dir?'/':''),detail:i.reason,must:i.must,checked:picked.has(i.path),size:(i.partial?'> ':'')+human(i.size),
          tag:i.must?tr('非常推荐','Highly recommended'):job.added.includes(i)?tr('你添加的','Added by you'):tr('推荐','Recommended')})),
        extra:[...addField(job),...notes]};
    },
    check(job){
      const {to}=job,mine=to==='local',list=el('dl','handoffSum');
      const add=(name,text)=>list.append(el('dt','',name),el('dd','',text));
      if(!mine){
        add(tr('交给','To'),placeText(job));add(tr('目录','Folder'),job.path);
        if(job.how!=='agent')add(tr('接手','Agent'),[programs[job.agent],facts(job).value?.[job.agent].models.find(m=>m.id===job.model)?.name||tr('默认模型','default model'),
          job.effort?effortName(job.effort):tr('默认强度','default effort')].join(' · '));
      }
      list.append(el('dt','',mine?tr('保存','Save'):tr('带上','With it')),cargo(job,'dd'));
      const requests=[requestRow(job,'wish',tr('修改意见','Changes'),tr(`想让 ${job.who} 改哪里？改完再给你看`,`What should ${job.who} change?`),()=>amend(job),textButton(tr('让它修改','Ask for it'),()=>amend(job),'choiceChip'))];
      if(!mine)requests.push(requestRow(job,'task',tr('接手要求','New agent'),tr('不填就先读懂，说说理解，再等你指示','If empty, it reads, tells you what it understood, and waits'),advance));
      return {title:mine?tr('看一眼，没问题就保存','Take a look, then save'):tr('看一眼，没问题就发送','Take a look, then send'),pose:'info',
        context:[list],doc:job.doc.replace(/<!-- \/?tmuxlens -->\n?/g,''),extra:requests,next:mine?tr('保存','Save'):tr('发送','Send')};
    }
  };
  // The last two steps need the document. Everything before can be answered while it is written.
  function waiting(job){
    if(!['files','check'].includes(job.step))return null;
    const w=job.writing;
    if(w&&(w.quiet>4||job.tab.missing)){
      const gone=job.tab.missing,before=!w.old.pack&&job.last&&job.last.folder!==job.folder;
      return {title:gone?tr('原来的对话已经关闭','The conversation is closed'):w.old.pack?tr('文档还没有改','The document has not changed'):tr('文档还没写好','The document is not ready'),pose:'retry',
        text:w.old.pack?tr('看看它在对话里说了什么，或者用现在这份继续。','See what it said in the conversation, or continue with the current document.'):
          gone?tr('交接文档没有写完。','The document was not finished.'):before?tr('可以用之前那份，也可以再请它写一次。','Use the earlier document, or ask again.'):
            tr('看看它在对话里说了什么，或者再请它写一次。','See what it said in the conversation, or ask again.'),
        other:before?[tr('用之前那份','Use the earlier one'),()=>reuse(job)]:gone?null:[tr('看对话','Show conversation'),()=>hide()],off:gone&&!w.old.pack,
        next:w.old.pack?tr('用现在这份','Use this one'):tr('再请它写一次','Ask again'),
        async go(){
          if(!w.old.pack)return tell(job,writePrompt(job));
          written(job);
        }};
    }
    if(w)return {title:tr(`正在等 ${job.who} 写完`,`Waiting for ${job.who}`),pose:'working',live:true,
      text:tr('可以先收起这个窗口，写好后会提醒你。','You can close this window. You will get a notice when it is done.'),
      other:[tr('先收起','Close for now'),()=>hide()],next:null};
    if(job.loadError)return {title:tr('没有读到交接文档','Could not read the document'),pose:'fail',text:job.loadError,next:tr('重试','Try again'),async go(){load(job)}};
    return job.items?null:{title:tr('正在读取文件大小…','Reading file sizes…'),pose:'working',next:null};
  }
  const ends={
    sending(job){
      const mine=job.to==='local',scene=el('div','connectionScene handoffScene'),guy=el('span','mascot'),sides=el('div','handoffSides'),bar=el('div','handoffMeter');
      guy.dataset.pose='connecting';scene.append(guy);scene.setAttribute('aria-hidden','true');
      sides.append(el('b','',job.from.name),el('b','',mine?tr('你的电脑','Your computer'):job.to.name));
      bar.setAttribute('role','progressbar');bar.append(el('i'));
      return {title:tr('正在交接','Handing over'),pose:'code',context:[scene,sides],extra:[bar,hint('')],next:null,back:tr('取消','Cancel'),
        other:[tr('先收起','Close for now'),()=>hide()]};
    },
    done(job){
      const {placed,to}=job,lines=[];
      if(to==='local')lines.push(tr('要用的时候，把它上传到那台服务器，让 agent 先读 HANDOFF.md。','When you need it, upload it to a server and let the agent there read HANDOFF.md first.'));
      else{
        const who=job.how==='agent'?program(spot(job)):programs[job.agent];
        lines.push(said(job,'task')?tr(`${who} 会先读 HANDOFF.md，再按你的接手要求来。`,`${who} reads HANDOFF.md first and then follows your requests.`):
          tr(`${who} 会先读 HANDOFF.md，说说它的理解，然后等你指示。`,`${who} reads HANDOFF.md first, tells you how it understands the project, and waits for your instructions.`));
        if(job.how!=='agent')lines.push(tr('在新目录里，它可能先问是否信任这个目录，确认后才会开始读。','In a new folder it may first ask whether you trust it, and starts once you confirm.'));
        lines.push(tr(`${job.from.name} 上原来的任务没有停。`,`Nothing was stopped on ${job.from.name}.`));
      }
      if(placed.kept?.length)lines.push(tr(`有 ${placed.kept.length+placed.more} 个同名文件内容不同，保留了那边原来的：`,`${placed.kept.length+placed.more} files already existed there with other content and were kept: `)+
        placed.kept.slice(0,6).join(tr('、',', '))+(placed.kept.length+placed.more>6?'…':''));
      return {title:to==='local'?tr('已经保存好了','Saved'):tr(`已经交给 ${to.name}`,`${to.name} has taken over`),pose:'ready',text:lines.join('\n'),back:null,
        next:to==='local'?tr('好的','OK'):tr('去看看','Take a look'),other:to==='local'?null:[tr('留在这里','Stay here'),()=>finish(job)],go(){finish(job,true)}};
    },
    failed(job){
      return {title:tr('没有交接成功','The handoff did not finish'),pose:'fail',context:[el('div','choiceCommand',job.error),
        el('p','',job.placed?tr('文件已经放好，重试时不用再传。','The files are in place and need no second transfer.'):tr('两边原有的文件都没有改动，可以直接重试。','No existing files changed on either side. You can try again.'))],
        next:tr('重试','Try again'),back:tr('返回修改','Change answers'),go(){send(job)}};
    }
  };

  function nameProblem({name,to}){
    if(!/^[\p{L}\p{N}_-]{1,60}$/u.test(name))return tr('用 1 到 60 个字母、汉字、数字、下划线或短横线。','Use 1–60 letters, digits, underscores or hyphens.');
    return to.panes.some(p=>p.session===name)?tr('那边已经有同名的会话，请换一个。','A session with this name exists there. Choose another.'):'';
  }
  function lookText(job){
    const {look}=job;
    if(!look)return tr('正在检查…','Checking…');
    if(look.error)return look.error;
    if(!look.ok)return tr('这个目录不能写入，请换一个。','This folder is not writable. Choose another.');
    return (look.exists?look.items?tr(`目录已经存在，有 ${look.items} 项内容。同名文件不会被覆盖。`,`This folder exists with ${look.items} items. Existing files are never replaced.`):tr('目录已经存在，是空的。','This folder exists and is empty.'):
      tr('会新建这个目录。','This folder will be created.'))+(look.free?tr(` 剩余 ${human(look.free)}。`,` ${human(look.free)} free.`):'');
  }
  function folderField(job){
    const {to,project}=job,split=text=>{const i=text.lastIndexOf('/')+1;return i?[text.slice(0,i),text.slice(i)]:['~/',text==='~'?'':text]};
    // The project keeps its own folder at the end, whatever folder is picked before it.
    const inside=(base,set)=>set(base+project,project.length);
    const path=pathField(job,{server:to,value:job.path,label:tr('目录','Folder'),none:tr('没有以这些字开头的文件夹。','No folder starts with this.'),change:value=>{job.path=value;examine(job)},
      at:text=>{const [dir,name]=split(text);return {dir,query:name===project?'':name}},
      caption:found=>tr(`${short(found.path,to)} 里的文件夹 · Tab 补全`,`Folders in ${short(found.path,to)} · Tab to complete`),
      options:({found,fits,query,set})=>[
        ...query||found.parent===found.path?[]:[{up:true,icon:'folder',label:'..',detail:tr('上一级','Up'),run:()=>inside(short(found.parent,to).replace(/\/?$/,'/'),set)}],
        ...fits.filter(([,dir])=>dir).map(([name])=>({icon:'folder',label:name+'/',run(){
          const base=split(path.input.value)[0]+name;
          if(name===project)set(base);else inside(base+'/',set);
        }}))]});
    path.fill();
    return [path.input,path.drop];
  }
  function addField(job){
    const cut=text=>text.lastIndexOf('/')+1,listed=name=>everything(job).some(i=>i.path===name);
    const path=pathField(job,{server:job.from,value:'',label:tr('添加其他文件','Add other files'),change(){},first:0,
      at:text=>({dir:job.root+'/'+text.slice(0,cut(text)),query:text.slice(cut(text))}),
      caption:()=>{const base=path.input.value.slice(0,cut(path.input.value));return tr(`${base||job.project+'/'} 里的内容`,`Inside ${base||job.project+'/'}`)},
      options({fits,query,set}){
        const base=path.input.value.slice(0,cut(path.input.value)),note=name=>listed(name)?tr('已在上面','Listed above'):'';
        return [...base&&!query?[{icon:'plus',label:tr(`带上整个 ${base}`,`Take all of ${base}`),run:()=>add(job,base.slice(0,-1))},
          {up:true,icon:'folder',label:'..',detail:tr('上一级','Up'),run:()=>set(base.replace(/[^/]+\/$/,''))}]:[],
          ...fits.map(([name,dir,size])=>dir?{icon:'folder',label:name+'/',detail:note(base+name),run:()=>set(base+name+'/')}:
            {icon:'file',label:name,detail:note(base+name)||human(size),run:()=>add(job,base+name)})];
      },
      submit:()=>path.input.value?notify(tr('项目里没有这个文件。','There is no such file in the project.')):advance(),
      leave(){path.input.value='';close();box.focus({preventScroll:true})}});
    const close=()=>{path.drop.hidden=true};
    path.input.placeholder=tr('还要带别的？点开选，或者输入路径','Anything else? Select it or type a path');
    path.input.onfocus=()=>{if(path.drop.hidden)path.fill()};
    path.input.onblur=()=>{if(!path.input.value)close()};
    return [path.input,path.drop];
  }
  async function add(job,path){
    if(job.busy)return;
    const over=taken(job).find(i=>path.startsWith(i.path+'/'));
    if(over){notify(tr(`${over.path}/ 已经包含它了。`,`${over.path}/ already contains it.`));return}
    job.busy=true;lock();
    try{
      if(!everything(job).some(i=>i.path===path)){
        const {items,left}=await ask(job.from,'contents',{root:job.root,folder:job.folder,added:[path]},60000);
        job.added.push(...items);job.left=[...new Set([...job.left,...left])];
        if(!items.length)throw Error(tr(`${path} 不能带走。密钥、环境、缓存和项目外的内容会留在原地。`,`${path} cannot be taken along. Keys, environments, caches and links out of the project stay.`));
      }
      job.picked.add(path);recheck(job);
    }catch(e){notify(errorMessage(e),6000)}
    finally{job.busy=false;if(shown===job)draw()}
  }
  const lookNote=job=>hint(lookText(job),job.look&&!job.look.ok);
  function examine(job){
    clearTimeout(job.lookTimer);job.look=null;
    const show=()=>{if(shown===job&&job.step==='dir'&&job.phase==='ask'){rows.lastChild?.replaceWith(lookNote(job));next.disabled=!job.path.trim()||!!job.look&&!job.look.ok}};
    show();
    job.lookTimer=setTimeout(async()=>{
      const {path}=job;
      let look;
      try{look=await ask(job.to,'look',{path})}catch(e){look={error:errorMessage(e)}}
      if(job.path===path){job.look=look;show()}
    },300);
  }
  // Fill in a sensible answer before a question is shown.
  function arrive(job){
    const {to,step,how}=job;
    if(step==='place'&&!job.place){
      const all=how==='agent'?groups(to):[];
      if(how==='window')job.place=sessions(to)[0]?.sid||null;
      // With several sessions, show them first and let the user open one.
      else if(all.length===1){job.unfolded=all[0].sid;if(all[0].list.length===1)job.place=all[0].list[0].token}
    }
    if(['dir','files'].includes(step))job.seen.clear();
    if(step==='dir'){
      if(!job.path){
        const near=how==='agent'?short(spot(job).path,to):'~';
        job.path=near.split('/').pop()===job.project?near:near.replace(/\/$/,'')+'/'+job.project;
      }
      examine(job);
    }
    if(step==='name'&&!job.name){
      const base=job.project.replace(/[^\p{L}\p{N}_-]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,56)||'handoff';
      for(let i=1;!job.name||nameProblem(job);i++)job.name=base+(i>1?'-'+i:'');
    }
  }
  function move(job,step){
    job.step=step;job.index=0;job.reached=Math.max(job.reached,route(job).indexOf(step));
    arrive(job);
    if(shown===job)draw();
  }
  function select(job,item){
    const {key}=job.view,value=item.head?null:item.value;
    job.cursor=item.value;
    if(job[key]===value)return;
    job[key]=value;
    // Later answers depended on this one.
    if(key==='to')Object.assign(job,{how:'session',name:''});
    if(key==='to'||key==='agent')job.model=job.effort='';
    if(key==='to'||key==='how')job.place=job.unfolded=null;
    if(key!=='agent'){job.path='';job.reached=route(job).indexOf(job.step)}
  }
  function choose(i){
    const job=shown,view=job?.view,item=view?.items?.[i];
    if(!item||item.off||job.busy)return;
    job.index=i;
    if(view.multi){if(!job.picked.delete(item.value))job.picked.add(item.value);recheck(job)}
    else if(view.key)select(job,item);
    if(item.head){
      job.unfolded=item.open?null:item.value;
      if(!item.open&&item.head.list.length===1)select(job,{value:item.head.list[0].token});
    }
    draw();
  }
  function step(by){
    const job=shown,{items,multi}=job.view;
    let i=job.index+by;
    while(items?.[i]?.off)i+=by;
    if(!items?.[i])return;
    job.index=i;
    if(!multi)select(job,items[i]);
    draw();
  }
  const commits={
    async to(job){
      if(job.to!=='local'&&!job.to.online){connect(job.to);return false}
      await job.seeking;
      if(!job.writing&&job.last&&job.use==='old'){
        if(job.folder!==job.last.folder)settle(job,job.last);
        if(said(job,'wish'))await tell(job,amendPrompt(job,said(job,'wish')));
        else if(!job.items)load(job);
      }else if(!job.writing){
        ready(job);
        settle(job,await ask(job.from,'begin',identity(job.tab.pane)));
        await tell(job,writePrompt(job,said(job,'wish')));
      }
      if(job.to!=='local')facts(job);
    },
    files:note,
    async dir(job){
      const look=job.look=await ask(job.to,'look',{path:job.path});
      if(!look.ok)throw Error(lookText(job));
    },
    async check(job){
      if(said(job,'wish'))throw Error(tr(`修改意见还没有交给 ${job.who}。点「让它修改」，或者清空它再继续。`,`${job.who} has not received your changes yet. Select Ask for it, or clear the field to continue.`));
      send(job);return false;
    }
  };
  async function advance(){
    const job=shown,view=job?.view;
    if(!job||job.busy||next.disabled||next.hidden)return;
    job.busy=true;lock();
    try{
      if(view.go)await view.go();
      else if(await commits[job.step]?.(job)!==false){
        const steps=route(job);move(job,steps[steps.indexOf(job.step)+1]);
      }
    }catch(e){notify(errorMessage(e),6000)}
    finally{job.busy=false;if(shown===job)draw()}
  }
  function retreat(){
    const job=shown;
    if(!job||job.busy)return;
    if(job.phase==='sending'){if(transfer)transfer.cancelled=true;return}
    if(job.phase==='failed'){job.phase='ask';return draw()}
    const steps=route(job),at=steps.indexOf(job.step);
    if(at)return move(job,steps[at-1]);
    if(!job.folder)return finish(job);
    // Nothing is thrown away. The next click on the button goes on from here.
    job.canceled=true;hide();
    notify(job.writing?tr(`已退出交接。${job.who} 会把文档写完，下次点「交接」可以接着来。`,`Handoff closed. ${job.who} finishes the document, and Hand off continues from here.`):
      tr('已退出交接。文档和你的选择都还在，下次点「交接」可以接着来。','Handoff closed. The document and your answers are kept, and Hand off continues from here.'),6000);
  }
  function settle(job,{root,folder}){
    Object.assign(job,{root,folder,project:root===job.from.home?'project':root.split('/').pop()||'project',items:null,loadError:'',kind:''});
  }
  function written(job){
    Object.assign(job,{writing:null,last:{root:job.root,folder:job.folder,age:0},use:'old'});load(job);
  }
  // The agent wrote nothing new, so go on with the document from before.
  function reuse(job){
    settle(job,job.last);Object.assign(job,{writing:null,use:'old'});load(job);
  }
  // A document from before a closed tab or a restart is still on the server.
  function seek(job){
    if(job.writing||job.phase!=='ask')return;
    job.seeking=ask(job.from,'last',identity(job.tab.pane)).then(last=>{
      if(last&&!job.last)job.use=last.age<86400?'old':'new';
      job.last=last;
    },()=>{}).then(()=>{if(shown===job&&job.step==='to'&&!job.busy)draw()});
  }
  function lock(){
    box.setAttribute('aria-busy',String(!!shown?.busy));
    next.disabled=back.disabled=!!shown?.busy;
  }

  function optionRow(view,item,i){
    const row=textButton('',()=>choose(i),'agentOption'),text=el('span','choiceTextLine');
    text.append(el('b','',item.label));
    if(item.tag)text.firstChild.append(el('i','handoffTag'+(item.must?' must':''),item.tag));
    if(item.detail)text.append(el('small','',item.detail));
    if(item.head){row.append(icon('caret'));row.classList.add('handoffHead');row.setAttribute('aria-expanded',String(item.open))}
    else row.append(el('span',view.multi?'choiceCheck':'choiceRadio'));
    if(item.code){row.append(el('span','handoffCode',item.code));row.classList.add('handoffInner')}
    row.append(text);
    if(item.size)row.append(el('span','handoffSize',item.size));
    row.disabled=!!item.off;row.title=item.label;
    if(view.multi)row.classList.toggle('checked',item.checked);
    return row;
  }
  function draw(){
    const job=shown;if(!job)return;
    const view=job.view=job.phase==='ask'?waiting(job)||views[job.step](job):ends[job.phase](job);
    const mark=job.phase+job.step,same=box.dataset.view===mark&&box.job===job,top=same?rows.scrollTop:0;
    const {activeElement}=document,held=box.contains(activeElement)||activeElement===document.body,typing=activeElement?.tagName==='TEXTAREA';
    box.dataset.view=mark;box.job=job;links=connections();
    art.dataset.pose=view.pose||'setup';title.textContent=view.title;
    close.title=job.folder?tr('先收起，点「交接」回来','Close for now. Select Hand off to return'):tr('关闭','Close');
    const steps=route(job),at=steps.indexOf(job.step);
    chips.hidden=job.phase!=='ask';
    chips.replaceChildren(...steps.map((id,i)=>{
      const chip=textButton(tr(...names[id]),()=>{if(!job.busy)move(job,id)},'choiceChip');
      chip.classList.toggle('done',i<job.reached&&i!==at);chip.setAttribute('aria-current',String(i===at));
      chip.disabled=i>job.reached;return chip;
    }));
    const text=(view.text||'').split('\n').filter(Boolean).map(line=>el('p','',line));
    if(view.live)text.push(el('p','pendingLink handoffLive'));
    context.replaceChildren(...view.context||[],...text);context.hidden=!context.childElementCount;
    rows.className=view.doc!=null?'handoffDoc previewArticle scroll':view.body?'handoffField':'agentOptions scroll'+(view.multi?' multiple':'');
    const {items}=view;
    if(items&&!view.multi&&view.key)job.index=items.findIndex(i=>i.value===(job[view.key]||job.cursor));
    if(view.doc!=null)rows.replaceChildren(Reader.renderMarkdown(view.doc));
    else rows.replaceChildren(...view.body||(items||[]).map((item,i)=>optionRow(view,item,i)));
    rows.hidden=!rows.childElementCount;
    extra.replaceChildren(...view.extra||[]);extra.hidden=!extra.childElementCount;
    back.hidden=view.back===null;setText(back,view.back||(at?tr('上一步','Back'):tr('取消','Cancel')));
    other.hidden=!view.other;setText(other,view.other?.[0]||'');
    next.hidden=view.next===null;setText(next,view.next||tr('下一步','Next'));
    lock();next.disabled||=!!view.off;
    setText(help,view.help||(view.multi?tr('空格勾选 · Enter 下一步','Space to tick · Enter to continue'):items?.length>1?tr('↑ ↓ 选择 · Enter 下一步','↑ ↓ Navigate · Enter to continue'):''));
    rows.scrollTop=top;
    if(items)highlightRow(rows,job.index,view.multi?'aria-current':'aria-pressed');
    const chip=chips.children[at];
    if(chip)chips.scrollLeft=chip.offsetLeft-(chips.clientWidth-chip.offsetWidth)/2;
    status(job);
    if(held&&!modalOpen()&&!$('stage').hidden){
      const input=view.body&&rows.querySelector('input');
      if(input){input.focus({preventScroll:true});if(!same)input.select()}
      else (typing&&extra.contains(activeElement)?activeElement:box).focus({preventScroll:true});
    }
  }
  // What changes by itself, without drawing the questions again.
  function status(job){
    const w=job.writing;
    if(shown===job){
      caption.classList.toggle('pendingLink',!!w&&w.quiet<5&&job.phase==='ask'&&!job.view.live);
      setText(caption,job.phase!=='ask'||!job.folder?tr('交接','Handoff')+(job.project?' · '+job.project:''):w?
        w.quiet>4?tr(`${job.who} 停下来了`,`${job.who} stopped`):tr(`${job.who} 正在写 HANDOFF.md`,`${job.who} is writing HANDOFF.md`):tr('HANDOFF.md 写好了','HANDOFF.md is ready'));
      const live=context.querySelector('.handoffLive');
      if(live&&w){
        const minutes=Math.floor((Date.now()-w.since)/60000);
        setText(live,minutes?tr(`已经写了 ${minutes} 分钟`,`${minutes} min so far`):tr('正在写','Writing'));
      }
      const bar=extra.querySelector('.handoffMeter');
      if(bar){
        const part=job.stage==='carry'?Math.min(.98,job.total?job.sent/job.total:1):1;
        bar.firstChild.style.width=part*100+'%';bar.setAttribute('aria-valuenow',Math.round(part*100));
        setText(bar.nextSibling,{carry:tr('正在打包传输','Packing and sending')+` · ${human(Math.min(job.sent,job.total))} / ${human(job.total)}`,
          unpack:tr('正在那边解开文件','Unpacking there'),launch:tr('正在叫醒那边的 agent','Waking up the agent there')}[job.stage]||tr('正在准备','Preparing'));
        back.disabled=job.stage!=='carry';
      }
    }
    if(job.phase==='sending'&&transfer){
      if(visible(job))$('transfer').hidden=true;else progress(tr('交接 · ','Handoff · ')+job.project,Math.min(job.sent,job.total),job.total);
    }
    if(active===job.tab)button(job);
  }
  function button(job){
    const label=!job||job.canceled?tr('交接','Hand off'):job.phase==='sending'?tr('正在交接…','Handing over…'):job.phase==='done'?tr('交接完成','Handed over'):
      job.phase==='failed'||!job.writing||job.writing.quiet>4?tr('继续交接','Continue handoff'):tr('正在写交接…','Writing handoff…');
    setText(trigger.lastElementChild,label);
    trigger.classList.toggle('waiting',!!job&&!job.open&&!job.canceled&&job.phase!=='sending'&&!(job.writing?.quiet<5));
  }
  function paint(t){
    const job=t.handoff;
    if(t.expect)verify(t);
    button(job);
    // A question of the agent itself comes first. The handoff returns once it is answered.
    const show=!!job?.open&&!t.raw&&$('choiceOverlay').hidden,fresh=show&&(shown!==job||overlay.hidden);
    const had=box.contains(document.activeElement);
    overlay.hidden=!show;shown=show?job:null;
    if(fresh){
      draw();
      if(!$('stage').hidden&&!modalOpen())box.focus({preventScroll:true});
    }else if(had&&!show&&!t.raw&&$('choiceOverlay').hidden)$('draft').focus({preventScroll:true});
  }
  function hide(){
    const job=shown;
    if(!job||job.busy)return;
    if(!job.folder||job.phase==='done')return finish(job);
    job.open=false;paint(job.tab);status(job);
  }
  function finish(job,go=false){
    clearTimeout(job.lookTimer);job.tab.handoff=null;
    if(active===job.tab)paint(job.tab);
    if(go&&job.opened&&tabs.includes(job.opened))selectTab(job.opened);
  }
  trigger.onclick=()=>{
    const t=active;
    if(!t?.pane.agent)return;
    // The server that was chosen may be gone from the list since then.
    if(t.handoff&&t.handoff.to!=='local'&&!Object.values(servers).includes(t.handoff.to)&&t.handoff.phase!=='sending')t.handoff=null;
    const job=t.handoff||=create(t);
    if(!job.open||overlay.hidden)seek(job);
    job.canceled=false;
    if(t.raw){job.open=true;setMode(false)}
    else{job.open=!job.open||overlay.hidden;paint(t);if(job.open&&!$('choiceOverlay').hidden)notify(tr(`${job.who} 正在问你问题，回答后就能继续交接。`,`${job.who} has a question for you. Answer it, then continue.`))}
  };

  // Talk to the agent of this conversation, the same way as a typed message.
  function ready(job){
    const t=job.tab;
    if(!canWrite(t))throw Error(tr('正在确认窗格状态，请稍等一下再点。','Checking the pane. Try again in a moment.'));
    if(t.menu||t.commandEdit||t.openingModel||t.remoteDraft)throw Error(tr(`${job.who} 的输入框里还有没发的文字，或者开着菜单。请先处理好，再继续交接。`,`${job.who} has unsent text or an open menu. Finish that first, then continue the handoff.`));
  }
  async function tell(job,text){
    ready(job);
    const t=job.tab,old=await ask(job.from,'state',{folder:job.folder});
    ready(job);beginWrite(t);
    try{
      await rpc(t.server,'send',{...identity(t.pane),text,submit:true});
      Recent.touch(t.server,t.pane);Conversation.sent(t,text);
      job.writing={since:Date.now(),old,seen:'',same:0,quiet:0};job.placed=job.wish=null;
    }finally{
      t.writing=false;t.tag='';
      if(t===active){inputState();requestMenu(t)}
    }
  }
  async function amend(job){
    const text=said(job,'wish');
    if(job.busy)return;
    if(!text){notify(tr('请先写下修改意见。','Write what should be changed first.'));return}
    job.busy=true;lock();
    try{await tell(job,amendPrompt(job,text))}
    catch(e){notify(errorMessage(e),6000)}
    finally{job.busy=false;if(shown===job)draw()}
  }
  async function load(job){
    const {from,root,folder}=job,old=new Set((job.items||[]).map(i=>i.path)),run=job.loading={};
    job.items=null;job.loadError='';
    if(shown===job)draw();
    try{
      const found=await ask(from,'contents',{root,folder},60000);
      if(job.loading!==run)return;
      const fresh={...job,...found},there=new Set(everything(fresh).map(i=>i.path));
      for(const path of job.picked)if(!there.has(path))job.picked.delete(path);
      if(job.kind==='server')for(const i of found.items)if(i.must&&!old.has(i.path))job.picked.add(i.path);
      if(job.step==='check')await note(fresh);else recheck(job);
      if(job.loading!==run)return;
      Object.assign(job,found,{doc:fresh.doc});
    }catch(e){if(job.loading===run)job.loadError=errorMessage(e)}
    if(shown===job)draw();
  }
  // The document is complete once pack.json, which comes last, is new and valid, both files rest,
  // and the agent is done with its turn. If it goes on with something else, a longer rest will do.
  async function watch(job){
    const w=job.writing,t=job.tab;
    if(!w||job.looking||!job.from.online||job.canceled&&w.quiet>4)return;
    job.looking=true;
    try{
      const now=await ask(job.from,'state',{folder:job.folder});
      if(job.writing!==w||t.handoff!==job)return;
      const files=now.doc&&now.pack&&now.pack!==w.old.pack?now.doc+' '+now.pack:'',rests=['checking','idle','reply','complete','blocked'].includes(t.task)||t.missing;
      w.same=files&&files===w.seen?w.same+1:0;w.seen=files;
      if(w.same>=(rests?1:5)){
        written(job);
        if(!visible(job)&&!job.canceled)notify(job.from.name+' · '+tr('HANDOFF.md 写好了，点「交接」继续。','HANDOFF.md is ready. Select Hand off to continue.'),7000);
      }else{
        const before=w.quiet>4;
        w.quiet=rests&&!files?w.quiet+1:0;
        if(before!==w.quiet>4&&shown===job&&['files','check'].includes(job.step))draw();
      }
      status(job);
    }catch{}finally{job.looking=false}
  }
  setInterval(()=>{
    for(const t of tabs)if(t.handoff)watch(t.handoff);
    // Follow a connection that is being made, or one that drops.
    if(shown?.step==='to'&&shown.phase==='ask'&&!shown.busy&&links!==connections()&&(next.disabled||document.activeElement!==shown.wish))draw();
  },2000);

  async function idle(job){
    const {to}=job,p=to.panes.find(v=>v.token===job.place);
    if(!p)throw Error(tr('那个对话已经关闭，请返回重新选择。','That conversation is closed. Go back and choose another.'));
    const snap=await rpc(to,'snapshot',{...identity(p),lines:200}),frame=Reader.frame(snap.text,p,false,false,snap.cursor);
    if(snap.mode||snap.command!==p.cmd||frame.menu||frame.activity||frame.draft||!Reader.atPrompt(snap.text,p.agent,snap.cursor)){
      throw Error(tr('那个对话正忙，或者输入框里还有没发的文字。等它空下来，再点「重试」。','That conversation is busy or holds unsent text. Try again once it is free.'));
    }
    return p;
  }
  const bytes=data=>data.length*3/4-(data.endsWith('==')?2:data.endsWith('=')?1:0);
  // One batch is read while the one before is still being written.
  async function carry(job,run){
    const {from,to}=job,key=crypto.randomUUID(),mine=to==='local';
    try{
      let path='';
      if(mine){if(!await local('choose',{name:job.project+'-handoff.tar.gz',key,length:-1}))return null}
      else path=await ask(to,'receive',{key,path:job.path});
      ensureActive(run);
      await ask(from,'pack',{key,root:job.root,folder:job.folder,picked:[...job.picked],name:mine?'HANDOFF.md':noteOf(job)});
      job.stage='carry';
      let offset=0,end=false,writing=Promise.resolve();
      const write=async pieces=>{
        const sent=[];
        for(const {data,done,end:last} of pieces){
          if(data){
            const chunk={key,offset,data};
            offset+=bytes(data);
            if(mine)await local('append',chunk);else sent.push(rpc(to,'write',chunk));
          }
          job.sent=done;end=last;
        }
        await Promise.all(sent);
      };
      while(!end){
        ensureActive(run);status(job);
        const start=offset,[pieces]=await Promise.all([Promise.all(Array.from({length:6},(_,i)=>ask(from,'read',{key,offset:start+i*block}))),writing]);
        writing=write(pieces);writing.catch(()=>{});
        if(mine)await writing;
      }
      await writing;ensureActive(run);
      job.stage='unpack';status(job);
      if(mine){await local('commit',{key,length:offset});return {}}
      return {...await ask(to,'unpack',{key},3600000),path};
    }finally{
      if(mine)local('abort',{key}).catch(()=>{});else if(to.online)rpc(to,'cancel',{key}).catch(()=>{});
      if(from.online)rpc(from,'cancel',{key}).catch(()=>{});
    }
  }
  async function launch(job){
    const {to,how,model,effort}=job,text=takePrompt(job);
    if(how==='agent'){
      const p=await idle(job);
      await rpc(to,'send',{...identity(p),text,submit:true});
      return p;
    }
    const first={text,model,effort},{path}=job.placed;
    let p;
    if(how==='window'){
      const near=to.panes.find(v=>v.sid===job.place);
      if(!near)throw Error(tr('那个会话已经结束，请返回重新选择。','That session has ended. Go back and choose another.'));
      p=await rpc(to,'shell',{...identity(near),sid:near.sid,session:near.session,launch:job.agent,path,first});
      if(!to.panes.some(v=>v.token===p.token))to.panes.push(p);
    }else{
      const id=await rpc(to,'create',{name:job.name,path,launch:job.agent,first}),panes=await rpc(to,'list');
      syncPanes(to,panes);
      p=panes.find(v=>v.id===id);
      if(!p)throw Error(tr(`${programs[job.agent]} 一启动就退出了。请在那台服务器上手动运行一次，看看报什么错。`,`${programs[job.agent]} exited right away. Run it once by hand on that server to see the error.`));
      p.agent=job.agent==='codex'?'Codex':'Claude';
    }
    setTimeout(()=>refresh(to,true),1700);
    return p;
  }
  async function send(job){
    const {from,to}=job,mine=to==='local';
    if(transfer){notify(tr('已有文件正在传输，等它结束再发送。','Another transfer is running. Wait for it to finish.'));return}
    if(mine&&!job.picked.size){
      if(await download(job.project+'-HANDOFF.md',job.folder+'/HANDOFF.md')){job.phase='done';job.placed={};if(shown===job)draw()}
      return;
    }
    const goal=JSON.stringify([mine||to.name,job.path,[...job.picked],said(job,'task')]);
    if(job.placed?.goal!==goal)job.placed=null;
    Object.assign(job,{phase:'sending',stage:'',sent:0,total:total(job)});
    const run=transfer={cancelled:false,server:from,epoch:from.epoch,tab:job.tab};
    inputState();if(shown===job)draw();
    try{
      if(job.how==='agent'&&!mine)await idle(job);
      if(!job.placed){
        if(!mine)await note(job);
        const placed=await carry(job,run);
        if(!placed){job.phase='ask';return}
        job.placed={...placed,goal};
      }
      if(!mine){
        job.stage='launch';status(job);
        job.opened=openTab(to,await launch(job),true);
        if(job.how!=='agent'&&(job.model||job.effort))job.opened.expect={model:job.model,effort:job.effort};
      }
      job.phase='done';
      if(!visible(job))notify(mine?tr('交接文件已保存。','The handoff is saved.'):tr(`项目已经交给 ${to.name}。`,`${to.name} has taken over the project.`),6000);
    }catch(e){
      // Stopping it by hand is no failure.
      if(run.cancelled&&from.online&&from.epoch===run.epoch){job.phase='ask';notify(tr('已取消发送。','Sending was canceled.'))}
      else{
        job.phase='failed';job.error=errorMessage(e);
        if(!visible(job))notify(tr('交接没有成功，点「继续交接」查看。','The handoff did not finish. Select Continue handoff.'),6000);
      }
    }finally{
      transfer=null;$('transfer').hidden=true;inputState();
      if(active===job.tab)button(job);
      if(shown===job)draw();
    }
  }
  // Codex has no flag of its own for the effort, so look at what the new conversation reports.
  function verify(t){
    const label=t.modelLabel||'',words=label.toLowerCase().split(/\s+/),{model,effort}=t.expect;
    if(!/\d/.test(label))return;
    t.expect=null;
    const wrong=model&&!/^(?:default|best|opusplan)$/.test(model)&&!flat(label).includes(flat(model))||
      effort&&words.some(w=>w in effortNames)&&!words.includes(effort);
    if(wrong)notify(tr(`这里现在用的是 ${label}，和你选的不一样。点输入框下方的模型按钮可以改。`,`This conversation runs ${label}, not what you chose. Use the model button below to change it.`),8000);
  }
  box.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||e.ctrlKey||e.altKey||e.metaKey)return;
    const typing=['INPUT','TEXTAREA'].includes(e.target.tagName),button=e.target.tagName==='BUTTON';
    const run={Escape:()=>hide(),ArrowUp:()=>step(-1),ArrowDown:()=>step(1),
      ...typing||button?{}:{Enter:()=>{if(shown.view.items?.[shown.index]?.head)choose(shown.index);else advance()},' ':()=>{if(shown.view.multi)choose(shown.index)}}}[e.key];
    if(!run||typing&&e.key!=='Escape')return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat||e.key.startsWith('Arrow'))run();
  };
  return {paint,pending:t=>!!t.handoff?.folder&&t.handoff.phase!=='done'&&!t.handoff.canceled,front:()=>shown&&!overlay.hidden?box:null};
})();
