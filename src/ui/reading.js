// tmux gives us rendered lines. Keep fenced code intact and promote terminal tables
// only when every visible row has a consistent set of columns.
const Reader=(()=>{
  const strip=s=>s.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g,'').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'');
  const divider=/^\s*[╭╮┌┐├┬┼┴┤└┘╰╯─━═┏┓┻┗┛┠┨┿╔╚╦╩╬╠╣╗╝+][\s╭╮┌┐├┬┼┴┤└┘╰╯─━═┏┓┻┗┛┠┨┿╔╚╦╩╬╠╣╗╝+:-]*$/;
  const box=/^\s*[│┃║]/;
  const tableRow=/^\s*\|[^|]*\|/;
  const toolCall=/^(?:[⏺●•]\s*)?(?:Bash|Read|Write|Edit|Grep|Glob|Agent|Update|Fetch|Task|Web Search|Search|Tool|WebFetch|TodoWrite|MultiEdit|NotebookEdit|Skill)\s*\(/i;
  const toolTrace=/^\s{0,3}(?:⎿|[└│├┃](?:\s|$))/;
  const toolMore=/^(?:…\s*)?\+\s*(\d+)\s+(?:more\s+)?lines?\s*(?:\(~[^()]{1,30}\)\s*)?\((?:ctrl\+[ot]|\^t) to (?:expand|view transcript)\)$/i;
  const expandHint=/\s*\(ctrl\+o to expand\)$/i;
  const elapsed=/^(?:▸\s*)?Worked for\s+(?:\d+(?:\.\d+)?\s*[dhms]\s*){1,5}(?:[·•]\s*[^·•]{0,50}\d{1,2}:\d{2}(?:\s*[AP]M)?)?$/i;
  const status=/^(?:[✻✽✳✢✶✦⏵]|[─━]+\s*(?:Worked|Executed|处理)|\? for shortcuts|\d+% context (?:left|used)|(?:bypass permissions|auto mode) on\b|(?:accept edits|plan mode) on.*shift\+tab to cycle)/i;

  // Keep wrapped commands, tree-marked results and their indented continuations
  // together. A prose sentence starting with "Read" or "Ran" isn't a tool call.
  function toolAt(lines,i,end){
    const first=lines[i].trim(),next=i+1<end?lines[i+1]:'';
    const command=toolCall.test(first);
    const trace=/^⎿/.test(first)||/^└\s/.test(first)&&i===0;
    // Scrollback can start partway through the first command's output.
    let fragment=false;
    if(i===0&&/^ {4,}\S/.test(lines[i])){
      fragment=/^\d+\s+[-+]/.test(first)&&/^ {4,}\d+\s+[-+]/.test(next);
      for(const l of lines.slice(0,8)){
        if(toolMore.test(l.trim())||/^\s{0,3}⎿/.test(l)){fragment=true;break}
        if(!/^ {4,}\S/.test(l))break;
      }
    }
    const summary=/^(?:[⏺●•]\s*)?(?:Read|Wrote|Searched|Listed|Ran|Explored|Viewed)\b/i.test(first)&&expandHint.test(first);
    const action=/^(?:[⏺●•]\s*)?(?:Ran|Explored|Edited|Called|Searched|Read|Viewed|Listed|Created|Updated|Exited|Launched|Waiting for background terminal)\b/i.test(first);
    const diff=/^[⏺●•]\s*(?:Edited|Created|Updated)\b/i.test(first)&&(/\(\+\d+ -\d+\)$/.test(first)||/^ {4,}\d+\s/.test(next));
    if(!command&&!trace&&!summary&&!fragment&&!diff&&!(action&&toolTrace.test(next)))return null;
    const log=fragment?[tr('命令输出（节选）','Command output (excerpt)'),lines[i].slice(2)]:[first.replace(expandHint,'')];
    let output=trace||fragment;
    let j=i+1;
    for(;j<end;j++){
      const line=lines[j],t=line.trim();
      if(!t){
        const after=j+1<end?lines[j+1]:'';
        if(output&&/^ {4,}\S/.test(after)){log.push('');continue}
        if(!toolMore.test(after.trim())&&!/^\s{0,3}⎿/.test(after))break;
        continue;
      }
      const more=t.match(toolMore);
      if(more){log.push(tr('… 另有 ','… ')+more[1]+tr(' 行（见终端）',' more lines (see terminal)'));continue}
      if(!toolTrace.test(line)&&!/^ {4,}\S/.test(line)&&!/^…\s*\+\d+ lines?\b/i.test(t))break;
      if(/^[⏺●❯›]\s/.test(t)||/^[─━]{6,}$/.test(t)||/^(?:enter to (?:confirm|select)|esc to (?:deny|decline|cancel))/i.test(t))break;
      if(/^[⎿└]/.test(t))output=true;
      log.push(line.replace(/^ {1,2}/,''));
    }
    return {text:log.join('\n'),next:j};
  }
  // Menu cursors use the same character as submitted questions. Keep the
  // selected option and the instructions visible together, including numbers.
  const option=/^\s*(?:[›❯]\s*)?\d{1,2}[.)]\s+\S/;
  const selectHint=/\b(?:enter (?:to )?(?:select|confirm|continue)|esc (?:to )?(?:cancel|deny|decline|reject))\b/i;
  function choicesAt(lines,i,end){
    // Claude's resume picker includes a search box, session names and a key
    // legend. Don't interpret its cursor or indented metadata as chat Markdown.
    if(/^\s*╭─/.test(lines[i])&&/^\s*│\s*⌕/.test(lines[i+1]||'')){
      const tail=lines.slice(i,Math.min(i+100,end));
      const last=tail.findIndex(l=>/^\s*Ctrl\+\w to show .*·.*to preview/i.test(l));
      if(last>1)return {text:tail.slice(0,last+1).join('\n'),next:i+last+1};
    }
    if(!option.test(lines[i]))return null;
    let j=i;
    while(j<end&&j<i+16&&option.test(lines[j]))j++;
    const options=lines.slice(i,j);
    const cursor=options.findIndex(l=>/^\s*[›❯]/.test(l));
    if(cursor<0)return null;
    const hint=selectHint.test(lines[j]||'');
    // A numbered request like "1. Update the docs" is ordinary user text.
    const labels=options.map(l=>l.replace(/^\s*[›❯]?\s*\d+[.)]\s*/,''));
    const confirm=/^(?:(?:yes|no)(?:,\s*(?:proceed|continue|cancel))?|allow|reject|proceed|continue|approve|deny|skip|cancel|同意|允许|拒绝|取消|继续)(?:\s*\([a-z]\))?[.。]?$/i;
    const pair=/^(?:yes\b|allow\b|同意|允许)/i.test(labels[0])&&labels.slice(1).some(v=>/^(?:no\b|deny\b|reject\b|cancel\b|拒绝|取消)/i.test(v));
    const updateMenu=/^(?:update|install)\b/i.test(labels[0])&&labels.slice(1).some(v=>/^(?:skip|remind|keep|not now)\b/i.test(v));
    if(cursor===0&&!hint&&!pair&&!updateMenu&&!confirm.test(labels[cursor]))return null;
    if(hint&&j<end)j++;
    return {text:lines.slice(i,j).join('\n'),next:j};
  }
  function agentMessage(lines,i,end){
    const folded=lines[i].match(/^›\s+Message from (@\S+)\s+\(ctrl\+o to expand\)$/i);
    if(folded)return {text:folded[1]+': '+tr('消息已折叠，可在终端中展开查看。','Expand this message in the terminal.'),next:i+1};
    if(!/^›\s+Message from @\S+:/i.test(lines[i]))return null;
    let j=i+1;
    while(j<end&&j-i<30&&lines[j].trim()&&!/^[›❯●⏺•✻─━]/.test(lines[j])&&!expandHint.test(lines[j-1]))j++;
    const text=lines.slice(i,j).join('\n').replace(/\s*\(ctrl\+o\s+to\s+expand\)$/i,'');
    return {text:text.replace(/^›\s+Message from /i,''),next:j};
  }
  const fences=/^\s*(`{3,}|~{3,})/;
  function protect(source){
    const math=[];
    const id='PDMATH'+crypto.randomUUID().replaceAll('-','');
    const text=source.replace(/(^[ \t]*(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t]*(?:`{3,}|~{3,})[ \t]*(?=\n|$)|$)|`+[^`\n]*`+)|(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<![\\$])\$(?![\s$])(?:\\.|[^$\\\n])+?(?<!\s)\$(?![\d$]))/gm,(part,code)=>{
      if(code)return part;
      if(part[0]==='$'&&part[1]!=='$'&&/^\$[\d.,]+(?:\s|$)/.test(part))return part;
      const big=part.startsWith('$$')||part.startsWith('\\[');
      const n=part.startsWith('\\')||big?2:1;
      math.push({original:part,value:part.slice(n,-n),big});
      return id+(math.length-1)+'PDEND';
    });
    return {text,math,pattern:new RegExp(id+'(\\d+)PDEND','g')};
  }
  // Infer only compact indexed variables and comparison chains in prose.
  // Do this after Markdown so filenames, links and code are never rewritten.
  const mathSymbols={'≈':'approx','≠':'ne','≤':'le','≥':'ge','→':'to','∝':'propto','φ':'varphi','ϕ':'phi','θ':'theta','α':'alpha','β':'beta','γ':'gamma','λ':'lambda','σ':'sigma','μ':'mu','π':'pi','δ':'delta','τ':'tau','ρ':'rho','ω':'omega','ψ':'psi'};
  const symbol='[a-zA-Zφϕθαβγλσμπδτρωψ]',indexed=symbol+'_(?:\\{[a-zA-Z0-9]{1,6}\\}|'+symbol+'{1,2}|\\d{1,3})';
  const term='(?:'+indexed+'|'+symbol+'|\\d{1,4})';
  const implicit=new RegExp('(?<![\\w./\\\\$@-])(?:'+term+'(?:[ \\t]*[≈≠≤≥→∝][ \\t]*'+term+'){1,8}|'+indexed+')(?![\\w/\\\\$-]|\\.\\w)','gu');
  function inlineMath(value){
    return Array.from(value.matchAll(implicit),m=>({
      index:m.index,original:m[0],big:false,
      value:m[0].replace(/_([a-zA-Z]{1,2}|\d{1,3})/g,'_{$1}').replace(/[≈≠≤≥→∝φϕθαβγλσμπδτρωψ]/g,c=>'\\'+mathSymbols[c]+' ')
    }));
  }
  function renderMath(root,protectedText,infer){
    const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const matches=[];
    while(walk.nextNode()){
      if(/PDMATH|[_≈≠≤≥→∝]/.test(walk.currentNode.nodeValue))matches.push(walk.currentNode);
    }
    for(const node of matches){
      const frag=document.createDocumentFragment(),value=node.nodeValue;
      const formulas=[];
      if(infer&&!node.parentElement.closest('pre,code,a')&&value.length<50000)formulas.push(...inlineMath(value).slice(0,80));
      for(const match of value.matchAll(protectedText.pattern)){
        const eq=protectedText.math[Number(match[1])];
        if(eq)formulas.push({...eq,index:match.index,length:match[0].length});
      }
      if(!formulas.length)continue;
      let start=0;
      for(const eq of formulas.sort((a,b)=>a.index-b.index)){
        frag.append(value.slice(start,eq.index));
        const span=el('span',eq.big?'equation':'formula');
        try{
          if(node.parentElement.closest('pre,code')||eq.value.length>10000)throw Error();
          katex.render(eq.value,span,{displayMode:eq.big,throwOnError:true,trust:false,strict:'ignore',maxExpand:500,maxSize:25,output:'htmlAndMathml'});
        }catch{span.textContent=eq.original;span.className='literalMath'}
        frag.append(span);
        start=eq.index+(eq.length??eq.original.length);
      }
      frag.append(value.slice(start));node.replaceWith(frag);
    }
  }
  function letterLists(area){
    for(const paragraph of area.querySelectorAll('p')){
      const lines=[[]];
      for(const node of paragraph.childNodes){
        if(node.nodeName==='BR')lines.push([]);
        else lines.at(-1).push(node);
      }
      if(lines.length<2)continue;
      const letters=lines.map(row=>row[0]?.nodeType===3&&row[0].data.match(/^\s*([a-zA-Z])\.\s+/)?.[1]);
      if(!letters[0]||!letters.every((c,i)=>c&&c.charCodeAt(0)===letters[0].charCodeAt(0)+i))continue;
      const list=el('ol');list.type=letters[0]<'a'?'A':'a';
      list.start=letters[0].toLowerCase().charCodeAt(0)-96;
      for(const row of lines){
        row[0].data=row[0].data.replace(/^\s*[a-zA-Z]\.\s+/,'');
        const li=el('li');li.append(...row);list.append(li);
      }
      paragraph.replaceWith(list);
    }
  }
  function copyButton(text){
    const b=action('copy',tr('复制','Copy'),async()=>{
      try{await local('copy',{text});notify(tr('已复制','Copied'),1100)}catch(e){notify(errorMessage(e))}
    });
    b.classList.add('copyAction');return b;
  }
  function renderMarkdown(source,infer=false){
    const area=el('div','markdown');
    if(!source.trim())return area;
    const safe=protect(source);
    try{
      // Code and output from remote terminals never act as markup or executable URLs.
      const renderer=new marked.Renderer();
      renderer.html=token=>token.text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      const html=marked.parse(safe.text,{renderer,gfm:true,breaks:true,async:false});
      const fragment=DOMPurify.sanitize(html,{RETURN_DOM_FRAGMENT:true,
        ALLOWED_TAGS:['p','br','hr','blockquote','pre','code','strong','em','del','ul','ol','li','h1','h2','h3','h4','h5','h6','table','thead','tbody','tr','th','td','a','input'],
        ALLOWED_ATTR:['class','align','start','type','disabled','checked','href'],ALLOW_DATA_ATTR:false
      });
      area.append(fragment);
      for(const link of area.querySelectorAll('a')){
        const url=link.getAttribute('href');link.removeAttribute('href');
        if(!url)continue;
        link.title=tr('点击复制 ','Click to copy ')+url;
        link.onclick=()=>local('copy',{text:url}).then(()=>notify(tr('链接已复制','Link copied'))).catch(e=>notify(errorMessage(e)));
      }
      if(infer)letterLists(area);
      renderMath(area,safe,infer);
      for(const table of area.querySelectorAll('table')){
        const wrap=el('div','tableWrap scroll');table.replaceWith(wrap);wrap.append(table);
      }
      for(const pre of area.querySelectorAll('pre')){
        const code=pre.querySelector('code'),label=code?.className.replace(/^language-/,'')||tr('代码','Code');
        const wrap=el('div','codeBlock'),bar=el('div','codeHeader');
        bar.append(el('span','',label),copyButton(pre.textContent));
        pre.replaceWith(wrap);wrap.append(bar,pre);
        if(code&&hljs.getLanguage(label)&&code.textContent.length<80000)hljs.highlightElement(code);
      }
    }catch{area.textContent=source;area.classList.add('verbatim')}
    return area;
  }
  function pipeTable(lines){
    const grid=lines.some(s=>box.test(s));
    const visible=lines.filter(s=>!divider.test(s));
    if(!grid&&visible.length>1&&/^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(visible[1]))return visible.map(s=>s.trim()).join('\n');
    const groups=[];
    let current=[];
    for(const line of lines){
      if(divider.test(line)){
        if(current.length)groups.push(current);
        current=[];continue;
      }
      const row=grid?line.trim().replace(/^[│┃║]|[│┃║]$/g,'').split(/[│┃║]/)
        :line.trim().replace(/^\||\|$/g,'').split(/(?<!\\)\|/);
      current.push(row.map(cell=>cell.trim()));
    }
    if(current.length)groups.push(current);
    let rows=groups.flat();
    if(rows.length<2||rows[0].length<2||!rows.every(row=>row.length===rows[0].length))return null;
    // In a ruled grid, several physical lines between two rules are one logical row.
    if(grid&&groups.length>2){
      rows=groups.map(group=>group[0].map((_,col)=>group.map(r=>r[col]).filter(Boolean)
        .reduce((a,b)=>a+(!a||/[\u3400-\u9fff]$/.test(a)&&/^[\u3400-\u9fff，。；]/.test(b)?'':' ')+b,'')));
    }
    if(rows[1].every(cell=>/^:?-+:?$/.test(cell)))rows.splice(1,1);
    const fmt=row=>'| '+row.map(s=>s.replace(/(?<!\\)\|/g,'\\|')).join(' | ')+' |';
    return [fmt(rows[0]),fmt(rows[0].map(()=>'---')),...rows.slice(1).map(fmt)].join('\n');
  }
  // Only peel off a contiguous run of known controls at the live edge of the
  // pane. A past prompt, quoted example or permission dialog is conversation.
  const rule=/^([─━═╌┄┈_])\1{5,}$/;
  const shortcut=/^(?:←\s*for agents|\?\s*for shortcuts|⚠\uFE0F?\s*\d+\s+warnings?\s*[·•]\s*f2 to view|f2 to view)\b/i;
  const modelInfo=/^[a-z0-9][^·•]{0,79}\s+[·•]\s+(?:[~/\\]|[A-Z]:[\\/]|\.{1,2}(?:[\\/ ]|$)|\d+% context (?:left|used)\b)/i;
  const clearTip=/^new task\?\s*\/clear to save [\d.,km]+\s*tokens(?:\s*[·•]\s*|$)/i;
  const update=/^(?:[✔✓]\uFE0F?\s*)?Update installed\s*[·•]\s*Restart to (?:update|apply)$/i;
  const mode=/^(?:⏵+\s*|(?:auto mode on|bypass permissions on|accept edits on|plan mode on)\b.*(?:shift\+tab|↓ to manage))/i;
  function footerStart(lines,agent){
    const codex=agent==='Codex';
    if(!codex&&agent!=='Claude')return {end:lines.length};
    let cut=lines.length,controls=false,prompt=false;
    for(let i=lines.length-1;i>=0&&i>=lines.length-18;i--){
      const t=lines[i].trim();
      if(!t||rule.test(t))continue;
      if(!codex){
        // Claude can put the right-aligned notice above the composer, below
        // it, alongside mode controls, or wrap it at the edge of the pane.
        const notice=t.replace(clearTip,'');
        if(!notice||update.test(notice)){cut=i;continue}
        if(i&&/^(?:Restart to (?:update|apply)|to (?:update|apply)|update|apply)$/i.test(t)){
          const joined=lines[i-1].trim().replace(clearTip,'')+' '+t;
          if(update.test(joined)||(mode.test(joined)&&/Update installed.*Restart to (?:update|apply)$/i.test(joined))){
            cut=--i;continue;
          }
        }
      }
      if(prompt){
        if(!codex&&/^[─━]{3,}.*[─━]$/.test(t)){cut=i;continue}
        break;
      }
      if(codex&&modelInfo.test(t)){
        let j=i-1;
        while(j>=0&&i-j<5&&(!lines[j].trim()||rule.test(lines[j].trim())))j--;
        if(controls||/^[›»]/.test(lines[j]?.trim())){cut=i;controls=true;continue}
      }
      if(shortcut.test(t)||(!codex&&mode.test(t))||
        (codex&&/^⚠\uFE0F?\s*\d+\s+warnings?\s*[·•]$/i.test(t)&&/^f2 to view/i.test(lines[i+1]?.trim()))){
        cut=i;controls=true;continue;
      }
      const input=t.match(codex?/^[›»]\s*(.*)$/:/^❯\s*(.*)$/);
      if(input&&(!input[1]||(codex&&/^Ask Codex to do anything[.…]*$/i.test(input[1]))||
        (controls&&/^Try\s+["'“]/i.test(input[1])))){
        cut=i;prompt=true;continue;
      }
      break;
    }
    // A pasted or scrolled Claude composer has content between two rules.
    // Keep it accessible, without attributing an unsent draft to either side.
    let draft='';
    if(!codex&&controls&&!prompt&&cut>1&&rule.test(lines[cut-1].trim())){
      for(let j=cut-2;j>=0&&cut-j<=80;j--){
        const top=lines[j].trim();
        if(!/^[─━]{3,}.*[─━]$/.test(top))continue;
        if(!/^❯\s/.test(lines[j+1].trim())&&!/↑\s*\d+\s+more\b/i.test(top))break;
        if(option.test(lines[j+1])||lines.slice(j+1,cut-1).some(l=>selectHint.test(l)))break;
        draft=lines.slice(j+1,cut-1).join('\n').trim().replace(/^❯\s*/,'');
        cut=j;
        const prev=lines[j-1]?.trim()||'';
        if(clearTip.test(prev)||update.test(prev))cut--;
        break;
      }
    }
    return {end:cut,draft};
  }
  // Ignore the changing terminal spinner, token counters and elapsed time in
  // the row identity. Completed records ("… for 42s") still use normal status.
  const thinking=/^[·✢✳✶✻✽✦✴✺◦⠁-⣿*]\uFE0F?\s*([\p{L}'’ -]{1,48}ing)(?:…|\.{3})(?:\s*(?:\(.*|[·•].*))?$/iu;
  function messages(text,p){
    const lines=strip(text).split('\n').map(s=>s.trimEnd());
    const {end,draft}=footerStart(lines,p?.agent);
    const blocks=[];let section='reply',body=[],fence='',fencePad=0;
    function flush(){
      while(body.length&&!body[0].trim())body.shift();
      while(body.length&&!body[body.length-1].trim())body.pop();
      if(body.length)blocks.push({type:section,text:body.join('\n')});
      body=[];section='reply';
    }
    for(let i=0;i<lines.length;i++){
      const original=lines[i];
      let t=original.trim(),line=original.replace(/^ {1,2}/,'');
      if(fence){
        body.push(original.slice(Math.min(fencePad,original.length-original.trimStart().length)));
        if(t===fence||t.startsWith(fence)&&/^[`~]+$/.test(t))fence='';
        continue;
      }
      if(i>=end)break;
      if(!t){if(section==='user')flush();else if(body.length&&body[body.length-1]!=='')body.push('');continue}
      if(rule.test(t)||/^[❯›]\s*$/.test(t)){flush();continue}
      if(p?.agent&&/^[─━]{3,}.*[─━]$/.test(t)&&/^❯\s*$/.test(lines[i+1]||'')&&rule.test(lines[i+2]?.trim())){flush();continue}
      if(p?.agent&&/^▐[▛█]+.*Claude Code\s+v?\d+\./i.test(t)){
        flush();const splash=[t];
        while(i+1<end&&/^\s*▝/.test(lines[i+1]))splash.push(lines[++i]);
        blocks.push({type:'splash',text:splash.join('\n')});continue;
      }
      const choices=p?.agent&&choicesAt(lines,i,end);
      if(choices){flush();blocks.push({type:'choices',text:choices.text});i=choices.next-1;continue}
      const message=p?.agent&&agentMessage(lines,i,end);
      if(message){flush();blocks.push({type:'agent',text:message.text});i=message.next-1;continue}
      const activity=p?.agent==='Claude'&&(!t.startsWith('*')||/\d+(?:\.\d+)?[smh]\b|\btokens?\b|esc to interrupt/i.test(t))&&t.match(thinking);
      if(activity){flush();blocks.push({type:'activity',text:activity[1]+'…'});continue}
      const log=toolAt(lines,i,end);
      if(log){flush();blocks.push({type:'tool',text:log.text});i=log.next-1;continue}
      if(p?.agent&&/^※\s*recap:\s*\S/i.test(t)){
        flush();
        const note=[t.replace(/^※\s*recap:\s*/i,'')];
        while(i+1<end&&/^  \S/.test(lines[i+1])&&!/^[›❯⎿│●•⏺✻─━]/.test(lines[i+1].trim()))note.push(lines[++i].trim());
        blocks.push({type:'recap',text:note.join('\n')});continue;
      }
      const more=t.match(toolMore);
      if(p?.agent&&more){flush();blocks.push({type:'status',text:tr('… 另有 ','… ')+more[1]+tr(' 行（见终端）',' more lines (see terminal)')});continue}
      if(status.test(t)||p?.agent&&elapsed.test(t)){
        flush();blocks.push({type:'status',text:t.replace(/^(?:[─━]+|▸)\s*|\s*[─━]+$/g,'')});continue;
      }

      // The first line can itself open a fence or start a table. A bullet
      // indented under the answer is a list item, not a new assistant turn.
      const question=original.match(/^\s{0,3}[›❯]\s+(.+)$/);
      const role=question||original.match(/^\s?[⏺●•]\s+(.+)/);
      if(role){
        flush();section=question?'user':'reply';t=line=role[1];
      }else if(/^ {2,}•\s/.test(original))line=line.replace(/^(\s*)•\s+/,'$1- ');
      const marker=t.match(fences);
      if(marker||t==='$$'||t==='\\['){
        fence=marker?marker[1]:t==='$$'?'$$':'\\]';
        fencePad=original.length-t.length;body.push(t);continue;
      }
      if(box.test(t)||divider.test(t)||tableRow.test(t)){
        const group=[line];
        while(i+1<end){
          const next=lines[i+1];if(rule.test(next.trim())||!(box.test(next)||divider.test(next)||tableRow.test(next)))break;
          group.push(next.replace(/^ {1,2}/,''));i++;
        }
        if(group.length>1){
          if(p?.agent&&/^\s*╭─/.test(group[0])&&/^\s*│\s*(?:>_?\s*OpenAI Codex\b|✨\s*Update available\b)/i.test(group[1])){
            flush();blocks.push({type:'splash',text:group.join('\n')});continue;
          }
          const table=pipeTable(group);
          if(table){body.push('',table,'');continue}
          if(group.some(s=>box.test(s))){
            flush();blocks.push({type:'grid',text:group.join('\n')});continue;
          }
        }
        body.push(...group);continue;
      }
      if(!role&&section==='user'&&!original.startsWith('  '))flush();
      body.push(line);
    }
    flush();
    if(draft&&!fence)blocks.push({type:'draft',text:draft});
    return blocks;
  }
  function draw(text,p){
    const blocks=messages(text,p),out=$('output');
    if(!blocks.length)blocks.push({type:'placeholder',text:tr('等待终端输出…','Waiting for terminal output…')});
    let count=0;
    for(const block of blocks){
      const old=out.children[count++];
      const key=block.type+'|'+program(p)+'|'+block.text;
      if(old&&old._key===key)continue;
      let row;
      if(block.type==='user'){
        row=el('div','message');row.append(renderMarkdown(block.text));
      }else if(block.type==='reply'){
        row=el('section','response');
        const heading=el('div','who');heading.append(mark(p),el('b','',program(p)),copyButton(block.text));
        row.append(heading,renderMarkdown(block.text,true));
      }else if(block.type==='choices'){
        row=el('div','choiceList',block.text);
      }else if(['recap','draft','agent','splash'].includes(block.type)){
        row=el('details','toolLog note');
        const labels={recap:tr('对话摘要','Recap'),draft:tr('远端输入框','Remote draft'),splash:/Update available/i.test(block.text)?tr('更新提示','Update notice'):tr('启动信息','Startup info')};
        const label=block.type==='agent'?tr('来自 ','From ')+block.text.split(':',1)[0]:labels[block.type];
        row.append(el('summary','',label),el('div','toolBody',block.text));
        if(old?.open)row.open=true;
      }else if(block.type==='tool'){
        row=el('details','toolLog');
        const split=block.text.split('\n');
        const top=el('summary','',split.shift().replace(/^[⏺●•]\s*/,''));
        row.append(top);if(split.length)row.append(el('div','toolBody',split.join('\n')));else row.classList.add('single');
        if(old?.open)row.open=true;
      }else if(block.type==='grid')row=el('div','tableText',block.text);
      else if(block.type==='activity')row=el('div','minor activity',block.text);
      else if(block.type==='placeholder')row=el('div','placeholder',block.text);
      else row=el('div','minor',block.text);
      row._key=key;
      if(old)old.replaceWith(row);else out.append(row);
    }
    while(out.children.length>count)out.lastChild.remove();
  }
  function commandLine(text){
    const lines=strip(text).trimEnd().split('\n').slice(-45);
    for(let i=lines.length-1;i>=0;i--){
      const cmd=lines[i].match(/^\s*[›❯»>]\s*(\/[\w.:-]{1,100})\s*$/);
      if(cmd)return cmd[1];
    }
    return '';
  }
  // Look only at the tail of the current pane. Older questions and lists stay in history.
  function interaction(text,slash=false){
    const raw=text.trimEnd().split('\n'),from=Math.max(0,raw.length-45);
    const lines=raw.slice(from).map(s=>strip(s).trimEnd());
    const marker=/^\s*[│┃]?\s*[❯›»▶>](?:\s|$)/;
    const hint=/enter (?:to )?(?:select|confirm|continue|submit|accept)|esc (?:to )?(?:cancel|exit|go back)|↑\s*↓|↑\/↓|回车(?:确认|选择)|上下键/i;
    const slashRow=/^\s*[│┃]?\s*(?:[❯›»▶>]\s*)?\/[\w.:-]+(?:\s|$)/;
    let start=-1;
    if(slash){
      const prompt=lines.findLastIndex(l=>/^\s*[❯›»>]\s*\/[\w.:-]*\s*$/.test(l));
      const first=lines.findIndex((l,i)=>slashRow.test(l)&&i>=prompt);
      start=prompt>=0?prompt:first;
      // Some agents put suggestions above the prompt.
      if(start>=0)while(start>0&&(slashRow.test(lines[start-1])||rule.test(lines[start-1].trim())||!lines[start-1].trim()))start--;
    }else{
      const cursor=lines.findLastIndex(l=>marker.test(l));
      const help=lines.findLastIndex(l=>hint.test(l));
      const last=lines.length-1;
      if(cursor>=0&&lines.slice(cursor+1).some(l=>/^\s*[⏺●•]\s/.test(l)||shortcut.test(l.trim())))return null;
      if(help>=last-3&&help>=0&&cursor<0){
        start=help;
        while(start>0&&lines[start-1].trim()&&!rule.test(lines[start-1].trim())&&help-start<14)start--;
      }else if(help>=last-3&&help>=0&&cursor>=0&&help>=cursor){
        start=cursor;
        while(start>0&&lines[start-1].trim()&&!rule.test(lines[start-1])&&cursor-start<15)start--;
      }else if(cursor>=0&&option.test(lines[cursor])){
        let i=cursor;
        while(i&&option.test(lines[i-1]))i--;
        const choices=choicesAt(lines,i,lines.length);
        const setup=/choose|select|trust|theme|login|sign in|log in|选择|信任|登录|主题/i.test(lines.slice(Math.max(i-6,0),i).join(' '));
        if(choices&&lines.slice(choices.next).every(l=>!l.trim()||rule.test(l.trim()))||
          setup&&lines.slice(i).every(l=>!l.trim()||option.test(l)))start=i;
      }
    }
    if(start<0)return null;
    const rows=lines.slice(start);
    let selected=rows.findIndex(l=>marker.test(l)&&!(slash&&/^\s*[›❯»>]\s*\/[\w.:-]*\s*$/.test(l)));
    if(selected<0)selected=raw.slice(from+start).findIndex(l=>/\x1b\[[\d;]*\b7m/.test(l));
    return {rows,selected,body:raw.slice(0,from+start).join('\n')};
  }
  return {draw,messages,renderMarkdown,interaction,commandLine,inlineMath};
})();
