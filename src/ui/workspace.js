'use strict';
function dialogHead(box,title){
  const h=el('div','fileTitle');
  h.append(el('b','',title),el('span','spacer'),action('x',tr('关闭','Close'),()=>box.close()));return h;
}
function fileDialog(action,item){
  const s=current,path=s.folder,epoch=s.epoch,box=$('fileTools');
  const deleting=action==='delete',folder=action==='folder';
  if(!s.online||!path||$('upload').disabled||item&&(item.server!==s||item.path!==path))return;
  const title=deleting?(item.link?tr('删除链接','Delete link'):item.isdir?tr('删除文件夹','Delete folder'):tr('删除文件','Delete file')):
    folder?tr('新建文件夹','New folder'):tr('新建文件','New file');
  const form=el('form'),field=el('input'),label=el('label'),err=el('p','manageError');
  const target=deleting?path.replace(/\/$/,'')+'/'+item.name:path;
  const note=el('p','note',deleting?(item.link?tr('只删除链接，保留链接指向的内容。','Only the link will be removed. Its target will be kept.'):
    tr('将直接从服务器删除，无法撤销。','This will be permanently removed from the server.')):'');
  const cancel=textButton(tr('取消','Cancel'),()=>box.close(),'outline');
  const submit=el('button','primary'+(deleting?' critical':''),deleting?tr('删除','Delete'):tr('创建','Create'));
  const controls=el('div','controls');controls.append(cancel,submit);
  label.textContent=folder?tr('文件夹名称','Folder name'):tr('文件名','File name');
  field.autocomplete='off';field.spellcheck=false;label.append(field);label.hidden=field.disabled=deleting;
  field.required=true;
  form.append(el('div','fileTarget',s.name+'  ·  '+target),note,label,err,controls);
  box.replaceChildren(dialogHead(box,title),form);
  box.oncancel=e=>{if(submit.disabled)e.preventDefault()};
  let recursive=false;
  form.onsubmit=async e=>{
    e.preventDefault();
    if(submit.disabled)return;
    if(s!==current||!s.online||s.epoch!==epoch||s.folder!==path){
      err.textContent=tr('目录或连接已变化，请重新打开。','The folder or connection changed. Reopen this dialog.');return;
    }
    if(recursive&&field.value!==item.name){
      err.textContent=tr('文件夹名称不匹配。','Folder name does not match.');return;
    }
    const name=deleting?item.name:field.value;
    err.textContent='';
    submit.disabled=cancel.disabled=box.querySelector('.icon').disabled=true;
    field.readOnly=true;
    try{
      const result=await rpc(s,'file-change',{path,name,action,entry:item?.entryId,confirm:item?.name,recursive});
      if(result?.notEmpty){
        recursive=true;
        note.textContent=tr('此文件夹不为空。继续会永久删除其中所有文件和子目录。','This folder is not empty. Continuing will permanently delete all its contents.');
        label.firstChild.textContent=tr('输入文件夹名称确认删除','Type the folder name to confirm');
        field.placeholder=item.name;label.hidden=field.disabled=false;field.focus();
        submit.textContent=tr('删除全部内容','Delete all contents');return;
      }
      box.close();
      if(current===s&&s.folder===path&&!$('files').hidden){
        if(!deleting&&name.startsWith('.')){s.showHidden=true;$('dotfiles').classList.add('on')}
        listDir(path,!!active?.follow);
      }
      notify((deleting?tr('已删除 ','Deleted '):tr('已创建 ','Created '))+name);
    }catch(error){err.textContent=errorMessage(error)}
    finally{submit.disabled=cancel.disabled=box.querySelector('.icon').disabled=field.readOnly=false}
  };
  box.showModal();(deleting?cancel:field).focus();
}
$('newFile').onclick=()=>fileDialog('file');
$('newFolder').onclick=()=>fileDialog('folder');

