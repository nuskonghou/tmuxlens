'use strict';
// Questions from ssh while signing in, and one plain popup when a connection does not open.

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

const Login=(()=>{
  const box=$('login'),queue=[];
  let item=null;
  function next(){
    item=queue.shift();
    if(!item)return;
    const {s,ask}=item,q=loginQuestion(ask.prompt),host=q.kind==='host';
    const secret=q.kind!=='code';
    $('loginTitle').textContent=host?tr('首次连接 ','First connection to ')+s.name:tr('登录 ','Sign in to ')+s.name;
    $('loginText').textContent=host?tr('请核对服务器指纹。如果服务商或管理员提供过指纹，应与下面一致。确认后会记住这台服务器。','Check the server’s fingerprint. It should match the one from your provider or administrator, if you have it. This server will be remembered.')
      :q.kind==='password'?tr('密码不会写入磁盘。程序打开期间留在内存里供断线重连，断开或关闭后清除。','The password is never written to disk. It stays in memory for reconnecting until you disconnect or close the app.')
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
    invalidate(s);s.error=tr('已取消登录。','Sign-in canceled.');renderServer();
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
    $('failureTitle').textContent=python?s.name+tr(' 缺少 Python 3',' needs Python 3'):tr('SSH 没连上 ','SSH could not connect to ')+s.name;
    $('failureText').textContent=python?tr('SSH 已连上，但服务器上没有 Python 3.6 或更高版本。在服务器上安装后再重试：','SSH works, but the server has no Python 3.6 or later. Install it on the server, then try again:')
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
