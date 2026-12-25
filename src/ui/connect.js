'use strict';
// Keep SSH questions, connection status and setup hints separate from transport.

// Sort a question from ssh into the dialog that should ask it.
function loginQuestion(prompt){
  if(/\(yes\/no|authenticity of host/i.test(prompt)){
    return {kind:'host',host:prompt.match(/authenticity of host '([^']+)'/i)?.[1]||'',print:prompt.match(/(?:SHA256|MD5):\S+/)?.[0].replace(/\.$/,'')||''};
  }
  const key=prompt.match(/passphrase for (?:key )?'?(.+?)'?:?\s*$/i);
  if(key)return {kind:'passphrase',file:key[1].split(/[\\/]/).pop()};
  if(/one-time|otp|code|token|passcode|verification|duo|验证码|动态/i.test(prompt))return {kind:'code'};
  if(/password|密码/i.test(prompt))return {kind:'password',account:prompt.match(/([^\s()']+@[^\s()']+?)(?:'s)?\)?\s*(?:password|密码)/i)?.[1]||''};
  return {kind:'other'};
}

// Python is the one thing the server must have before the bridge can start.
function pythonCommand(manager,root){
  const install={'apt-get':'apt-get update && {}apt-get install -y python3',dnf:'dnf install -y python3',yum:'yum install -y python3',
    zypper:'zypper install -y python3',apk:'apk add python3',pacman:'pacman -S --needed python'}[manager];
  if(!install)return '';
  const sudo=root?'':'sudo ';
  return sudo+install.replace('{}',sudo);
}

function connectionView(s,missing){
  if(s.connecting||s.retry){
    const count=s.attempts?' · '+s.attempts+'/3':'';
    const title=s.retry?tr('等待重连 ','Waiting to retry '):s.attempts?tr('正在重连 ','Reconnecting to '):tr('正在连接 ','Connecting to ');
    return {pose:s.retry?'retry':'connecting',title:title+s.name+count,
      text:s.retry?tr('连接中断，将自动重试。也可以立即重新连接。','The connection dropped. We’ll retry automatically, or you can reconnect now.')
        :tr('可以切换到其他标签，连接会在后台继续。','You can switch tabs while the connection opens.')};
  }
  if(!s.online)return {pose:s.error&&!s.canceled?'fail':'info',title:s.canceled?tr('已取消登录 ','Sign-in canceled · ')+s.name:
    s.seen?s.name+tr(' 已断开',' disconnected'):tr('未连接到 ','Not connected to ')+s.name,
    text:s.seen?tr('重新连接后，可继续使用已打开的标签。','Reconnect to resume your open tabs.'):
      tr('可重新连接，或从左侧选择其他服务器。','Reconnect or choose another server from the sidebar.')};
  if(missing)return {pose:'retry',title:tr('原窗格已结束或计算节点已变化','The pane ended or the host changed'),
    text:tr('请在左侧选择其他窗格，或关闭此标签。','Choose another pane on the left or close this tab.')};
  return {pose:'ready',title:tr('已连接 ','Connected to ')+s.name,
    text:s.panes.length?tr('从左侧打开已有会话，或新开一个终端。','Open a session from the sidebar or start a new terminal.'):
      tr('还没有 tmux 会话。新开一个终端，或自定义会话名称和目录。','No tmux sessions yet. Start a terminal or create a named session in a folder of your choice.')};
}

function loginView(kind,again){
  if(kind==='host')return ['trust',tr('SSH · 核对主机指纹','SSH · Verify host key')];
  if(again)return ['retry',tr('SSH · 验证未通过','SSH · Try again')];
  if(kind==='password')return ['secret',tr('SSH · 密码验证','SSH · Password')];
  if(kind==='passphrase')return ['secret',tr('SSH · 解锁密钥','SSH · Unlock key')];
  return ['code',kind==='code'?tr('SSH · 验证码','SSH · Verification code'):tr('SSH · 身份验证','SSH · Authentication')];
}

function setupPose(state){
  if(state.busy)return state.busy==='install'?'working':'connecting';
  if(state.skipped)return 'info';
  return state.message?'retry':'setup';
}

const Login=(()=>{
  const box=$('login'),queue=[];
  let item=null;
  function next(){
    item=queue.shift();
    if(!item)return;
    const {s,ask}=item,q=loginQuestion(ask.prompt),host=q.kind==='host';
    const secret=q.kind!=='code';
    const [pose,step]=loginView(q.kind,ask.again);
    box.querySelector('.mascot').dataset.pose=pose;
    $('loginStep').textContent=step;
    $('loginTitle').textContent=host?tr('首次连接 ','First connection to ')+s.name:tr('登录 ','Sign in to ')+s.name;
    $('loginText').textContent=host?tr('请与管理员或服务商提供的主机指纹核对，确认一致后再信任这台服务器。','Check this fingerprint against the one from your administrator or provider before trusting this server.')
      :q.kind==='password'?tr('密码仅在内存中暂存，用于断线重连。断开服务器或退出应用后清除。','Your password stays in memory for reconnecting. It is cleared when you disconnect or quit.')
      :q.kind==='passphrase'?tr('这个密钥设有口令，解锁后才能使用。','This key is protected. Enter its passphrase to unlock it.')
      :tr('服务器要求进一步验证。','The server needs another verification step.');
    $('loginDetail').textContent=host?[q.host,q.print].filter(Boolean).join('\n')||ask.prompt:q.kind==='code'||q.kind==='other'?ask.prompt.trim():'';
    $('loginDetail').hidden=!$('loginDetail').textContent;
    $('loginField').hidden=host;
    $('loginLabel').textContent=q.kind==='password'?(q.account?q.account+tr(' 的密码',' password'):tr('密码','Password'))
      :q.kind==='passphrase'?tr('密钥口令 · ','Passphrase · ')+q.file:q.kind==='code'?tr('验证码','Verification code'):tr('回答','Response');
    $('loginInput').type=secret?'password':'text';$('loginInput').value='';
    $('loginError').textContent=ask.again&&!host?tr('没有通过，请重新输入。','That was not accepted. Try again.'):'';
    $('loginSubmit').textContent=host?tr('信任并连接','Trust and connect'):tr('继续','Continue');
    item.host=host;
    if(!box.open)box.showModal();
    if(host)$('loginSubmit').focus();else $('loginInput').focus();
  }
  function finish(){$('loginInput').value='';if(box.open)box.close();item=null;next()}
  function open(s,ask){queue.push({s,ask});if(!item)next()}
  function drop(s){
    for(let i=queue.length-1;i>=0;i--)if(queue[i].s===s)queue.splice(i,1);
    if(item?.s===s)finish();
  }
  function cancel(){
    if(!item)return;
    const s=item.s;
    web.postMessage({type:'disconnect',cluster:s.name});
    invalidate(s);s.canceled=true;s.error='';renderServer();
  }
  $('loginForm').onsubmit=e=>{
    e.preventDefault();if(!item)return;
    const {s,ask,host}=item;
    web.postMessage({type:'answer',cluster:s.name,ask:ask.id,text:host?'yes':$('loginInput').value});
    watchConnection(s);
    finish();
  };
  $('loginClose').onclick=cancel;
  box.oncancel=e=>{e.preventDefault();cancel()};
  return {open,drop};
})();

// TmuxLens starts where a working SSH login ends, so this only passes on what ssh said.
const Failure=(()=>{
  const box=$('failure'),queue=[];
  let item=null;
  function next(){
    item=queue.shift();
    if(!item)return;
    const {s,python}=item;
    box.querySelector('.mascot').dataset.pose=python?'setup':'fail';
    $('failureStep').textContent=python?tr('远端环境 · SSH 已连接','Remote setup · SSH connected'):tr('SSH · 连接失败','SSH · Connection failed');
    $('failureTitle').textContent=python?s.name+tr(' 缺少 Python 3',' needs Python 3'):tr('无法连接到 ','Could not connect to ')+s.name;
    $('failureText').textContent=python?tr('请在远程服务器上安装 Python 3.6 或更高版本，再重新连接。','Install Python 3.6 or later on the remote server, then reconnect.')
      :tr('请先确认在终端里用这条命令能登录，再回来重试。','Check that this command signs in from a terminal, then try again.');
    $('failureDetail').textContent=python||s.command+'\n\n'+s.error;
    $('failureRetry').textContent=tr('重新连接','Reconnect');
    box.showModal();
  }
  box.onclose=next;
  $('failureClose').onclick=()=>box.close();
  $('failureRetry').onclick=()=>{const {s}=item;box.close();connect(s)};
  return {open(s,python){queue.push({s,python});if(!item)next()}};
})();

function paintConnection(s,missing){
  const {pose,title,text}=connectionView(s,missing);
  $('blankArt').dataset.pose=pose;
  $('blankTitle').textContent=title;
  $('blankTitle').classList.toggle('pendingLink',s.connecting||!!s.retry);
  $('blankText').textContent=text;
  const details=$('linkDetails');
  details.hidden=!s.error;
  if(!s.error||details.dataset.host!==s.name)details.open=false;
  details.dataset.host=s.name;
  $('errorLabel').textContent=tr('查看错误详情','Show error details');
  $('netError').textContent=s.error;
}

// A dashboard or a restored tab replaces the connection scene immediately.
// Give it a short, non-modal acknowledgement, without taking keyboard focus.
let noticeServer,noticeTimer;
function clearLinkNotice(s){
  if(noticeServer!==s)return;
  clearTimeout(noticeTimer);
  $('linkNotice').hidden=true;
  noticeServer=null;
}
function showLinkNotice(s,message){
  if(s!==current||!s.online||$('shell').hidden)return;
  clearTimeout(noticeTimer);
  noticeServer=s;
  const notice=$('linkNotice');
  notice.querySelector('b').textContent=message;
  notice.hidden=false;
  noticeTimer=setTimeout(()=>clearLinkNotice(s),2600);
}