// Saved connections and the start screen.
(()=>{
  const box=$('connections');
  let editing=null;
  function list(){return Object.values(servers)}
  function install(name,command){
    return servers[name]=newServer(name,command);
  }
  function draw(){
    $('hostCards').replaceChildren();$('hosts').replaceChildren();
    for(const s of list()){
      const card=el('button','hostCard');
      const field=tint(el('span','hostIcon'),s);field.append(icon('server'));
      const arrow=el('span','arrow');arrow.append(icon('arrow'));
      card.append(field,el('b','',s.name),el('span','sub',s.command),arrow);
      card.title=s.command;card.dataset.host=s.name;
      card.onclick=()=>showServer(s);$('hostCards').append(card);
      const b=el('button');b.dataset.host=s.name;
      b.append(el('i'),el('span','',s.name));
      b.onclick=()=>showServer(s);
      $('hosts').append(b);
    }
    if(!list().length)$('hostCards').append(el('p','emptyHost',tr('还没有保存的服务器。把平时登录用的 SSH 命令粘贴到上方即可。','Paste the SSH command you normally sign in with above to add your first server.')));
    $('both').hidden=list().length<2;
    const names=list().map(s=>s.name).join(tr(' 和 ',' and '));
    const label=list().length===2
      ?(names.length<=40?tr('同时连接 ','Connect to ')+names:tr('同时连接两台服务器','Connect to both servers'))
      :tr('连接全部 '+list().length+' 台服务器','Connect to all '+list().length+' servers');
    $('both').replaceChildren(label,icon('arrow'));
    for(const id of ['hostCards','hosts'])$(id).classList.toggle('many',list().length>2);
  }
  function edit(s=null){
    editing=s;$('alias').value=s?.name||'';$('alias').disabled=!!s;
    $('command').value=s?.command||'';$('profileError').textContent='';
    $('saveHost').textContent=s?tr('更新并连接','Update and connect'):tr('保存并连接','Save and connect');
    $('command').focus();
  }
  function profiles(){
    $('profiles').replaceChildren();
    for(const s of list()){
      const row=el('div','connectionRow');
      const choose=el('button','chooseProfile');
      choose.append(el('b','',s.name),el('small','',s.command));choose.title=s.command;
      choose.onclick=()=>{box.close();showServer(s)};
      row.append(choose);
      if(s.online||s.connecting||s.retry){
        row.append(el('small','positive',s.online?tr('已连接','Connected'):tr('连接中','Connecting')));
      }else{
        const change=textButton(tr('编辑','Edit'),()=>edit(s)),remove=textButton(tr('移除','Remove'),async()=>{
          if(!confirm(tr('从本机移除 ','Remove ')+s.name+tr(' 的连接记录？SSH 配置和远程会话会保留。',' from this computer? Your SSH config and remote sessions will be kept.')))return;
          try{
            await local('removeProfile',{cluster:s.name});delete servers[s.name];
            if(current===s)current=list()[0]||newServer('','');
            edit();draw();profiles();
            if(!$('shell').hidden)renderServer();
          }catch(e){$('profileError').textContent=errorMessage(e)}
        });
        change.disabled=remove.disabled=tabs.some(t=>t.server===s);
        if(change.disabled)change.title=remove.title=tr('请先关闭这台服务器的标签','Close the tabs for this server first');
        row.append(change,remove);
      }
      $('profiles').append(row);
    }
  }
  function manager(command=''){
    profiles();box.showModal();edit();$('command').value=command;
    if(command)$('alias').focus();
  }
  function infer(cmd){
    const parts=cmd.match(/"[^"]*"|'[^']*'|\S+/g)||[];
    if(/^ssh(?:\.exe)?$/i.test(parts[0]))parts.shift();
    while(parts.length){
      const x=parts.shift();
      if(x.startsWith('-')){if(x.length===2)parts.shift();continue}
      return x.split('@').pop().replace(/[^A-Za-z0-9_.-]/g,'_').slice(0,28);
    }
    return '';
  }
  async function save(command,name){
    const duplicate=list().find(s=>s.command===command&&s!==editing);
    if(duplicate){box.close();showServer(duplicate);return}
    if(!name){
      // Retyping a command with another user or port should not ask for a name.
      const base=infer(command);name=base;
      for(let n=2;base&&Object.hasOwn(servers,name);n++)name=base.slice(0,28-String(n).length-1)+'-'+n;
    }
    if(!editing&&Object.hasOwn(servers,name))throw Error(tr('名称已存在，请另填显示名称。','This name is taken. Use a different display name.'));
    await local('saveProfile',{cluster:name,command,replace:!!editing});
    const s=editing||install(name,command);
    s.command=command;box.close();draw();
    $('quickCommand').value='';showServer(s);
  }
  $('connectionForm').onsubmit=async e=>{
    e.preventDefault();$('saveHost').disabled=true;
    try{await save($('command').value.trim(),$('alias').value.trim())}
    catch(e){$('profileError').textContent=errorMessage(e)}
    finally{$('saveHost').disabled=false}
  };
  $('quickHost').onsubmit=async e=>{
    e.preventDefault();const cmd=$('quickCommand').value.trim();
    editing=null;
    try{await save(cmd,'')}catch(e){manager(cmd);$('profileError').textContent=errorMessage(e)}
  };
  $('resetHost').onclick=()=>edit();
  $('hostTools').onclick=$('manageHosts').onclick=()=>manager();
  $('hostClose').onclick=()=>box.close();
  $('both').onclick=()=>{
    const [first,...others]=list();if(!first)return;
    showServer(first);for(const s of others)connect(s);
  };
  async function load(){
    const saved=await local('profiles');
    for(const {Key,Value} of saved){
      const s=servers[Key]||install(Key,Value);
      if(!s.online&&!s.connecting)s.command=Value;
    }
    for(const s of list()){
      const used=s.online||s.connecting||s.retry||tabs.some(t=>t.server===s);
      if(!used&&!saved.some(v=>v.Key===s.name))delete servers[s.name];
    }
    if(!servers[current.name])current=list()[0]||newServer('','');
    draw();if(!$('shell').hidden)renderServer();
  }
  load().then(()=>{
    if(window.deskWindow?.open)AppWindow.adopt(window.deskWindow.open);
    if(!list().length)$('quickCommand').focus();
  }).catch(e=>notify(tr('连接列表读取失败。','Could not load connections. ')+errorMessage(e),7000));
  // Another window added, changed or removed a saved server.
  web.addEventListener('message',({data})=>{if(data.profilesChanged)load().catch(()=>{})});
  I18n.onChange(()=>{
    draw();
    // Tabs may still be open: behind the home screen, or because another window
    // switched the language. Build their views again.
    const shown=active,visible=!$('shell').hidden;
    if(visible)activate(null,current);
    for(const tab of tabs){tab.content=null;tab.tag=''}
    if(visible)activate(shown,current);
    $('toast').hidden=true;
  });
})();

