'use strict';
const ConsolePane=(()=>{
  let term, target=null, sequence=0, live=null, review=null, pendingPage=null;
  let queued='', timer=0, ready=false, autoscroll=true, painting=false;
  let lastFrame=[], firstRow=0, rowHeight=20, liveTop=0;
  const host=document.getElementById('terminalHost');
  const area=document.getElementById('terminalScroll');
  let wheelPending=0, nextWheel=null, firstFrameTimer=0;
  const retry=document.getElementById('termRetry');
  retry.onclick=()=>{if(target?.server.online)start(target)};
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
    // Let the local viewport scroll first. Never translate wheel events to
    // Up/Down, which would edit the prompt or navigate shell history.
    area.addEventListener('wheel',e=>{
      e.stopPropagation();
      if(!ready||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey)return;
      e.preventDefault();
      const up=e.deltaY<0;
      const edge=up?area.scrollTop<=0:area.scrollTop+area.clientHeight>=area.scrollHeight-1;
      if(!edge){
        // Once a trackpad swipe began sideways, WebKit scrolls the rest itself.
        if(e.cancelable===false)return;
        // Scroll the outer viewport directly, including when the pointer is over
        // xterm's input layer. Keep fractional trackpad movements proportional.
        const step=e.deltaMode===2?area.clientHeight:e.deltaMode===1?rowHeight:1;
        autoscroll=false;nextWheel=null;
        area.scrollTop+=e.deltaY*step*1.4;
        return;
      }
      if(live.frame.mouse&&!live.frame.mode)wheel(e,up);
      else if(up&&live.before)earlier(freeze());
      else if(!up&&review)resume();
    },{capture:true,passive:false});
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
    area.addEventListener('scroll',scroll);
    area.addEventListener('mousedown',e=>{if(e.target===area||e.target===host)term.focus()});
    new ResizeObserver(()=>{if(live)paint(true)}).observe(area);
  }
  // Browsing never enters tmux copy mode. Freeze the displayed rows while the
  // live window continues to receive deltas. A keystroke or the bottom of the
  // scroll area returns to the latest screen.
  function freeze(){
    autoscroll=false;
    review??={...live,end:live.lines.length,top:area.scrollTop};
    return review;
  }
  // A Mac reports a swipe as dozens of small movements a second. The first one
  // after a pause counts at once. The rest add up to one step per three rows.
  let glide=0,glideUp=false,glideAt=-Infinity;
  function macSteps(e,up){
    const distance=Math.abs(e.deltaY)/(rowHeight*3);
    if(up!==glideUp||e.timeStamp-glideAt>200)glide=Math.max(1,distance);
    else glide+=distance;
    glideUp=up;glideAt=e.timeStamp;
    const steps=Math.floor(glide);
    glide-=steps;
    return steps;
  }
  // Only full-screen applications that requested SGR mouse reporting
  // receive native wheel events. Coalesce movement while an SSH request is
  // in flight, and drop any queued momentum on reversal or a program change.
  async function wheel(e,up){
    const ticks=e.deltaMode?1:mac?macSteps(e,up):Math.max(1,Math.round(Math.abs(e.deltaY)/100));
    if(!ticks)return;
    const {w,h,cmd}=live.frame,stream=sequence;
    const {left,top,width,height}=term.element.querySelector('.xterm-screen').getBoundingClientRect();
    const x=Math.min(w,Math.max(1,1+Math.floor((e.clientX-left)*term.cols/width)));
    const y=Math.min(h,Math.max(1,1+firstRow+Math.floor((e.clientY-top)*term.rows/height)));
    const count=Math.min(12,ticks+(nextWheel?.up===up?nextWheel.count:0));
    nextWheel={stream,command:cmd,x,y,up,count};
    // Allow a second batch to travel before the first round trip completes.
    if(wheelPending>=2)return;
    wheelPending++;
    try{
      while(stream===sequence&&nextWheel){
        const batch=nextWheel;nextWheel=null;
        if(!await rpc(target.server,'wheel',batch)&&stream===sequence)nextWheel=null;
      }
    }catch(e){if(stream===sequence){nextWheel=null;notify(errorMessage(e))}}
    finally{if(stream===sequence)wheelPending--}
  }
  function resume(){
    autoscroll=true;
    if(!review)return;
    const unchanged=review.lines===live.lines&&firstRow+term.rows>=review.end;
    review=null;
    if(unchanged&&area.scrollTop+area.clientHeight>=area.scrollHeight-1)liveTop=area.scrollTop;
    else paint(true);
  }
  function scroll(){
    // A resize or a prepend also fires scroll. Only upward motion requests
    // another page, never the position correction made by paint().
    if(!ready||live.frame.mouse)return;
    const y=area.scrollTop;
    if(!review&&autoscroll&&(painting||y===liveTop))return;
    if(review&&y>review.top&&y+area.clientHeight>=area.scrollHeight-1){resume();return}
    const up=!review||y<review.top;
    const view=freeze();
    view.top=y;
    const top=y/rowHeight,bottom=top+area.clientHeight/rowHeight;
    if(firstRow&&top<firstRow+24||firstRow+term.rows<view.end&&bottom>firstRow+term.rows-24)paint();
    if(up&&y<Math.min(rowHeight*80,area.clientHeight*2))earlier(view);
  }
  // capture-pane may repeat an inherited SGR color at the start of a page.
  const plain=line=>line?.replace(/\x1b\[[0-9;:]*m/g,'');
  function matches(lines,offset,anchor){
    return anchor?.length&&anchor.every((line,i)=>plain(line)===plain(lines[offset+i]));
  }
  // 'before' counts remote rows above the first cached line. The difference
  // between frame.before and live.before is the prefix loaded by scrolling.
  function appendFrame({lines:delta,...frame}){
    const {before=0,drop=0,keep=0}=frame;
    const previous=live?.frame;
    const shift=before-(previous?.before||0);
    const cached=live?(previous.before||0)-live.before:0;
    let prefix=cached+shift;
    // A fresh watch has no delta. Validate the overlap before reusing its cache.
    const retain=live&&!frame.alternate&&frame.w===previous.w&&shift>=0&&
      (review||cached>0)&&(keep?shift===drop:matches(live.lines,prefix,delta.slice(0,4)));
    if(!retain&&!keep){
      live={frame,lines:delta.slice(),before};
      return;
    }
    // Copy only on the first write while a reader is looking at these rows.
    let lines=live.lines;
    if(lines===review?.lines)lines=lines.slice();
    if(!retain){
      if(cached||drop)lines.splice(0,cached+drop);
      prefix=0;
    }else if(!review&&shift&&prefix>8192){
      // Bound automatic growth without capping explicit paging.
      lines.splice(0,shift);
      prefix-=shift;
    }
    lines.length=prefix+keep;
    lines.push(...delta);
    live={frame,lines,before:before-prefix};
  }
  function prependPage(view,page){
    const shared=view.lines===live.lines;
    view.lines=page.lines.concat(view.lines);
    if(shared||live.before===view.before&&matches(live.lines,0,page.anchor)){
      live.lines=shared?view.lines:page.lines.concat(live.lines);
      live.before=page.before;
    }
    view.before=page.before;
  }
  async function earlier(view){
    if(!ready||pendingPage||view.frame.alternate||!view.before)return;
    const ticket=sequence;
    pendingPage=view;
    try{
      const page=await rpc(target.server,'scrollback',{stream:ticket,before:view.before});
      if(ticket!==sequence||review!==view)return;
      if(page.changed||!matches(view.lines,0,page.anchor)||
          !page.lines?.length||page.before!==view.before-page.lines.length||page.before<0){
        view.before=0;
        notify(tr('终端回滚已变化，回到底部后可重新上翻。','The scrollback changed. Return to the bottom to reload it.'));
        return;
      }
      prependPage(view,page);
      const count=page.lines.length;
      const reveal=area.scrollTop<2?Math.min(count,Math.floor(area.clientHeight*.42/rowHeight)):0;
      paint(false,count,area.scrollTop/rowHeight+count-reveal);
    }catch(e){if(ticket===sequence&&view===review)notify(errorMessage(e))}
    finally{if(ticket===sequence)pendingPage=null}
  }
  function copy(){
    const selection=term?.getSelection();
    if(selection)local('copy',{text:selection}).then(()=>notify(tr('已复制','Copied'),1000)).catch(e=>notify(errorMessage(e)));
    else notify(tr('先用鼠标选中终端里的文字。','Select text in the terminal first.'));
  }
  function paste(text){
    if(!target||!ready){notify(tr('终端尚未就绪，未粘贴。','The terminal is not ready. Nothing was pasted.'));return}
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
    if(!target?.server.online||!ready||live?.frame.mode){
      if(live?.frame.mode)notify(tr('请先在原终端退出 tmux 复制模式。','Exit tmux copy mode in the original terminal first.'));
      else if(target&&!ready)notify(tr('等待终端就绪，刚才的按键未发送。','The terminal is not ready. Keystroke skipped.'),1600);
      return;
    }
    nextWheel=null;queued+=data;resume();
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
  // A menu opened from the chat shows its long lines at once.
  const fitted=()=>target.fit??!!target.visit;
  document.getElementById('termFit').onclick=()=>{
    if(!live)return;
    target.fit=!fitted();
    lastFitKey='';area.scrollLeft=0;paint(true);term.focus();
  };
  function fitWidth(grid,cols,avail){
    const fit=fitted(),least=target.fit?8:10;
    const key=[avail,cols,fit,least,devicePixelRatio].join('/');
    if(key===lastFitKey)return false;
    lastFitKey=key;
    const width=()=>grid.getBoundingClientRect().width/term.cols*cols;
    let px=fit?Math.max(least,Math.min(15,Math.floor(avail/Math.max(cols,1)/.59))):15;
    if(term.options.fontSize!==px)term.options.fontSize=px;
    while(fit&&px>least&&width()>avail)term.options.fontSize=--px;
    $('termFit').hidden=!target.fit&&(fit?px===15:width()<=avail);
    $('termFit').textContent=fit?tr('恢复字号','Reset size'):tr('适应宽度','Fit width');
    return true;
  }
  function renderRows(buffer,rowOffset,count,start,full){
    let out='\x1b[?25l\x1b[?7l';
    if(full)out+='\x1b[2J';
    // Redraw only lines with changed cells. Track the inherited style across rows.
    let carry=lastFrame[start-1]?.carry||'';
    for(let i=start;i<count;i++){
      const s=clean(buffer[rowOffset+i]),text=carry+s;
      if(full||text!==lastFrame[i]?.text)out+='\x1b['+(i+1)+';1H\x1b[0m\x1b[2K'+text;
      for(const code of s.matchAll(/\x1b\[([0-9;:]*)m/g)){
        carry=!code[1]||code[1]==='0'?'':(carry+code[0]).slice(-160);
        if(carry[0]!=='\x1b')carry=carry.slice(carry.indexOf('\x1b'));
      }
      lastFrame[i]={text,carry};
    }
    if(!full&&lastFrame.length>count)out+='\x1b['+(count+1)+';1H\x1b[J';
    lastFrame.length=count;
    return out;
  }
  function paint(resized=false,prepend=0,restore=null){
    if(!live||!area.clientWidth)return;
    const {frame:m,lines:buffer}=review||live;
    const grid=term.element.querySelector('.xterm-screen');
    const avail=area.clientWidth-32;
    if(fitWidth(grid,m.w,avail))resized=true;
    const bounds=grid.getBoundingClientRect();
    const cw=bounds.width/term.cols||9,cellHeight=bounds.height/term.rows||20;
    const columns=Math.max(10,Math.min(2000,Math.max(m.w,Math.floor(avail/cw))));
    const cursorRow=Math.max(0,buffer.length-m.h+m.y);
    let end=buffer.length;
    if(!m.alternate)while(end>cursorRow+1&&!buffer[end-1].trim())end--;
    // Only a window around the viewport needs xterm cells. Padding represents
    // previously fetched rows outside that window.
    const capacity=Math.max(2,Math.floor((area.clientHeight-32)/cellHeight));
    const rows=Math.min(Math.max(m.alternate?m.h:128,capacity*4),Math.max(capacity,end));
    const top=restore??area.scrollTop/rowHeight;
    const offset=Math.floor(top-(rows-capacity)/2);
    const rowOffset=Math.max(0,Math.min(end-rows,review?offset:cursorRow-Math.floor(rows/2)));
    const count=Math.min(rows,buffer.length-rowOffset);
    const changedSize=term.cols!==columns||term.rows!==rows;
    const full=changedSize||resized;
    // The bridge already reports the unchanged prefix. Reuse its last style
    // only when the same live rows are still in the same xterm cells.
    const start=full||review||m.drop||rowOffset!==firstRow?0:
      Math.min(count,lastFrame.length,Math.max(0,(m.before||0)-live.before+(m.keep||0)-rowOffset));
    if(review)review.end=end;
    if(rowOffset!==firstRow+prepend&&term.hasSelection())term.clearSelection();
    firstRow=rowOffset;
    host.style.paddingTop=rowOffset*cellHeight+'px';
    host.style.paddingBottom=Math.max(0,end-rowOffset-rows)*cellHeight+'px';
    if(changedSize)term.resize(columns,rows);
    if(review&&(restore!=null||rowHeight!==cellHeight)){
      area.scrollTop=top*cellHeight;review.top=area.scrollTop;
    }
    rowHeight=cellHeight;
    let out=renderRows(buffer,rowOffset,count,start,full);
    const row=Math.max(1,Math.min(rows,cursorRow-rowOffset+1));
    out+='\x1b[0m\x1b['+row+';'+(m.x+1)+'H'+(m.appkeys?'\x1b[?1h':'\x1b[?1l');
    if(m.visible&&cursorRow>=rowOffset&&cursorRow<rowOffset+rows)out+='\x1b[?25h';
    const ticket=sequence;
    painting=true;
    term.write(out,()=>{
      if(ticket!==sequence)return;
      host.style.width=Math.ceil(grid.getBoundingClientRect().width)+'px';
      if(autoscroll&&target.visit){
        // Menus end with their keys. Show those, and the current row.
        let row=end-1;
        while(row>buffer.length-m.h&&!/^\s*[❯›]/.test(plain(buffer[row])))row--;
        area.scrollTop=Math.max(0,Math.min(end*cellHeight+32-area.clientHeight,(row-1)*cellHeight));
        liveTop=area.scrollTop;
      }else if(autoscroll){
        const y=cursorRow*cellHeight,x=m.x*cw;
        if(y<area.scrollTop||y+cellHeight+22>area.scrollTop+area.clientHeight)
          area.scrollTop=Math.max(0,y+2*cellHeight+18-area.clientHeight);
        if(x<area.scrollLeft||x+36>area.scrollLeft+area.clientWidth)
          area.scrollLeft=Math.max(0,x-area.clientWidth*.68);
        liveTop=area.scrollTop;
      }
      painting=false;
    });
  }
  function failed(message){
    clearTimeout(firstFrameTimer);
    ready=false;retry.hidden=false;
    $('termState').textContent=message;
    $('termFooter').classList.remove('ready');
  }
  function frame(server,m){
    if(!target||target.server!==server||m.stream!==sequence)return;
    if(m.error){failed(m.error);refresh(server,true);return}
    if(!ready){
      // A new watch must start with a complete screen, even after restoring a tab.
      if(m.keep||m.drop)return;
      clearTimeout(firstFrameTimer);
      retry.hidden=true;
    }
    if(!m.mouse||m.mode||m.cmd!==live?.frame.cmd)nextWheel=null;
    if(review&&(review.frame.w!==m.w||review.frame.alternate!==m.alternate||review.frame.mouse!==m.mouse)){
      review=null;autoscroll=true;
    }
    appendFrame(m);
    host.classList.remove('syncing');
    const p=target.pane;
    const changed=p.cmd!==m.cmd;
    if(changed||m.path&&m.path!==p.path){
      p.cmd=m.cmd;
      if(m.path)p.path=m.path;
      updateTitle();
      if(changed)refresh(server,true);
    }
    label();
    $('termFooter').classList.toggle('ready',!m.mode);
    if(!review)paint();
    if(!ready){
      ready=true;
      if(!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('creation').open)term.focus();
    }
    if(target.visit)followVisit(target,live.lines.slice(-m.h).join('\n'),m.visible?m.y:null);
  }
  function label(){
    if(!live)return;
    const {frame:m}=live;
    setText($('termState'),m.mode?tr('复制模式 · 请先在原终端退出','Exit tmux copy mode in the original terminal'):
      target.visit&&target.aside?tr('看完后再输入一次 /diff 关闭，会自动回到对话。','Enter /diff again to close it and return to the chat.'):
      target.visit?tr('在这里用 ↑ ↓ ← → 和 Enter 选择，Esc 或 q 返回。选完会自动回到对话。','Choose here with the arrow keys and Enter, Esc or q to go back. The chat returns when you are done.'):
      m.cmd+'   ·   '+m.w+' × '+m.h);
  }
  function stop(){
    if(!target)return;
    clearTimeout(firstFrameTimer);
    flush();
    const old=target;
    if(ready&&old.server.online){
      old.lastScreen={epoch:old.server.epoch,live,review,
        top:autoscroll?null:area.scrollTop/rowHeight,left:area.scrollLeft};
    }
    if(old.server.online)rpc(old.server,'unwatch',{stream:sequence}).catch(()=>{});
    sequence++;target=null;ready=painting=false;
    live=review=pendingPage=nextWheel=null;
    lastFrame=[];firstRow=wheelPending=0;
    term.blur();term.clearSelection();term.write('\x1b[?25l\x1b[H\x1b[0m\x1b[2J');
  }
  function start(tab,retried=false){
    stop();init();target=tab;autoscroll=true;
    const stream=++sequence;
    lastFitKey='';$('termFit').hidden=true;
    area.scrollTop=0;area.scrollLeft=0;
    const previous=tab.lastScreen;
    tab.lastScreen=null;
    host.classList.add('syncing');
    if(previous&&previous.epoch===tab.server.epoch){
      live=previous.live;
      live.frame.visible=0;
      autoscroll=previous.top===null;
      review=previous.review;
      paint(true,0,previous.top);
      if(!autoscroll)area.scrollLeft=previous.left;
    }
    if(!typingInUI())term.focus();
    retry.hidden=true;
    $('termFooter').classList.remove('ready');
    $('termState').textContent=retried?tr('正在重新连接终端…','Reconnecting terminal…'):tr('正在同步终端…','Syncing terminal…');
    // Acknowledging watch does not guarantee that its first screen arrived.
    firstFrameTimer=setTimeout(()=>{
      if(stream!==sequence||ready)return;
      if(!retried)start(tab,true);
      else failed(tr('未收到终端画面，请检查连接后重试。','No terminal output received. Check the connection and retry.'));
    },8000);
    rpc(tab.server,'watch',{...identity(tab.pane),stream}).catch(e=>{
      if(stream===sequence&&!ready)failed(errorMessage(e));
    });
  }
  return {start,stop,frame,paste,copy,label,focus:()=>term?.focus(),active:()=>target,isReady:()=>ready};
})();
