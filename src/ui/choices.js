'use strict';
function highlightRow(rows,index,attribute){
  for(const [i,row] of Array.from(rows.children).entries()){
    row.classList.toggle('selected',i===index);
    row.setAttribute(attribute,String(i===index));
  }
  const row=rows.children[index];
  if(!row)return;
  const top=row.offsetTop,bottom=top+row.offsetHeight;
  if(top<rows.scrollTop)rows.scrollTop=top;
  if(bottom>rows.scrollTop+rows.clientHeight)rows.scrollTop=bottom-rows.clientHeight;
  return row;
}

const effortNames={minimal:'最低',low:'低',medium:'中',high:'高',xhigh:'很高',max:'最高'};
function effortName(level){return tr(effortNames[level]||level,level)}
// The pixel window around the questions of an agent and around the handoff.
function promptBox(id,onclose){
  const box=el('section','choiceBox'),heading=el('div','choiceHeading'),words=el('div','choiceTitle');
  const art=el('span','mascot'),caption=el('small'),title=el('b'),close=action('x','',onclose);
  const tabs=el('div','choiceTabs scroll'),context=el('div','choiceContext scroll');
  const rows=el('div','agentOptions scroll'),extra=el('div','choiceExtra');
  const foot=el('div','choiceFooter'),help=el('div','choiceHelp');
  art.setAttribute('aria-hidden','true');
  words.append(caption,title);heading.append(art,words,close);foot.append(help);
  box.tabIndex=-1;title.id=id;box.setAttribute('aria-labelledby',id);
  box.append(heading,tabs,context,rows,extra,foot);
  return {box,art,caption,title,close,tabs,context,rows,extra,foot,help};
}

