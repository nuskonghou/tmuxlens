
'use strict';
const $=id=>document.getElementById(id);
function setText(node,value){
  if(node.textContent!==value)node.textContent=value;
}
const icons={
  filePlus:'M4 3h10l5 5v3M14 3v6h5M4 3v18h8M18 14v8m-4-4h8',
  folderPlus:'M3 6V5h6l2 2h10v5M3 6v13h8M17 13v8m-4-4h8',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  chart:'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  windows:'M8 7V3h13v13h-5M3 8h13v13H3z',
  more:'M5 11a1 1 0 1 1 0 2 1 1 0 1 1 0-2M12 11a1 1 0 1 1 0 2 1 1 0 1 1 0-2M19 11a1 1 0 1 1 0 2 1 1 0 1 1 0-2',
  star:'M12 2l3 6.5 7 1-5.2 5 .9 7-5.7-3.4-6 3.4 1-7-5-5 7-1z',
  pic:'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM3 17l5-5 5 5 3-3 5 5M17 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  source:'M8 6l-6 6 6 6m8-12 6 6-6 6M14 4l-4 16',
  doc:'M4 3h12l4 4v14H4zM15 3v5h5M8 12h8M8 16h6',
  keyboard:'M2 5h20v14H2zM5 9h1m3 0h1m3 0h1m3 0h1M5 12h1m3 0h1m3 0h1m3 0h1M8 15h8',
  server:'M4 3h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm0 11h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1zM7 6.5h1M7 17.5h1',
  arrow:'M4 12h16m-6-6 6 6-6 6',up:'M12 20V4m-6 6 6-6 6 6',down:'M12 4v16m-6-6 6 6 6-6',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  exit:'M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6',
  reload:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
  plus:'M12 5v14M5 12h14',panel:'M3 4h18v16H3zM9 4v16',
  folder:'M3 6a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  terminal:'M3 4h18v16H3zM7 9l3 3-3 3m6 0h4',
  clip:'M20 11 11 20a5.7 5.7 0 0 1-8-8l9-9a4.1 4.1 0 0 1 6 6l-9 9a2.15 2.15 0 0 1-3-3l8-8',
  x:'M6 6l12 12M6 18 18 6',file:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h5',
  upload:'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
  copy:'M9 9h11v12H9zM15 6V3H4v12h2',
  relay:'M3 4h5v16H3zM16 4h5v16h-5zM10 12h4m-2-2 2 2-2 2',
  person:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 0 1 16 0',
  caret:'M9 5l7 7-7 7',
  claude:'M12 2v20M2 12h20M5 5l14 14M19 5 5 19M8 3l8 18M3 16l18-8',
  codex:'M12 2l9 5v10l-9 5-9-5V7zM10 9l-3 3 3 3m4-6 3 3-3 3'
};
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');
  svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.75');
  svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',icons[name]);svg.append(path);return svg;
}
document.querySelectorAll('[data-i]').forEach(el=>el.append(icon(el.dataset.i)));
function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
}
function action(name,title,fn) {
  const b=el('button','icon');b.title=title;b.append(icon(name));b.onclick=fn;return b;
}
function textButton(text,fn,cls=''){
  const b=el('button',cls,text);b.type='button';b.onclick=fn;return b;
}
const web=window.chrome.webview;
// Windows share one connection per server. The number at the end of each request id
// says which window asked, so the answer finds its way back.
const windowSlot=window.deskWindow?.slot||1;
const pending=new Map(),tabs=[];
let serial=0,active=null,toastHandle,transfer=null,listingRevision=0,creationServer=null;
function newServer(name,command){
  return {name,command,online:false,connecting:false,canceled:false,home:'',machine:'',panes:[],error:'',timer:null,retry:null,
    attempts:0,epoch:0,refreshing:false,filter:'all',search:'',opened:new Set(),collapsed:new Set(),searchClosed:new Set(),
    lastTab:null,tabsFolded:true,seen:false,folder:'',parent:'',showHidden:false,adding:false,older:false,clockDelta:0};
}
const servers=Object.create(null);
let current=newServer('','');
function notify(message,ms=3300){
  $('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastHandle);
  toastHandle=setTimeout(()=>$('toast').hidden=true,ms);
}
function errorMessage(e){return String(e.message||e).slice(0,650)}
function request(data,server=null,timeout=45000){
  if(server&&!server.online&&data.op!=='hello')return Promise.reject(Error(server.name+tr(' 已断开。',' disconnected.')));
  return new Promise((resolve,reject)=>{
    const id=++serial*64+windowSlot;
    const timer=setTimeout(()=>{
      pending.delete(id);reject(Error(data.op==='tmux-install'
        ?tr('服务器可能仍在安装，请稍后点「重新检测」。','Installation may still be running. Select Check again in a moment.')
        :tr('连接超时，请检查远端状态。','Connection timed out. Check the remote host.')));
    },timeout);
    pending.set(id,{resolve,reject,timer,server});
    web.postMessage({...data,id});
  });
}
function rpc(server,op,data={}){
  return request({type:'call',cluster:server.name,op,...data},server);
}
function local(type,data={}){return request({type,...data},null,type==='choose'?600000:30000)}
function short(path,server=current){
  const home=server.home;
  return path===home?'~':home&&path.startsWith(home+'/')?'~'+path.slice(home.length):path;
}
function identity(p){return {pane:p.id,token:p.token,command:p.cmd}}
function invalidate(s){
  if(active?.server===s&&!$('stage').hidden)saveTab();
  clearLinkNotice(s);
  Cluster.reset(s);
  if(current===s)FilePreview.close();
  clearTimeout(s.timer);clearTimeout(s.retry);s.retry=null;
  s.online=false;s.connecting=false;s.refreshing=false;s.epoch++;
  Login.drop(s);
  if(transfer?.server===s)transfer.cancelled=true;
  if(ConsolePane.active()?.server===s)ConsolePane.stop();
  for(const [id,item] of pending){
    if(item.server!==s)continue;
    clearTimeout(item.timer);pending.delete(id);item.reject(Error(s.name+tr(' 连接已断开。',' disconnected.')));
  }
  s.tracked='';
  for(const t of tabs)if(t.server===s){
    Tasks.clear(t);resetInput(t);t.loading=t.fetchingHistory=t.wantHistory=false;t.rev++;
  }
  Tasks.paint();
}
function connect(s,auto=false){
  if(s.connecting||s.online)return;
  invalidate(s);s.connecting=true;s.canceled=false;s.error='';if(!auto)s.attempts=0;
  // Reconnect in the background only with known answers. Never pop up a sign-in unasked.
  web.postMessage({type:'connect',cluster:s.name,command:s.command,quiet:auto&&s.seen});
  watchConnection(s);
  renderServer();
}
function watchConnection(s){
  const version=s.epoch;
  clearTimeout(s.timer);
  s.timer=setTimeout(()=>{
    if(version!==s.epoch||!s.connecting)return;
    web.postMessage({type:'disconnect',cluster:s.name});
    offline(s,tr('等待连接超时，请检查网络、SSH 登录凭据和远程主机。','Connection timed out. Check the network, SSH credentials and remote host.'));
  },65000);
}
function offline(s,message,python=''){
  // Only a dropped connection comes back by itself. A new one that fails says so at once.
  const first=!s.online&&!s.attempts;
  const retry=!first&&!/permission denied|host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED|expiredtoken|需要重新登录|sign in again/i.test(message);
  invalidate(s);s.error=python?message+'\n'+python:message;
  if(retry&&s.attempts<3){
    s.attempts++;
    s.retry=setTimeout(()=>connect(s,true),3000*s.attempts);
  }
  renderServer();
  if(first)Failure.open(s,python);
}
function disconnect(){
  const s=current;
  if(transfer?.server===s){notify(tr('请先完成或取消这台服务器上的文件传输。','Finish or cancel the file transfer on this server first.'));return}
  invalidate(s);s.error='';s.attempts=0;
  web.postMessage({type:'disconnect',cluster:s.name});
  const other=Object.values(servers).find(o=>o.online||o.connecting);
  if(other)showServer(other);
  else{
    activate(null,s);
    $('start').hidden=false;$('shell').hidden=true;PageZoom.sync();
  }
}
function opened(s,m,joined){
  const restored=!!s.attempts;
  clearTimeout(s.timer);s.online=s.seen=true;s.connecting=false;s.attempts=0;s.machine=m.host;s.home=m.home;s.error='';
  s.folder=s.home;s.parent=s.home;
  s.tmux=m.tmux!==false;s.slurm=!!m.slurm;
  s.setup={offer:m.setup,busy:false,skipped:false,message:''};
  s.clockDelta=m.sampledAt?m.sampledAt-Date.now()/1000:0;
  syncPanes(s,m.panes);
  if(current===s)activate(active,s);else renderServer();
  if(s.slurm)Cluster.load(s);
  if(joined)return;
  if(m.notice)notify(s.name+' · tmux · '+m.notice,8000);
  else if(s.tmux&&$('blank').hidden)showLinkNotice(s,(restored?tr('已重新连接 ','Reconnected to '):tr('已连接 ','Connected to '))+s.name);
}
// Another window already has this server open. Use its connection and ask for the current state.
async function join(s){
  const epoch=s.epoch;
  try{
    const m=await rpc(s,'hello');
    if(s.epoch===epoch&&s.connecting)opened(s,m,true);
  }catch(e){
    if(s.epoch!==epoch||!s.connecting)return;
    web.postMessage({type:'disconnect',cluster:s.name});offline(s,errorMessage(e));
  }
}
web.addEventListener('message',({data:packet})=>{
  const s=typeof packet.source==='string'?servers[packet.source]:null,m=packet.response||packet;
  if(packet.lost&&s){if(s.connecting||s.online)offline(s,packet.lost);return}
  if(packet.ask&&s){
    if(!s.connecting)return;
    clearTimeout(s.timer);Login.open(s,packet.ask);return;
  }
  if('waiting' in packet&&s){
    // Another window is asking for the password. It may take a while to type.
    if(s.connecting){if(packet.waiting)clearTimeout(s.timer);else watchConnection(s)}
    return;
  }
  if(packet.joined&&s){if(s.connecting)join(s);return}
  if(m.ready===false&&s){
    if(!s.connecting)return;
    web.postMessage({type:'disconnect',cluster:s.name});
    offline(s,tr('服务器上没有 Python 3.6 或更高版本。','The server has no Python 3.6 or later.'),
      pythonCommand(m.manager,m.root)||tr('请联系管理员安装 python3。','Ask your administrator to install python3.'));
    return;
  }
  if(m.ready&&s){
    if(s.connecting)opened(s,m);
    return;
  }
  if(m.task&&s){Tasks.receive(s,m.task);return}
  if(m.stream&&s){ConsolePane.frame(s,m);return}
  const waiter=pending.get(m.id);
  if(!waiter||(s&&waiter.server!==s))return;
  clearTimeout(waiter.timer);pending.delete(m.id);
  if(m.ok)waiter.resolve(m.value);else waiter.reject(Error(m.error||tr('操作失败','Operation failed')));
});
function showServer(s){
  $('start').hidden=true;$('shell').hidden=false;PageZoom.sync();
  if(s!==current||!active)activate(s.lastTab&&tabs.includes(s.lastTab)?s.lastTab:null,s);
  if(!s.online&&!s.connecting)connect(s);
}
for(const id of ['about','author'])$(id).onclick=()=>local(id).catch(e=>notify(errorMessage(e)));
$('disconnect').onclick=disconnect;
$('relink').onclick=()=>connect(current);
$('fold').onclick=()=>$('shell').classList.toggle('folded');
function renderServer(){
  for(const b of document.querySelectorAll('.clusterBar button')){
    const s=servers[b.dataset.host];
    b.classList.toggle('on',s===current);
    b.classList.toggle('connected',s.online);b.classList.toggle('linking',s.connecting||!!s.retry);
    b.classList.toggle('failed',!!s.error&&!s.retry);
    b.title=s.name+' · '+(s.online?s.machine:s.connecting?tr('连接中','Connecting'):s.retry?tr('正在重试','Retrying'):s.error?tr('连接失败，点击重试','Connection failed. Click to retry'):tr('点击连接','Click to connect'));
  }
  const s=current;
  $('disconnect').title=s.connecting?tr('取消连接 ','Cancel connection to ')+s.name:tr('断开 ','Disconnect from ')+s.name+tr('，保留 tmux 会话',' and keep tmux sessions');
  $('machine').textContent=s.online?'SSH · '+s.machine:s.connecting?(s.attempts?tr('正在重连 ','Reconnecting to ')+s.name+' · '+s.attempts+'/3':tr('正在连接 ','Connecting to ')+s.name+'…'):s.name+tr(' 已断开',' disconnected');
  $('machine').title=$('machine').textContent;
  $('relink').hidden=s.online||s.connecting;
  $('sidebar').classList.toggle('offline',!s.online);
  $('new').disabled=$('showFiles').disabled=$('refresh').disabled=!s.online;
  $('addTab').disabled=$('new').disabled=!s.online||s.adding||!s.tmux;
  $('manageSessions').disabled=!s.online||!s.tmux;
  $('addTab').title=$('new').title=tr('在 ','New tmux session on ')+s.name+keyLabel(tr(' 新建 tmux 会话 · Ctrl+T',' · Ctrl+T'));
  $('filter').value=s.search;
  for(const b of document.querySelectorAll('[data-filter]'))b.classList.toggle('on',b.dataset.filter===s.filter);
  $('blank').hidden=!!active&&s.online&&!active.missing;
  $('findToggle').hidden=!$('blank').hidden||!!active?.raw;
  if(!$('blank').hidden){
    paintConnection(s,active?.missing);
    $('make').textContent=s.online?(s.adding?tr('正在新建终端…','Starting a terminal…'):tr('新开终端','New terminal')):s.connecting?tr('取消连接','Cancel connection'):tr('重新连接','Reconnect');
    $('make').disabled=s.adding||s.online&&!s.tmux;$('createEmpty').hidden=!s.online||!s.tmux;
  }
  if(!s.online||active?.missing){
    $('stage').hidden=$('terminalPanel').hidden=$('modes').hidden=true;
    if(!$('files').hidden)filePanel(false);
  }
  updateTitle();drawTabs();drawList();Cluster.paint();paintSetup(s);
}
function paintSetup(s){
  const area=$('tmuxSetup');
  area.hidden=!s.online||s.tmux;
  area.replaceChildren();
  if(area.hidden)return;
  $('blank').hidden=true;
  const state=s.setup,offer=state.offer;
  const target=s.name===s.machine?s.name:s.name+' ('+s.machine+')';
  area.classList.toggle('standalone',$('cluster').hidden);
  area.classList.toggle('collapsed',state.skipped);
  const card=el('div','setupCard'),art=el('span','mascot'),box=el('div','setupBody');
  art.dataset.pose=setupPose(state);art.setAttribute('aria-hidden','true');
  card.append(art,box);area.append(card);
  const toggle=()=>{state.skipped=!state.skipped;paintSetup(s)};
  if(state.busy){
    box.append(el('b','pendingLink',state.busy==='install'?tr('正在安装 tmux','Installing tmux'):tr('正在检测 tmux','Checking for tmux')),
      el('p','',target+tr(' · 请保持连接，可以切换到其他服务器。',' · Stay connected. You can switch to another server.')));
    return;
  }
  if(state.skipped){
    box.append(el('span','',tr('暂未启用远程会话，仍可使用文件功能。','Sessions are off. Files are still available.')),
      textButton(tr('设置会话','Set up sessions'),toggle,'outline'));
    return;
  }
  box.append(el('small','setupHost',tr('SSH 已连接 · ','SSH connected · ')+target),
    el('b','',tr('未检测到 tmux','tmux not found')));
  const actions=el('div','setupActions');
  if(offer){
    box.append(el('p','',tr('tmux 让会话在断开连接后继续运行。','tmux keeps sessions running after you disconnect. ')+(offer.download
      ?tr('确认后会从 tmux 官方 GitHub 下载约 1.2 MB 的程序，放到你在这台服务器上的 ~/.local/bin。不需要管理员权限，也不装其他依赖。','Confirm to download the official 1.2 MB build from GitHub into your ~/.local/bin on this server. It needs no administrator rights and no other packages.')
      :tr('确认后会在这台服务器上运行下面的命令。','Confirm to run this command on the server.'))));
    box.append(el('code','',offer.command||'github.com/tmux/tmux-builds · '+offer.download.split('/').pop()));
    actions.append(textButton(tr('确认安装','Confirm installation'),()=>checkSetup(s,true),'primary'));
  }else if(!state.message){
    box.append(el('p','',tr('这台服务器暂不支持自动安装。请自行安装 tmux 或联系管理员，再点「重新检测」。','Automatic installation is unavailable on this server. Install tmux yourself or ask your administrator, then check again.')));
  }
  if(state.message)box.append(el('p','error',state.message));
  actions.append(textButton(tr('重新检测','Check again'),()=>checkSetup(s,false),'outline'),
    textButton(tr('暂时跳过','Skip for now'),toggle));
  box.append(actions);
}
async function checkSetup(s,install){
  const state=s.setup,epoch=s.epoch;
  if(s!==current||!s.online||s.tmux||state.busy||install&&!state.offer)return;
  const msg=install?{op:'tmux-install',confirmed:true,ticket:state.offer.ticket}:{op:'tmux-check'};
  state.busy=install?'install':'check';state.message='';state.skipped=false;paintSetup(s);
  try{
    if(install&&state.offer.download){
      try{msg.data=await request({type:'fetchTmux',file:state.offer.download},null,180000)}
      catch(e){
        if(epoch===s.epoch)state.message=tr('这台电脑没能从 GitHub 下载 tmux，请检查网络后重试：','This computer could not download tmux from GitHub. Check the network and try again: ')+errorMessage(e);
        return;
      }
      if(epoch!==s.epoch)return;
    }
    const result=await request({type:'call',cluster:s.name,...msg},s,install?210000:20000);
    if(epoch!==s.epoch)return;
    s.tmux=result.tmux;state.offer=result.setup;state.message=result.message;
    if(s.tmux)syncPanes(s,result.panes);
  }catch(e){
    if(epoch!==s.epoch)return;
    state.message=errorMessage(e);state.offer=null;
  }finally{
    if(epoch===s.epoch){
      state.busy=false;
      if(s===current)renderServer();else drawTabs();
      if(s.tmux){
        const ready=s.name+tr(' 的会话已就绪，点 + 即可新建。',' is ready. Select + to start a session.');
        if(s!==current)notify(ready);
        else if($('blank').hidden)showLinkNotice(s,ready);
      }
    }
  }
}
function setFilter(value){current.filter=value;renderServer();$('sessions').scrollTop=0}
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>setFilter(b.dataset.filter));
$('filter').oninput=()=>{current.search=$('filter').value;current.searchClosed.clear();drawList();$('sessions').scrollTop=0};
function mark(p){
  const node=el('span','mark '+p.agent);
  node.append(icon(p.agent?p.agent.toLowerCase():'terminal'));
  return node;
}
function program(p){return p.agent==='Claude'?'Claude Code':p.agent||p.cmd}
function windowTitle(p){
  const name=p.windowName?.trim();
  return name&&![p.cmd,p.agent,program(p),p.session].some(v=>v&&v.toLowerCase()===name.toLowerCase())?name:program(p);
}
// Keep just the last-use times for tmux session IDs, independent of linked windows.
const Recent=(()=>{
  const week=7*86400,key='panedesk.recent.v1';
  const clock=()=>Date.now()/1000;
  const stamps={};
  function load(){
    const saved=JSON.parse(localStorage.getItem(key)||'{}');
    for(const [id,value] of Object.entries(saved))if(typeof value==='number'&&Math.abs(value-clock())<=week)stamps[id]=Math.max(value,stamps[id]||0);
  }
  try{load();localStorage.setItem(key,JSON.stringify(stamps))}catch{}
  window.addEventListener('storage',e=>{if(e.key===key)try{load()}catch{}});
  function sessionId(s,p){return [s.name,p.token.split(':').slice(0,2).join(':'),p.sid].join('|')}
  function touch(s,p){
    if(!s.online||!p.sid)return;
    const now=clock(),id=sessionId(s,p);
    if(stamps[id]&&now-stamps[id]<20)return;
    stamps[id]=now;
    try{localStorage.setItem(key,JSON.stringify(stamps))}catch{}
  }
  function age(s,p){
    const remote=p.lastActivity?clock()+s.clockDelta-p.lastActivity:Infinity;
    return Math.max(0,Math.min(remote,clock()-(stamps[sessionId(s,p)]||0)));
  }
  function label(age){
    if(!Number.isFinite(age)||age>315360000)return tr('暂无活动记录','No activity recorded');
    if(age<60)return tr('刚刚','Just now');
    if(age<3600)return Math.floor(age/60)+tr(' 分钟前',' min ago');
    if(age<86400)return Math.floor(age/3600)+tr(' 小时前',' hr ago');
    return Math.floor(age/86400)+tr(' 天前','d ago');
  }
  return {week,touch,age,label};
})();
function drawList(){
  const {search:query,filter,opened,collapsed}=current;
  const search=query.trim().toLowerCase(),groups=new Map();
  if(current.online)for(const p of current.panes){
    if(filter!=='all'&&p.agent!==filter)continue;
    if(search&&![p.session,p.windowName,p.cmd,program(p),p.path,p.id].join(' ').toLowerCase().includes(search))continue;
    if(!groups.has(p.session))groups.set(p.session,[]);
    groups.get(p.session).push(p);
  }
  const openSessions=new Set(tabs.filter(t=>t.server===current&&!t.missing).map(t=>t.pane.sid));
  const sorted=[...groups].map(([name,group])=>{
    const age=Math.min(...group.map(p=>Recent.age(current,p)));
    const pinned=TmuxUI.pinned(current,name);
    const recent=pinned||age<=Recent.week||openSessions.has(group[0].sid);
    return {name,group,age,recent,pinned};
  }).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||Number(b.recent)-Number(a.recent)||a.age-b.age||a.name.localeCompare(b.name,undefined,{numeric:true}));
  const frag=document.createDocumentFragment();
  const earlier=sorted.filter(x=>!x.recent).length;
  $('count').textContent=search?tr('搜索结果 · ','Results · ')+groups.size:tr('收藏与近 7 天 · ','Pinned & recent · ')+(groups.size-earlier);
  $('count').title=search?tr('搜索覆盖所有会话','Search includes all sessions'):tr('按 tmux 的会话活动和本机最近使用时间估算，已打开的会话保持可见','Pinned, open or active in the last 7 days, based on tmux activity and local visits');
  const openTabs=new Set(tabs.filter(t=>t.server===current).map(t=>t.pane.token));
  let divided=false;
  for(const {name,group,age,recent,pinned} of sorted){
    if(!recent&&!search&&!divided){
      divided=true;
      const section=el('button','group older'+(current.older?' open':''));
      section.append(icon('caret'),el('span','',tr('更早的会话','Older sessions')),el('small','',earlier));
      section.setAttribute('aria-expanded',String(current.older));
      section.onclick=()=>{current.older=!current.older;drawList()};
      frag.append(section);
      if(!current.older)break;
    }
    const open=search?!current.searchClosed.has(name):!collapsed.has(name)&&(recent||opened.has(name));
    const b=el('button','group'+(open?' open':''));
    b.title=name+' · '+Recent.label(age);b.setAttribute('aria-expanded',String(open));
    b.append(icon('caret'),el('span','',name),el('small','',group.length));
    const line=el('div','groupRow');
    const tools=action('more',tr('管理 ','Manage ')+name,()=>TmuxUI.open(group[0]));
    line.append(b,tools);frag.append(line);
    if(pinned)b.classList.add('favorite');
    b.oncontextmenu=e=>{e.preventDefault();TmuxUI.open(group[0])};
    b.onclick=()=>{
      if(search){if(open)current.searchClosed.add(name);else current.searchClosed.delete(name)}
      else if(open){collapsed.add(name);opened.delete(name)}
      else{collapsed.delete(name);opened.add(name)}
      drawList();
    };
    if(!open)continue;
    for(const p of group){
      const selected=active&&p.token===active.pane.token&&name===active.pane.session;
      const btn=el('button','pane'+(selected?' on':''));
      const code=p.window+'.'+p.index;
      const custom=p.windowName&&![p.cmd,program(p),p.agent].some(x=>x&&x.toLowerCase()===p.windowName.toLowerCase());
      const title=custom?p.windowName+' · '+program(p):program(p);
      btn.append(mark(p),el('span','name',title),el('small','',code));
      if(!selected&&openTabs.has(p.token))btn.classList.add('isOpened');
      btn.title=title+' · '+name+':'+code+' · '+p.id+' · '+p.path+tr(' · 右键管理',' · Right-click to manage');
      btn.oncontextmenu=e=>{e.preventDefault();TmuxUI.open(p)};
      btn.onclick=()=>openTab(current,p);frag.append(btn);
    }
  }
  if(!sorted.length&&current.online)frag.append(el('div','placeholder',current.panes.length?tr('没有匹配的窗格','No matching panes'):tr('还没有 tmux 会话','No tmux sessions yet')));
  $('sessions').replaceChildren(frag);
}
let renaming=null,lastClick=null;
function modalOpen(){return !!document.querySelector('dialog[open]')}
function editLabel(t){
  renaming=t;
  $('tabLabel').value=t.label||t.pane.session;
  $('tabLabel').placeholder=t.pane.session;
  $('naming').showModal();$('tabLabel').select();
}
$('cancelName').onclick=()=>$('naming').close();
$('renameForm').onsubmit=e=>{
  e.preventDefault();
  if(renaming&&tabs.includes(renaming))renaming.label=$('tabLabel').value.trim();
  $('naming').close();drawTabs();revealTab();
};
$('naming').onclose=()=>{renaming=null;if(active?.raw)ConsolePane.focus()};
// Keep keyboard navigation, the switcher and the visual strip in one order.
function addGroupedTab(list,tab){
  const last=list.findLastIndex(t=>t.server===tab.server);
  list.splice(last<0?list.length:last+1,0,tab);
}
function moveGroup(list,server,destination){
  const start=list.findIndex(t=>t.server===server),to=list.findIndex(t=>t.server===destination);
  if(start<0||to<0||start===to)return;
  const end=list.findLastIndex(t=>t.server===server)+1;
  const after=list.findLastIndex(t=>t.server===destination)+1;
  const block=list.splice(start,end-start);
  list.splice(start<to?after-block.length:to,0,...block);
}
// One color per saved server, the same in every list and in every window.
function groupHue(server){
  const place=Object.values(servers).indexOf(server);
  return [163,217,271,31,342,192,83,9][place]??place*137.508%360;
}
function tint(node,server){node.style.setProperty('--hue',groupHue(server));return node}
function tabGroup(server,count){
  const collapsed=!!server.tabsFolded;
  const group=el('div','tabGroup'+(collapsed?' folded':''));
  group.setAttribute('role','group');group.setAttribute('aria-label',server.name);
  tint(group,server).server=server;
  group.style.setProperty('--members',count);
  const toggle=el('button','groupTag');
  toggle.append(el('span','',server.name),el('small','',count),icon('caret'));
  toggle.title=server.name+tr(' · 点击收起或展开，拖动可整组移动',' · Click to collapse or expand, drag to move the group');
  toggle.setAttribute('aria-expanded',String(!collapsed));
  toggle.onclick=()=>{
    server.tabsFolded=group.classList.toggle('folded');
    toggle.setAttribute('aria-expanded',String(!server.tabsFolded));
    if(!server.tabsFolded&&active?.server===server)revealTab();
    if(active?.raw)ConsolePane.focus();
  };
  toggle.onpointerdown=e=>AppWindow.press(e,server);
  toggle.oncontextmenu=e=>AppWindow.groupMenu(e,server,toggle);
  group.append(toggle);return group;
}
function drawTabs(){
  Tasks.reconcile();
  const frag=document.createDocumentFragment();
  const counts=new Map();
  for(const tab of tabs)counts.set(tab.server,(counts.get(tab.server)||0)+1);
  let group,server;
  for(const tab of tabs){
    if(server!==tab.server){
      server=tab.server;
      group=tabGroup(server,counts.get(server));frag.append(group);
    }
    const p=tab.pane;
    const wrap=el('div','tab'+(active===tab?' selected':'')+(!tab.server.online||tab.missing?' inactive':''));
    wrap.classList.toggle('hasDraft',tab!==active&&!!tab.draft.trim());
    const b=el('button','openTab');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(tab===active));
    wrap.tabRef=tab;wrap.baseTitle=tab.server.name+' · '+p.session+' · '+p.window+'.'+p.index+' · '+program(p);
    b.setAttribute('aria-label',wrap.baseTitle);
    b.append(mark(p),el('span','tabName',tab.label||p.session),el('span','tabIndex',p.window+'.'+p.index));
    b.onclick=e=>{
      const prior=lastClick;lastClick={tab,time:performance.now()};
      if(e.detail&&prior?.tab===tab&&lastClick.time-prior.time<460){
        lastClick=null;editLabel(tab);
      }else selectTab(tab);
    };
    b.onpointerdown=e=>AppWindow.press(e,tab.server,tab);
    wrap.oncontextmenu=e=>AppWindow.tabMenu(e,tab);
    const x=action('x',tr('关闭标签，保留远端窗口','Close tab and keep the remote window'),()=>closeTab(tab));
    wrap.append(b,x);
    wrap.onauxclick=e=>{if(e.button===1)closeTab(tab)};
    group.append(wrap);
  }
  $('tabs').replaceChildren(frag);
  $('tabMenu').hidden=tabs.length<2;
  $('tabCount').textContent=tr(tabs.length+' 个标签',tabs.length+(tabs.length===1?' tab':' tabs'));
  Tasks.paint();AppWindow.mark();
}
function revealTab(){
  const tab=$('tabs').querySelector('.selected');
  if(tab){
    const group=tab.parentNode;
    tab.style.scrollMarginInlineStart=group.firstChild.offsetWidth+'px';
    (group.classList.contains('folded')?group:tab).scrollIntoView({inline:'nearest',block:'nearest'});
  }
  $('sessions').querySelector('.pane.on')?.scrollIntoView({block:'nearest'});
}
$('tabs').addEventListener('wheel',e=>{
  if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){$('tabs').scrollLeft+=e.deltaY;e.preventDefault()}
},{passive:false});
function selectTab(tab){
  if(tab.server.tabsFolded){tab.server.tabsFolded=false;drawTabs();if(tab===active)revealTab()}
  tab.unread=false;Tasks.paint();
  if(tab===active&&tab.server.online&&!tab.missing){
    if(tab.raw)ConsolePane.focus();else $('draft').focus({preventScroll:true});
  }else activate(tab);
  if(!tab.server.online&&!tab.server.connecting)connect(tab.server);
}
function openTab(server,p,background=false){
  if(!background)Recent.touch(server,p);
  let tab=tabs.find(t=>t.server===server&&t.pane.token===p.token);
  if(!tab){
    tab={server,pane:p,preferTerminal:false,visit:false,get raw(){return !this.pane.agent||this.preferTerminal||this.visit},
      missing:false,draft:'',scroll:null,content:null,lines:320,
      rev:0,loading:false,tag:'',verified:'',writing:false,stalled:0,files:false,dir:p.path,follow:true,uploaded:[]};
    addGroupedTab(tabs,tab);
  }else{tab.pane=p;tab.missing=false}
  if(background){drawTabs();drawList()}
  else if(tab===active&&tab.server===current&&tab.server.online&&
    (tab.raw?ConsolePane.isReady():!$('stage').hidden))selectTab(tab);
  else activate(tab);
  return tab;
}
function closeTab(t){
  if(!tabs.includes(t))return;
  if(t.writing||transfer?.tab===t){notify(tr('请等待发送完成，或先取消传输。','Wait for sending to finish or cancel the transfer first.'));return}
  if(Handoff.pending(t)&&!confirm(tr('这个标签里的交接还没有发送，确定关闭吗？','The handoff in this tab has not been sent. Close it anyway?')))return;
  if((t===active?$('draft').value:t.draft).trim()&&!confirm(tr('此标签还有未发送的草稿，确定关闭吗？','This tab has an unsent draft. Close it anyway?')))return;
  dropTabs([t]);
}
// Take tabs of one server off the bar, after closing them or moving them to another window.
function dropTabs(gone){
  const index=tabs.indexOf(gone[0]),{server}=gone[0];
  for(const t of gone)tabs.splice(tabs.indexOf(t),1);
  if(gone.includes(server.lastTab))server.lastTab=tabs.filter(t=>t.server===server).at(-1)||null;
  if(gone.includes(server.recentTab))server.recentTab=null;
  if(gone.includes(active)){
    // Stay with the same server while it has other tabs.
    const near=[tabs[index],tabs[index-1]].filter(Boolean);
    const next=near.find(t=>t.server===server)||near[0]||null;
    activate(next,next?.server||server);
  }else{drawTabs();drawList();Cluster.paint()}
}
function saveTab(){
  ChatFind.close(false);
  if(!active)return;
  active.draft=$('draft').value;
  if(!active.raw&&!$('stage').hidden){
    active.scroll=pinned()?null:$('transcript').scrollTop;
    active.content=document.createDocumentFragment();
    active.content.append(...Array.from($('output').childNodes));
    Conversation.leave(active);
  }
  active.rev++;active.loading=active.fetchingHistory=false;
}
function activate(tab,server=tab?.server){
  if(current!==server||active!==tab)clearLinkNotice(current);
  if($('resourceDetail').open)$('resourceDetail').close();
  FilePreview.close();
  saveTab();ConsolePane.stop();listingRevision++;
  // Only the tabs of the server in use are spread out. The other groups wait as one label each.
  if(server!==current)for(const s of Object.values(servers))s.tabsFolded=s!==server;
  current=server;active=tab;
  requestAnimationFrame(()=>$('hosts').querySelector('.on')?.scrollIntoView({block:'nearest'}));
  if(tab){server.tabsFolded=false;tab.unread=false;server.recentTab=tab}
  server.lastTab=tab;
  $('output').replaceChildren();$('files').hidden=true;$('showFiles').classList.remove('on');
  $('draft').value=tab?.draft||'';$('latest').hidden=true;
  $('stage').hidden=$('terminalPanel').hidden=$('modes').hidden=true;
  if(tab){
    current.opened.add(tab.pane.session);current.collapsed.delete(tab.pane.session);
    tab.verified='';tab.stalled=0;
  }
  renderServer();revealTab();
  if(!tab||!server.online||tab.missing)return;
  if(tab.files)filePanel(true);
  drawView();
}
function drawView(){
  const t=active;if(!t||!t.server.online||t.missing)return;
  paintMenu(t);
  $('modes').hidden=!t.pane.agent;
  $('findToggle').hidden=t.raw;
  $('chat').classList.toggle('on',!t.raw);$('raw').classList.toggle('on',t.raw);
  $('stage').hidden=t.raw;$('terminalPanel').hidden=!t.raw;
  showActivity(t.activity);
  $('insertFile').hidden=!t.uploaded.length;
  if(t.raw)ConsolePane.start(t);
  else{
    if(t.content){$('output').replaceChildren(t.content);t.content=null}
    if(!$('output').hasChildNodes()){t.tag='';$('output').append(el('div','placeholder',tr('正在读取窗格…','Loading pane…')))}
    grow();inputState();
    Conversation.enter(t);
    const area=$('transcript');
    area.scrollTop=t.scroll??area.scrollHeight;$('latest').hidden=pinned();
    if(!typingInUI())(Handoff.front()||$('draft')).focus({preventScroll:true});
    poll(t);
  }
}
function typingInUI(){return modalOpen()||['filter','directory','findText'].includes(document.activeElement.id)}
// A visit is a stay in the terminal for one menu. It ends by itself.
function setMode(raw,visit=false){
  const t=active;
  if(!t?.pane.agent)return;
  if(t.raw===raw){
    // Clicking Terminal during a visit means staying there.
    if(t.visit&&!visit){t.visit=false;t.preferTerminal=true;ConsolePane.label()}
    return;
  }
  saveTab();ConsolePane.stop();
  t.visit=raw&&visit;t.preferTerminal=raw&&!visit;t.aside=false;
  t.verified=t.tag='';t.wantHistory=false;t.command=t.menu=null;
  drawView();
}
// A slash command that opened a menu is finished in the terminal. Leave the
// agent's own questions and approvals to the popup.
function followCommand(t,text,frame,cursor){
  const wait=t.command,choice=frame.menu?.choice;
  if(Date.now()>wait.until||choice?.approval||choice?.tabs||choice?.progress){t.command=null;return false}
  // Sending /diff once more closes its panel, so only a new one is worth a trip.
  const aside=wait.panel&&Reader.sidePanel(text);
  if(!aside&&Reader.atPrompt(text,t.pane.agent,cursor)){
    wait.away=0;
    if(frame.activity&&!wait.busy)t.command=null;
    return false;
  }
  // A single odd frame can be a screen that is still being drawn.
  if(!aside&&!frame.menu&&!wait.away++)return true;
  setMode(true,true);t.aside=aside;
  return true;
}
let visitTimer=0;
function followVisit(t,text,cursor){
  clearTimeout(visitTimer);
  if(!t.visit||!t.pane.agent||!Reader.atPrompt(text,t.pane.agent,cursor)||t.aside&&Reader.sidePanel(text))return;
  visitTimer=setTimeout(()=>{
    if(t!==active||!t.visit)return;
    setMode(false);
    // A slow server can bring the next step of the same command a moment later.
    t.command={until:Date.now()+10000,busy:!!t.activity,away:0};
  },400);
}
$('chat').onclick=()=>setMode(false);
$('raw').onclick=()=>setMode(true);
function syncPanes(s,panes){
  s.panes=panes;
  for(const t of tabs.filter(t=>t.server===s)){
    const p=panes.find(p=>p.token===t.pane.token&&p.sid===t.pane.sid)||panes.find(p=>p.token===t.pane.token);
    const wasMissing=t.missing;
    t.missing=!p;
    if(!p){
      if(t===active){if(!wasMissing)saveTab();ConsolePane.stop()}
      continue;
    }
    const changed=t.pane.agent!==p.agent;
    if(t.pane.cmd!==p.cmd||changed)resetInput(t);
    // An explicit Terminal preference survives agents starting and exiting.
    const redraw=changed&&!t.preferTerminal;
    if(redraw&&t===active){saveTab();ConsolePane.stop()}
    if(changed)resetLive(t);
    t.pane=p;
    if(t===active){
      if(wasMissing||redraw&&$('blank').hidden)drawView();
      else if(changed)$('modes').hidden=!p.agent;
    }
  }
}
async function refresh(s,quiet=false){
  if(!s.online||s.refreshing)return;
  if(!s.tmux){if(!quiet)await checkSetup(s,false);return}
  const epoch=s.epoch;s.refreshing=true;
  try{
    const next=await rpc(s,'list');if(epoch!==s.epoch)return;
    const changed=!quiet||s.panes.length!==next.length||next.some((p,i)=>{
      const before=s.panes[i];
      return Object.keys(p).some(key=>before[key]!==p[key]);
    });
    if(changed){
      syncPanes(s,next);
      if(s===current){renderServer();inputState()}
      else if(tabs.some(t=>t.server===s))drawTabs();
    }
    if(!quiet)notify(s.name+tr(' 会话已刷新',' sessions refreshed'),1300);
  }catch(e){if(!quiet)notify(errorMessage(e))}
  finally{if(epoch===s.epoch)s.refreshing=false}
}
$('refresh').onclick=()=>refresh(current);
async function newShell(pane=active?.pane,launch='bash'){
  const s=current,t=active;
  if(!s.online||s.adding||!s.tmux)return;
  const args=pane?{...identity(pane),sid:pane.sid,session:pane.session,launch}:{launch};
  s.adding=true;renderServer();
  try{
    const p=await rpc(s,'shell',args);
    if(!s.panes.some(v=>v.token===p.token))s.panes.push(p);
    const switched=s!==current||active!==t;
    openTab(s,p,switched);
    if(switched)notify(s.name+tr(' 的新终端已就绪。',' terminal is ready.'));
    setTimeout(()=>refresh(s,true),1250);
  }catch(e){notify(errorMessage(e),5000)}
  finally{s.adding=false;renderServer();revealTab()}
}
$('make').onclick=()=>current.online?newShell(null):current.connecting?disconnect():connect(current);
$('keysHelp').onclick=()=>$('shortcuts').showModal();
$('closeKeys').onclick=()=>$('shortcuts').close();
$('shortcuts').onclose=()=>{if(active?.raw)ConsolePane.focus()};
document.addEventListener('keydown',e=>{
  // Ctrl+Tab and Ctrl+PgUp/PgDn switch tabs on both systems.
  const cycle=e.ctrlKey&&!e.altKey&&!e.metaKey&&(e.key==='Tab'||(!e.shiftKey&&['PageUp','PageDown'].includes(e.code)));
  if(modalOpen()||$('shell').hidden||!(cycle||mod(e))||e.isComposing||e.getModifierState('AltGraph'))return;
  let fn=null;
  if(cycle){
    const prev=e.shiftKey||e.code==='PageUp';
    fn=()=>{
      if(!tabs.length)return;
      if(!active&&!prev&&Cluster.resume())return;
      const i=active?tabs.indexOf(active):(prev?0:-1);
      selectTab(tabs[(i+(prev?-1:1)+tabs.length)%tabs.length]);
    };
  }else if(!e.shiftKey&&e.altKey!==mac&&/^Digit[1-9]$/.test(e.code)){
    // Ctrl+Alt+1 on Windows, Command+1 on a Mac.
    const target=tabs[Number(e.code.slice(-1))-1];
    fn=()=>{if(target)selectTab(target)};
  }else if(!e.altKey){
    if(e.code==='KeyT')fn=createModal;
    if(e.code==='KeyD')fn=()=>{
      if(active&&!active.missing&&current.online)newShell();
      else createModal();
    };
    if(e.code==='KeyW')fn=()=>{if(active)closeTab(active)};
    if(e.code==='Slash')fn=()=>$('shortcuts').showModal();
    // Plain Ctrl+V uses the paste event for both text and clipboard files.
    if(e.shiftKey&&e.code==='KeyV'&&active?.raw&&$('terminalPanel').contains(e.target))fn=()=>$('termPaste').click();
  }
  if(fn){e.preventDefault();e.stopPropagation();if(!e.repeat||cycle)fn()}
},true);
function updateTitle(){
  const p=active?.pane;
  if(active?.follow&&p.path&&p.path!==active.dir&&!$('files').hidden&&current.online)listDir(p.path,true);
  const title=p?windowTitle(p):current.name,kind=p?program(p):'';
  setText($('paneTitle'),title);
  $('paneTitle').title=kind&&title!==kind?title+' · '+kind:title;
  setText($('path'),p?short(p.path):'');$('path').title=p?.path||'';
  setText($('kind'),kind);
  const dest=targetDir();
  setText($('destination'),dest?tr('上传到 ','Upload to ')+short(dest):tr('请选择有效的上传目录','Choose an upload folder'));
  $('destination').title=dest;
  if(!p?.agent)return;
  const hint=CommandMenu.isOpen(active)?tr('↑ ↓ 选择 · 点击或 Tab 补全 · Enter 执行 · Esc 取消','↑ ↓ Navigate · Click or Tab to complete · Enter to run · Esc to cancel'):
    active.menu&&!active.commandEdit?tr('↑ ↓ 选择 · Enter 确认 · Esc 取消','↑ ↓ Navigate · Enter to confirm · Esc to cancel'):
    tr('/ 查看命令 · Enter 发送 · Shift + Enter 换行 · 拖入文件或粘贴截图','/ Commands · Enter to send · Shift+Enter for a new line · Drop files or paste screenshots');
  setText($('hint'),hint);
}
function resetInput(t){
  clearTimeout(t.commandEdit?.timer);clearTimeout(t.menuTimer);
  t.menu=t.commandEdit=null;t.verified=t.tag=t.modelLabel=t.remoteDraft='';t.known=t.picked=null;
  t.openingModel=t.expectModel=0;t.command=null;
}
function canWrite(t){
  return t&&t===active&&!t.raw&&t.server.online&&!t.missing&&!t.pane.mode&&t.verified===t.pane.cmd&&!t.writing;
}
function beginWrite(t){
  t.writing=true;t.menuRevision=(t.menuRevision||0)+1;inputState();
}
const keyButtons=document.querySelectorAll('[data-key]');
function inputState(){
  const t=active;if(!t)return;
  const ready=canWrite(t);
  $('send').disabled=$('pasteOnly').disabled=!ready||transfer?.tab===t||!!t.menu?.choice||!!t.openingModel;
  AgentChoices.lock();
  for(const key of keyButtons)key.disabled=!ready;
  $('menuCancel').disabled=$('menuConfirm').disabled=!ready;
  setText($('live'),!t.server.online?tr('离线','Offline'):t.stalled?tr('同步失败','Sync failed'):
    t.pane.mode?tr('复制模式','Copy mode'):t.writing?tr('正在发送…','Sending…'):
    ready?tr('已同步','Synced'):tr('同步中…','Syncing…'));
}
function pinned(){
  const area=$('transcript');return area.scrollHeight-area.scrollTop-area.clientHeight<65;
}
$('transcript').onscroll=()=>{
  const end=pinned();
  $('latest').hidden=end;
  if(!active||active.raw||$('stage').hidden)return;
  Conversation.scrolled(active,end);
};
// Short turns may fit entirely in the viewport and produce no scroll event.
$('transcript').addEventListener('wheel',event=>{
  if(event.deltaY<0&&$('transcript').scrollTop===0&&!event.ctrlKey&&$('findBar').hidden&&
      !event.target.closest('#pastThreads,.tableWrap,.toolBody,pre')&&!selectedOutput())Conversation.older(active);
},{passive:true});
$('latest').onclick=()=>{
  $('transcript').scrollTop=$('transcript').scrollHeight;
  if(active?.paused)poll(active);
};
function resetLive(t){
  Conversation.leave(t);t.chat=null;t.visit=false;
  t.openingModel=t.expectModel=0;
  t.tag='';t.lines=320;t.available=null;t.clipped=t.wantHistory=false;
  t.activity='';t.menu=t.content=null;t.scroll=null;t.paused=false;
}
$('earlier').onclick=()=>Conversation.older(active);
$('matchChat').onclick=()=>Conversation.match(active);
function showActivity(label){
  const activity=$('agentActivity');
  activity.hidden=!label;
  setText(activity,label||'');
}
function selectedOutput(){const sel=window.getSelection();return !sel.isCollapsed&&$('output').contains(sel.anchorNode)}
function renderLive(t,snap,history){
  const frame=Reader.frame(snap.text,t.pane,!!t.commandEdit,t.expectModel>Date.now(),snap.cursor);
  if(t.command&&!t.commandEdit&&followCommand(t,snap.text,frame,snap.cursor))return;
  t.menu=frame.menu;t.activity=frame.activity;t.panel=Reader.sidePanel(snap.text);
  if(!t.menu&&!t.commandEdit){
    Conversation.screenModel(t,frame);
    t.modelLabel=frame.model||Reader.modelLabel(t.known);t.remoteDraft=frame.draft;
  }
  if(t.menu&&!t.commandEdit)t.openingModel=0;
  if(t.commandEdit&&t.menu){
    const remote=t.commandEdit.remote;
    for(const line of t.menu.rows)if(remote.size<100)remote.add(line);
  }
  showActivity(t.activity);paintMenu(t);
  Conversation.receive(t,frame,history);
}
async function poll(t){
  if(!t||t!==active||t.missing||t.raw||!t.server.online||t.loading||t.writing||document.hidden||(!t.wantHistory&&!t.openingModel&&selectedOutput()))return;
  const rev=t.rev,history=!!t.wantHistory,revision=t.menuRevision;
  t.wantHistory=false;t.fetchingHistory=history;t.loading=true;
  const lines=history?Math.min(t.lines+500,16000):t.lines;
  const resume=t.paused&&pinned()&&$('findBar').hidden;
  try{
    const snap=await rpc(t.server,'snapshot',{...identity(t.pane),lines,tag:resume?'':t.tag});
    if(t!==active||rev!==t.rev)return;
    if(t.writing||revision!==t.menuRevision){if(history)t.wantHistory=true;return}
    const fresh='text' in snap;
    const stateChanged=t.verified!==snap.command||t.pane.mode!==snap.mode||t.pane.path!==snap.path;
    const historyChanged=t.available!==snap.history||t.clipped!==snap.clipped;
    t.stalled=0;
    t.available=snap.history;t.clipped=snap.clipped;
    if(history){
      t.lines=lines;
      if(!fresh)notify(tr('这段回滚没有新内容。','No additional terminal output here.'));
    }
    if(t.pane.cmd!==snap.command){
      resetInput(t);
      refresh(t.server,true);inputState();return;
    }
    t.verified=snap.command;
    t.pane.path=snap.path;t.pane.mode=snap.mode;
    if(fresh&&(history||t.openingModel||!selectedOutput())){
      renderLive(t,snap,history);t.tag=t.command?.away?'':snap.tag;
      if(t.raw)return;
    }
    if(historyChanged&&!history)Conversation.controls(t);
    Conversation.sync(t,fresh);
    if(fresh||stateChanged){updateTitle();inputState()}
  }catch(e){
    if(t===active&&t.rev===rev&&t.server.online){
      t.verified='';$('live').title=errorMessage(e);
      if(!t.stalled++||history)notify(errorMessage(e),5000);
      inputState();if(t.stalled===2)refresh(t.server,true);
    }
  }finally{
    if(t.rev===rev){
      t.loading=t.fetchingHistory=false;
      if(t===active&&history)Conversation.controls(t);
      if(t===active&&t.wantHistory)poll(t);
    }
  }
}
setInterval(()=>poll(active),1000);
setInterval(()=>{if(!document.hidden)for(const s of Object.values(servers))refresh(s,true)},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll(active)});
function grow(){
  const draft=$('draft');draft.style.height='auto';draft.style.height=(draft.scrollHeight+2)+'px';
}
async function dispatch(key=null,submit=false,direct=''){
  const t=active;
  if(!t||t.raw||t.missing||!t.server.online)return;
  if(t.writing){
    if(t.navigating&&t.nextKeys.length<12)t.nextKeys.push({key,submit});
    return;
  }
  if(t.verified!==t.pane.cmd||t.pane.mode){
    notify(t.pane.mode?tr('请先在原终端退出 tmux 复制模式。','Exit tmux copy mode in the original terminal first.'):tr('正在确认窗格状态，草稿已保留。','Checking the pane. Your draft is safe.'));
    poll(t);return;
  }
  if(t.menu?.choice&&!t.commandEdit&&key!=='C-c'){
    if(key)return AgentChoices.handle(key);
    if(submit&&!$('draft').value)return AgentChoices.handle('Enter');
    return;
  }
  if(t.openingModel&&key!=='Escape'&&key!=='C-c')return;
  if(transfer?.tab===t&&!key){notify(tr('文件传输中，请等路径插入后再发送。','Wait for the upload to finish and the path to appear before sending.'));return}
  const edit=t.commandEdit;
  if(edit){
    if(key==='Enter'){key=null;submit=true}
    if(CommandMenu.navigate(t,key,submit))return;
  }
  const text=direct||$('draft').value;
  if(!key&&!text.trim()){
    if(!submit||!t.menu)return;
    key='Enter';
  }
  if(key==='C-c'&&!confirm(tr('向 ','Send Ctrl+C to ')+t.pane.session+tr(' 发送 Ctrl+C？这可能中断正在运行的程序。','? This may interrupt a running program.')))return;
  const opening=!key&&submit&&/^\/(?:model|effort)$/.test(text);
  if(!key&&!edit&&t.remoteDraft&&text.startsWith('/')){
    notify(tr('远端输入框里还有没发送的文字，命令会接在它后面。请先切换到「终端」处理。','The remote composer already holds text. Open Terminal and send or clear it first.'),5000);
    return;
  }
  // Enter belongs to the open menu, so new text never answers it by accident.
  if(!key&&!edit&&t.menu){
    if(text.startsWith('/')){
      notify(tr('远端还开着一个菜单，请先选好或取消，再发送命令。','A remote menu is still open. Choose or cancel first, then send the command.'),5000);
      return;
    }
    if(submit){
      submit=false;
      notify(tr('文字已填入远端菜单，还没有回车。核对后请点「确认」。','The text is in the remote menu. Check it, then press Confirm.'),5000);
    }
  }
  t.navigating=!!(t.menu||edit)&&['Up','Down','Left','Right'].includes(key);
  t.nextKeys??=[];
  beginWrite(t);
  try{
    if(edit){
      if(key==='Escape'){
        await CommandMenu.sync(t,'');
        if(!edit.failed&&t.draft===text){
          t.draft='';
          if(t===active){$('draft').value='';grow();$('draft').focus()}
        }
        return;
      }
      await CommandMenu.sync(t,text);
      if(t.commandEdit!==edit||edit.cmd!==t.pane.cmd)return;
    }
    if(opening&&!edit){
      const rev=t.rev,epoch=t.server.epoch,cmd=t.pane.cmd;
      await rpc(t.server,'command',{...identity(t.pane),before:'',after:text});
      if(t!==active||t.rev!==rev||t.server.epoch!==epoch||t.pane.cmd!==cmd)return;
    }
    const remaining=opening?'':edit&&text.startsWith(edit.sent)?text.slice(edit.sent.length):text;
    if(key||(!remaining&&submit))await rpc(t.server,'key',{...identity(t.pane),key:key||'Enter'});
    else if(remaining)await rpc(t.server,'send',{...identity(t.pane),text:remaining,submit});
    Recent.touch(t.server,t.pane);
    const done=!key||['Enter','Escape','C-c'].includes(key);
    if(done){
      t.menu=t.commandEdit=null;t.tag='';
      t.openingModel=t.expectModel=opening?Date.now()+5000:0;
      t.command=!key&&submit&&!opening&&CommandMenu.prefix(text)?{until:Date.now()+4000,busy:!!t.activity,away:0,panel:/^\/diff\s*$/.test(text)&&!t.panel}:null;
      if(submit&&/^\/(?:new|clear)(?:\s|$)/.test(text))resetLive(t);
      else if(!key&&submit&&!edit&&text.trim()&&!text.trimStart().startsWith('/'))Conversation.sent(t,text);
    }
    if(!direct&&(!key||edit&&done)&&t.draft===text){
      t.draft='';
      if(t===active){$('draft').value='';grow()}
      else drawTabs();
    }
    requestMenu(t);
    if(t===active&&!t.raw){
      $('draft').focus();
      if(!opening)$('latest').click();
    }
  }catch(e){
    t.verified='';notify(t.server.name+' · '+errorMessage(e)+tr(' 请核对远端内容后再重试。',' Check the remote pane before retrying.'),6200);
  }finally{
    t.writing=false;
    if(t===active){paintMenu(t);updateTitle();inputState()}
    if(!t.navigating||t!==active||!t.verified||t.raw)t.nextKeys.length=0;
    const next=t.nextKeys.shift();
    if(next)dispatch(next.key,next.submit);
  }
}
let composing=false;
$('draft').oncompositionstart=()=>composing=true;
$('draft').oncompositionend=()=>composing=false;
$('draft').onkeydown=e=>{
  if(!active||active.raw||composing||e.isComposing||e.keyCode===229)return;
  if((active.commandEdit||active.menu)&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey){
    const key={ArrowUp:'Up',ArrowDown:'Down',Escape:'Escape',Tab:'Tab',ArrowLeft:'Left',ArrowRight:'Right'}[e.key];
    if(key&&(!$('draft').value||active.commandEdit&&(key==='Escape'||CommandMenu.isOpen(active)&&['Up','Down','Tab'].includes(key)))){
      e.preventDefault();dispatch(key);return;
    }
  }
  if(e.key==='Enter'&&!e.shiftKey){
    e.preventDefault();if(!e.repeat)dispatch(null,true);
  }
};
$('send').onclick=()=>dispatch(null,true);$('pasteOnly').onclick=()=>dispatch();
keyButtons.forEach(b=>b.onclick=()=>dispatch(b.dataset.key));
function createModal(){
  if(!current.online||current.adding||modalOpen()||!current.tmux)return;
  creationServer=current;
  tint($('createHost'),current).textContent=current.name;
  $('sessionName').value='';$('cwd').value=active&&!active.missing?active.pane.path:current.home;
  $('launch').value='bash';$('createError').textContent='';
  $('creation').showModal();$('sessionName').focus();
}
$('addTab').onclick=$('new').onclick=$('createEmpty').onclick=createModal;
$('dismiss').onclick=()=>$('creation').close();
$('creation').onclose=()=>{if(active?.raw)ConsolePane.focus()};
$('creation').oncancel=e=>{if($('createBtn').disabled)e.preventDefault()};
$('newForm').onsubmit=async e=>{
  e.preventDefault();if($('createBtn').disabled)return;
  $('createBtn').disabled=$('dismiss').disabled=true;$('createBtn').textContent=tr('正在创建…','Creating…');
  const s=creationServer,launch=$('launch').value;
  try{
    const id=await rpc(s,'create',{name:$('sessionName').value,path:$('cwd').value,launch});
    const panes=await rpc(s,'list');
    syncPanes(s,panes);
    $('creation').close();s.search='';s.filter='all';
    const p=panes.find(entry=>entry.id===id);
    if(p){
      if(launch!=='bash')p.agent=launch==='codex'?'Codex':'Claude';
      openTab(s,p);setTimeout(()=>refresh(s,true),1700);
    }else{drawList();notify(tr('新会话已退出，请检查启动命令。','The new session exited. Check the startup command.'))}
  }catch(e){$('createError').textContent=errorMessage(e)}
  finally{$('createBtn').disabled=$('dismiss').disabled=false;$('createBtn').textContent=tr('创建并打开','Create and open')}
};
function human(n){
  if(!n)return '0 B';
  const units=['B','KB','MB','GB','TB'],index=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)));
  return (n/Math.pow(1024,index)).toFixed(index?1:0)+' '+units[index];
}
function targetDir(){
  if(!$('files').hidden)return $('upload').disabled?'':current.folder;
  if(active?.missing)return '';
  return active?.pane.path||current.home;
}
function appendPath(tab,path){
  const safe=/^[a-zA-Z0-9_./-]+$/.test(path)?path:"'"+path.replaceAll("'","'\\''")+"'";
  if(tab.raw){
    tab.uploaded.push(safe);
    if(tab===active)$('insertFile').hidden=false;
  }else{
    const initial=tab.draft;
    tab.draft=initial+(initial&&!/\s$/.test(initial)?' ':'')+safe+' ';
    if(tab===active){$('draft').value=tab.draft;grow();$('draft').focus()}
    else drawTabs();
  }
}
$('insertFile').onclick=()=>{
  if(!active?.raw||!ConsolePane.isReady())return;
  ConsolePane.paste(active.uploaded.join(' ')+' ');active.uploaded=[];$('insertFile').hidden=true;
};
$('termCopy').onclick=()=>ConsolePane.copy();
$('termPaste').onclick=async()=>{
  const t=active;
  try{const text=await local('pasteText');if(t===active&&t.raw)ConsolePane.paste(text)}
  catch(e){notify(errorMessage(e))}
};
function fileAccess(enabled){
  $('newFile').disabled=$('newFolder').disabled=$('upload').disabled=!enabled;
}
async function listDir(path,follow=false){
  const s=current,t=active;
  if(!s.online||!path)return;
  const revision=++listingRevision;
  if(t){t.dir=follow?t.pane.path:path;t.follow=follow}
  s.folder='';s.parent='';
  $('directory').value=short(path);$('directory').title=path;
  $('parent').disabled=true;
  $('entries').replaceChildren(el('div','placeholder',tr('正在读取…','Loading…')));
  fileAccess(false);
  updateTitle();
  try{
    const data=await rpc(s,'files',{path,hidden:s.showHidden});
    if(revision!==listingRevision)return;
    s.folder=data.path;s.parent=data.parent;
    if(t){t.follow=follow||s.folder===t.pane.path;t.dir=t.follow?t.pane.path:s.folder}
    $('parent').disabled=s.parent===s.folder;
    fileAccess(true);
    $('directory').value=short(s.folder);$('directory').title=s.folder;
    $('directory').scrollLeft=$('directory').scrollWidth;
    const frag=document.createDocumentFragment();
    for(const [name,isdir,bytes,entryId,link] of data.items){
      const actual=data.path.replace(/\/$/,'')+'/'+name;
      const entry=el('div','entry'),main=el('button',isdir?'folder':'');
      const viewable=!isdir&&FilePreview.supports(name);
      const glyph=isdir?'folder':!viewable?'file':/\.pyw?$/i.test(name)?'source':/\.(txt|md|markdown)$/i.test(name)?'doc':'pic';
      main.append(icon(glyph),el('span','',name));
      main.dataset.glyph=glyph;
      main.title=(isdir?tr('打开 ','Open '):viewable?tr('预览 ','Preview '):tr('下载 ','Download '))+actual;
      main.classList.toggle('viewable',viewable);
      main.onclick=()=>isdir?listDir(actual):viewable?FilePreview.open(name,actual):download(name,actual);
      entry.append(main);
      if(!isdir)entry.append(el('span','size',human(bytes)));
      entry.append(action('copy',tr('复制远端路径','Copy remote path'),async()=>{try{await local('copy',{text:actual});notify(tr('已复制远端路径','Remote path copied'))}catch(e){notify(errorMessage(e))}}));
      if(!isdir)entry.append(action('download',tr('下载文件','Download file'),()=>download(name,actual)));
      const remove=action('trash',tr('删除 ','Delete ')+name,()=>fileDialog('delete',{name,isdir,entryId,link,path:data.path,server:s}));
      remove.classList.add('removeFile');remove.setAttribute('aria-label',remove.title);
      entry.append(remove);
      frag.append(entry);
    }
    if(!data.items.length)frag.append(el('div','placeholder',tr('此目录下没有可见文件','No visible files here')));
    if(data.truncated)frag.append(el('div','placeholder',tr('仅显示前 3,000 项，可直接输入子目录路径。','Showing the first 3,000 items. Enter a subfolder path to go there directly.')));
    $('entries').replaceChildren(frag);$('entries').scrollTop=0;updateTitle();
  }catch(e){
    if(revision!==listingRevision)return;
    $('entries').replaceChildren(el('div','placeholder',errorMessage(e)+tr('\n请检查路径，或点击「窗格目录」。','\nCheck the path or click “Pane folder”.')));
    updateTitle();
  }
}
function filePanel(open){
  $('files').hidden=!open;$('showFiles').classList.toggle('on',open);
  if(active)active.files=open;
  $('dotfiles').classList.toggle('on',current.showHidden);
  if(open)listDir(active?.follow?active.pane.path:active?.dir||current.folder||current.home,!!active?.follow);
  else ++listingRevision;
  updateTitle();
}
$('showFiles').onclick=()=>filePanel($('files').hidden);
$('closeFiles').onclick=()=>filePanel(false);
$('directory').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)listDir(e.target.value)};
$('directory').oninput=()=>{
  ++listingRevision;
  fileAccess($('directory').value===short(current.folder)&&!!current.folder);
  updateTitle();
};
$('parent').onclick=()=>listDir(current.parent||current.home);
$('here').onclick=()=>listDir(active?.pane.path||current.home,true);
function reloadDirectory(){
  const path=$('directory').value||active?.dir||current.home;
  listDir(path,!!active?.follow&&path===short(active.pane.path));
}
$('refreshFiles').onclick=reloadDirectory;
$('dotfiles').onclick=()=>{current.showHidden=!current.showHidden;$('dotfiles').classList.toggle('on',current.showHidden);reloadDirectory()};
function progress(label,done,total){
  $('transfer').hidden=false;$('taskLabel').textContent=transfer.server.name+' · '+label;$('taskLabel').title=label;
  $('sizeLabel').textContent=human(done)+' / '+human(total);$('meter').value=total?done/total:1;
}
function beginTransfer(){
  if(transfer){notify(tr('已有文件正在传输。','Another transfer is running.'));return null}
  if(!current.online){notify(tr('请先连接服务器。','Connect to a server first.'));return null}
  if(!targetDir()){notify(tr('请先打开有效目录，等文件列表加载完成。','Open a valid folder and wait for the file list to load.'));return null}
  transfer={cancelled:false,server:current,epoch:current.epoch,tab:active};inputState();
  return transfer;
}
function ensureActive(job){
  if(job.cancelled||job.server.epoch!==job.epoch||!job.server.online)throw Error(tr('传输已取消。','Transfer canceled.'));
}
const block=192*1024;
function encoded(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(Error(tr('读取本地文件失败。','Could not read the local file.')));
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(blob);
  });
}
async function upload(files,attach){
  if(!files.length)return;
  const job=beginTransfer();if(!job)return;
  const dir=targetDir(),tab=attach&&job.tab;
  let completed=0,key;
  try{
    for(const file of files){
      ensureActive(job);key=crypto.randomUUID();
      const name=file.name||'image-'+Date.now()+'.png',label=tr('上传 · ','Uploading · ')+name;
      progress(label,0,file.size);
      await rpc(job.server,'upload',{key,name,path:dir,size:file.size});
      for(let offset=0;offset<file.size;offset+=6*block){
        ensureActive(job);
        const parts=[];
        for(let start=offset;start<file.size&&start<offset+6*block;start+=block){
          parts.push(encoded(file.slice(start,start+block)));
        }
        const chunks=await Promise.all(parts);
        ensureActive(job);
        await Promise.all(chunks.map((data,i)=>rpc(job.server,'write',{key,offset:offset+i*block,data})));
        progress(label,Math.min(file.size,offset+6*block),file.size);
      }
      ensureActive(job);
      const saved=await rpc(job.server,'finish',{key});completed++;
      if(tab)appendPath(tab,saved);
    }
    notify(tr('已上传 '+completed+' 个文件到 ','Uploaded '+completed+(completed===1?' file to ':' files to '))+short(dir,job.server)+(tab?(tab.raw?tr('。点击终端底部「插入路径」即可使用。','. Click “Insert path” below the terminal.'):tr('，路径已插入草稿。','. Paths added to the draft.')):tr('。','.')));
  }catch(e){
    if(job.server.online&&job.server.epoch===job.epoch&&key)rpc(job.server,'cancel',{key}).catch(()=>{});
    notify((completed?tr('已上传 '+completed+' 个文件。','Uploaded '+completed+(completed===1?' file. ':' files. ')):'')+errorMessage(e),5000);
  }finally{
    transfer=null;$('transfer').hidden=true;inputState();
    if(current===job.server&&current.online&&!$('files').hidden&&current.folder===dir)listDir(dir);
  }
}
async function download(name,path){
  const job=beginTransfer();if(!job)return;
  const key=crypto.randomUUID();
  try{
    const length=await rpc(job.server,'download',{key,path});
    if(!await local('choose',{name,key,length}))return;
    const label=tr('下载 · ','Downloading · ')+name;
    progress(label,0,length);
    for(let offset=0;offset<length;offset+=6*block){
      ensureActive(job);
      const requests=[];
      for(let pos=offset;pos<length&&pos<offset+6*block;pos+=block)requests.push(rpc(job.server,'read',{key,offset:pos}));
      const data=await Promise.all(requests);
      for(let i=0;i<data.length;i++){
        ensureActive(job);
        if(!data[i])throw Error(tr('远程文件内容已变化。','The remote file has changed.'));
        await local('append',{key,offset:offset+i*block,data:data[i]});
        progress(label,Math.min(length,offset+(i+1)*block),length);
      }
    }
    ensureActive(job);await local('commit',{key});notify(tr('已保存 ','Saved ')+name);return true;
  }catch(e){notify(errorMessage(e),5200)}
  finally{
    local('abort',{key}).catch(()=>{});
    if(job.server.online&&job.server.epoch===job.epoch)rpc(job.server,'cancel',{key}).catch(()=>{});
    transfer=null;$('transfer').hidden=true;inputState();
  }
}
$('cancelTransfer').onclick=()=>{if(transfer)transfer.cancelled=true};
function pick(attach){
  const tab=active,s=current,dir=targetDir();
  if(!dir){notify(tr('请先打开有效目录，等文件列表加载完成。','Open a valid folder and wait for the file list to load.'));return}
  $('picker').value='';
  $('picker').onchange=e=>{
    if(tab!==active||s!==current||dir!==targetDir()){notify(tr('上传目标已变化，请重新选择文件。','The upload destination changed. Select the files again.'));return}
    upload([...e.target.files],attach);
  };
  $('picker').click();
}
$('upload').onclick=()=>pick(false);$('attach').onclick=()=>pick(true);
document.addEventListener('paste',e=>{
  if(!current.online||modalOpen())return;
  const files=[...e.clipboardData.files];
  if(files.length){
    const here=active&&!active.missing&&(e.target===$('draft')||$('terminalPanel').contains(e.target));
    const panel=!$('files').hidden&&$('files').contains(e.target)&&!e.target.closest('input,textarea');
    if(!here&&!panel)return;
    e.preventDefault();e.stopPropagation();upload(files,!!here);return;
  }
  if(active?.raw&&$('terminalPanel').contains(e.target)){
    e.preventDefault();e.stopPropagation();ConsolePane.paste(e.clipboardData.getData('text/plain'));
  }
},true);
$('termAttach').onclick=()=>pick(true);
let dropTimer;
window.ondragover=e=>{
  e.preventDefault();clearTimeout(dropTimer);
  if(!current.online||!e.dataTransfer.types.includes('Files')||modalOpen())return;
  const dir=targetDir();
  $('dropPath').textContent=dir?current.name+' · '+dir:tr('请先打开有效的上传目录','Open a valid upload folder first');$('drop').hidden=false;
  e.dataTransfer.dropEffect=dir?'copy':'none';
};
// WebKit omits relatedTarget between elements too. A drag still over the window reports again at once.
window.ondragleave=e=>{if(!e.relatedTarget){clearTimeout(dropTimer);dropTimer=setTimeout(()=>$('drop').hidden=true,150)}};
window.ondrop=e=>{
  e.preventDefault();clearTimeout(dropTimer);$('drop').hidden=true;
  if(!current.online||modalOpen()||!e.dataTransfer.types.includes('Files'))return;
  if([...e.dataTransfer.items].some(i=>i.webkitGetAsEntry?.()?.isDirectory)){notify(tr('请选择文件，文件夹可以压缩后上传。','Select files or zip folders before uploading.'));return}
  upload([...e.dataTransfer.files],true);
};
