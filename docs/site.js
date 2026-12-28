const shots={"en":["screenshots/cluster.png","screenshots/windows.png","screenshots/handoff.png","screenshots/files.png","screenshots/followup.png"],"zh":["screenshots/cluster.zh-CN.png","screenshots/windows.zh-CN.png","screenshots/handoff.zh-CN.png","screenshots/files.zh-CN.png","screenshots/followup.zh-CN.png"]};
// The full example: one task moves from Atlas to Orbit. The third picture is the handoff above.
const scenes={"en":["screenshots/orbit.png","screenshots/queue.png",shots.en[2],"screenshots/takeover.png","screenshots/progress.png"],"zh":["screenshots/orbit.zh-CN.png","screenshots/queue.zh-CN.png",shots.zh[2],"screenshots/takeover.zh-CN.png","screenshots/progress.zh-CN.png"]};
const $=s=>document.getElementById(s);
const icons=[
 '<path fill="#07483e" d="M1 1h14v6H1zm0 8h14v6H1z"/><path fill="#73d9ac" d="M2 2h12v4H2zm0 8h12v4H2z"/><path fill="#075646" d="M4 3h5v2H4zm0 8h5v2H4z"/><path fill="#fff2bd" d="M11 3h2v2h-2zm0 8h2v2h-2z"/>',
 '<path fill="#073e39" d="M0 2h16v12H0z"/><path fill="#68d4a9" d="M1 3h14v2H1z"/><path fill="#bdffce" d="M3 6h2v1h1v1h1v2H6v1H5v1H3v-2h2V8H3z"/><path fill="#ffa34b" d="M8 10h5v2H8z"/>',
 '<path fill="#07483e" d="M0 1h7v14H0zm9 0h7v14H9z"/><path fill="#73d9ac" d="M1 2h5v5H1zm0 7h5v5H1zm9-7h5v5h-5zm0 7h5v5h-5z"/><path fill="#fff2bd" d="M2 3h2v1H2zm0 9h2v1H2zm10-9h2v1h-2zm0 9h2v1h-2z"/><path fill="#7a3208" d="M2 6h6V4h2v1h1v1h1v1h1v2h-1v1h-1v1h-1v1H8v-2H2z"/><path fill="#ffa34b" d="M3 7h6V5h1v1h1v1h1v2h-1v1h-1v1H9V9H3z"/>',
 '<path fill="#713e1d" d="M1 2h6v2h8v10H1z"/><path fill="#f4a13b" d="M2 3h4v2h8v8H2z"/><path fill="#fff7d0" d="M3 6h10v6H3z"/><path fill="#7e541d" d="M0 7h16v6h-1v1H1v-1H0z"/><path fill="#ffce6c" d="M1 8h14v4h-1v1H2v-1H1z"/>',
 '<path fill="#0a483d" d="M5 0h6v2h2v1h2v3h1v5h-2v2h-2v2H4v-2H2v-2H0V6h1V3h2V2h2z"/><path fill="#8ddcb7" d="M5 2h6v2h2v2h1v4h-2v2h-2v1H6v-1H4v-2H2V6h1V4h2z"/><path fill="#15463d" d="M7 3h2v5h2v1h1v2H9v-1H7z"/><path fill="#ffec9c" d="M7 7h2v2H7z"/>'
];
// The feature that is marked as new.
const fresh=2;
let en=new URLSearchParams(location.search).get('lang')==='en',step=0;
const pick=(a,b)=>en?b:a;
const newBadge=()=>Object.assign(document.createElement('img'),{className:'new',src:'assets/new.svg',alt:'NEW'});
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
 $('lead').textContent=pick('在一个窗口里同时管理多个集群：查看资源分配，使用远程 Codex 和 Claude Code，再把任务交给空闲的集群。关上电脑，实验照样全速运行。随时监督任务、分析结果，进度始终在你手中。','Manage several clusters in one window. Track GPU jobs, work with Codex and Claude Code, and move tasks to the cluster with room to run them. Close your laptop and your experiments keep going at full speed. Check in anytime, keep every run on track, and dive straight into the results.');
 const steps=pick([
  ['集群计算资源监控','GPU、CPU、内存和 Slurm 队列，\n一张看板全看清。'],
  ['多集群 Agent 会话管理','每个集群一组标签页，\n也能各开一个窗口并排看。\n谁在等你确认，一目了然。'],
  ['跨集群交接任务','哪个集群有空，任务就去哪里。\n进展、代码和配置一起带走，\n换个集群接着跑。'],
  ['双向文件传输','拖入文件或截图，直接发给 Agent。\n实验结果先预览，再下载。'],
  ['实验跟踪与项目维护','关上电脑，Agent 继续替你\n盯实验、查日志、跑测试。']
 ],[
  ['Cluster resources','GPUs, CPUs, memory, and the Slurm queue, all on one dashboard.'],
  ['Agent sessions across clusters','A tab group or a window for each cluster. See at a glance which agent needs you.'],
  ['Cross-cluster handoff','Run your task wherever there’s room. Progress, code, and configs move with it.'],
  ['Two-way file transfers','Drop in files and screenshots for your agent. Preview results, then download them.'],
  ['Long-running experiments','Your agents watch runs, check logs, and run tests, even with your laptop closed.']
 ]);
 $('steps').replaceChildren();
 steps.forEach(([title,desc],i)=>{
   const b=document.createElement('button');b.className='step';
   b.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true">'+icons[i]+'</svg><span><b></b><span></span></span>';
   b.querySelector('b').textContent=title;b.querySelector('span span').textContent=desc;
   if(i===fresh)b.querySelector('b').append(' ',newBadge());
   b.onclick=()=>show(i);$('steps').append(b);
 });
 tale();
 $('install').replaceChildren(
   pick('用熟悉的 SSH 命令连接集群，就能打开已有的 tmux 会话。','Use your usual SSH command to connect to a cluster and resume an existing tmux session.'),
   document.createElement('br'),
   pick('也可以点「+」选一个项目目录，启动 Codex、Claude Code 或终端。','Or select + to start Codex, Claude Code, or a shell in your project folder.')
 );
 const download=$('download');
 if(download.hasAttribute('download')){
   download.textContent=pick('下载 Windows x64 版','Download for Windows x64');
 }else{
   download.textContent=pick('查看 GitHub 仓库','View on GitHub');
   download.href='https://github.com/nuskonghou/tmuxlens'+pick('/blob/main/README.zh-CN.md','');
 }
 $('downloadMac').textContent=pick('下载 Mac 版','Download for Mac');
 $('requirements').textContent=pick('系统要求、连接与界面缩放','System requirements, SSH, and zoom');
 say('needs',pick('解压后直接运行 TmuxLens.exe（约 3 MB）。需要 OpenSSH、.NET Framework 4.8 和 WebView2，新版 Windows 通常已自带。如果缺少 WebView2，启动时会提示安装。','Extract the ZIP and run TmuxLens.exe (about 3 MB). Most recent versions of Windows include OpenSSH, .NET Framework 4.8, and WebView2. If WebView2 is missing, TmuxLens offers to install it.'));
 say('macNeeds',pick('需要 macOS 13.3 或更高版本，支持 Apple 芯片和 Intel 处理器。解压后，将 TmuxLens 拖到「应用程序」文件夹再打开。','Requires macOS 13.3 or later on Apple silicon or Intel. Extract the ZIP, drag TmuxLens to Applications, and open it.'));
 $('serverLabel').textContent=pick('集群环境','Cluster');
 $('server').textContent=pick('需要 Linux 和 Python 3.6 或更高版本。使用 Codex 或 Claude Code 前，请先在集群上安装并登录。没有 Slurm 的普通服务器也能连接，只是没有集群看板。','Requires Linux and Python 3.6 or later. To use Codex or Claude Code, install it and sign in on the cluster first. You can also connect to a server without Slurm. Only the cluster dashboard needs it.');
 say('ssh',pick('TmuxLens 沿用已有的 SSH 配置。需要输入密码、验证码或确认主机指纹时，会弹窗提示。','TmuxLens uses your existing SSH configuration and prompts you for a password, a verification code, or confirmation of the host fingerprint when needed.'));
 say('remote',pick('如果集群上还没有 tmux，TmuxLens 会先征得你的同意再安装，无需 sudo。跳过安装也能传输文件、查看集群看板。','If tmux is missing, TmuxLens can install it with your permission. No sudo access is required. File transfers and the cluster dashboard work without tmux.'));
 $('zoomLabel').textContent=pick('界面缩放','Zoom');
 say('zoomKeys',pick('按住 ⌘（Mac）或 Ctrl（Windows），再按 + 放大、− 缩小或 0 重置。Windows 还支持 Ctrl 加鼠标滚轮。缩放比例会自动保存。','Hold ⌘ on Mac or Ctrl on Windows and press + to zoom in, − to zoom out, or 0 to reset. On Windows, you can also hold Ctrl and scroll the mouse wheel. TmuxLens remembers your zoom level.'));
 $('releaseLabel').textContent=pick('当前下载版本','Latest release');

 show(step);
}
function tale(){
 $('toExample').textContent=pick('完整示例','Example');
 $('taleKind').textContent=pick('完整示例','Full example');
 $('taleTitle').textContent=pick('8 卡训练排不上队？换个集群接着跑','No room for your 8-GPU run? Continue on another cluster');
 say('taleLead',pick('周五下班前，训练还卡在 Atlas 的队列里。用 TmuxLens 把它交给 Orbit，周六早上就能看到进展。','It’s Friday evening and your training run is stuck in the queue on Atlas. Hand it to Orbit with TmuxLens and check the progress on Saturday morning.'));
 const parts=pick([
  ['集群看板','看看哪边有空','同时连上 Atlas 和 Orbit。这个训练要用一台节点上的 8 张 GPU，Atlas 每台最多空出 6 张，Orbit 却有三台整机空闲。'],
  ['标签页视图','找到排队的任务','每个集群一组标签页，颜色不同，来回切换不会混。打开 Atlas 的 training，Codex 确认代码和配置已经就绪，只差 GPU。点右上角的「交接」。'],
  ['跨集群交接','把任务交给 Orbit','选好集群、目录和接手的 Agent。Codex 会写好交接文档，列出建议带上的代码和配置，你核对后再发送。\n文件经过你的电脑中转，两个集群不需要互通，Atlas 上的任务也不会停。'],
  ['Agent 对话','在新集群上跑起来','Orbit 上的 Codex 先读文档、核对环境，发现显存少了一半，数据路径也不同。它提出改法，等你同意。小测试通过，8 卡训练开始运行。这时再回 Atlas 取消排队的旧作业，避免重复训练。'],
  ['实验跟踪','第二天接着看','合上电脑，训练照常进行。早上回到同一个对话，问一句就知道跑到了哪一步、有没有报错。运行节点和时长，在看板里也能查到。']
 ],[
  ['Cluster dashboard','See who has room','Connect to Atlas and Orbit at the same time. The run needs 8 GPUs on one node. Atlas has at most 6 free on any node, while Orbit has three empty nodes.'],
  ['Tabs','Find the waiting task','Each cluster has its own group of tabs in its own color. Open the training tab on Atlas. Codex confirms that the code and config are ready and only the GPUs are missing. Select Hand off.'],
  ['Cross-cluster handoff','Hand it to Orbit','Choose the cluster, the folder, and the agent that takes over. Codex writes the handoff document and suggests which code and configs to bring. You review everything before you send it.\nFiles travel through your computer, so the clusters don’t need to reach each other. Nothing stops on Atlas.'],
  ['Agent chat','Start the run there','Codex on Orbit reads the document and compares the environment. It finds half the GPU memory and a different data path, suggests changes, and waits for your OK. After a short test, the 8-GPU run starts. Now cancel the old job on Atlas so it doesn’t run twice.'],
  ['Experiment tracking','Check in the next day','Close your laptop and the training goes on. In the morning, open the same conversation and ask how far it got. The dashboard shows which node it’s on and how long it has been running.']
 ]);
 // What to look at in each picture, in its own pixels.
 const marks=[[[866,567,178,56],[493,630,178,56],[1052,630,178,56]],[pick([1074,55,75,35],[1049,55,101,35])],[],[[349,593,pick(602,802),27]],[]];
 $('tale').replaceChildren(...parts.map(([kind,title,text],i)=>{
   const li=document.createElement('li');
   li.innerHTML='<div class="words"><span class="kind"><i></i><span></span></span><h3></h3><p></p></div><button class="peek"><span><img alt="" loading="lazy"></span></button>';
   li.querySelector('i').textContent=i+1;li.querySelector('.kind span').textContent=kind;li.querySelector('h3').textContent=title;li.querySelector('p').textContent=text;
   if(i===fresh){li.className='big';li.querySelector('.kind').append(newBadge())}
   const peek=li.querySelector('.peek'),picture=peek.querySelector('img');
   picture.src=scenes[pick('zh','en')][i];picture.alt=title;
   for(const [x,y,w,h] of marks[i]){
     const mark=document.createElement('i');
     mark.style.cssText=`left:${(x-4)/12.6}%;top:${(y-4)/8.6}%;width:${(w+8)/12.6}%;height:${(h+8)/8.6}%`;peek.firstChild.append(mark);
   }
   peek.setAttribute('aria-label',pick('放大图片：','Enlarge screenshot: ')+title);peek.onclick=()=>enlarge(picture);
   return li;
 }));
}
function enlarge(picture){$('full').src=picture.src;$('full').alt=picture.alt;$('large').showModal()}
function show(i){
 step=i;
 const buttons=[...$('steps').children];
 buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(i===n)));
 const desc=buttons[i].querySelector('b').textContent;
 $('screen').src=shots[pick('zh','en')][i];$('screen').alt=desc;
 $('zoom').setAttribute('aria-label',pick('放大图片','Enlarge screenshot'));
 $('caption').textContent=$('version').textContent+pick(' 预览 · 示例数据 · 点击放大',' preview · Sample data · Enlarge');
 $('next').textContent=pick(['集群看板','Agent 会话','跨集群交接','文件传输','实验跟踪'],['Cluster dashboard','Agent sessions','Handoff','Files','Experiment tracking'])[(i+1)%icons.length]+' →';
}
$('next').onclick=()=>show((step+1)%icons.length);
$('lang').onclick=()=>{en=!en;layout()};
$('zoom').onclick=()=>enlarge($('screen'));
$('large').onclick=()=>$('large').close();
layout();
