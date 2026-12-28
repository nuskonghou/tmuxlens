'use strict';
// Several windows of one running app, used the way a browser uses its windows.
// A moved tab travels as data. Its tmux pane stays where it is on the server.
const AppWindow=(()=>{
  const bar=$('tabbar');
  let drag=null,popup=null,swallow=false;

  function pack(moving){
    return {tabs:moving.map(t=>({server:t.server.name,command:t.server.command,pane:t.pane,front:t===active,
      state:{label:t.label||'',draft:t===active?$('draft').value:t.draft,preferTerminal:t.preferTerminal,
        uploaded:t.uploaded,files:t.files,dir:t.dir,follow:t.follow}}))};
  }
  async function move(moving,how){
    if(!moving.length||!moving.every(t=>tabs.includes(t)))return;
    if(moving.some(t=>t.writing||t.commandEdit||t.handoff||transfer?.tab===t)){
      notify(tr('请先处理完正在输入的命令、文件传输或交接，再移动标签。','Finish the command being typed, the transfer or the handoff before moving this tab.'));return;
    }
    try{
      if(!await local(how,{open:pack(moving),all:moving.length===tabs.length}))return;
      dropTabs(moving.filter(t=>tabs.includes(t)));
      // Like a browser window, this one ends with its last tab.
      if(!tabs.length)web.postMessage({type:'closeWindow'});
    }catch(e){notify(errorMessage(e),5000)}
  }
  // Show what this window was opened with, or what another window handed over.
  function adopt(open){
    let front=null;
    for(const {server,command,pane,state,front:first} of open.tabs||[]){
      const s=servers[server]||(servers[server]=newServer(server,command));
      const known=tabs.find(t=>t.server===s&&t.pane.token===pane.token);
      const tab=openTab(s,pane,true),own=!known?'':tab===active?$('draft').value:tab.draft;
      Object.assign(tab,state,{draft:[own,state.draft].filter(v=>v.trim()).join('\n')});
      if(tab===active)$('draft').value=tab.draft;
      if(first||!front)front=tab;
    }
    const s=front?.server||servers[open.server];
    if(!s)return;
    $('start').hidden=true;$('shell').hidden=false;PageZoom.sync();
    if(front)selectTab(front);else showServer(s);
  }
  function open(){
    local('newWindow',{open:$('shell').hidden?{}:{server:current.name}}).catch(e=>notify(errorMessage(e),5000));
  }
  // The program asks before it closes one of several windows.
  function close(){
    const drafts=tabs.some(t=>(t===active?$('draft').value:t.draft).trim());
    const question=transfer?tr('文件还在传输，关闭窗口会取消传输。确定关闭吗？','A file transfer is still running and will be canceled. Close this window anyway?'):
      tabs.some(Handoff.pending)?tr('这个窗口里有还没发送的交接，确定关闭吗？','This window has a handoff that has not been sent. Close it anyway?'):
      drafts?tr('这个窗口里还有未发送的草稿，确定关闭吗？','This window has unsent drafts. Close it anyway?'):'';
    web.postMessage({type:!question||confirm(question)?'closeWindow':'keepWindow'});
  }

  // Dragging uses plain pointer events, so the pointer can leave the window with a tab.
  function press(e,server,tab=null){
    if(!e.button)drag={id:e.pointerId,x:e.clientX,y:e.clientY,server,tab,moving:false,out:false,over:null};
  }
  function mark(){
    for(const node of $('tabs').querySelectorAll('.tabGroup,.tab')){
      const own=drag?.moving?(drag.tab?node.tabRef:node.server):null;
      node.classList.toggle('dragging',!!own&&own===(drag.tab||drag.server));
      node.classList.toggle('dropTab',!!own&&own===drag.over);
    }
  }
  function stop(){
    const last=drag;
    if(last.out)web.postMessage({type:'dragEnd'});
    drag=null;mark();return last;
  }
  function follow(e){
    if(!drag||e.pointerId!==drag.id)return;
    // A Mac reports the buttons that are down now. After a quick drop the last moves come without one.
    if(!(e.buttons&1)&&!(mac&&drag.moving)){stop();return}
    if(!drag.moving){
      if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
      drag.moving=true;lastClick=null;shut();
      // The bar stays in place while the tabs on it are drawn again.
      bar.setPointerCapture(e.pointerId);
    }
    const box=bar.getBoundingClientRect(),{tab,server}=drag;
    const out=e.clientX<0||e.clientX>innerWidth||e.clientY<box.top-40||e.clientY>box.bottom+40;
    const node=out?null:document.elementFromPoint(e.clientX,(box.top+box.bottom)/2);
    const over=tab?node?.closest('.tab')?.tabRef:node?.closest('.tabGroup')?.server;
    if(out)web.postMessage({type:'drag',name:tab?tab.label||tab.pane.session:server.name,all:tabs.every(t=>tab?t===tab:t.server===server)});
    else if(drag.out)web.postMessage({type:'dragEnd'});
    drag.out=out;drag.over=over&&(tab?over!==tab&&over.server===server:over!==server)?over:null;
    mark();
  }
  function release(e){
    if(!drag||e.pointerId!==drag.id)return;
    const {moving,out,over,tab,server}=stop();
    if(!moving||e.type!=='pointerup')return;
    swallow=true;setTimeout(()=>swallow=false);
    if(out)move(tab?[tab]:tabs.filter(t=>t.server===server),'drop');
    else if(over){
      if(tab)tabs.splice(tabs.indexOf(over),0,tabs.splice(tabs.indexOf(tab),1)[0]);
      else moveGroup(tabs,server,over);
      drawTabs();revealTab();
    }
    if(active?.raw)ConsolePane.focus();
  }
  document.addEventListener('pointermove',follow);
  for(const type of ['pointerup','pointercancel'])document.addEventListener(type,release);
  bar.addEventListener('lostpointercapture',release);
  bar.addEventListener('click',e=>{if(swallow){e.preventDefault();e.stopPropagation()}},true);

  // A short menu under the right mouse button.
  function shut(){popup?.remove();popup=null}
  function menu(e,items){
    e.preventDefault();shut();
    popup=el('div','tabPopup');popup.setAttribute('role','menu');
    for(const [label,run,off] of items){
      const b=textButton(label,()=>{shut();run()});
      b.setAttribute('role','menuitem');b.disabled=!!off;popup.append(b);
    }
    document.body.append(popup);
    popup.style.left=Math.max(4,Math.min(e.clientX,innerWidth-popup.offsetWidth-6))+'px';
    popup.style.top=Math.max(4,Math.min(e.clientY,innerHeight-popup.offsetHeight-6))+'px';
  }
  function tabMenu(e,tab){
    menu(e,[[tr('移到新窗口','Move to new window'),()=>move([tab],'newWindow'),tabs.length<2],
      [tr('重命名标签','Rename tab'),()=>editLabel(tab)],
      [tr('关闭标签','Close tab'),()=>closeTab(tab)]]);
  }
  function groupMenu(e,server,toggle){
    const own=tabs.filter(t=>t.server===server);
    menu(e,[[tr('整组移到新窗口','Move group to new window'),()=>move(own,'newWindow'),own.length===tabs.length],
      [server.tabsFolded?tr('展开标签','Expand tabs'):tr('收起标签','Collapse tabs'),()=>toggle.click()]]);
  }
  document.addEventListener('pointerdown',e=>{if(!popup?.contains(e.target))shut()},true);
  window.addEventListener('blur',shut);window.addEventListener('resize',shut);
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(popup||drag?.moving)){
      e.preventDefault();e.stopPropagation();shut();if(drag)stop();
    }else if(e.code==='KeyN'&&mod(e)&&!e.altKey&&!e.isComposing&&!e.repeat&&!modalOpen()&&
        // On Windows, plain Ctrl+N belongs to the program in the terminal.
        (mac||e.shiftKey||!$('terminalPanel').contains(e.target))){
      e.preventDefault();e.stopPropagation();open();
    }
  },true);
  $('newWindow').onclick=open;
  web.addEventListener('message',({data})=>{
    if(data.adopt)adopt(data.adopt);
    if(data.closing)close();
    if(data.newWindow)open();
  });
  return {press,mark,tabMenu,groupMenu,adopt};
})();
