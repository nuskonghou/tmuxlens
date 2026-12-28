'use strict';
// One conversation per tab. The file is append-only, the terminal is a
// replaceable screen. Never use a screen match to slice saved records.
const Conversation=(()=>{
  const windowTurns=10;
  const state=t=>t.chat??={items:[],pending:[],turns:windowTurns,skipped:0,serial:0};
  const visible=(t,a)=>t===active&&t.chat===a&&!t.raw&&t.server.online&&!t.missing;
  const user=row=>row.type==='user';
  const reply=row=>row.type==='reply';
  const compact=text=>text.replace(/[\s*_~\x60]/gu,'');
  const same=(a,b)=>a===b||compact(a)===compact(b);
  // An agent may wrap a long message in marks of its own before it logs it.
  const logged=(text,sent)=>same(text,sent)||sent.length>120&&compact(text).includes(compact(sent).slice(0,80));
  // The outcome of a slash command sits between turns without being part of one.
  const spoken=items=>items.findLast(row=>row.type!=='result')||items.at(-1);
  const transient=(row,id)=>({...row,id:'live/'+id,provisional:true});
  function windowStart(rows,count){
    let start=0;
    for(let i=rows.length-1;i>=0;i--)if(user(rows[i])){
      if(!count--)return start;
      start=i;
    }
    return 0;
  }
  function merge(first,second){
    if(!first.length)return second;
    if(!second.length)return first;
    // Offsets increase within each file. Only overlapping pages need a set.
    if(Number(first.at(-1).id)<Number(second[0].id))return first.concat(second);
    const ids=new Set(first.map(row=>row.id));
    return first.concat(second.filter(row=>!ids.has(row.id)));
  }
  // Only the open turn can have unfinished text. Look at its latest
  // confirmed boundary, never search for the last "continue" in a log.
  function liveTail(a){
    const {items,frame,pending}=a;
    if(!frame||!items.length)return [];
    const {context}=frame;
    const rows=frame.rows,at=rows.findLastIndex(user);
    const prompt=items.findLast(user),last=spoken(items);
    const rest=rows.slice(at+1);
    const aligned=at>=0&&prompt&&same(rows[at].text,prompt.text);
    let begin=-1;
    const edge=pending.at(-1)||last;
    if(user(edge)){
      const echo=at>=0&&same(rows[at].text,edge.text);
      // A new question may reach the log before the old frame disappears.
      // This boundary applies to previews only, never to saved replies.
      const previous=pending.length&&reply(last)?last.text:a.before;
      if((echo||at<0&&frame.activity)&&!(previous&&rest.some(r=>reply(r)&&same(r.text,previous))))begin=0;
    }else if(reply(last)&&(at<0||aligned)){
      // Render only what follows the latest saved answer. Terminal wrapping,
      // styled tables and truncated screens are never replacements for it.
      const end=rest.findLastIndex(r=>reply(r)&&same(r.text,last.text));
      if(end>=0)begin=end+1;
    }
    // In a full-screen pane the saved answer scrolls away while the next one is being
    // written. Go on from what is shown until the log has it.
    const held=a.shown?.edge===edge.id?a.shown.tail:[],head=held.findLast(reply);
    if(begin<0&&head)begin=rest.findLastIndex(r=>reply(r)&&compact(r.text).startsWith(compact(head.text).slice(0,24)));
    const tail=[];
    for(const [i,row] of rest.entries()){
      const preview=begin>=0&&i>=begin;
      // The rest of a long prompt whose first line is out of view.
      if(row.type==='fragment'&&prompt&&compact(prompt.text).includes(compact(row.text)))continue;
      if(reply(row)){
        if(!preview)continue;
      }else if(row.type==='tool'){
        if(!preview&&!context&&!aligned&&!frame.activity)continue;
      }else if(['fragment','grid'].includes(row.type)){
        if(!context&&!preview)continue;
      }else if(!['choices','agent','draft'].includes(row.type))continue;
      tail.push(transient(row,edge.id+'/'+tail.length));
    }
    a.shown={edge:edge.id,tail:head&&!context&&!tail.some(reply)?held:tail};
    return a.shown.tail;
  }
  function compose(a){
    const rows=a.frame?.rows||[];
    if(!a.items.length)return rows.slice(windowStart(rows,a.turns));
    const tail=liveTail(a);
    return tail.length||a.pending.length?a.items.concat(a.pending,tail):a.items;
  }
  function canExtend(t,a){
    if(a.source&&(a.items.length||a.cursor))return a.cursor>0;
    return windowStart(a.frame?.rows||[],a.turns)>0||
      !t.clipped&&t.lines<16000&&t.available>t.lines;
  }
  function controls(t){
    const a=state(t);
    if(!visible(t,a))return;
    const earlier=$('earlier'),match=$('matchChat'),panel=$('pastThreads');
    const loading=a.busy==='older'||t.wantHistory||t.fetchingHistory;
    earlier.hidden=!!a.options||!canExtend(t,a)&&!loading;
    earlier.disabled=!!loading||!!a.queued;
    setText(earlier,loading||a.queued?tr('加载中…','Loading…'):tr('加载更早的对话','Load earlier turns'));
    match.hidden=!t.pane.agent||!(a.canPick||a.options||a.chosen);
    match.disabled=!!a.busy;
    setText(match,a.options?tr('取消','Cancel'):a.chosen?tr('重新匹配','Match again'):tr('匹配当前对话','Match current chat'));
    setText($('pageInfo'),a.error||(a.skipped?tr('已跳过 '+a.skipped+' 条过大或无效的记录',a.skipped+' invalid or oversized records skipped'):
      a.chosen?tr('手动匹配 · 输入发往当前终端','Matched manually · Input goes to the active terminal'):''));
    panel.hidden=!a.options;
    if(panel.optionsFor===a.options)return;
    panel.optionsFor=a.options;panel.replaceChildren();
    if(a.options){
      panel.append(el('b','',tr('请选择当前终端对应的对话。仅补充记录，输入仍会发往当前终端。','Match the chat running in this terminal. Your input still goes to this terminal.')));
      for(const item of a.options){
        const row=el('button'),name=item.title||item.id.slice(0,8);
        row.title=name;row.append(el('span','',name),el('small','',new Date(item.time*1000).toLocaleString()));
        row.onclick=()=>{if(visible(t,a)&&!a.busy)load(t,'match',item.id)};
        panel.append(row);
      }
      panel.scrollTop=0;
    }
  }
  function display(t,prepend=false,initial=false){
    const a=state(t);
    if(!visible(t,a))return;
    const area=$('transcript'),follow=pinned()&&$('findBar').hidden;
    if(!initial&&!prepend&&(selectedOutput()||!follow&&!a.items.length)){
      t.paused=true;return;
    }
    const point=!initial&&(prepend||!follow)?Reader.anchor():null;
    controls(t);
    if(Reader.paint(compose(a),t.pane,a.source||''))ChatFind.refresh();
    if(point)Reader.restore(point,prepend);
    else if(!initial&&follow)area.scrollTop=area.scrollHeight;
    a.top=area.scrollTop;t.paused=false;
    $('latest').hidden=pinned();
  }
  function sent(t,text){
    const a=t.chat;
    if(!a?.source||!a.items.length)return;
    // Echo only a successful submission, never pasted drafts or slash menus.
    a.pending.push(transient({type:'user',text:text.trim()},'send/'+(++a.serial)));
    a.due=0;
    if(visible(t,a))display(t);
  }
  function receive(t,{rows,activity,menu},older){
    const a=state(t);
    // Menu content and spinner text have their own UI. Neither should
    // walk the saved conversation or disturb the scroll anchor on each tick.
    const context=!!menu&&!t.commandEdit,prev=a.frame;
    if(!older&&!t.paused&&prev?.context===context&&prev.activity===!!activity&&
      prev.rows.length===rows.length&&rows.every((r,i)=>r.type===prev.rows[i].type&&r.text===prev.rows[i].text))return;
    const body=rows.some(r=>!['draft','splash','status','choices','recap'].includes(r.type));
    if(!body&&a.body&&t.pane.agent&&!older)return;
    a.body=body;a.frame={rows,context,activity:!!activity};
    if(!a.initializing)display(t,older);
  }
  function append(a,rows){
    if(!rows.length)return;
    // Only new log records can acknowledge submissions. Identical messages
    // at different byte offsets are distinct, even within the same second.
    const last=spoken(a.items);
    for(const row of rows){
      if(user(row)){
        const at=a.pending.findIndex(p=>logged(row.text,p.text));
        a.other=at<0&&a.pending.length>0;a.pending.splice(0,at+1);
      }else if(a.other&&reply(row)){
        // The log can word a message in its own way. Its answer settles it too.
        a.other=false;a.pending.shift();
      }
    }
    a.items=merge(a.items,rows);
    a.before=user(spoken(a.items))&&last?.type==='reply'?last.text:null;
  }
  // Claude shows its model only now and then. The saved replies name the model
  // and effort they used, and every change is logged in between.
  function logModel(t,{model,items}){
    const old=t.known;
    if(model){
      const name=Reader.modelName(model.name);
      t.known={name,effort:model.effort||(name===old?.name?old.effort:'')};
    }
    for(const row of items)if(row.type==='result'&&(!model||Number(row.id)>model.at))t.known=Reader.applyModel(t.known,row.text);
    pickedEffort(t);
    if(t.known===old||t.menu||t.commandEdit)return;
    t.modelLabel=Reader.modelLabel(t.known);AgentChoices.paint(t);
  }
  function screenModel(t,{rows,effort}){
    if(t.pane.agent!=='Claude')return;
    // Without a saved chat, the start banner and the lines below it have to do.
    // A new chat has only the banner until its first reply.
    const saved=!!t.chat?.source;
    for(const row of rows)if(!saved||row.type==='splash'&&!t.known?.name)t.known=Reader.applyModel(t.known,row.text,row.type);
    if(effort)t.known={name:'',...t.known,effort};
    pickedEffort(t);
  }
  // Claude names the effort only if it changed too. The model list showed it.
  function pickedEffort(t){
    const {picked,known}=t;
    if(!picked?.effort||!known?.name||known.effort)return;
    if(!picked.name&&known.name!==picked.before)picked.name=known.name;
    if(picked.name===known.name)t.known={...known,effort:picked.effort};
  }
  function problem(data){
    return data.reason==='access'?tr('无法读取远端对话','Cannot read the remote chat'):
      tr('未找到可读的对话记录','No saved conversation found');
  }
  async function load(t,mode,choice){
    const a=state(t);
    if(!visible(t,a)||a.busy)return;
    const rev=t.rev,request={};
    const valid=()=>visible(t,a)&&t.rev===rev&&a.request===request;
    const adding=mode==='sync',older=mode==='older',fresh=!adding&&!older;
    const since=adding?a.fileEnd:0;
    let part=adding&&a.more||{items:[],skipped:0};
    let cursor=adding?part.cursor:older?a.cursor:undefined;
    let source=fresh?undefined:a.source;
    if(!fresh)choice=a.chosen;
    a.request=request;a.busy=mode;a.error='';a.options=null;
    if(!adding||a.chosen||a.canPick)controls(t);
    let redraw=fresh,changed=false;
    try{
      for(let step=0;step<4;step++){
        const data=await rpc(t.server,'transcript',{...identity(t.pane),source,cursor,choice,since,auto:mode!=='match'&&!choice});
        if(!valid())return;
        if(data.options){a.options=data.options;return}
        if(data.changed||source&&data.source&&source!==data.source){
          changed=true;return;
        }
        if(data.unavailable){
          a.canPick=data.reason==='session'||!!a.chosen;
          if(older||mode==='match')a.error=problem(data);
          a.retry=Date.now()+5000;return;
        }
        if(!data.source||!Number.isSafeInteger(data.cursor)||data.cursor<since||
           !Number.isSafeInteger(data.fileEnd)||data.fileEnd<since||
           (cursor!=null&&cursor>since&&data.cursor>=cursor))throw Error(tr('无效的对话位置','Invalid conversation cursor'));
        source=data.source;cursor=data.cursor;
        part={cursor,model:part.model||data.model,fileEnd:part.fileEnd??data.fileEnd,skipped:part.skipped+(data.skipped||0),
          items:merge(data.items,part.items),confirmed:data.confirmed,pending:data.pending};
        if(cursor===since||!adding&&part.items.length&&!data.partial)break;
      }
      if(adding&&cursor>since){a.more=part;return}
      a.retry=0;a.canPick=false;
      if(fresh){
        a.source=source;a.items=part.items;a.pending=[];a.other=false;a.skipped=0;
        a.chosen=part.confirmed?undefined:choice;a.before=null;
      }else if(adding)append(a,part.items);
      else a.items=merge(part.items,a.items);
      if(!adding)a.cursor=cursor;
      if(!older){
        a.fileEnd=part.fileEnd;a.more=null;
        if(t.pane.agent==='Claude')logModel(t,part);
        if(part.pending)a.due=0;
      }
      a.skipped+=part.skipped;
      redraw=redraw||!!part.items.length||!!part.skipped;
      if(!adding&&!part.items.length&&cursor>since)a.error=tr('这段没有问答，可继续向前加载。','No messages here. You can load earlier turns.');
    }catch(e){
      if(valid()){
        a.retry=Date.now()+5000;
        if(older||mode==='match')a.error=errorMessage(e);
      }
    }finally{
      if(valid()){
        clearTimeout(a.timer);a.initializing=false;a.busy=null;
        if(changed){
          // A new file in the same pane is a different conversation. Discard
          // stale callbacks and refresh both sources, never splice across it.
          t.chat=null;t.tag='';t.scroll=null;
          $('output').replaceChildren();enter(t);poll(t);
        }else{
          if(redraw&&!a.options)display(t,older&&!!part.items.length);
          controls(t);
          if(a.queued){a.queued=false;queueMicrotask(()=>{if(valid())olderPage(t)})}
        }
      }
    }
  }
  function olderPage(t){
    if(!t||t.raw||t.wantHistory||t.fetchingHistory)return;
    const a=state(t);
    if(!visible(t,a)||a.options||!canExtend(t,a))return;
    if(a.busy){if(a.busy!=='older'){a.queued=true;controls(t)}return}
    if(a.source&&a.cursor)return load(t,'older');
    // A terminal-only agent can still expose several complete turns within
    // the current screen. Expand by prompt first, then request more lines.
    const start=windowStart(a.frame?.rows||[],a.turns);
    a.turns+=windowTurns;
    if(start){display(t,true);return}
    t.wantHistory=true;controls(t);poll(t);
  }
  function match(t){
    if(!t||t.raw||t.chat?.busy)return;
    if(t.chat?.options){t.chat.options=null;controls(t);return}
    return load(t,'match');
  }
  function sync(t,changed=false){
    const a=state(t),now=Date.now();
    if(!t.pane.agent||!visible(t,a)||a.busy||a.options||a.retry>now)return;
    if(changed)a.recent=now+4500;
    if(!a.more&&!changed&&a.due>now)return;
    a.due=now+(a.pending.length||a.recent>now||t.activity?900:8000);
    return load(t,a.source?'sync':'open');
  }
  function enter(t){
    const a=state(t);
    a.due=a.retry=0;a.top=t.scroll??0;
    if(a.frame||a.items.length)display(t,false,true);
    else controls(t);
    if(t.pane.agent&&!a.source&&!a.frame){
      a.initializing=true;
      a.timer=setTimeout(()=>{
        if(visible(t,a)&&a.initializing){a.initializing=false;if(a.frame)display(t)}
      },450);
    }
    return sync(t);
  }
  function leave(t){
    const a=t.chat;
    if(!a)return;
    clearTimeout(a.timer);a.initializing=false;
    a.busy=a.request=a.options=null;a.queued=false;
  }
  function scrolled(t,end){
    const a=t.chat;
    if(!a)return;
    const top=$('transcript').scrollTop,up=top<a.top;
    a.top=top;
    if(end&&t.paused&&!selectedOutput())display(t);
    if(up&&top<90&&$('findBar').hidden&&!a.error&&!a.options&&!selectedOutput())olderPage(t);
  }
  return {enter,leave,sync,receive,sent,scrolled,controls,match,screenModel,older:olderPage};
})();