// All choices come from the current CLI. A highlight is local until the
// user commits it. Never send a numeric shortcut or guess a model name.
const AgentChoices=(()=>{
  const overlay=$('choiceOverlay'),panel=$('modelPanel'),trigger=$('modelButton');
  const {box,art,caption,title,close,tabs,context,rows,extra,foot,help}=promptBox('choiceTitle',()=>minimize());
  const cancel=textButton('',()=>handle('Escape'));
  const session=textButton('',()=>confirmChoice('s'),'outline');
  const submit=textButton('',()=>confirmChoice('Enter'),'primary');
  foot.append(el('span','spacer'),cancel,session,submit);
  let current=null;

  const plainAnswer=/^(?:yes|no)$/i;
  // A click during a running step waits for it instead of being lost.
  const live=()=>current&&(canWrite(current.tab)||current.busy&&current.tab===active);
  // Codex takes notes with any answer, Claude with a plain yes or no.
  function takesNote(view){
    const {keys,notes,rows}=view.menu;
    return !!(keys.notes||notes||keys.amend&&plainAnswer.test(rows[view.index]?.label||''));
  }
  function lock(){
    const t=active,enabled=canWrite(t);
    trigger.disabled=!enabled||!!t?.commandEdit||!!t?.openingModel||!!t?.menu&&!current;
    if(!current)return;
    const usable=current.tab===t&&t.server.online&&(enabled||t.writing);
    for(const b of foot.querySelectorAll('button'))b.disabled=!usable||t.writing&&!current.busy;
    for(const b of box.querySelectorAll('.agentOptions button,.choiceExtra button,.choiceTabs button,input'))b.disabled=!usable||b.dataset.off==='1';
    box.setAttribute('aria-busy',String(!!t?.writing));
  }
  function minimize(){
    if(!current||current.tab.writing)return;
    current.minimized=true;paint(current.tab);trigger.focus({preventScroll:true});
  }
  function highlight(){
    if(!current)return;
    highlightRow(rows,current.menu.rows[current.index]?.action?-1:current.index,current.menu.multi?'aria-current':'aria-pressed');
    const note=extra.querySelector('.choiceNote');
    if(note)note.hidden=!takesNote(current);
  }
  function optionRow(view,item,i){
    const {menu}=view;
    if(item.input){
      const row=el('div','agentOption choiceField'),field=el('input');
      field.type='text';field.maxLength=2000;field.spellcheck=false;field.value=item.typed;
      field.placeholder=menu.approval?tr('告诉 Agent 要改什么…','Tell the agent what to change…'):tr('输入其他回答…','Type another answer…');
      field.setAttribute('aria-label',field.placeholder);
      field.onfocus=()=>{view.index=i;highlight()};
      // Typing chooses the row too: focus alone is not reported in a background window.
      field.oninput=()=>{view.text=field.value;view.index=i;highlight()};
      row.onclick=()=>field.focus();
      row.append(el('span',menu.multi?'choiceCheck':'choiceRadio'),field);
      return row;
    }
    const row=textButton('',()=>choose(view,i),'agentOption'),text=el('span','choiceTextLine');
    if(item.action){row.hidden=true;return row}
    text.append(el('b','',item.label));
    if(menu.scale){
      const bar=el('i','choiceLevel');bar.style.setProperty('--level',(i+1)/menu.rows.length);
      row.append(bar);
      if(effortNames[item.label])text.append(el('small','',tr(effortNames[item.label],'')));
    }else row.append(el('span',menu.multi?'choiceCheck':'choiceRadio'));
    if(item.detail)text.append(el('small','',item.detail));
    row.append(text);row.title=item.label;
    return row;
  }
  function build(view){
    const {tab:t,menu}=view,model=menu.kind!=='question',many=menu.tabs?.length>1;
    box.setAttribute('role',model?'group':'dialog');
    box.classList.toggle('approval',menu.approval);
    art.hidden=model;art.dataset.pose=menu.approval?'trust':'setup';
    close.title=tr('稍后处理，保留远端选项','Minimize and leave the remote prompt open');
    title.textContent=menu.kind==='model'?tr('选择模型','Select model'):menu.kind==='effort'?tr('推理强度','Reasoning effort'):
      menu.approval?tr('需要你的授权','Your permission is needed'):menu.tabs||menu.progress?tr('想问你一个问题','A question for you'):tr('请选择','Choose an option');
    const subject=menu.kind==='effort'&&menu.context.match(/\bfor (\S.*)$/m)?.[1]||menu.tabs?.length===1&&menu.tabs[0].label||'';
    caption.textContent=program(t.pane)+(subject?' · '+subject:'');
    tabs.hidden=!many&&!(menu.progress?.of>1);
    if(many)tabs.replaceChildren(...menu.tabs.map((item,i)=>{
      const chip=textButton(/^submit$/i.test(item.label)?tr('提交','Submit'):item.label,()=>turn(view,i-menu.tabs.findIndex(v=>v.current)),'choiceChip');
      chip.classList.toggle('done',item.done);chip.setAttribute('aria-current',String(item.current));
      return chip;
    }));
    else if(menu.progress)tabs.replaceChildren(
      textButton(tr('‹ 上一题','‹ Previous'),()=>turn(view,-1),'choiceChip'),
      el('span','choiceCount',menu.progress.at+' / '+menu.progress.of),
      textButton(tr('下一题 ›','Next ›'),()=>turn(view,1),'choiceChip'));
    // The panel's own title already says what a model list is for.
    const own=/^(?:select|choose|switch|change|pick|your pick|advanced reasoning|effort)\b/i;
    const blocks=model?menu.blocks.map(b=>({...b,text:b.text.split('\n').filter(l=>!own.test(l.trim())&&!/--model\b/.test(l)).join('\n')})):menu.blocks;
    context.replaceChildren(...blocks.filter(b=>b.text.trim()).map(b=>el('div',b.code?'choiceCommand':'',b.text)));
    context.hidden=!context.childElementCount;
    rows.className='agentOptions scroll'+(menu.scale?' scale':menu.multi?' multiple':'');
    rows.setAttribute('role','group');
    rows.replaceChildren(...menu.rows.map((item,i)=>optionRow(view,item,i)));
    buildExtra(view);update(view);
    rows.scrollTop=context.scrollTop=0;
  }
  function buildExtra(view){
    const {menu}=view,parts=[];
    if(menu.more.up||menu.more.down){
      const line=el('div','choiceMore');
      const less=textButton(tr('↑ 前面的','↑ Earlier'),()=>page(view,-1),'choiceChip'),next=textButton(tr('↓ 更多','↓ More'),()=>page(view,1),'choiceChip');
      less.dataset.off=menu.more.up?'':'1';next.dataset.off=menu.more.down?'':'1';
      line.append(less,next);parts.push(line);
    }
    if(menu.adjust){
      const line=el('div','choiceEffort'),less=textButton('',()=>adjust(view,-1),'choiceChip choiceStep down'),next=textButton('',()=>adjust(view,1),'choiceChip choiceStep');
      less.title=tr('降低推理强度','Decrease reasoning effort');next.title=tr('提高推理强度','Increase reasoning effort');
      less.setAttribute('aria-label',less.title);next.setAttribute('aria-label',next.title);
      line.append(el('span','',tr('推理强度','Reasoning effort')),less,el('b'),next,el('small'));parts.push(line);
    }
    if(menu.toggle){
      const row=textButton('',()=>operate(view,async c=>{
        const on=c.menu.toggle.on;
        await c.press('Tab');await c.settle(n=>n.toggle&&n.toggle.on!==on);
      }),'agentOption choiceToggle');
      row.append(el('span','choiceCheck'),el('b','',menu.toggle.label),el('small'));parts.push(row);
    }
    if(menu.keys.notes||menu.notes||menu.keys.amend){
      const label=el('label','choiceNote'),field=el('input');
      field.type='text';field.maxLength=2000;field.spellcheck=false;
      field.value=view.note=menu.notes?.text||'';
      field.placeholder=menu.keys.amend?tr('补充一句给 Claude（可不填）','Add a note for Claude (optional)'):tr('补充说明（可不填）','Add a note (optional)');
      field.setAttribute('aria-label',field.placeholder);
      field.oninput=()=>view.note=field.value;
      label.append(field);parts.push(label);
    }
    extra.replaceChildren(...parts);extra.hidden=!parts.length;
  }
  // Follow the remote state without rebuilding rows, so a poll never takes
  // the focus or a half typed answer away.
  function update(view){
    const {menu}=view,act=menu.rows.find(r=>r.action);
    for(const [i,item] of menu.rows.entries()){
      const row=rows.children[i];
      if(menu.multi)row.classList.toggle('checked',!!item.checked);
      if(menu.multi&&!item.input&&!item.action)row.setAttribute('aria-pressed',String(!!item.checked));
      const field=row.querySelector('input');
      if(field&&view.text==null&&field!==document.activeElement)field.value=item.typed;
    }
    const effort=extra.querySelector('.choiceEffort b');
    if(effort){
      setText(effort,menu.effort.replace(/\s*effort\b:?\s*/i,' ').trim()||'—');
      setText(extra.querySelector('.choiceEffort small'),menu.note);
    }
    const toggle=extra.querySelector('.choiceToggle');
    if(toggle){
      toggle.classList.toggle('checked',menu.toggle.on);toggle.setAttribute('aria-pressed',String(menu.toggle.on));
      setText(toggle.lastChild,menu.toggle.note||tr('让 Claude 自动编排多个子任务','Let Claude coordinate several agents'));
    }
    for(const chip of tabs.querySelectorAll('button'))chip.dataset.off=menu.keys.pages?'':'1';
    if(menu.progress&&tabs.childElementCount===3){
      if(menu.progress.at<=1)tabs.firstChild.dataset.off='1';
      if(menu.progress.at>=menu.progress.of)tabs.lastChild.dataset.off='1';
    }
    const model=menu.kind!=='question',questions=menu.tabs?.length>1&&!menu.tabs.at(-1).current||menu.progress?.at<menu.progress?.of;
    setText(cancel,menu.keys.back?tr('返回','Back'):tr('取消','Cancel'));
    session.hidden=!menu.keys.session;
    setText(session,tr('仅本次会话','This session only'));
    session.title=tr('只改当前会话，以后新开的会话不受影响','Change this session only');
    setText(submit,menu.keys.session?tr('设为默认','Set as default'):model?tr('选择','Select'):
      menu.approval?tr('确认','Confirm'):questions?tr('下一题','Next'):act||menu.tabs||menu.progress||menu.multi?tr('提交','Submit'):tr('确认选择','Confirm choice'));
    submit.title=menu.keys.session?tr('当前会话和以后新开的会话都用它','Use it here and in new sessions'):'';
    setText(help,menu.multi?tr('点击勾选，可多选','Click to select one or more'):menu.scale?tr('← → 调整','← → Adjust'):tr('↑ ↓ 选择 · Enter 确认','↑ ↓ Navigate · Enter to confirm'));
    highlight();
  }
  function paint(t){
    const menu=!t.raw&&!t.commandEdit&&t.menu?.choice;
    const wasFocused=box.contains(document.activeElement);
    const changed=menu&&(t!==current?.tab||menu.key!==current?.menu.key);
    const follow=(changed||!panel.hidden||current?.reopen)&&!$('stage').hidden&&$('findBar').hidden&&pinned();
    if(!menu&&current){rows.replaceChildren();extra.replaceChildren();current=null}
    else if(changed){
      current={tab:t,menu,index:menu.index,minimized:false,queue:[],opened:performance.now()};
      build(current);
    }else if(menu&&menu!==current.menu){
      if(menu.index!==current.menu.index)current.index=menu.index;
      const old=current.menu;current.menu=menu;
      if(JSON.stringify(old)!==JSON.stringify(menu))update(current);
    }
    const show=current&&!current.minimized,model=menu&&menu.kind!=='question';
    overlay.hidden=!show||model;
    panel.hidden=!show||!model;
    trigger.hidden=!t.pane.agent||!!show&&!model;
    trigger.classList.toggle('waiting',!!current?.minimized);
    const label=current?.minimized?tr('查看选项','Show choices'):t.openingModel?tr('正在读取…','Loading…'):t.modelLabel||tr('模型','Model');
    setText(trigger.firstElementChild,label);
    trigger.title=current?.minimized?label:(t.modelLabel?t.modelLabel+' · ':'')+tr('选择远端模型 · /model','Choose a remote model · /model');
    trigger.setAttribute('aria-expanded',String(!!show));
    if(show){
      const dest=model?panel:overlay;
      if(box.parentNode!==dest)dest.append(box);
      if(changed||current.reopen){
        current.reopen=false;
        highlight();
        if(!modalOpen()&&$('findBar').hidden&&!$('stage').hidden)box.focus({preventScroll:true});
      }
    }else if(wasFocused&&!t.raw&&!modalOpen())$('draft').focus({preventScroll:true});
    if(follow){
      const transcript=$('transcript');
      transcript.scrollTop=transcript.scrollHeight;
      $('latest').hidden=true;
    }
    lock();
  }
  trigger.onclick=()=>{
    if(!canWrite(active))return;
    if(current){
      if(!current.minimized)return minimize();
      current.minimized=false;current.reopen=true;paint(active);
    }else dispatch(null,true,'/model');
  };
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const squash=s=>s.replace(/\s+/g,'');
  // A late response must not press Enter on another prompt, or after the
  // user switched tabs. Verify each navigation step against the live pane.
  async function operate(view,work){
    const {tab:t}=view;
    if(view!==current)return;
    if(t.writing){if(view.busy&&view.queue.length<12)view.queue.push(work);return}
    if(!canWrite(t))return;
    const rev=t.rev,epoch=t.server.epoch,pane=identity(t.pane);
    const valid=()=>current===view&&active===t&&!t.raw&&!t.missing&&t.rev===rev&&t.server.epoch===epoch&&t.server.online&&t.pane.cmd===pane.command;
    const stopped=Error('stopped');
    const changed=()=>Error(tr('远端选项已变化，未确认。请重新选择。','The remote options changed. Nothing confirmed. Please choose again.'));
    const c={menu:view.menu,left:false,
      async read(){
        const snap=await rpc(t.server,'snapshot',{...pane,lines:260});
        if(!valid())throw stopped;
        if(snap.mode||snap.command!==pane.command)throw changed();
        return Reader.interaction(snap.text,false,c.menu.kind!=='question',t.pane.agent,snap.cursor)?.choice;
      },
      async send(data){
        // The bridge refuses a key once the prompt on screen differs from the
        // one shown here. A redraw of the same prompt is worth another look.
        for(let attempt=0;attempt<3;attempt++){
          if(!valid())throw stopped;
          if(await rpc(t.server,'menu-key',{...pane,...data,tail:c.menu.tail}))return;
          const next=await c.read();
          if(next?.key!==c.menu.key||next.index!==c.menu.index)throw changed();
          c.menu=next;
        }
        throw changed();
      },
      press:(key,count=1)=>c.send({key,count}),
      async settle(done,same=next=>next.key===c.menu.key,quiet=false){
        for(const wait of [45,70,110,180,280,400]){
          await sleep(wait);
          if(!valid())throw stopped;
          const next=await c.read();
          if(next&&same(next)&&done(next)){c.menu=next;return true}
        }
        if(!quiet)throw changed();
        return false;
      },
      async move(index){
        const delta=index-c.menu.index,keys=c.menu.scale?['Left','Right']:['Up','Down'];
        if(!delta||index<0)return;
        await c.press(keys[Number(delta>0)],Math.abs(delta));
        await c.settle(next=>next.index===index);
      },
      async type(text,erase,shown,same){
        await c.send({text,erase});
        await c.settle(next=>squash(shown(next)).includes(squash(text)),same);
      },
      async write(index,text){
        await c.move(index);
        const old=c.menu.rows[index].typed;
        if(old!==text)await c.type(text,!!old,next=>next.rows[index].typed);
      },
      async note(text){
        const {index}=c.menu,here=next=>next.context===c.menu.context&&next.rows.length===c.menu.rows.length&&next.index===index;
        if(c.menu.notes||c.menu.keys.notes){
          if(!text&&!c.menu.notes?.text)return;
          if(!c.menu.notes){await c.press('Tab');await c.settle(next=>next.notes)}
          if(text!==c.menu.notes.text)await c.type(text,!!c.menu.notes.text,next=>next.notes?.text||'');
        }else if(text){
          if(!c.menu.keys.amend)throw Error(tr('这个选项不能附带说明。','This option takes no note.'));
          await c.press('Tab');await c.settle(next=>!next.keys.amend,here);
          await c.type(text,false,next=>next.rows[index].label,here);
        }
      },
      async leave(key){
        // Whatever still waits was meant for the prompt just answered.
        view.queue.length=0;
        await c.press(key);c.left=true;
        t.expectModel=c.menu.kind!=='question'&&key!=='Escape'?Date.now()+5000:0;
        const level=c.menu.kind==='model'&&c.menu.effort.match(/^(.+?)\s+effort\b/i);
        if(key==='Escape')t.picked=null;
        else if(level)t.picked={before:t.known?.name,effort:level[1].toLowerCase()};
      }
    };
    view.busy=true;
    beginWrite(t);
    try{
      await work(c);
      if(!valid())return;
      Recent.touch(t.server,t.pane);
      if(!c.left&&t.menu){t.menu.choice=c.menu;paint(t)}
    }catch(error){
      if(error!==stopped&&valid())notify(errorMessage(error),4200);
      view.queue.length=0;
    }finally{
      t.writing=view.busy=false;t.tag='';
      if(t===active&&!t.raw){
        inputState();
        if(c.left)view.queue.length=0;
        const next=view.queue.shift();
        if(next&&current===view)operate(view,next);
        else followUp(t);
      }
    }
  }
  // The next prompt or the answer usually shows within a second.
  function followUp(t){
    for(const ms of [40,180,420,800])setTimeout(()=>{if(t===active&&!t.raw)poll(t)},ms);
  }
  function choose(view,i){
    if(view!==current||!live())return;
    const {menu}=view;
    view.index=i;highlight();
    if(menu.multi)return toggle(view,i);
    if(menu.kind==='question'||menu.scale)return;
    // The effort line belongs to the model under the remote cursor.
    if(menu.adjust)return operate(view,c=>c.move(i));
    if(!menu.keys.session||/(?:…|\.{3})$/.test(menu.rows[i].label))confirmChoice('Enter');
  }
  function toggle(view,i){
    const item=view.menu.rows[i];
    if(!item||item.input||item.action)return;
    operate(view,async c=>{
      await c.move(i);
      const before=c.menu.rows[i].checked;
      await c.press('Space');
      if(before!=null)await c.settle(next=>next.rows[i].checked!==before);
    });
  }
  function adjust(view,step){
    operate(view,async c=>{
      if(!c.menu.rows[view.index]?.action)await c.move(view.index);
      const before=c.menu.effort;
      await c.press(step<0?'Left':'Right');
      // Nothing changes at the lowest and highest level.
      await c.settle(next=>next.effort!==before,undefined,true);
    });
  }
  function turn(view,step){
    if(!step||!view.menu.keys.pages)return;
    operate(view,async c=>{
      const before=c.menu.key;
      await c.press(step<0?'Left':'Right',Math.abs(step));
      await c.settle(next=>next.key!==before,()=>true,true);
    });
  }
  // Only a part of a long list is on screen. Older releases have no page keys.
  function page(view,step){
    operate(view,async c=>{
      const {key,index,rows}=c.menu,moved=next=>next.key!==key||next.index!==index;
      await c.press(step<0?'PageUp':'PageDown');
      if(await c.settle(moved,()=>true,true))return;
      await c.press(step<0?'Up':'Down',step<0?index+1:rows.length-index);
      await c.settle(moved,()=>true);
    });
  }
  function confirmChoice(key){
    const view=current;
    if(!live()||view.minimized)return;
    const {menu,index}=view,item=menu.rows[index],field=menu.rows.findIndex(r=>r.input);
    const text=(view.text??menu.rows[field]?.typed??'').trim(),note=(view.note||'').trim();
    if(menu.multi){
      const send=menu.rows.findIndex(r=>r.action);
      return operate(view,async c=>{
        if(field>=0&&text!==c.menu.rows[field].typed)await c.write(field,text);
        if(send>=0)await c.move(send);
        await c.leave('Enter');
      });
    }
    if(item?.input){
      if(!text){
        notify(tr('请先输入你的回答。','Type your answer first.'));
        rows.querySelector('input')?.focus();return;
      }
      return operate(view,async c=>{await c.write(index,text);await c.leave('Enter')});
    }
    operate(view,async c=>{
      await c.move(index);
      if(takesNote(view))await c.note(note);
      await c.leave(key);
    });
  }
  function step(view,by){
    const {menu}=view;
    let next=view.index+by;
    while(menu.rows[next]?.action)next+=by;
    if(menu.rows[next]){
      view.index=next;highlight();
      const field=rows.children[next].querySelector('input');
      if(field)field.focus();else box.focus({preventScroll:true});
    }else if(by>0?menu.more.down:menu.more.up)page(view,by);
  }
  function handle(key){
    const view=current;
    if(!live())return;
    if(view.minimized){
      view.minimized=false;view.reopen=true;paint(view.tab);return;
    }
    const {menu}=view,sign=key==='Up'||key==='Left'?-1:1;
    if(key==='Up'||key==='Down')return step(view,sign);
    if(key==='Left'||key==='Right'){
      if(menu.scale)step(view,sign);
      else if(menu.adjust)adjust(view,sign);
      else if(menu.keys.pages)turn(view,sign);
      return;
    }
    if(key==='Space')return menu.multi?toggle(view,view.index):undefined;
    if(key==='Enter')return confirmChoice('Enter');
    if(key==='Tab'){
      const field=extra.querySelector('.choiceNote:not([hidden]) input'),option=extra.querySelector('.choiceToggle');
      if(field)field.focus();
      else if(option)option.click();
      return;
    }
    if(key==='Escape')operate(view,async c=>{
      // The first Escape only closes the notes field of Codex.
      if(c.menu.notes){await c.press('Escape');await c.settle(next=>!next.notes)}
      await c.leave('Escape');
    });
  }
  box.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||e.ctrlKey||e.altKey||e.metaKey)return;
    const typing=e.target.tagName==='INPUT';
    const early=current?.menu.kind==='question'&&performance.now()-current.opened<600;
    // Someone is still typing a message that this prompt interrupted.
    if(!typing&&current&&e.key.length===1&&(early||e.key!==' '))current.opened=performance.now();
    if(e.target.tagName==='BUTTON'&&(e.key==='Enter'||e.key===' '))return;
    if(e.key==='Tab'&&!(extra.querySelector('.choiceNote:not([hidden])')&&!typing&&!e.shiftKey))return;
    const key={Escape:'Escape',ArrowUp:'Up',ArrowDown:'Down',Enter:'Enter',Tab:'Tab',...(typing?{}:{ArrowLeft:'Left',ArrowRight:'Right',' ':'Space'})}[e.key];
    if(!key)return;
    e.preventDefault();e.stopPropagation();
    // Keys meant for the composer must not answer a prompt that just popped up.
    if((key==='Enter'||key==='Space')&&(e.repeat||early))return;
    if(!e.repeat||key==='Up'||key==='Down')handle(key);
  };
  return {paint,handle,lock};
})();
// Slash completion and plain CLI menus share the list above the composer.
const CommandMenu=(()=>{
  function commandPrefix(text){return text.match(/^\/[\w.:-]{0,100}(?=\s|$)/)?.[0]||''}
  function pickerOpen(t){
    return !!t.commandEdit&&!t.commandEdit.filled&&!!t.draft&&commandPrefix(t.draft)===t.draft;
  }
  function chooseCommand(t,name){
    if(!name||t!==active||t.writing||!pickerOpen(t))return false;
    const edit=t.commandEdit;
    edit.filled=true;
    $('draft').value=t.draft=name;
    grow();$('draft').focus({preventScroll:true});
    paintMenu(t);updateTitle();mirrorCommand(t,name);
    return true;
  }
  function highlightCommand(edit,index){
    const rows=$('menuRows'),count=edit.items.length;
    if(!count){$('draft').removeAttribute('aria-activedescendant');return}
    edit.index=(index+count)%count;
    const row=highlightRow(rows,edit.index,'aria-selected');
    $('draft').setAttribute('aria-activedescendant',row.id);
  }
  function paintCommands(t,rows){
    const edit=t.commandEdit;
    const items=Reader.commands(t.pane.agent,t.draft,edit.remote);
    const signature=JSON.stringify([t.draft,items]);
    if(rows.signature===signature&&rows.edit===edit)return;
    const old=edit.items?.[edit.index]?.name;
    rows.signature=signature;rows.edit=edit;edit.items=items;
    $('menuLabel').textContent=program(t.pane)+tr(' · 命令',' · Commands');
    $('menuConfirm').textContent=tr('补全 ⇥','Complete ⇥');
    $('menuConfirm').hidden=!items.length;
    rows.replaceChildren(...items.map(({name,description,menu},i)=>{
      const row=el('button','suggestion');
      row.id='suggestion-'+i;row.tabIndex=-1;row.setAttribute('role','option');
      row.title=name+'  '+description;
      row.append(el('b','',name),el('span','',description));
      row.onmousedown=e=>e.preventDefault();
      row.onclick=()=>{
        if(chooseCommand(t,name)&&menu)dispatch(null,true);
      };
      return row;
    }));
    if(!items.length)rows.append(el('div','noCommand',tr('可以直接输入完整命令，按 Enter 发送。','Type the full command and press Enter to send.')));
    highlightCommand(edit,edit.moved?Math.max(0,items.findIndex(i=>i.name===old)):0);
  }
  function paint(t){
    const menu=t.menu?.choice?null:t.menu;
    const picker=pickerOpen(t),rows=$('menuRows');
    $('agentMenu').hidden=!picker&&(!menu||!!t.commandEdit);
    $('agentMenu').classList.toggle('picker',picker);
    if(picker){
      rows.setAttribute('role','listbox');
      $('draft').setAttribute('aria-controls','menuRows');
      $('menuTerminal').hidden=true;
      return paintCommands(t,rows);
    }
    const wasPicker=!!rows.edit;
    rows.edit=null;rows.removeAttribute('role');
    $('draft').removeAttribute('aria-controls');$('draft').removeAttribute('aria-activedescendant');
    $('menuTerminal').hidden=!!t.commandEdit||!menu;
    if(t.commandEdit||!menu){rows.menuSignature='';return}
    const menuSignature=JSON.stringify([program(t.pane),menu.selected,menu.rows]);
    if(!wasPicker&&rows.menuSignature===menuSignature)return;
    rows.menuSignature=menuSignature;
    $('menuLabel').textContent=program(t.pane)+tr(' · 远端菜单',' · Remote menu');
    $('menuConfirm').hidden=false;
    $('menuConfirm').textContent=tr('确认 ↵','Confirm ↵');
    rows.replaceChildren(...menu.rows.map((line,i)=>el('div',i===menu.selected?'selected':'',line)));
    const selected=rows.children[menu.selected];
    rows.scrollTop=selected?selected.offsetTop-(rows.clientHeight-selected.offsetHeight)/2:0;
  }
  // Coalesce typing. Selection is local and never sends navigation keys to tmux.
  function mirrorCommand(t,prefix){
    const edit=t.commandEdit;
    clearTimeout(edit.timer);
    if(prefix&&edit.next===prefix)return edit.pending;
    edit.next=prefix;
    edit.pending=edit.pending.then(async()=>{
      if(edit!==t.commandEdit||edit.epoch!==t.server.epoch||edit.cmd!==t.pane.cmd)return;
      if(edit.sent!==edit.next){
        const after=edit.next;
        await rpc(t.server,'command',{...identity(t.pane),before:edit.sent,after});
        edit.sent=after;
      }
      if(!edit.next&&!edit.sent&&edit===t.commandEdit){t.commandEdit=t.menu=null;t.tag=''}
      if(t===active&&!t.raw&&!t.writing&&(!edit.next||edit===t.commandEdit)){paintMenu(t);updateTitle();requestMenu(t)}
    }).catch(error=>{
      edit.failed=true;
      if(t.commandEdit!==edit)return;
      t.commandEdit=t.menu=null;t.tag='';t.verified='';
      if(t===active){paintMenu(t);inputState()}
      notify(errorMessage(error),5000);
    });
    return edit.pending;
  }
  function track(){
    grow();
    const t=active;if(!t)return;
    // An input method holds its text until the word is finished.
    if(composing){t.draft=$('draft').value;return}
    // Chinese punctuation turns the slash key into one of these.
    if(/^[、／]$/.test($('draft').value)&&t.pane.agent&&!t.commandEdit)$('draft').value='/';
    const value=t.draft=$('draft').value;
    if(!canWrite(t))return;
    if(!t.commandEdit&&!t.menu&&!t.openingModel&&!t.remoteDraft&&value&&commandPrefix(value)===value){
      t.commandEdit={next:'',sent:'',cmd:t.pane.cmd,epoch:t.server.epoch,pending:Promise.resolve(),remote:new Set()};
    }
    const edit=t.commandEdit;
    if(!edit)return;
    edit.filled=edit.moved=false;
    const prefix=commandPrefix(value);
    clearTimeout(edit.timer);
    if(!prefix)mirrorCommand(t,'');
    else edit.timer=setTimeout(()=>{if(edit===t.commandEdit&&t===active&&!t.raw)mirrorCommand(t,prefix)},140);
    paintMenu(t);updateTitle();
  }
  $('draft').oninput=track;
  $('draft').addEventListener('compositionend',()=>{composing=false;track()});
  // Navigation is local. Only the selected command prefix is mirrored remotely.
  function navigate(t,key,submit){
    if(pickerOpen(t)){
      const edit=t.commandEdit;
      if(key==='Up'||key==='Down'){
        edit.moved=true;
        highlightCommand(edit,edit.index+(key==='Up'?-1:1));
        return true;
      }
      const choice=edit.items[edit.index];
      if(key==='Tab'||!key&&submit&&choice&&(edit.moved||t.draft!==choice.name)){
        chooseCommand(t,choice?.name);
      }
    }
    return ['Up','Down','Left','Right','Tab'].includes(key);
  }
  return {paint,navigate,isOpen:pickerOpen,prefix:commandPrefix,sync:(t,text)=>mirrorCommand(t,commandPrefix(text))};
})();

function paintMenu(t){
  AgentChoices.paint(t);
  CommandMenu.paint(t);
  Handoff.paint(t);
}
$('menuTerminal').onclick=()=>setMode(true,true);
$('menuCancel').onclick=()=>dispatch('Escape');
$('menuConfirm').onclick=()=>dispatch(active?.commandEdit?'Tab':'Enter');
function requestMenu(t){
  clearTimeout(t.menuTimer);
  const until=t.openingModel,command=t.command;
  t.menuTimer=setTimeout(function look(){
    poll(t);
    if(until&&t.openingModel===until)t.menuTimer=setTimeout(look,160);
    else if(command&&t.command===command&&Date.now()<command.until)t.menuTimer=setTimeout(look,Date.now()<command.until-2500?160:400);
  },85);
  if(until)setTimeout(()=>{
    if(t.openingModel!==until)return;
    t.openingModel=0;
    if(t===active&&!t.raw){
      paintMenu(t);inputState();
      notify(tr('没有等到选项列表，请看一下对话里的提示，或切换到「终端」。','No list appeared. Check the conversation or switch to Terminal.'),5000);
    }
  },Math.max(0,until-Date.now()));
}