const TmuxUI=(()=>{
  const box=$('tmuxTools'),storage='panedesk.stars.v1';
  let stars=new Set(),saving=false;
  function load(){try{stars=new Set(JSON.parse(localStorage.getItem(storage)||'[]'))}catch{}}
  load();window.addEventListener('storage',e=>{if(e.key===storage){load();drawList()}});
  const key=(s,n)=>s.name+'|'+n;
  function pinned(s,name){return stars.has(key(s,name))}
  function star(s,name,yes){
    if(yes)stars.add(key(s,name));else stars.delete(key(s,name));
    try{localStorage.setItem(storage,JSON.stringify([...stars]))}catch{}
    drawList();
  }
  const titles=()=>({'session-name':tr('重命名会话','Rename session'),'window-name':tr('重命名窗口','Rename window'),'end-session':tr('结束会话','End session'),'end-window':tr('结束窗口','End window'),'end-pane':tr('结束窗格','End pane'),horizontal:tr('左右分屏','Split left/right'),vertical:tr('上下分屏','Split top/bottom')});
  function open(p){
    const s=current;
    if(!s.online||!s.tmux)return;
    if(!p){createModal();return}
    if(!box.open)box.showModal();
    box.replaceChildren(dialogHead(box,tr('管理 tmux','Manage tmux')));
    const select=el('select');select.id='paneSelect';select.setAttribute('aria-label',tr('选择会话、窗口和窗格','Choose a session, window and pane'));
    for(const entry of s.panes){
      const opt=el('option','',entry.session+'  /  '+entry.window+'.'+entry.index+'  ·  '+(entry.windowName||program(entry))+'  ·  '+program(entry));
      opt.selected=entry===p;opt.pane=entry;select.append(opt);
    }
    select.onchange=()=>open(select.selectedOptions[0].pane);
    const ident=el('div','managePath',s.name+'  ·  '+short(p.path,s));
    box.append(select,ident);
    const group=s.panes.filter(x=>x.sid===p.sid),siblings=group.filter(x=>x.window===p.window);
    function section(title,choices){
      const row=el('div','ops');
      row.append(el('strong','',title));
      for(const k of choices){
        const btn=textButton(titles()[k],()=>ask(s,p,k),k.startsWith('end-')?'danger':'');
        btn.dataset.manage=k;
        if((k==='end-pane'&&siblings.length<2)||(k==='end-window'&&siblings.length===group.length)){
          btn.disabled=true;btn.title=tr('仅剩一个，请从上一级结束','Only one left. End the parent window or session instead.');
        }
        row.append(btn);
      }
      box.append(row);
    }
    const options=el('div','starTools');
    options.append(textButton(pinned(s,p.session)?tr('★ 取消收藏','★ Unpin'):tr('☆ 收藏会话','☆ Pin session'),()=>{star(s,p.session,!pinned(s,p.session));open(p)},'outline'),
      textButton(tr('打开窗格','Open pane'),()=>{box.close();openTab(s,p)},'outline'),
      textButton(tr('新开终端','New terminal'),()=>chooseProgram(s,p),'primary'));
    box.append(options);
    section(tr('会话','Session'),['session-name','end-session']);
    section(tr('窗口','Window'),['window-name','end-window']);
    section(tr('窗格','Pane'),['horizontal','vertical','end-pane']);
    box.append(el('p','note',tr('分屏和重命名会同步到远程 tmux。只想关闭本地视图时，请点标签上的 ×。','Splits and renames affect remote tmux. To close just the local tab, use ×.')));
  }
  function chooseProgram(s,p){
    box.replaceChildren(dialogHead(box,tr('新开终端','New terminal')),
      el('div','managePath',s.name+'  ·  '+p.session+'  ·  '+short(p.path,s)),
      el('p','note',tr('选择在此会话的新窗口中启动的程序。','Choose a program for a new window in this session.')));
    const row=el('div','programOptions');
    for(const item of $('launch').options){
      const b=textButton(item.textContent,()=>{
        box.close();
        if(s===current)newShell(p,item.value);
      },'outline');
      b.dataset.launch=item.value;
      b.prepend(icon(item.value==='bash'?'terminal':item.value));row.append(b);
    }
    box.append(row,textButton(tr('返回','Back'),()=>open(p)));
    row.firstChild.focus();
  }
  function ask(s,p,kind){
    const end=kind.startsWith('end-'),split=kind==='horizontal'||kind==='vertical';
    const target=p.session+(kind.includes('session')?'':'  /  '+p.window+(kind.includes('window')?'':'.'+p.index));
    const form=el('form'),field=el('input'),err=el('p','manageError');
    box.replaceChildren(dialogHead(box,titles()[kind]),form);
    form.append(el('div','managePath',s.name+'  ·  '+target));
    if(end){
      form.append(el('p','danger',tr('会停止目标内的程序，也可能影响共享窗口的其他连接。请输入会话名「','Programs in the target will stop. Other connections sharing the window may be affected. Type “')+p.session+tr('」确认。','” to confirm.')));
      field.placeholder=tr('完整会话名','Exact session name');
    }else if(split)form.append(el('p','note',tr('在当前目录新开终端，并改变远程窗口分屏布局。已有程序会继续运行。','Open a terminal here and split the remote window. Existing programs will keep running.')));
    else{
      field.value=kind==='session-name'?p.session:p.windowName||'';
      field.maxLength=60;field.placeholder=tr('新名称','New name');
    }
    if(!split){field.required=true;field.autocomplete='off';form.append(field)}
    const buttons=el('div','controls'),submit=el('button','primary'+(end?' critical':''),titles()[kind]);
    const back=textButton(tr('返回','Back'),()=>open(p),'outline');
    buttons.append(back,submit);form.append(err,buttons);
    if(!split){field.oninput=()=>{err.textContent=''};field.focus();field.select()}
    form.onsubmit=async e=>{
      e.preventDefault();
      if(saving)return;
      if(end&&field.value!==p.session){err.textContent=tr('会话名不匹配，未执行。','Session name does not match. Nothing was changed.');return}
      err.textContent='';saving=true;field.disabled=submit.disabled=back.disabled=box.querySelector('.icon').disabled=true;
      try{
        const value=await rpc(s,'manage',{...identity(p),sid:p.sid,session:p.session,action:kind,name:field.value,confirm:end?field.value:''});
        if(kind==='session-name'&&pinned(s,p.session)){star(s,p.session,false);star(s,field.value.trim(),true)}
        if(kind==='end-session')star(s,p.session,false);
        const panes=await rpc(s,'list');
        syncPanes(s,panes);box.close();
        if(split){
          const next=panes.find(x=>x.id===value&&x.sid===p.sid);
          if(next){openTab(s,next);return}
        }
        if(active?.missing&&active.server===s&&!active.draft&&!active.writing&&transfer?.tab!==active)closeTab(active);
        renderServer();notify(titles()[kind]+tr('已完成',' completed'));
      }catch(e){err.textContent=errorMessage(e)}
      finally{saving=false;field.disabled=submit.disabled=back.disabled=false;box.querySelector('.icon').disabled=false}
    };
  }
  box.oncancel=e=>{if(saving)e.preventDefault()};
  $('manageSessions').onclick=()=>open(active&&!active.missing?active.pane:current.panes[0]);
  return {pinned,open};
})();
