'use strict';
// Only search local text that has already been displayed. Highlight ranges avoid
// changing the Markdown nodes, code, clipboard text or tmux scrollback.
const ChatFind=(()=>{
  const field=$('findText'),bar=$('findBar'),pane=$('transcript');
  let matches=[],selected=0,more=false,timer=0;
  // Safari 17.2 and later can color ranges. An older macOS still counts matches and jumps to them.
  const colors=CSS.highlights;
  function clear(){
    colors?.delete('hits');colors?.delete('chosen');
    matches=[];more=false;
  }
  function show(jump){
    const range=matches[selected];
    $('findCount').textContent=!field.value?'':matches.length?(selected+1)+' / '+matches.length+(more?'+':''):tr('无匹配','No matches');
    $('findUp').disabled=$('findDown').disabled=!matches.length;
    if(!range)return;
    if(colors)colors.set('chosen',new Highlight(range));
    if(!jump)return;
    const node=range.startContainer.parentElement;
    // Reveal just the selected match. Earlier hits can stay folded.
    const prompt=node.closest('.messageText');
    if(prompt&&range.getBoundingClientRect().bottom>prompt.getBoundingClientRect().bottom+1){
      const button=prompt.nextElementSibling;
      if(!button.hidden&&button.getAttribute('aria-expanded')==='false')button.click();
    }
    const details=node.closest('details');
    if(details)details.open=true;
    const scroller=node.closest('pre,.tableWrap,.tableText,.toolBody,.choiceList');
    if(scroller){
      const rect=range.getBoundingClientRect(),view=scroller.getBoundingClientRect();
      if(rect.left<view.left||rect.right>view.right)scroller.scrollLeft+=rect.left-view.left-view.width*.32;
      if(rect.top<view.top||rect.bottom>view.bottom)scroller.scrollTop+=rect.top-view.top-view.height*.45;
    }
    const rect=range.getBoundingClientRect(),view=pane.getBoundingClientRect();
    pane.scrollTop+=rect.top-view.top-view.height*.4;
  }
  function update(jump=false){
    if(bar.hidden)return;
    clearTimeout(timer);clear();
    if(field.value){
      const query=field.value.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&');
      const re=new RegExp(query,'giu');
      const walk=document.createTreeWalker($('output'),NodeFilter.SHOW_TEXT);
      outer:while(walk.nextNode()){
        const node=walk.currentNode;
        if(!node.data.trim()||node.parentElement.closest('button,.katex,.who,.codeHeader'))continue;
        for(const hit of node.data.matchAll(re)){
          if(matches.length>=2500){more=true;break outer}
          const range=new Range();range.setStart(node,hit.index);range.setEnd(node,hit.index+hit[0].length);
          matches.push(range);
        }
      }
    }
    selected=Math.max(0,Math.min(selected,matches.length-1));
    if(colors&&matches.length)colors.set('hits',new Highlight(...matches));
    show(jump);
  }
  function open(){
    if($('stage').hidden||modalOpen())return;
    const selection=window.getSelection();
    if(selectedOutput()&&selection.toString().length<=200){
      field.value=selection.toString();selection.removeAllRanges();
    }
    bar.hidden=false;field.focus();field.select();update(!!field.value);
  }
  function close(focus=true){
    if(bar.hidden)return;
    clearTimeout(timer);clear();bar.hidden=true;field.value='';selected=0;
    if(focus&&!$('stage').hidden)$('draft').focus({preventScroll:true});
  }
  function move(delta){
    if(!matches.length)return;
    selected=(selected+delta+matches.length)%matches.length;show(true);
  }
  field.oninput=()=>{clearTimeout(timer);selected=0;timer=setTimeout(()=>update(true),90)};
  field.onkeydown=e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();close()}
    if(e.key==='Enter'){e.preventDefault();move(e.shiftKey?-1:1)}
  };
  $('findToggle').onclick=()=>bar.hidden?open():close();
  $('findClose').onclick=()=>close();
  $('findDown').onclick=()=>move(1);$('findUp').onclick=()=>move(-1);
  return {open,close,refresh:()=>update(false)};
})();
(()=>{
  const box=$('switcher'),field=$('tabQuery'),list=$('tabChoices');
  let index=0,choices=[];
  function focusSource(){
    if(active?.raw)ConsolePane.focus();
    else if(!$('stage').hidden)$('draft').focus({preventScroll:true});
  }
  function choose(t){
    box.close();
    if(tabs.includes(t))selectTab(t);
  }
  function highlight(){
    [...list.children].forEach((row,i)=>row.setAttribute('aria-selected',String(i===index)));
    list.children[index]?.scrollIntoView({block:'nearest'});
  }
  function draw(){
    const terms=field.value.toLowerCase().trim().split(/\s+/);
    choices=tabs.filter(t=>{
      const p=t.pane;
      const key=[t.label,t.server.name,p.session,p.window+'.'+p.index,p.path,program(p),Tasks.name(t),t.draft.trim()?tr('草稿','Draft'):''].join(' ').toLowerCase();
      return terms.every(w=>key.includes(w));
    });
    index=field.value?0:Math.max(0,choices.indexOf(active));
    list.replaceChildren();
    for(const t of choices){
      const p=t.pane,row=el('button','tabChoice');
      row.setAttribute('role','option');
      const details=el('span','choiceText');
      details.append(el('b','',(t.label||p.session)+'  ·  '+p.window+'.'+p.index+'  ·  '+program(p)),
        el('span','',(t.label?p.session+'  ·  ':'')+short(p.path,t.server)));
      row.append(tint(el('span','clusterLabel',t.server.name),t.server),mark(p),details);
      if(t.draft.trim())row.append(el('small','',tr('草稿','Draft')));
      if(!t.server.online||t.missing)row.append(el('small','',tr('离线','Offline')));
      else if(t===active)row.append(el('small','',tr('当前','Current')));
      Tasks.choice(row,t);
      row.onclick=()=>choose(t);
      list.append(row);
    }
    if(!choices.length)list.append(el('div','noChoice',tr('没有匹配的标签','No matching tabs')));
    else highlight();
  }
  function open(){
    if(!tabs.length||modalOpen())return;
    field.value='';box.showModal();draw();field.focus();
  }
  $('tabMenu').onclick=open;
  $('switchClose').onclick=()=>{box.close();focusSource()};
  box.oncancel=()=>requestAnimationFrame(focusSource);
  field.oninput=draw;
  field.onkeydown=e=>{
    if(e.isComposing||!choices.length)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();index=(index+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length;highlight();
    }else if(e.key==='Enter'){e.preventDefault();choose(choices[index])}
  };
  document.addEventListener('keydown',e=>{
    if(!mod(e)||e.altKey||e.isComposing||modalOpen()||$('shell').hidden)return;
    if(e.shiftKey&&e.code==='KeyP'&&tabs.length){e.preventDefault();e.stopPropagation();open()}
    if(!e.shiftKey&&e.code==='KeyF'&&!$('stage').hidden){e.preventDefault();e.stopPropagation();ChatFind.open()}
  },true);
})();

