const shots={"en":["screenshots/cluster.png","screenshots/workspace.png","screenshots/files.png","screenshots/followup.png"],"zh":["screenshots/cluster.zh-CN.png","screenshots/workspace.zh-CN.png","screenshots/files.zh-CN.png","screenshots/followup.zh-CN.png"]};
const $=s=>document.getElementById(s);
const icons=[
 '<path fill="#07483e" d="M1 1h14v6H1zm0 8h14v6H1z"/><path fill="#73d9ac" d="M2 2h12v4H2zm0 8h12v4H2z"/><path fill="#075646" d="M4 3h5v2H4zm0 8h5v2H4z"/><path fill="#fff2bd" d="M11 3h2v2h-2zm0 8h2v2h-2z"/>',
 '<path fill="#073e39" d="M0 2h16v12H0z"/><path fill="#68d4a9" d="M1 3h14v2H1z"/><path fill="#bdffce" d="M3 6h2v1h1v1h1v2H6v1H5v1H3v-2h2V8H3z"/><path fill="#ffa34b" d="M8 10h5v2H8z"/>',
 '<path fill="#713e1d" d="M1 2h6v2h8v10H1z"/><path fill="#f4a13b" d="M2 3h4v2h8v8H2z"/><path fill="#fff7d0" d="M3 6h10v6H3z"/><path fill="#7e541d" d="M0 7h16v6h-1v1H1v-1H0z"/><path fill="#ffce6c" d="M1 8h14v4h-1v1H2v-1H1z"/>',
 '<path fill="#0a483d" d="M5 0h6v2h2v1h2v3h1v5h-2v2h-2v2H4v-2H2v-2H0V6h1V3h2V2h2z"/><path fill="#8ddcb7" d="M5 2h6v2h2v2h1v4h-2v2h-2v1H6v-1H4v-2H2V6h1V4h2z"/><path fill="#15463d" d="M7 3h2v5h2v1h1v2H9v-1H7z"/><path fill="#ffec9c" d="M7 7h2v2H7z"/>'
];
let en=new URLSearchParams(location.search).get('lang')==='en',step=0;
const pick=(a,b)=>en?b:a;
// Shows every TmuxLens in the text as the two-color wordmark.
const say=(id,text)=>$(id).replaceChildren(...text.split('TmuxLens').flatMap((part,i)=>{
 if(!i)return [part];
 const word=document.createElement('span'),lens=document.createElement('span');
 word.className='wordmark';lens.textContent='Lens';word.append('Tmux',lens);
 return [word,part];
}));
function layout(){
 document.documentElement.lang=pick('zh-CN','en');
 document.title=pick('TmuxLens · 远程 Agent 与集群资源管理','TmuxLens · Remote coding agents and cluster resources');
 $('productKind').textContent=pick('轻量级远程研发工作台','Remote development');
 $('lang').textContent=pick('English','中文');
 $('jump').textContent=pick('开始使用','Get started');
 const accent=document.createElement('span');
 accent.textContent=pick('轻松管理 ','One workspace for ');
 const subject=document.createElement('span');
 subject.style.cssText='white-space:nowrap;color:inherit';
 subject.textContent=pick('远程 Agent','remote agents');
 $('hero').replaceChildren(accent,subject,pick(' 与集群算力',' and GPU jobs'));
 $('lead').textContent=pick('通过自然语言与 Codex、Claude Code 协作，统一管理多台服务器上的项目与实验。','Manage projects and experiments across servers with Codex and Claude Code.');
 const second=document.createElement('span');
 second.textContent=pick('在同一界面查看 GPU 分配、跟踪任务进度、传输文件，无需编写管理脚本。','Check GPU allocations, track jobs, and move files without writing scripts.');
 $('lead').append(second);
 const steps=pick([
 ['集群计算资源监控','准实时跟踪 Slurm 队列与节点状态，每分钟更新 GPU、CPU 和内存分配。'],
 ['多服务器 Agent 会话管理','用标签页切换服务器。对话中的表格、公式和代码自动渲染，让你专注于实验与项目本身。'],
 ['本地与服务器双向文件传输','拖放上传文件、粘贴截图或下载实验结果。支持直接预览代码、文档和图像。'],
 ['实验跟踪与项目维护','断开连接后，远程 Agent 可按指令跟踪实验、检查日志并运行测试。']
 ],[
 ['Cluster resource monitoring','Follow Slurm queues, node status, and resource allocations with minute-by-minute updates.'],
 ['Agent sessions across servers','Switch servers in tabs. Read formatted code, tables, and equations right in your conversation.'],
 ['Two-way file transfers','Drop in files, paste screenshots, and download results. Preview remote files in place.'],
 ['Ongoing agent tasks','Agents can keep tracking runs, checking logs, and testing changes after you disconnect.']
 ]);
 $('steps').replaceChildren();
 steps.forEach(([title,desc],i)=>{
   const b=document.createElement('button');b.className='step';
   b.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true">'+icons[i]+'</svg><span><b></b><span></span></span>';
   b.querySelector('b').textContent=title;b.querySelector('span span').textContent=desc;
   b.onclick=()=>show(i);$('steps').append(b);
 });
 $('install').replaceChildren(
   pick('通过 SSH 连接后，点击「+」新建会话，或从侧栏恢复已有会话。','Connect over SSH, then select + to start a session or reopen one from the sidebar.'),
   document.createElement('br'),
   pick('使用标签页管理多个项目，无需记忆 tmux 命令或快捷键。','Manage projects in tabs without memorizing tmux commands or shortcuts.')
 );
 const download=$('download');
 if(download.hasAttribute('download')){
   download.textContent=pick('下载 Windows x64 预览版','Download Windows x64 preview');
 }else{
   download.textContent=pick('查看 GitHub 仓库','View on GitHub');
   download.href='https://github.com/nuskonghou/tmuxlens'+pick('/blob/main/README.zh-CN.md','');
 }
 $('downloadMac').textContent=pick('下载 Mac 预览版','Download Mac preview');
 $('requirements').textContent=pick('系统要求、连接与界面缩放','Requirements, connection and zoom');
 say('needs',pick('解压后，在 Windows 上运行 TmuxLens.exe，在 Mac 上将 TmuxLens 拖入「应用程序」再打开。使用已有 SSH 配置连接，需要密码、验证码或确认指纹时会弹窗询问。Windows 需要 OpenSSH、.NET Framework 4.8 和 WebView2，新版系统通常自带，缺少 WebView2 时会询问是否安装。Mac 需要 macOS 13.3 或更高版本，Apple 芯片和 Intel 都支持。远端 Linux 服务器需要 Python 3.6 或更高版本，使用 Agent 前请先在服务器上安装并登录。','Extract the ZIP. On Windows, run TmuxLens.exe. On Mac, drag TmuxLens to Applications and open it. Connect using your existing SSH configuration. Windows needs OpenSSH, .NET Framework 4.8, and WebView2, which current versions usually include. If WebView2 is missing, TmuxLens offers to install it. A Mac needs macOS 13.3 or later, on Apple silicon or Intel. Your Linux server needs Python 3.6 or later and the agents you want to use, already signed in.'));
 say('remote',pick('连接后自动检测 tmux。若未安装，会先征求同意再自动安装，普通账号也能装，不需要 sudo。也可跳过，直接使用文件传输和集群看板。集群监控基于 Slurm 调度数据，显示资源分配量。','If the server has no tmux, TmuxLens asks first and then installs it. Ordinary accounts work too, without sudo. You can also skip this and use files or the cluster dashboard. The optional Slurm dashboard shows scheduler allocations.'));
 $('zoomKeys').textContent=pick('按住 ⌘（Mac）或 Ctrl（Windows），配合 +、− 或 0 放大、缩小或重置整个界面。Windows 也支持 Ctrl 加鼠标滚轮。应用会记住缩放比例。','Hold ⌘ on Mac or Ctrl on Windows and press +, − or 0 to zoom in, zoom out or reset the workspace. On Windows you can also use Ctrl and the mouse wheel. Your zoom level is saved.');
 $('note').textContent=pick('两个预览版均未签名，首次打开需手动允许。','Both previews are unsigned. First launch requires manual approval.');
 show(step);
}
function show(i){
 step=i;
 const buttons=[...$('steps').children];
 buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)));
 const desc=buttons[i].querySelector('b').textContent;
 $('screen').src=shots[pick('zh','en')][i];$('screen').alt=desc;
 $('zoom').setAttribute('aria-label',pick('放大图片','Enlarge screenshot'));
 $('caption').textContent=i===1?pick('阅读视图 · 表格渲染示例 · 点击放大','Reading view · Rendered table · Click to enlarge'):pick('界面预览 · 示例数据 · 点击放大','Sample data · Click to enlarge');
 $('next').textContent=pick(['集群看板','Agent 会话','文件传输','实验跟踪'],['Cluster dashboard','Agent sessions','Files','Experiment tracking'])[(i+1)%4]+' →';
}
$('next').onclick=()=>show((step+1)%4);
$('lang').onclick=()=>{en=!en;layout()};
$('zoom').onclick=()=>{$('full').src=$('screen').src;$('full').alt=$('screen').alt;$('large').showModal()};
$('large').onclick=()=>$('large').close();
layout();
