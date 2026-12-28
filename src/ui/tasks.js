'use strict';
const Tasks=(()=>{
  const getLabels=()=>({
    idle:[tr('就绪','Ready'),tr('从打开标签起观察新任务，历史回复不会触发提醒。','Tracking new work since this tab opened. Past replies do not trigger alerts.')],
    busy:[tr('运行中','Working'),tr('助手正在处理这一轮任务。','The agent is working on this turn.')],
    checking:[tr('待核实','Checking'),tr('正在等明确的结束信号。没有新输出不会触发完成提醒。','Waiting for a clear end signal. Silence alone does not trigger a completion alert.')],
    background:[tr('后台运行','Background'),tr('终端显示仍有任务在后台运行。','The terminal reports work running in the background.')],
    pending:[tr('进度更新','Progress'),tr('回复表明仍有工作待做。','The reply indicates that work is still in progress.')],
    ask:[tr('等你确认','Needs input'),tr('终端可能需要你确认或授权。','The terminal may be waiting for your approval.')],
    blocked:[tr('需检查','Check status'),tr('可能遇到错误、中断或阻塞。','There may be an error, interruption or blocker.')],
    reply:[tr('已回复','Replied'),tr('本轮已结束，尚无明确的任务完成信息。','The turn ended without a clear completion report.')],
    complete:[tr('已报告完成','Reported done'),tr('助手报告任务已完成，且终端已回到输入状态。外部作业结果需另行核实。','The agent reported completion and returned to the prompt. Verify external jobs separately.')],
    unknown:[tr('状态未知','Unknown'),tr('暂时无法读取运行状态，暂停完成提醒。','Cannot read the current status. Completion alerts are paused.')],
    unclear:[tr('待核实','Checking'),tr('未识别到稳定的输入区，暂停完成提醒。','Waiting for a stable prompt. Completion alerts are paused.')]
  });
  let labels=getLabels();
  I18n.onChange(()=>{labels=getLabels()});
  let badge=0,notice=null,timer=null;
  function state(t){
    return t?.key&&t.server.online&&!t.missing?t.task:null;
  }
  function name(t){return labels[state(t)]?.[0]||''}
  function clear(t){
    t.key='';t.task=null;t.unread=false;t.programKey='';
    if(notice===t)dismiss();
  }
  function reconcile(){
    for(const s of Object.values(servers)){
      const items=[];
      for(const t of tabs.filter(t=>t.server===s)){
        const p=t.pane;
        if(!s.online||t.missing||!['Codex','Claude'].includes(p.agent)){clear(t);continue}
        const programKey=JSON.stringify([s.epoch,p.token,p.cmd,p.agent]);
        if(t.programKey!==programKey){
          clear(t);t.key=crypto.randomUUID();t.programKey=programKey;
        }
        items.push({...identity(p),key:t.key,kind:p.agent});
      }
      if(!s.online){s.tracked='';continue}
      items.sort((a,b)=>a.key.localeCompare(b.key));
      const keys=items.map(x=>x.key).join(',');
      if(keys===(s.tracked||''))continue;
      s.tracked=keys;
      const epoch=s.epoch;
      rpc(s,'monitor',{items}).catch(()=>{
        if(s.epoch!==epoch||s.tracked!==keys)return;
        s.tracked=null;
        for(const t of tabs)if(t.server===s&&t.key){t.task='unknown';t.unread=false}
        paint();
      });
    }
    if(notice&&!tabs.includes(notice))dismiss();
  }
  function paint(){
    const unseen=tabs.filter(t=>state(t)==='complete'&&t.unread).length;
    if(unseen!==badge){
      badge=unseen;
      local('badge',{count:badge}).catch(()=>{});
    }
    $('readyCount').hidden=!unseen;$('readyCount').textContent=unseen+tr(' 完成',' done');
    $('tabMenu').hidden=tabs.length<2&&!unseen;
    for(const row of $('tabs').querySelectorAll('.tab')){
      const t=row.tabRef;if(!t)continue;
      const status=state(t);
      row.dataset.task=status||'';
      row.classList.toggle('unseen',!!t.unread);
      const b=row.querySelector('.openTab');
      b.title=row.baseTitle+(status?' · '+name(t):'')+tr('\n双击改名 · 拖动排序，拖出去成为新窗口','\nDouble-click to rename · Drag to reorder, or out into a new window');
    }
    const status=state(active),chip=$('taskState');
    chip.hidden=!status;chip.dataset.task=status||'';
    chip.textContent=name(active);chip.title=labels[status]?.[1]||'';
    if(notice&&(!notice.unread||state(notice)!=='complete'))dismiss();
    if($('switcher').open){
      for(const row of $('tabChoices').querySelectorAll('.tabChoice'))choice(row,row.tabRef);
    }
  }
  function choice(row,t){
    row.tabRef=t;
    let note=row.querySelector('.taskNote');
    if(!note){note=el('small','taskNote');row.append(note)}
    note.hidden=!name(t);note.dataset.task=state(t)||'';note.textContent=name(t);
    note.title=labels[state(t)]?.[1]||'';
  }
  function seen(){
    if(active?.unread&&document.hasFocus()&&!document.hidden){active.unread=false;paint()}
  }
  function dismiss(){
    clearTimeout(timer);$('taskNotice').hidden=true;notice=null;
  }
  function receive(s,m){
    const t=tabs.find(t=>t.server===s&&t.key&&t.key===m.key);
    if(!t||!s.online||t.missing||!Object.hasOwn(labels,m.state)||t.task===m.state)return;
    t.task=m.state;
    t.unread=m.state==='complete'&&(t!==active||document.hidden||!document.hasFocus());
    if(t.unread&&t!==active&&!modalOpen()){
      notice=t;clearTimeout(timer);
      $('taskNoticeText').textContent=s.name+' · '+(t.label||t.pane.session)+' '+t.pane.window+'.'+t.pane.index+tr(' 已报告完成',' · Reported done');
      $('taskNotice').hidden=false;
      timer=setTimeout(dismiss,6500);
    }
    paint();
  }
  $('taskNotice').onclick=()=>{
    const t=notice;dismiss();
    if(t&&tabs.includes(t)&&state(t)==='complete')selectTab(t);
  };
  window.addEventListener('focus',seen);
  document.addEventListener('visibilitychange',seen);
  return {reconcile,paint,receive,choice,name,seen,clear};
})();
