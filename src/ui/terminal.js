'use strict';
const ConsolePane=(()=>{
  let term, target=null, sequence=0, currentFrame=null, screen=[], lastFrame=[], lastCols=0;
  let queued='', timer=0, ready=false, autoscroll=true, painting=false;
  const host=document.getElementById('terminalHost');
  const area=document.getElementById('terminalScroll');
  function init(){
    if(term)return;
    term=new Terminal({allowProposedApi:true,cols:100,rows:28,scrollback:0,cursorBlink:true,
      cursorStyle:'block',fontFamily:'"Cascadia Mono",Consolas,Menlo,"Microsoft YaHei UI","PingFang SC",monospace',
      fontSize:15,lineHeight:1.23,letterSpacing:0,convertEol:false,allowTransparency:false,
      theme:{background:'#131d23',foreground:'#e1e8ed',cursor:'#80dcbf',cursorAccent:'#0c2422',
        black:'#303c46',blue:'#78affd',green:'#75dbaf',red:'#ff8883',yellow:'#efcb80',
        cyan:'#7ed9dd',magenta:'#caa0f8',brightBlack:'#91a4af',brightBlue:'#92c1ff',brightGreen:'#87e3b9',
        selectionBackground:'#44636f',selectionInactiveBackground:'#33464e'}});
    term.loadAddon(new Unicode11Addon.Unicode11Addon());
    term.unicode.activeVersion='11';
    term.open(host);
    // History here is the outer scrolling tmux mirror. xterm's own zero
    // scrollback would otherwise convert wheel ticks to Up/Down keystrokes.
    area.addEventListener('wheel',e=>{
      e.stopPropagation();
      if(e.deltaY<0&&!e.shiftKey&&area.scrollTop>0)autoscroll=false;
    },{capture:true,passive:true});
    term.onData(data=>keyData(data));
    term.attachCustomKeyEventHandler(e=>{
      if(e.type!=='keydown')return true;
      const key=e.key.toLowerCase();
      if(mod(e)&&key==='c'&&(mac||e.shiftKey||term.hasSelection())){
        e.preventDefault();copy();return false;
      }
      if(mod(e)&&key==='v')return false;
      if(!e.altKey&&(e.ctrlKey&&key==='tab'||mod(e)&&['t','d','w'].includes(key)))return false;
      return true;
    });
    area.addEventListener('scroll',()=>{if(!painting&&ready)autoscroll=area.scrollTop+area.clientHeight>=area.scrollHeight-35});
    area.addEventListener('mousedown',e=>{if(e.target===area||e.target===host)term.focus()});
    new ResizeObserver(()=>{if(target&&currentFrame&&area.clientWidth>0)paint(true)}).observe(area);
  }
  function copy(){
    const selection=term?.getSelection();
    if(selection)local('copy',{text:selection}).then(()=>notify(tr('已复制','Copied'),1000)).catch(e=>notify(errorMessage(e)));
    else notify(tr('先用鼠标选中终端里的文字。','Select text in the terminal first.'));
  }
  function paste(text){
    if(!target||!ready){notify(tr('终端仍在同步，未粘贴。','The terminal is syncing. Nothing was pasted.'));return}
    if(!text)return;
    if(/[\r\n]/.test(text)&&!confirm(tr('这段文本包含换行，粘贴到当前终端可能执行多条命令。继续吗？','Pasting multiple lines could run several commands. Continue?')))return;
    term.focus();keyData(text.replace(/\r\n?/g,'\n').replaceAll('\n','\r'));
  }
  function flush(){
    clearTimeout(timer);timer=0;
    if(!queued||!target)return;
    const dest=target;
    const data=queued;queued='';
    const size=new TextEncoder().encode(data).length;
    if(size>65536){notify(tr('粘贴内容超过 64 KB，请改用文件上传。','Text exceeds 64 KB. Upload a file instead.'));return}
    const pane=dest.pane;
    rpc(dest.server,'input',{...identity(pane),data}).then(()=>Recent.touch(dest.server,pane)).catch(e=>{
      if(target===dest)notify(errorMessage(e));
    });
  }
  function keyData(data){
    if(!target||!target.server.online||!ready||currentFrame?.mode){
      if(target&&currentFrame?.mode)notify(tr('请先在原终端退出 tmux 复制模式。','Exit tmux copy mode in the original terminal first.'));
      else if(target&&!ready)notify(tr('等待终端就绪，刚才的按键未发送。','The terminal is not ready. Keystroke skipped.'),1600);
      return;
    }
    queued+=data;autoscroll=true;
    if(/[\r\x03\x04]/.test(data)||queued.length>2048)flush();
    else if(!timer)timer=setTimeout(flush,22);
  }
  function clean(line){
    // Accept SGR color/weight sequences only. A captured terminal must never answer
    // device queries or modify the local clipboard while it is being mirrored.
    return line.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g,'')
      .replace(/\x1b(?!\[[0-9;:]*m)|[\x00-\x1a\x1c-\x1f\x7f-\x9f]/g,'');
  }
  let lastFitKey='';
  document.getElementById('termFit').onclick=()=>{
    if(!target||!currentFrame)return;
    target.fit=!target.fit;
    lastFitKey='';area.scrollLeft=0;paint(true);term.focus();
  };
  function paint(resized=false){
    const m=currentFrame;
    if(!target||!m||!area.clientWidth)return;
    const grid=term.element.querySelector('.xterm-screen');
    const avail=area.clientWidth-32;
    const fitKey=[avail,m.w,!!target.fit,devicePixelRatio].join('/');
    if(fitKey!==lastFitKey){
      lastFitKey=fitKey;
      let px=target.fit?Math.max(8,Math.min(15,Math.floor(avail/Math.max(m.w,1)/.59))):15;
      if(term.options.fontSize!==px)term.options.fontSize=px;
      while(target.fit&&px>8&&grid.getBoundingClientRect().width/term.cols*m.w>avail)term.options.fontSize=--px;
      $('termFit').hidden=!target.fit&&grid.getBoundingClientRect().width/term.cols*m.w<=avail;
      $('termFit').textContent=target.fit?tr('恢复字号','Reset size'):tr('适应宽度','Fit width');
      resized=true;
    }
    const cw=grid.getBoundingClientRect().width/term.cols||9;
    const cellHeight=term.element.querySelector('.xterm-screen').getBoundingClientRect().height/term.rows||20;
    const columns=Math.max(10,Math.min(2000,Math.max(m.w,Math.floor((area.clientWidth-32)/cw))));
    const cursorRow=Math.max(0,screen.length-m.h+m.y);
    let end=screen.length;
    if(!m.alternate)while(end>cursorRow+1&&!screen[end-1].trim())end--;
    const rows=Math.min(3200,Math.max(2,end,Math.floor((area.clientHeight-32)/cellHeight)));
    const rowOffset=Math.max(0,end-rows);
    const lines=screen.slice(rowOffset,end);
    const changedSize=term.cols!==columns||term.rows!==rows;
    const full=changedSize||resized||lastCols!==columns;
    if(changedSize)term.resize(columns,rows);
    lastCols=columns;
    let out='\x1b[?25l\x1b[?7l';
    if(full)out+='\x1b[2J';
    // Redraw only lines with changed cells. Track the inherited style across rows.
    let carry='',next=[];
    for(let i=0;i<lines.length;i++){
      const s=clean(lines[i]);
      next[i]=carry+s;
      if(full||next[i]!==lastFrame[i])out+='\x1b['+(i+1)+';1H\x1b[0m\x1b[2K'+next[i];
      for(const code of s.matchAll(/\x1b\[([0-9;:]*)m/g)){
        carry=!code[1]||code[1]==='0'?'':(carry+code[0]).slice(-160);
        if(carry[0]!=='\x1b')carry=carry.slice(carry.indexOf('\x1b'));
      }
    }
    if(!full&&lastFrame.length>lines.length)out+='\x1b['+(lines.length+1)+';1H\x1b[J';
    lastFrame=next;
    const row=Math.max(1,cursorRow-rowOffset+1);
    out+='\x1b[0m\x1b['+row+';'+(m.x+1)+'H'+(m.appkeys?'\x1b[?1h':'\x1b[?1l');
    if(m.visible)out+='\x1b[?25h';
    const ticket=sequence;
    painting=true;
    term.write(out,()=>{
      if(ticket!==sequence)return;
      host.style.width=Math.ceil(term.element.querySelector('.xterm-screen').getBoundingClientRect().width)+'px';
      if(autoscroll){
        const y=(row-1)*cellHeight,x=m.x*cw;
        if(y<area.scrollTop||y+cellHeight+22>area.scrollTop+area.clientHeight)
          area.scrollTop=Math.max(0,y+2*cellHeight+18-area.clientHeight);
        if(x<area.scrollLeft||x+36>area.scrollLeft+area.clientWidth)
          area.scrollLeft=Math.max(0,x-area.clientWidth*.68);
      }
      painting=false;
    });
  }
  function frame(server,m){
    if(!target||target.server!==server||m.stream!==sequence)return;
    if(m.error){
      ready=false;$('termState').textContent=m.error;
      $('termFooter').classList.remove('ready');refresh(server,true);return;
    }
    currentFrame=m;
    screen.length=m.keep;screen.push(...m.lines);
    host.classList.remove('syncing');
    const p=target.pane;
    if(m.path&&p.path!==m.path){p.path=m.path;updateTitle()}
    if(p.cmd!==m.cmd){
      p.cmd=m.cmd;
      if(!/codex|claude|node/i.test(m.cmd))p.agent='';
      updateTitle();refresh(server,true);
    }
    $('termState').textContent=m.mode?tr('复制模式 · 请先在原终端退出','Exit tmux copy mode in the original terminal'):m.cmd+'   ·   '+m.w+' × '+m.h;
    $('termFooter').classList.toggle('ready',!m.mode);
    paint();
    if(!ready){
      ready=true;
      if(!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('creation').open)term.focus();
    }
  }
  function stop(){
    if(!target)return;
    flush();
    const old=target;
    if(ready&&old.server.online&&currentFrame){
      old.lastScreen={epoch:old.server.epoch,lines:screen,frame:{...currentFrame,visible:0,lines:[]},
        top:autoscroll?null:area.scrollTop,left:area.scrollLeft};
    }
    if(old.server.online)rpc(old.server,'unwatch',{stream:sequence}).catch(()=>{});
    sequence++;target=null;currentFrame=null;ready=false;painting=false;lastFrame=[];screen=[];lastCols=0;
    term.blur();term.clearSelection();term.write('\x1b[?25l\x1b[H\x1b[0m\x1b[2J');
  }
  function start(tab){
    stop();init();target=tab;autoscroll=true;
    lastFitKey='';$('termFit').hidden=true;
    area.scrollTop=0;area.scrollLeft=0;
    const previous=tab.lastScreen;
    tab.lastScreen=null;
    host.classList.add('syncing');
    if(previous&&previous.epoch===tab.server.epoch){
      currentFrame=previous.frame;screen=previous.lines;
      autoscroll=previous.top===null;
      paint(true);
      if(!autoscroll){area.scrollTop=previous.top;area.scrollLeft=previous.left}
    }
    if(!typingInUI())term.focus();
    $('termFooter').classList.remove('ready');$('termState').textContent=tr('正在同步终端…','Syncing terminal…');
    const stream=++sequence;
    rpc(tab.server,'watch',{...identity(tab.pane),stream}).catch(e=>{
      if(stream===sequence){$('termState').textContent=errorMessage(e);notify(errorMessage(e))}
    });
  }
  return {start,stop,frame,paste,copy,focus:()=>term?.focus(),active:()=>target,selection:()=>term?.getSelection(),isReady:()=>ready};
})();
