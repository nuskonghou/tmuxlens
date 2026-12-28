'use strict';
// Bind only the initial application shell, before any server data is rendered.
// Commands, transcripts, job names and paths never enter this lookup.
const mac=/^Mac/.test(navigator.platform);
// On a Mac, Command replaces Ctrl, so Ctrl+C, Ctrl+D and the like always reach the terminal.
const mod=e=>mac?e.metaKey&&!e.ctrlKey:e.ctrlKey&&!e.metaKey;
function keyLabel(text){return mac?text.replace(/Ctrl ?\+ ?Shift ?\+ ?/,'⇧⌘').replace(/Ctrl ?\+ ?/,'⌘'):text}
const I18n=(()=>{
  const english={
    "连接远程服务器": "Connect to a server",
    "交接": "Hand off",
    "把这个项目交给另一台服务器上的 agent": "Hand this project over to an agent on another server",
    "使用 SSH 命令或已保存的连接，打开远程会话与集群看板。": "Use an SSH command or a saved connection to access remote sessions and cluster resources.",
    "ssh user@host 或 ssh -p 2222 root@host": "ssh user@host or ssh -p 2222 root@host",
    "SSH 命令": "SSH command",
    "连接": "Connect",
    "我的服务器": "My servers",
    "管理服务器": "Manage servers",
    "通过本机 OpenSSH 连接": "Connects through local OpenSSH",
    "组件许可": "Licenses",
    "作者 · GitHub @nuskonghou": "Author · GitHub @nuskonghou",
    "在浏览器中打开 github.com/nuskonghou": "Open github.com/nuskonghou in your browser",
    "断开当前服务器": "Disconnect this server",
    "添加或管理 SSH 连接": "Add or manage SSH connections",
    "集群看板": "Cluster",
    "管理会话、窗口和窗格": "Manage sessions, windows and panes",
    "tmux 会话": "tmux sessions",
    "搜索会话": "Find sessions",
    "搜索会话、程序或目录": "Search by session, program or directory",
    "刷新会话": "Refresh sessions",
    "全部": "All",
    "新建 tmux 会话": "New tmux session",
    "重连": "Reconnect",
    "快捷键 · Ctrl+/": "Shortcuts · Ctrl+/",
    "快捷键": "Shortcuts",
    "展开或收起侧栏": "Toggle sidebar",
    "已打开的终端": "Open terminals",
    "新建 tmux 会话 · Ctrl+T": "New tmux session · Ctrl+T",
    "查找已打开的标签 · Ctrl+Shift+P": "Find open tabs · Ctrl+Shift+P",
    "新建窗口": "New window",
    "新建窗口 · Ctrl+Shift+N": "New window · Ctrl+Shift+N",
    "把标签移到另一个窗口": "Move a tab to another window",
    "拖出标签栏": "Drag it off the tab bar",
    "选择会话": "Choose a session",
    "查找已加载的对话 · Ctrl+F": "Find in this conversation · Ctrl+F",
    "对话": "Chat",
    "终端": "Terminal",
    "显示或收起远程文件": "Toggle remote files",
    "文件": "Files",
    "新建会话": "New session",
    "正在连接终端…": "Connecting to terminal…",
    "重试": "Retry",
    "仅在本地调整字号，保留远端窗口尺寸": "Adjust the local font size without resizing the remote pane",
    "适应宽度": "Fit width",
    "将已上传文件的路径粘贴进终端": "Paste uploaded file paths into the terminal",
    "插入路径": "Insert path",
    "上传文件": "Upload files",
    "上传": "Upload",
    "复制所选文字 · Ctrl+C": "Copy selection · Ctrl+C",
    "复制": "Copy",
    "粘贴文本 · Ctrl+V": "Paste text · Ctrl+V",
    "粘贴": "Paste",
    "查找已加载的对话": "Find in this conversation",
    "上一处 · Shift+Enter": "Previous · Shift+Enter",
    "下一处 · Enter": "Next · Enter",
    "关闭查找 · Esc": "Close search · Esc",
    "回到底部": "Jump to latest",
    "直接向窗格发送回车": "Send Enter to the pane",
    "向当前窗格发送 Ctrl+C": "Send Ctrl+C to the current pane",
    "输入消息，或拖入文件、粘贴截图…": "Type a message, drop files or paste a screenshot…",
    "在终端中操作": "Open in Terminal",
    "上传文件并插入远程路径": "Upload files and insert their remote paths",
    "仅将文字贴入远程输入框": "Paste into the remote prompt without submitting",
    "仅粘贴": "Paste only",
    "发送": "Send",
    "远程文件": "Remote files",
    "新建文件": "New file",
    "新建文件夹": "New folder",
    "刷新文件列表": "Refresh files",
    "关闭文件列表": "Close files",
    "上级目录": "Parent directory",
    "输入远程目录并回车": "Enter a remote path and press Enter",
    "窗格目录": "Pane folder",
    "显示隐藏文件": "Hidden files",
    "图片、TXT、Python 和 Markdown 支持只读预览。其他格式点击文件名下载。": "Preview images, text, Python and Markdown. Other file types download when opened.",
    "点击文件名预览，或点": "Click to preview or use",
    "下载": "to download",
    "上传到此目录": "Upload here",
    "取消传输": "Cancel transfer",
    "查看": "View",
    "松开以上传": "Drop to upload",
    "常用快捷键": "Keyboard shortcuts",
    "关闭": "Close",
    "在当前会话新开终端": "New terminal window in this session",
    "关闭标签，保留远端会话": "Close tab and keep remote session",
    "下一个标签，在看板返回最近终端": "Next tab or return from the dashboard",
    "上一个标签": "Previous tab",
    "向左 / 向右切换标签": "Switch tabs left or right",
    "跳到指定标签": "Go to tab by number",
    "查找标签": "Find a tab",
    "查找对话、作业或节点": "Find messages, jobs or nodes",
    "复制选中文字 / 粘贴": "Copy selection or paste",
    "无选区时中断当前命令": "Interrupt command without a selection",
    "放大 / 缩小 / 恢复界面大小": "Zoom in, zoom out or reset",
    "显示快捷键": "Show shortcuts",
    "查找标签、服务器或目录": "Find a tab, server or directory",
    "查找已打开的标签": "Find open tabs",
    "↑ ↓ 选择　·　Enter 打开　·　Esc 取消": "↑ ↓ Select    ·    Enter Open    ·    Esc Cancel",
    "重命名标签": "Rename tab",
    "取消": "Cancel",
    "标签名仅在本窗口生效，留空恢复会话名": "Tab name for this window. Leave blank to use the session name.",
    "保存": "Save",
    "会话名称": "Session name",
    "例如 project-dev": "e.g. project-dev",
    "工作目录": "Working directory",
    "启动程序": "Start with",
    "创建并打开": "Create and open",
    "服务器连接": "Server connections",
    "显示名称": "Display name",
    "留空时使用主机名": "Leave blank to use the host name",
    "填写你平时登录用的 SSH 命令，也支持本机 SSH config 里的别名和 -p、-l、-J、-i。需要密码或验证码时会弹窗询问。只在本机保存名称和命令。": "Enter the SSH command you normally sign in with, or an alias from your SSH config with -p, -l, -J and -i. You are asked for a password or code when needed. Only names and commands are saved on this computer.",
    "清空": "Clear",
    "保存并连接": "Save and connect"
  };
  const key='panedesk.language',bindings=[],listeners=[];
  let lang=navigator.language.toLowerCase().startsWith('zh')?'zh':'en';
  try{
    const saved=localStorage.getItem(key);
    if(saved==='zh'||saved==='en')lang=saved;
    else if(localStorage.getItem('panedesk.recent.v1'))lang='zh';
  }catch{}
  function bind(source,write){
    const label=source.trim();
    if(!Object.hasOwn(english,label))return;
    bindings.push(()=>{
      const text=lang==='en'?source.replace(label,english[label]):source;
      write(text.includes(' · Ctrl+')?keyLabel(text):text);
    });
  }
  for(const element of document.body.querySelectorAll('*')){
    for(const attr of ['title','placeholder','aria-label']){
      if(element.hasAttribute(attr))bind(element.getAttribute(attr),v=>element.setAttribute(attr,v));
    }
    for(const text of element.childNodes){
      if(text.nodeType===Node.TEXT_NODE)bind(text.data,v=>{text.data=v});
    }
  }
  if(mac)for(const key of document.querySelectorAll('[data-mac]'))key.textContent=key.dataset.mac;
  const buttons=document.querySelectorAll('#language button');
  function paint(){
    document.documentElement.lang=lang==='en'?'en':'zh-CN';
    for(const update of bindings)update();
    for(const button of buttons)button.setAttribute('aria-pressed',String(button.dataset.locale===lang));
    for(const update of listeners)update();
  }
  function apply(){
    try{localStorage.setItem(key,lang)}catch{}
    window.chrome.webview.postMessage({type:'language',lang});
    paint();
  }
  // Every window follows a switch made in one of them.
  window.addEventListener('storage',e=>{
    if(e.key!==key||e.newValue===lang||!['zh','en'].includes(e.newValue))return;
    lang=e.newValue;paint();
  });
  for(const button of buttons)button.onclick=()=>{
    if(lang===button.dataset.locale||document.getElementById('start').hidden)return;
    lang=button.dataset.locale;apply();
  };
  apply();
  return {get en(){return lang==='en'},onChange(callback){listeners.push(callback)}};
})();
function tr(zh,en){return I18n.en?en:zh}