// Keep the larger sign-in page independent of the user's workspace zoom.
// The desktop client also reports changes made with Ctrl+wheel on Windows.
const PageZoom=(()=>{
  const levels=[.5,.67,.75,.8,.9,1,1.1,1.25,1.5,1.75,2];
  const start={key:'panedesk.startZoom',initial:1.25},workspace={key:'panedesk.zoom',initial:1};
  let page,zoom=1;
  const apply=factor=>web.postMessage({type:'zoom',factor});
  function sync(){
    const next=$('start').hidden?workspace:start;
    if(page===next)return;
    page=next;
    let saved;
    try{saved=Number(localStorage.getItem(page.key))}catch{}
    const factor=saved>=.5&&saved<=2?saved:page.initial;
    if(zoom!==factor){zoom=factor;apply(factor)}
  }
  web.addEventListener('message',({data})=>{
    if(!data.zoom||Math.abs(data.zoom-zoom)<.005)return;
    zoom=data.zoom;
    try{localStorage.setItem(page.key,zoom)}catch{}
    notify(Math.round(zoom*100)+'%',1000);
  });
  document.addEventListener('keydown',e=>{
    // Ctrl+Shift+- stays with the terminal, where it means undo.
    if(!mod(e)||e.altKey||e.isComposing||!['+','=','-','0'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const next=e.key==='0'?page.initial:e.key==='-'?levels.findLast(n=>n<zoom-.01):levels.find(n=>n>zoom+.01);
    if(next)apply(next);
  },true);
  sync();
  return {sync};
})();
