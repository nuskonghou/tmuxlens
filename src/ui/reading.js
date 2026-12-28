// tmux gives us rendered lines. Keep fenced code intact and promote terminal tables
// only when every visible row has a consistent set of columns.
const Reader=(()=>{
  const strip=s=>s.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g,'').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'');
  const divider=/^\s*[╭╮┌┐├┬┼┴┤└┘╰╯─━═┏┓┻┗┛┠┨┿╔╚╦╩╬╠╣╗╝+][\s╭╮┌┐├┬┼┴┤└┘╰╯─━═┏┓┻┗┛┠┨┿╔╚╦╩╬╠╣╗╝+:-]*$/;
  const box=/^\s*[│┃║]/;
  const tableRow=/^\s*\|[^|]*\|/;
  const toolCall=/^(?:[⏺●•]\s*)?(?:Bash|Read|Write|Edit|Grep|Glob|Agent|Update|Fetch|Task|Web Search|Search|Tool|WebFetch|TodoWrite|MultiEdit|NotebookEdit|Skill)\s*\(/i;
  const namedCall=/^[⏺●]\s+(?:\S.{0,60} - \S+ \(MCP\)|[A-Z][a-z]+[A-Z]\w*)\s*\(/;
  const toolTrace=/^\s{0,3}(?:⎿|[└│├┃](?:\s|$))/;
  const toolMore=/^(?:…\s*)?\+\s*(\d+)\s+(?:more\s+)?lines?\s*(?:\(~[^()]{1,30}\)\s*)?\((?:ctrl\+[ot]|\^t) to (?:expand|view transcript)\)$/i;
  const expandHint=/\s*\(ctrl\+o to expand\)$/i;
  const elapsed=/^(?:▸\s*)?Worked for\s+(?:<?\d+(?:\.\d+)?\s*[dhms]\s*){1,5}(?:[·•]\s*[^·•]{0,50}\d{1,2}:\d{2}(?:\s*[AP]M)?)?$/i;
  const status=/^(?:[✻✽✳✢✶✦⏵⏸]|[─━]+\s*(?:Worked|Executed|处理)|\? for shortcuts|\d+% context (?:left|used)|(?:bypass permissions|auto mode) on\b|(?:accept edits|plan mode) on.*shift\+tab to cycle)/i;

  // Claude puts a dot in the color of its text before an answer. The dot of a running
  // tool is gray and blinks, which leaves a gray space. Finished tools are summed up in
  // a gray line. These lines can say anything, so go by the color.
  function gray(codes,was){
    const c=codes.split(';').map(Number);
    let now=was;
    for(let i=0;i<c.length;i++){
      if(c[i]===38||c[i]===48){
        const rgb=c[i+1]===2?c.slice(i+2,i+5):null,n=c[i+2];
        if(c[i]===38)now=rgb?Math.max(...rgb)-Math.min(...rgb)<13&&rgb[0]>69&&rgb[0]<191:n===8||n>235&&n<251;
        i+=rgb?4:2;
      }else if(c[i]===2||c[i]===90)now=true;
      else if(!c[i]||c[i]===22||c[i]===39||c[i]>=30&&c[i]<38||c[i]>90&&c[i]<98)now=false;
    }
    return now;
  }
  function grayRows(text){
    const found=new Set();
    let on=false;
    for(const [i,line] of text.split('\n').entries()){
      let plain='',shade='';
      for(const [,codes,words] of line.matchAll(/\x1b\[([\d;]*)m|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|([^\x1b]+)/g)){
        if(codes!==undefined)on=gray(codes,on);
        else if(words){plain+=words;shade+=(on?'1':'0').repeat(words.length)}
      }
      if(/^[⏺● ] \S/.test(plain)&&shade[0]==='1'||/^ {2}[A-Z]/.test(plain)&&!/0/.test(shade.slice(2,plain.trimEnd().length)))found.add(i);
    }
    return found;
  }
  // Keep wrapped commands, tree-marked results and their indented continuations
  // together. A prose sentence starting with "Read" or "Ran" isn't a tool call.
  function toolAt(lines,i,end,agent,quiet){
    const first=lines[i].trim(),next=i+1<end?lines[i+1]:'';
    const command=toolCall.test(first)||agent==='Claude'&&(namedCall.test(first)||expandHint.test(first)||/^[⏺●]\s/.test(first)&&/^\s{0,3}⎿/.test(next))||
      agent==='Codex'&&/^ {2,}▸\s+\S/.test(lines[i]);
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
    if(!quiet&&!command&&!trace&&!summary&&!fragment&&!diff&&!(action&&toolTrace.test(next)))return null;
    const log=fragment?[tr('命令输出（节选）','Command output (excerpt)'),lines[i].slice(2)]:
      [first.replace(expandHint,'').replace(/^[⏺●•▸]\s*/,'').replace(quiet?/\s+·\s(?:\d+[hms]\s?)+$/:'','')];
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
      // The seconds that count up next to a running command would redraw it all the time.
      if(quiet&&/^\(ctrl\+b\b.*\bbackground\)$/i.test(t))continue;
      log.push(line.replace(/^ {1,2}/,'').replace(quiet?/\s+\((?:\d+[hms]\s?)+\)$/:'',''));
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
      try{await local('copy',{text:typeof text==='function'?text():text});notify(tr('已复制','Copied'),1100)}catch(e){notify(errorMessage(e))}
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
  const rule=/^([─━═╌┄┈▔_])\1{5,}$/;
  const shortcut=/^(?:∞\s*Persistent|←\s*for agents|\?\s*for shortcuts|⚠\uFE0F?\s*\d+\s+warnings?\s*[·•]\s*f2 to view|f2 to view)\b/i;
  const modelInfo=/^[a-z0-9][^·•]{0,79}\s+[·•]\s+(?:[~/\\]|[A-Z]:[\\/]|\.{1,2}(?:[\\/ ]|$)|\d+% context (?:left|used)\b)/i;
  const clearTip=/^new task\?\s*\/clear to save [\d.,km]+\s*tokens(?:\s*[·•]\s*|$)/i;
  const update=/^(?:[✔✓]\uFE0F?\s*)?Update installed\s*[·•]\s*Restart to (?:update|apply)$/i;
  const mode=/^(?:[⏵⏸]+[\uFE0E\uFE0F]?\s*|(?:auto mode on|bypass permissions on|accept edits on|plan mode on)\b.*(?:shift\+tab|↓ to manage))/i;
  const effortNote=/^[^\w\s]\s*(\S.{0,30}?)\s*[·•]\s*\/effort$/;
  function footerStart(lines,agent){
    const codex=agent==='Codex';
    if(!codex&&agent!=='Claude')return {end:lines.length};
    let cut=lines.length,controls=false,prompt=false,model='',effort='',width=0;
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
        if(!codex&&/^[─━]{3,}.*[─━]$/.test(t)){cut=i;width=t.length;continue}
        break;
      }
      if(codex&&modelInfo.test(t)){
        let j=i-1;
        while(j>=0&&i-j<5&&(!lines[j].trim()||rule.test(lines[j].trim())))j--;
        if(controls||/^[›»]/.test(lines[j]?.trim())){
          model=t.split(/[·•]/,1)[0].trim();cut=i;controls=true;continue;
        }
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
    // Claude also right-aligns its effort level or a tip above the composer.
    const above=()=>{
      for(let i=cut-1,n=0;i>=0&&n<3;i--){
        const line=lines[i],t=line.trim();
        if(!t||rule.test(t)){if(t&&t.length>19)width=t.length;continue}
        const note=t.match(effortNote);
        if(!note&&(line.search(/\S/)<8||Math.abs(width-line.length)>3))break;
        if(note)effort=note[1];
        cut=i;n++;
      }
    };
    // A pasted or scrolled Claude composer has content between two rules.
    // Keep it accessible, without attributing an unsent draft to either side.
    let draft='';
    const mark=codex?/^[›»]\s*/:/^❯\s*/;
    if(controls&&!prompt&&cut>1&&rule.test(lines[cut-1].trim())){
      for(let j=cut-2;j>=0&&cut-j<=80;j--){
        const top=lines[j].trim();
        if(!/^[─━]{3,}.*[─━]$/.test(top))continue;
        if(!/^[❯›»]\s/.test(lines[j+1].trim())&&!/↑\s*\d+\s+more\b/i.test(top))break;
        if(option.test(lines[j+1])||lines.slice(j+1,cut-1).some(l=>selectHint.test(l)))break;
        draft=lines.slice(j+1,cut-1).join('\n').trim().replace(mark,'');
        cut=j;
        const prev=lines[j-1]?.trim()||'';
        if(clearTip.test(prev)||update.test(prev))cut--;
        width=top.length;
        break;
      }
    }
    if(!codex&&(prompt||draft))above();
    return {end:cut,draft,model,effort};
  }
  // "claude-opus-5-6" reads "Opus 5.6" in the CLI.
  function modelName(id){
    const text=id.trim(),own=text.replace(/^.*?\bclaude-/i,''),long=/\[1m\]/i.test(text)?' 1M':'';
    if(own===text)return text;
    const m=own.match(/^([a-z]+)-(\d{1,2})(?:[-.](\d{1,2}))?(?!\d)/i),old=!m&&own.match(/^(\d)(?:[-.](\d))?-([a-z]+)/i);
    if(!m&&!old)return text;
    const [word,major,minor]=m?m.slice(1):[old[3],old[1],old[2]];
    return word[0].toUpperCase()+word.slice(1)+' '+major+(minor?'.'+minor:'')+long;
  }
  // What /model and /effort report, such as "Set model to Sonnet 5.6 for this
  // session only with high effort". Each part can have a scope of its own.
  function modelChange(text){
    const said=text.replace(/\x60/g,'').replace(/\s+/g,' ').trim();
    const model=said.match(/^Set model to (.+?)(?= \(default\)| and saved\b| for this session\b| with \w+ effort\b| [·•] |\.?$)/i);
    const level=said.match(model?/(?:\bwith |[·•] )(\w+) effort\b/i:/^(?:Set effort level to|Effort (?:level )?set to) (\w+)/i);
    if(!model&&!level)return null;
    const name=model?modelName(model[1].replace(/^default \((.+?)\)?$/i,'$1').replace(/^.*\((claude-[^)]+)\)$/i,'$1')):'',effort=level?.[1]||'';
    const scope=s=>/this session only/i.test(s)?'（仅本次会话）':/default for new sessions/i.test(s)?'（以后新开的会话也用它）':'';
    const own=model&&level?said.search(/ [·•] /):-1,strength='推理强度 '+effort;
    const line=!model?'推理强度已改为 '+effort+scope(said):
      '模型已换成 '+name+(own>0?scope(said.slice(0,own))+'，'+strength+scope(said.slice(own)):(effort?'，'+strength:'')+scope(said));
    return {name,effort,line:tr(line,said)};
  }
  function applyModel(known,text,type='result'){
    let next=null;
    if(type==='result')next=modelChange(text);
    else if(type==='splash'){
      const m=text.match(/^[\u2580-\u259f\s]+\s{2}([^·\n]{2,50}?)(?:\s+with (\w+) effort)?\s+·\s/m);
      if(m)next={name:modelName(m[1]),effort:m[2]||''};
    }
    if(!next)return known;
    const name=next.name||known?.name||'';
    // The banner only names the model. An effort reported since then stays.
    const same=name===known?.name||type==='splash'&&!known?.name;
    return {name,effort:next.effort||(same&&known?.effort||'')};
  }
  const modelLabel=known=>!known?'':known.name?known.name+(known.effort?' '+known.effort:''):tr('模型 · ','Model · ')+known.effort;
  // Read live terminal chrome separately from authored messages. A spinner
  // can have a custom label and its counters can wrap onto a narrow next line.
  const spinner=/^([·✢✳✶✻✽✦✴✺◦⠁-⣿*])[\uFE0E\uFE0F]?\s*(.{1,100}?)(?:…|\.{3})\s*(.*)$/u;
  const metric=/(?:\d+(?:[.,]\d+)?\s*[smhd]\b|\btokens?\b|(?:esc|ctrl\+c) to (?:stop|interrupt|cancel))/i;
  function activityAt(lines,i,end,agent){
    const t=lines[i].trim();
    if(agent==='Codex'){
      const m=t.match(/^(?:[•◦⠁-⣿]\s*)?([^()]{1,80}?)\s*\([^()]*\b(?:esc|ctrl\+c) to (?:interrupt|stop)\b[^()]*\)(?:\s+·\s.*)?$/i);
      return m?{label:m[1].replace(/(?:…|\.{3})$/,'').trim()+'…',next:i+1}:null;
    }
    if(agent!=='Claude')return null;
    const m=t.match(spinner);
    if(!m)return null;
    let tail=m[3],next=i+1;
    while(next<end&&next<=i+2&&(!tail||tail.startsWith('(')&&!tail.endsWith(')'))){
      const more=lines[next].trim();
      if(!more||(!tail&&!more.startsWith('('))||!/^[\d.,\s·•↓↑↕()a-z+]+$/i.test(more))break;
      if(!metric.test(tail+more)&&!/[↓↑]/.test(more))break;
      tail+=more;next++;
    }
    if(tail&&!/^[·•(]/.test(tail))return null;
    // These two also start a list. Right above the input line they belong to the spinner.
    const plain=m[1]==='*'||m[1]==='·'&&!/ing\b/i.test(m[2]);
    if(plain&&!metric.test(tail)&&(end===lines.length||lines.slice(next,end).some(l=>l.trim()&&!rule.test(l.trim()))))return null;
    return {label:m[2].trim().replace(/\s+/g,' ')+'…',next};
  }
  function parseScreen(text,p,live=false){
    const lines=strip(text).split('\n').map(s=>s.trimEnd());
    const {end,draft,model='',effort=''}=footerStart(lines,p?.agent);
    const unmarked=live&&p?.agent?'fragment':'reply',quiet=p?.agent==='Claude'?grayRows(text):new Set();
    const blocks=[];let section=unmarked,body=[],fence='',fencePad=0;
    function flush(){
      while(body.length&&!body[0].trim())body.shift();
      while(body.length&&!body[body.length-1].trim())body.pop();
      if(body.length)blocks.push({type:section,text:body.join('\n')});
      body=[];section=unmarked;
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
      // Codex leaves its first frames behind in the scrollback.
      if(p?.agent==='Codex'&&/^>_\s*OpenAI Codex\b/.test(t)){
        flush();const splash=[t];
        if(/^\s+[~/]\S*$/.test(lines[i+1]||''))splash.push(lines[++i].trim());
        const text=splash.join('\n');
        if(!blocks.some(b=>b.type==='splash'&&b.text===text))blocks.push({type:'splash',text});
        continue;
      }
      if(p?.agent==='Codex'&&/^[›»]\s+Ask Codex to do anything[.…]*$/i.test(t)&&rule.test(lines[i-1]?.trim()||'')&&rule.test(lines[i+1]?.trim()||'')){
        flush();
        while(i+1<end&&(!lines[i+1].trim()||[rule,modelInfo,shortcut].some(r=>r.test(lines[i+1].trim()))))i++;
        continue;
      }
      const choices=p?.agent&&choicesAt(lines,i,end);
      if(choices){flush();blocks.push({type:'choices',text:choices.text});i=choices.next-1;continue}
      const message=p?.agent&&agentMessage(lines,i,end);
      if(message){flush();blocks.push({type:'agent',text:message.text});i=message.next-1;continue}
      const activity=activityAt(lines,i,end,p?.agent);
      if(activity){
        flush();blocks.push({type:'activity',text:activity.label});i=activity.next-1;
        if(/^\s*⎿\s+Tip:/.test(lines[i+1]||''))do i++;while(i+1<end&&/^ {4,}\S/.test(lines[i+1]));
        continue;
      }
      // An answer that is about to start.
      if(p?.agent&&/^\s?[⏺●•]$/.test(original)){flush();continue}
      const log=toolAt(lines,i,end,p?.agent,quiet.has(i));
      if(log){
        flush();
        const said=p?.agent==='Claude'&&/^⎿/.test(log.text)&&log.text.replace(/^⎿\s*/,'').replace(/\s*\n\s*/g,' ');
        blocks.push(said&&modelChange(said)?{type:'result',text:said}:{type:'tool',text:log.text});
        i=log.next-1;continue;
      }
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
    return {blocks,model,effort};
  }
  // A capture is a picture of one terminal screen, never a page of a log.
  // Keep menus, live progress and document rows on separate paths.
  function frame(text,p,slash=false,expectModel=false,cursor){
    const menu=p.agent?interaction(text,slash,expectModel,p.agent,cursor):null;
    const {blocks:parts,model,effort}=parseScreen(menu?.body??text,p,true);
    // The list of tasks can stand below the spinner.
    const activity=parts.findLast(b=>b.type!=='draft'&&!(b.type==='tool'&&b.text.startsWith('⎿')));
    const rows=parts.filter(b=>b.type!=='activity');
    return {rows,menu,model,effort,draft:parts.find(b=>b.type==='draft')?.text||'',activity:activity?.type==='activity'?activity.text:''};
  }
  // Keep the whole prompt in a single text node for selection and search.
  // Measure visual lines after layout, including wrapping at the current zoom.
  function measurePrompts(bodies,resized=false){
    const changes=[];
    for(const body of bodies){
      if(!body.clientWidth)continue;
      const button=body.nextElementSibling;
      const fits=body.scrollHeight<=parseFloat(getComputedStyle(body).lineHeight)*3+1;
      if(button.hidden!==fits)changes.push([button,fits]);
    }
    if(!changes.length)return;
    const area=$('transcript');
    const follow=resized&&area.scrollHeight-area.scrollTop-area.clientHeight<2;
    const point=resized&&!follow?anchor():null;
    for(const [button,hide] of changes)button.hidden=hide;
    if(point)restore(point);
    else if(follow)area.scrollTop=area.scrollHeight;
  }
  const promptObserver=typeof ResizeObserver==='function'?
    new ResizeObserver(entries=>measurePrompts(entries.map(e=>e.target),true)):null;
  function promptRow(text){
    const row=el('div','message'),body=el('div','messageText',text),button=el('button','messageToggle');
    function expand(open){
      row.classList.toggle('expanded',open);
      button.setAttribute('aria-expanded',String(open));
      button.textContent=open?tr('收起','Show less'):tr('展开全文','Show more');
    }
    button.hidden=true;expand(false);
    button.onclick=()=>{
      const closing=row.classList.contains('expanded');
      expand(!closing);
      // Collapsing from the end of a long paste should keep the prompt in view.
      if(closing){
        const area=$('transcript'),offset=row.getBoundingClientRect().top-area.getBoundingClientRect().top;
        if(offset<0)area.scrollTop+=offset-10;
      }
    };
    row.append(body,button);
    promptObserver?.observe(body);
    return row;
  }
  function createRow(block,p){
    let row;
    if(block.type==='user')return promptRow(block.text);
    if(block.type==='fragment'){
      row=el('div','fragment');
      row.append(renderMarkdown(block.text,true));
    }else if(block.type==='reply'){
      row=el('section','response');
      const heading=el('div','who');
      heading.append(mark(p),el('b','',program(p)),copyButton(()=>row._block.text));
      row.append(heading,renderMarkdown(block.text,true));
    }else if(block.type==='choices')row=el('div','choiceList',block.text);
    else if(['recap','draft','agent','splash'].includes(block.type)){
      row=el('details','toolLog note');
      const labels={recap:tr('对话摘要','Recap'),draft:tr('远端输入框','Remote draft'),splash:/Update available/i.test(block.text)?tr('更新提示','Update notice'):tr('启动信息','Startup info')};
      const label=block.type==='agent'?tr('来自 ','From ')+block.text.split(':',1)[0]:labels[block.type];
      row.append(el('summary','',label),el('div','toolBody',block.text));
    }else if(block.type==='tool'){
      row=el('details','toolLog');
      const split=block.text.split('\n');
      row.append(el('summary','',split.shift()));
      if(split.length)row.append(el('div','toolBody',split.join('\n')));else row.classList.add('single');
    }else if(block.type==='grid')row=el('div','tableText',block.text);
    else if(block.type==='result'){
      const change=modelChange(block.text)?.line,lines=block.text.split('\n');
      if(change||block.text.length<300&&lines.length<4)row=el('div','minor result',change||block.text);
      else{
        row=el('details','toolLog');
        row.append(el('summary','',lines.find(l=>l.trim()).trim()),el('div','toolBody',block.text));
      }
    }else if(block.type==='placeholder')row=el('div','placeholder',block.text);
    else row=el('div','minor',block.text);
    return row;
  }
  // Persist row identity across prepends and live edits. Saved rows are keyed by
  // source + byte offset, never by text. Duplicate messages remain distinct.
  function paint(rows,p,source=''){
    const out=$('output'),old=Array.from(out.children);
    const blocks=rows.length?rows:[{type:'placeholder',text:tr('等待终端输出…','Waiting for terminal output…')}];
    const prefix=JSON.stringify([source,program(p)])+'|';
    const keys=blocks.map(b=>prefix+b.type+'|'+(source&&b.id!=null?b.id:b.text));
    if(old.length===blocks.length&&old.every((r,i)=>r._key===keys[i]&&r._block.text===blocks[i].text))return false;
    const buckets=new Map();
    // Work from the end so a newly prepended repeated message gets a new node.
    for(const row of old){
      if(!buckets.has(row._key))buckets.set(row._key,[]);
      buckets.get(row._key).push(row);
    }
    const next=new Array(blocks.length),retained=new Set(),prompts=[];
    for(let i=blocks.length-1;i>=0;i--){
      const row=buckets.get(keys[i])?.pop();
      if(row){next[i]=row;retained.add(row)}
    }
    for(let i=0;i<blocks.length;i++){
      const block=blocks[i],prior=old[i];
      let row=next[i];
      const provisional=prior?._block?.provisional===true&&prior._source===source;
      if(!row&&(!source||provisional)&&prior?._block?.type===block.type&&prior._program===program(p)&&!retained.has(prior)){
        if(block.type==='reply'||block.type==='user'||block.type==='fragment')row=prior;
        if(block.type==='tool'&&prior._block.text.split('\n',1)[0]===block.text.split('\n',1)[0])row=prior;
      }
      if(!row){
        row=createRow(block,p);
        if(block.type==='user')prompts.push(row.firstChild);
      }
      else if(row._block.text!==block.text){
        if(block.type==='user'){
          row.firstChild.textContent=block.text;
          prompts.push(row.firstChild);
        }else if(block.type==='reply'||block.type==='fragment'){
          const body=row.lastElementChild;
          const positions=Array.from(body.querySelectorAll('pre,.tableWrap'),n=>[n.scrollLeft,n.scrollTop]);
          const updated=renderMarkdown(block.text,true);
          // Reparse the full message so an unfinished table or fence can
          // settle, but keep already rendered paragraphs and their controls.
          let keep=0;
          while(body.childNodes[keep]?.isEqualNode(updated.childNodes[keep]||null))keep++;
          while(body.childNodes.length>keep)body.lastChild.remove();
          for(let j=0;j<keep;j++)updated.firstChild.remove();
          body.className=updated.className;
          while(updated.firstChild)body.append(updated.firstChild);
          body.querySelectorAll('pre,.tableWrap').forEach((n,j)=>{
            if(positions[j])[n.scrollLeft,n.scrollTop]=positions[j];
          });
        }else{
          const replacement=createRow(block,p);
          if(row.open)replacement.open=true;
          retained.delete(row);row=replacement;
        }
      }
      row._key=keys[i];row._block=block;row._program=program(p);row._source=source;next[i]=row;retained.add(row);
    }
    for(const row of old)if(!retained.has(row)){
      if(row._block?.type==='user')promptObserver?.unobserve(row.firstChild);
      row.remove();
    }
    let before=out.firstChild;
    for(const row of next){
      if(row===before)before=before.nextSibling;
      else out.insertBefore(row,before);
    }
    // Include the toggle height before the caller restores a pagination anchor.
    measurePrompts(prompts);
    return true;
  }
  function anchor(){
    const area=$('transcript'),top=area.getBoundingClientRect().top;
    const rows=$('output').children;
    let lo=0,hi=rows.length;
    while(lo<hi){
      const i=(lo+hi)>>1;
      if(rows[i].getBoundingClientRect().bottom<=top)lo=i+1;else hi=i;
    }
    const row=rows[lo];
    return {row,dy:row?row.getBoundingClientRect().top-top:0,offset:area.scrollHeight-area.scrollTop,
      short:area.scrollHeight<=area.clientHeight+1};
  }
  function restore(point,prepend=false){
    const area=$('transcript');
    if(point.row?.parentNode===$('output')){
      area.scrollTop+=point.row.getBoundingClientRect().top-area.getBoundingClientRect().top-point.dy;
    }else area.scrollTop=Math.max(0,area.scrollHeight-point.offset);
    if(prepend&&point.short)area.scrollTop=Math.max(0,area.scrollTop-area.clientHeight*.45);
  }
  // Local suggestions work before the first round trip. Only names in the
  // current CLI popup can extend the list with plugin and project commands.
  // A trailing 1 marks commands that only open a menu or a page, so a click
  // can run them at once.
  const common=[
    ['model','切换模型和推理强度','Switch model and effort',1],['permissions','管理权限：允许、询问、禁止哪些操作','Manage permissions',1],
    ['status','查看版本、账号、模型和用量','Session status',1],['resume','恢复以前的对话','Resume a conversation',1],
    ['config','修改设置','Settings',1],['mcp','查看和管理 MCP 服务','MCP servers',1],['skills','查看和管理技能','Browse skills',1],
    ['compact','压缩上下文，腾出空间','Summarize context'],['clear','清空上下文并开始新对话','Clear context and start a new chat'],
    ['plan','进入计划模式，先讨论再动手','Plan mode'],['diff','查看代码改动','Show changes'],['fast','切换快速模式','Toggle fast mode'],
    ['goal','设定目标，达成前持续工作','Set a goal to work towards'],['rename','重命名对话','Rename conversation'],
    ['copy','复制上一条回复','Copy the last response'],['export','导出对话','Export the conversation'],
    ['init','为项目生成说明文件','Create project instructions'],['recap','总结当前对话','Recap the conversation'],
    ['theme','更换配色','Change the theme',1],['hooks','查看钩子（自动触发的脚本）','View hooks',1],['statusline','设置状态栏','Set up the status line']
  ];
  const extras={
    Claude:[['effort','调整推理强度','Reasoning effort',1],['context','查看上下文用量','Context usage',1],['usage','查看费用、额度和用量','Usage limits',1],
      ['memory','编辑记忆文件','Edit memory files',1],['rewind','回退代码或对话','Restore code or conversation',1],
      ['btw','顺便问一句，不打断任务','Ask a side question'],['tasks','查看后台任务','Background tasks',1],['help','查看帮助','Help',1],
      ['plugin','管理插件','Manage plugins',1],['add-dir','添加一个工作目录','Add a working directory'],['cd','换到另一个工作目录','Move to another directory'],
      ['code-review','检查当前改动里的错误','Review changes for bugs'],['security-review','检查当前改动的安全问题','Security review'],['simplify','精简改过的代码','Simplify changed code'],
      ['output-style','查看或更换回答风格','List or switch output styles'],['sandbox','设置沙盒','Configure the sandbox',1],['workflows','查看工作流','Browse workflows',1],
      ['branch','从这里分出一个对话','Branch the conversation'],['fork','复制到新的后台会话继续','Copy into a background session'],['background','转到后台运行','Send to the background'],
      ['loop','按间隔重复执行','Repeat on an interval'],['ide','连接编辑器','Manage IDE integrations',1],['login','登录账号','Sign in'],['logout','退出账号','Sign out']],
    Codex:[['review','审查代码','Review code',1],['agents','查看所有 Agent','View agents',1],['new','开始新对话','New conversation'],
      ['fork','从这里分出一个新对话','Fork the conversation'],['side','开一个旁支对话','Start a side conversation'],['subagents','切换子 Agent','Switch between subagents',1],
      ['ps','查看后台终端','Background terminals',1],['experimental','开关实验功能','Experimental features',1],['memories','设置记忆','Configure memories',1],
      ['plugins','浏览插件','Browse plugins',1],['title','设置终端标题显示的内容','Configure the terminal title',1],['keymap','修改快捷键','Remap shortcuts',1],
      ['mention','引用一个文件','Mention a file'],['cd','更换工作目录','Change the working directory'],['pwd','显示当前目录','Show the current directory'],
      ['archive','归档这个对话','Archive this session'],['worktree','在新的工作树里继续','Continue in a new worktree'],['import','从 Claude Code 导入设置和对话','Import from Claude Code',1],
      ['warnings','查看警告详情','View warnings',1],['logout','退出账号','Sign out']]
  };
  function commands(agent,query,remote=[]){
    const known=new Map(common.concat(extras[agent]||[]).map(([name,zh,en,menu])=>['/'+name,{text:tr(zh,en),menu:!!menu}]));
    for(const line of remote){
      const match=strip(line).match(/^\s*[│┃]?\s*[❯›»▶>]?\s*(\/[\w.:-]{1,100})\s+(\S.{0,240})$/);
      if(match&&!known.has(match[1]))known.set(match[1],{text:match[2].replace(/[│┃]\s*$/,'').trim(),menu:false});
    }
    const prefix=query.toLowerCase(),word=prefix.slice(1);
    // Exact name, then the start of a name, then the start of a later word.
    const rank=name=>name===prefix?0:name.startsWith(prefix)?1:word&&name.split(/[-:_.]/).slice(1).some(s=>s.startsWith(word))?2:3;
    return Array.from(known,([name,{text,menu}])=>({name,description:text,menu,rank:rank(name.toLowerCase())}))
      .filter(item=>item.rank<3).sort((a,b)=>a.rank-b.rank).map(({name,description,menu})=>({name,description,menu}));
  }
  // Work from a live selection cursor, not from any numbered list in the
  // scrollback. The body is kept separate so options never enter Markdown.
  const pointer=/^\s*[❯›»▶>]\s+/;
  const inverse=/\x1b\[(?:\d+;)*7(?:;\d+)*m/;
  const edge=l=>!l.trim()||divider.test(l)||rule.test(l.trim());
  const squash=s=>s.replace(/\s+/g,'');
  const setupPrompt=/\b(?:trust|theme|login|sign in|log in)\b|信任|登录|主题/i;
  // Read a key legend by the keys it names. Its wording and separators change
  // between releases: "enter select · esc back", "tab to add notes | esc to cancel".
  const keyName='(?:(?:ctrl|shift|alt|option|cmd)\\s?\\+\\s?[^\\s/|·]+|\\^\\w|enter|return|esc(?:ape)?|tab|space(?:bar)?|backspace|arrow keys?|up\\/down|left\\/right|[↑↓←→↵⏎↔](?:\\s*\\/?\\s*[↑↓←→])*)';
  const keyPart=new RegExp('^('+keyName+'(?:(?:\\s*\\/\\s*|\\s+(?:or|and)\\s+)(?:'+keyName+'|[a-z]\\b))*)(?:\\s+(?:(to|for)\\s+)?|$)(.*)$','i');
  const plainVerb=/^(?:select|choose|confirm|continue|submit|accept|apply|dismiss|cancel|exit|quit|close|back|go back|navigate|toggle|switch|adjust|deny|reject|default|save|open|resume|interrupt|edit)\b/i;
  function legend(line){
    const text=line.trim();
    if(/^(?:回车(?:选择|确认)|上下键)/.test(text))return [{keys:'enter',action:text}];
    const parts=text.replace(/^(?:press|use|hit)\s+/i,'').split(/\s+[·•|]\s+|\s*[·•|]$|\s{3,}|[,;]\s+(?:or\s+|and\s+)?|\s+or\s+(?=(?:esc|enter|tab)\s+to\b)/i).filter(Boolean);
    const found=[];
    let before='',clear=0;
    for(const [i,part] of parts.entries()){
      const m=part.match(keyPart),letter=!m&&part.match(/^([a-z?/])\s+(to\s+)?(\S.*)$/i);
      if(m&&!m[3]&&i<parts.length-1){before+=m[1]+' ';continue}
      if(m&&m[3]){
        found.push({at:i,keys:(before+m[1]).toLowerCase().replace(/return|↵|⏎/g,'enter').replace(/escape/g,'esc'),action:m[3]});
        if(m[2]||plainVerb.test(m[3]))clear++;
      }else if(letter)found.push({at:i,letter:true,keys:letter[1].toLowerCase(),action:letter[3]});
      before='';
    }
    // A single letter or an unknown verb needs a second key beside it.
    if(!found.length||found[0].at>(before?1:0)&&!/^(?:enter|esc|tab|return)\b/i.test(parts[0]))return null;
    return clear||found.filter(k=>!k.letter).length>1?found:null;
  }
  const effortLine=/^\s*(?:[^\w\s]\s*)?((?:.{0,60}\s)?effort\b.*?)\s*[·:]?\s*(?:←\s*\/?\s*→|↔)[^←→]*$/i;
  const wrapped=(a,b)=>a+(!a||!b||/[\u3000-\u9fff\uff00-\uffef]$/.test(a)&&/^[\u3000-\u9fff\uff00-\uffef]/.test(b)?'':' ')+b;
  const numberRow=/^(\s*(?:[❯›»▶>↑↓]\s*)?)(\d{1,3})[.)](\s+)(\S.*)$/;
  const rowIndent=l=>l.search(/[^\s❯›»▶>]/);
  const modelHead=/^(?:(?:choose|select|switch|change|pick)(?:\s+to)?\s+(?:(?:a|the|your)\s+)?(?:[a-z]+ )?model(?:s)?\b|(?:model|models)\s*(?:$|[·:])|(?:选择|更换|切换)模型)/i;
  const effortHead=/^(?:(?:choose|select|set|change|pick)\s+(?:a |the )?(?:reasoning|effort|thinking)\b|(?:reasoning (?:effort|level)|effort level)\b|advanced reasoning$|effort$|(?:选择)?(?:推理强度|思考深度))/i;
  const approvalText=/allow|trust|permission|access|would you like to|do you want to|proceed|ready to code|执行|允许|信任/i;

  const answerText=/^(?:yes|no|allow|deny|reject|don'?t|trust|proceed|允许|拒绝|同意|取消)(?![\w-])/i;
  // Rows of a numbered list, from the one under the cursor outwards. Claude
  // adds an unnumbered Submit row, and Codex has no numbers after nine.
  function numberedRows(lines,cursor,end,agent){
    let near=cursor;
    while(near>=0&&cursor-near<40&&!numberRow.test(lines[near])){
      if(near<cursor&&(/^[›❯•●⏺]/.test(lines[near])||/^\s*↑/.test(lines[near])))break;
      near--;
    }
    const first=lines[near]?.match(numberRow);
    // The visible part of a long Codex list can start after its ninth row.
    if(!first&&(!/^[›❯]\s{4,6}\S/.test(lines[cursor])||!/^\s*↑/.test(lines[near]||'')))return null;
    let start=first?near:near+1,expected=first?Number(first[2]):0;
    const column=first?first[1].length+first[2].length+1+first[3].length:rowIndent(lines[cursor])-1;
    for(let i=near-1,n=expected;first&&i>=0&&n>1;i--){
      const m=lines[i].match(numberRow);
      if(m&&Number(m[2])===n-1){start=i;expected=--n;continue}
      if(m&&rowIndent(lines[i])<=column||!m&&!edge(lines[i])&&!/^\s{2,}/.test(lines[i]))break;
    }
    const rows=[],more={up:false,down:false};
    let effort='',note='',multi=false;
    for(let i=start;i<end;i++){
      const line=lines[i];
      if(edge(line))continue;
      const arrow=line.match(/^\s*([↑↓])(?:\s+\d+\s+more\b.*)?$/);
      if(arrow){more[arrow[1]==='↑'?'up':'down']=true;continue}
      const m=line.match(numberRow),indent=rowIndent(line),row=rows.at(-1);
      if(m&&expected&&Number(m[2])===expected){
        if(/[↑↓]/.test(m[1]))more[m[1].includes('↑')?'up':'down']=true;
        const box=m[4].match(/^\[([ xX✔✓*])\]\s*(.*)$/);
        if(box)multi=true;
        const text=box?box[2]:m[4].trim(),split=text.match(/^(.*?\S)\s{2,}(\S.*)$/);
        rows.push({at:i,number:expected++,text:m[4].trim(),label:split?split[1]:text,detail:split?split[2]:'',
          ...(box?{checked:box[1]!==' '}:{}),side:split?line.length-split[2].length:0,column:m[1].length+m[2].length+1+m[3].length});
        continue;
      }
      if(!rows.length&&first)return null;
      const adjust=line.match(effortLine);
      if(adjust&&indent<=column){effort=adjust[1].trim();continue}
      // The highest level comes with a warning below it.
      if(effort){if(m)return null;note=wrapped(note,line.trim());continue}
      const loose=!m&&agent!=='Claude'&&!multi&&indent===column+1&&(!row||!row.number||row.number>=9);
      if(loose||!m&&multi&&indent===row.column&&/^\s*(?:[❯›]\s+)?(?:submit|next|done|continue)\b.{0,20}$/i.test(line)){
        const text=line.replace(/^\s*[❯›]?\s*/,''),split=text.match(/^(.*?\S)\s{2,}(\S.*)$/);
        rows.push({at:i,text,label:split?split[1]:text,detail:split?split[2]:'',action:!loose,side:split?line.length-split[2].length:0,column:indent});
        continue;
      }
      if(!row||indent<2||m&&indent<=column)return null;
      row.text+='\n'+line.trim();
      row.extra=(row.extra||[]).concat({line:i,text:line.trim(),side:row.side&&indent>=row.side-1});
    }
    const prior=lines.findLastIndex((l,i)=>i<start&&l.trim());
    if(prior>=0&&/^\s*↑(?:\s+\d+\s+more\b.*)?$/.test(lines[prior])){more.up=true;start=prior}
    return {start,rows,more,effort,note,multi};
  }
  // Claude's questions at its start have short rows without numbers, right below each other.
  function plainRows(lines,cursor,end){
    const column=rowIndent(lines[cursor]),fits=i=>lines[i]?.trim()&&rowIndent(lines[i])===column&&!edge(lines[i]);
    let start=cursor,last=cursor;
    while(fits(start-1))start--;
    while(last+1<end&&fits(last+1))last++;
    if(last===start||last-start>5||lines[start-1]?.trim()||lines.slice(last+1,end).some(l=>l.trim()))return null;
    const rows=lines.slice(start,last+1).map((line,i)=>{const label=line.slice(column).trim();return {at:start+i,text:label,label,detail:'',side:0,column}});
    return {start,rows,more:{up:false,down:false},effort:'',note:'',multi:false};
  }
  // Header of a Claude question: "Ask · Topic", or one tab for every question.
  function questionTabs(line,raw){
    const one=line.match(/^\s*Ask\s+·\s+(\S.*)$/),many=line.match(/^\s*Ask\s{2,}(\S.*)$/);
    const old=!one&&!many&&/^\s*(?:←\s*)?[☐☒☑✔□]\s*\S/.test(line);
    if(!one&&!many&&!old)return null;
    const parts=one?[one[1]]:many?many[1].split(/\s{2,}/):line.replace(/[←→]/g,' ').trim().split(/\s+(?=[☐☒☑✔□]\s)|\s{2,}/);
    const live=strip(raw.match(/\x1b\[(?:\d+;)*7(?:;\d+)*m([^\x1b]*)/)?.[1]||'').replace(/[☐☒☑✔✓□]/g,'').trim();
    return parts.filter(s=>s.trim()).map(s=>{
      const label=s.replace(/[☐☒☑✔✓□]/g,'').trim();
      return {label,done:/[☒☑✔✓]/.test(s)&&!/^submit$/i.test(label),current:label===live};
    });
  }
  const trimBlock=lines=>{
    const own=lines.slice();
    while(own.length&&!own[0].trim())own.shift();
    while(own.length&&!own.at(-1).trim())own.pop();
    const pad=Math.min(...own.filter(l=>l.trim()).map(l=>l.search(/\S/)));
    return own.map(l=>l.slice(pad)).join('\n');
  };
  // A command, diff or plan sits between dashed rules.
  function contextBlocks(lines){
    const blocks=[];let part=[],code=false;
    const flush=()=>{const text=trimBlock(part);if(text.trim())blocks.push({code,text});part=[]};
    for(const line of lines){
      if(/^\s*([╌┄┈])\1{5,}\s*$/.test(line)){flush();code=!code}
      else if(edge(line)&&line.trim()){if(!code)flush()}
      else if(!code&&!line.trim())flush();
      else if(!code&&/^\s*\$\s/.test(line)){flush();code=true;part.push(line.replace(/^\s*\$\s/,''));flush();code=false}
      else part.push(line);
    }
    flush();
    return blocks;
  }
  // The live menu, its question and the keys it offers.
  function choiceMenu(lines,tail,cursor,expectModel,agent){
    let limit=lines.length;
    while(limit>0&&edge(lines[limit-1]))limit--;
    const digit=lines[cursor].match(numberRow)?.[1].length??Infinity;
    let help=lines.findIndex((l,i)=>i>cursor&&i<limit&&l.search(/\S/)<=digit&&!!legend(l));
    const keys=[];
    if(help>=0){
      let joined='';
      for(let i=help;i<limit;i++){
        if(edge(lines[i]))continue;
        if(!legend(lines[i])&&(i-help>4||!lines[i-1].trim()||!/^\s*[^\s~`].*[a-z]/i.test(lines[i])||numberRow.test(lines[i])))return null;
        joined=joined&&legend(lines[i])&&!/[·•|]$/.test(joined)?joined+' · '+lines[i].trim():wrapped(joined,lines[i].trim());
      }
      keys.push(...legend(joined)||[]);
    }
    const uses=(key,action=/./)=>keys.some(k=>k.keys.split(/[\s/]+/).includes(key)&&action.test(k.action));
    const arrows=action=>keys.some(k=>/[←→↔]|left/.test(k.keys)&&action.test(k.action));
    // Codex opens a notes field below the answers. Its prompt is not a row.
    let end=help<0?limit:help,notes=null;
    if(uses('esc',/clear notes/i)||uses('tab',/clear notes/i)){
      const bottom=lines.findLastIndex((l,i)=>i<end&&rule.test(l.trim()));
      const top=lines.findLastIndex((l,i)=>i<bottom&&rule.test(l.trim()));
      if(top<0||bottom<0)return null;
      const typed=lines.slice(top+1,bottom).map(l=>l.trim()).reduce(wrapped,'').replace(/^[›❯]\s*/,'');
      notes={text:/^add notes$/i.test(typed)?'':typed};
      end=top;
      if(cursor>=top)cursor=lines.findLastIndex((l,i)=>i<top&&pointer.test(l));
      if(cursor<0)return null;
    }
    if(end<=cursor||lines.slice(cursor+1,end).some(l=>/^\s*(?:[›❯⏺●•]|[?] for shortcuts|⏵|⏸)/.test(l)&&!effortLine.test(l)))return null;
    let heading=lines.findLastIndex((l,i)=>i<cursor&&(modelHead.test(l.trim())||effortHead.test(l.trim())));
    const list=numberedRows(lines,cursor,end,agent)||agent==='Claude'&&uses('enter',/confirm/i)&&plainRows(lines,cursor,end);
    if(!list)return null;
    const {start,rows}=list;
    const index=rows.findIndex(r=>r.at===cursor);
    if(index<0||!rows.length||rows.length>40)return null;

    // Claude draws a rule across the pane above its prompts. Elsewhere take
    // the question and the command it names, but no part of an earlier reply.
    let top=-1,bounded=false;
    if(agent==='Claude')for(let i=start-1;i>=0&&!/^❯\s+\S/.test(lines[i]);i--)
      if(/^([─▔━])\1{19,}$/.test(lines[i])){top=i+1;bounded=true;break}
    if(agent==='Codex'){
      const head=lines.findLastIndex((l,i)=>i<start&&start-i<80&&/^\s*(?:would you like to |do you want to |question \d+\/\d+)/i.test(l));
      if(head>=0&&!lines.slice(head,start).some(l=>/^[›•■✗]/.test(l))){top=head;bounded=true}
    }
    if(top<0){
      top=start;
      while(top>0&&start-top<24){
        const prior=lines[top-1].trim();
        if(/^[›❯]\s+/.test(prior)||/^(?:[■✗]|>_|Tip:)\s?/.test(prior)||shortcut.test(prior)||divider.test(prior)||rule.test(prior)||legend(prior))break;
        if(/^[●•⏺]\s+/.test(prior)){
          if(top===start||!lines.slice(top,start).some(l=>l.trim()))top--;
          break;
        }
        // Codex separates a picker's title from the transcript with a blank line.
        if(agent==='Codex'&&!prior&&lines.slice(top,start).some(l=>l.trim()))break;
        top--;
        if(/^(?:would you like to (?:run|allow)|bash command\b|do you trust|trust this|allow access|是否允许|是否执行)/i.test(prior))break;
      }
    }
    const recent=heading>=top&&start-heading<=9&&!lines.slice(heading+1,start).some(l=>/^\s*[›❯⏺●•]/.test(l));
    let from=recent&&!bounded?heading:top;
    const upper=lines.slice(from,start);
    let tabs=null,progress=null;
    for(const [i,line] of upper.entries()){
      if(edge(line))continue;
      tabs=bounded&&agent==='Claude'?questionTabs(line,tail[from+i]):null;
      const m=line.match(/^\s*question (\d+)\/(\d+)(?:\s+\((\d+) unanswered\))?/i);
      if(m)progress={at:Number(m[1]),of:Number(m[2]),left:Number(m[3]||0)};
      if(tabs||progress)upper.splice(0,i+1);
      break;
    }
    const blocks=contextBlocks(upper);
    const context=upper.join('\n').trim().replace(/^[●•⏺]\s+/,'');
    if(!bounded&&blocks.length)blocks[0].text=blocks[0].text.replace(/^[●•⏺]\s+/,'');
    const hint=help<0?'':lines.slice(help,limit).map(l=>l.trim()).filter(Boolean).join(' ');
    const values=rows.map(row=>row.text);
    const effortRows=values.every(v=>/^(?:minimal|low|medium|high|xhigh|extra high|max|ultra|persistent|more reasoning|default|none|auto|低|中|高|极高)\b/i.test(v));
    const modelRows=values.some(v=>/^(?:gpt[-\d]|o\d\b|codex\b|claude\b|sonnet\b|opus\b|haiku\b)/i.test(v));
    const kind=!tabs&&!progress&&recent?(effortHead.test(lines[heading].trim())?'effort':'model'):
      expectModel&&effortRows?'effort':expectModel&&modelRows?'model':'question';
    const setup=setupPrompt.test(context);
    if(help<0&&kind==='question'&&!choicesAt(lines,start,end)&&!(setup&&rows.length>1))return null;
    // Menus without a question belong to a slash command. Those are used in the terminal.
    const approval=kind==='question'&&!tabs&&!progress&&approvalText.test(context)&&rows.some(r=>answerText.test(r.label));
    if(kind==='question'&&!tabs&&!progress&&!approval&&!setup&&!/[?？]/.test(context))return null;

    // Put wrapped lines back together. A question describes each answer on
    // the lines below it, other prompts wrap a long answer there.
    const colored=lines.slice(start,end).some((l,i)=>/\x1b\[/.test(tail[start+i]));
    for(const row of rows){
      for(const {line,text,side} of row.extra||[]){
        const below=tabs&&(!colored||/^\s*\x1b\[/.test(tail[line].replace(/^\s*\x1b\[[0;]*m/,'')))||!row.side&&!!legend(text);
        if(side||below||row.detail&&!row.side)row.detail=wrapped(row.detail,text);
        else row.label=wrapped(row.label,text);
      }
    }
    // One answer can be free text. The cursor types into its row.
    const review=/^submit answers?$/i.test(rows[0].label);
    const free=review?null:rows.find(r=>/^(?:type something(?: else)?|tell \w+ what to change)\.?$/i.test(r.label)||/with this feedback$/i.test(r.detail))||
      tabs&&agent==='Claude'&&rows.findLast(r=>r.number&&!/^chat about this/i.test(r.label));
    if(free){
      free.input=true;
      const hintRow=/with this feedback$/i.test(free.detail);
      free.typed=/^(?:type something(?: else)?|tell \w+ what to change)\.?$/i.test(free.label)?'':hintRow?free.label:wrapped(free.label,free.detail);
      if(!hintRow)free.detail='';
    }
    const multi=list.multi&&kind==='question'||kind==='question'&&uses('space',/toggle|select|check/i)||/空格(?:切换|选择|勾选)/.test(hint);
    const adjust=!!list.effort&&/[←→↔]/.test(lines.slice(rows.at(-1).at,end).join(''))||arrows(/adjust|effort/i)&&/effort|reasoning|thinking|强度/i.test(hint+' '+context);
    const same=rows.map(r=>r.input?'\u2328':squash(r.text.replace(/^\[.\]/,'')));
    return {start,bodyEnd:recent||bounded?Math.max(0,from-(bounded&&agent==='Claude'?1:0)):start,from,sure:bounded?from:start,choice:{
      kind,index,context,adjust,multi,blocks,tabs,progress,notes,more:list.more,effort:list.effort,note:list.note,
      rows:rows.map(({number,label,detail,checked,action,input,typed})=>({number,label,detail,checked,action:!!action,input:!!input,typed:typed||''})),
      approval,
      keys:{session:uses('s',/session/i),amend:uses('tab',/amend/i),notes:uses('tab',/add notes/i),pages:arrows(/switch|questions?/i),back:uses('esc',/back/i)},
      key:JSON.stringify([kind,squash(context),(tabs||[]).map(t=>[t.label,t.current]),progress?.at,same])}};
  }
  // Claude's /effort draws the levels on a scale, with a mark over the choice.
  function scaleMenu(lines){
    let limit=lines.length;
    while(limit>0&&edge(lines[limit-1]))limit--;
    const at=lines.findLastIndex((l,i)=>i<limit&&/^\s*[─━]*▲[─━]*(?:\s|$)/.test(l));
    if(at<0||limit-at>12)return null;
    const help=lines.findIndex((l,i)=>i>at+1&&i<limit&&l.search(/\S/)<=4&&!!legend(l));
    const levels=lines.findIndex((l,i)=>i>at&&l.trim());
    if(help<0||levels<0||levels>=help||lines.slice(help,limit).some(l=>!edge(l)&&!legend(l)))return null;
    const rows=[];
    for(const m of lines[levels].matchAll(/\S+(?: \S+)*/g))
      if(/^[a-z]{2,10}$/i.test(m[0]))rows.push({label:m[0],middle:m.index+m[0].length/2});
    const mark=lines[at].indexOf('▲')+.5;
    let head=at-1;
    while(head>=0&&at-head<8&&!effortHead.test(lines[head].trim()))head--;
    if(rows.length<2||head<0||at-head>=8)return null;
    let index=0;
    for(const [i,row] of rows.entries())if(Math.abs(row.middle-mark)<Math.abs(rows[index].middle-mark))index=i;
    const region=lines.slice(at,help).join('\n'),toggle=region.match(/(?:^|\s{2,})([A-Z]\w+)\s{2,}(on|off)\b/m);
    const hint=lines.slice(help,limit).map(l=>l.trim()).filter(Boolean).join(' ');
    let from=head;
    if(head&&/^([─▔━])\1{19,}$/.test(lines[head-1]))from=head;
    return {start:head,bodyEnd:from,from,choice:{
      kind:'effort',scale:true,index,context:'',adjust:false,multi:false,blocks:[],tabs:null,progress:null,notes:null,
      more:{up:false,down:false},effort:'',note:'',rows:rows.map(r=>({label:r.label,detail:'',action:false,input:false,typed:''})),approval:false,
      toggle:toggle?{label:toggle[1],on:toggle[2]==='on',note:region.match(new RegExp('^\\s*'+toggle[1]+':\\s*(\\S.*)$','m'))?.[1]||''}:null,
      keys:{session:/\bs to\b.*session/i.test(hint),amend:false,notes:false,pages:false,back:false},
      key:JSON.stringify(['scale',rows.map(r=>r.label)])}};
  }
  // A single view of the pane tail for slash completion, interactive choices
  // and the plain-text fallback. Keep the original body (including ANSI).
  // `cursor` is the line that holds the cursor, null while it is hidden.
  function interaction(text,slash=false,expectModel=false,agent='',cursor){
    if(agent==='Codex'&&!slash&&cursor!==undefined){
      if(atPrompt(text,agent,cursor))return null;
      const open=windowMenu(text,cursor);
      if(open)return open;
    }
    const screen=text.trimEnd(),last=strip(screen.slice(screen.lastIndexOf('\n')+1)).trim();
    if(!slash&&(shortcut.test(last)||mode.test(last)))return null;
    // Plans and diffs are part of the question, so look further up than the options.
    const raw=screen.split('\n'),from=Math.max(0,raw.length-260);
    const tail=raw.slice(from),plain=tail.map(l=>strip(l).trimEnd());
    const lines=plain.map(l=>l.replace(/^(\s*)[│┃] ?/,'$1').replace(/\s*[│┃]\s*$/,'').trimEnd());
    const prompt=/^\s*[❯›»>]\s*\/[\w.:-]*\s*$/;
    let start,selected,menu;
    if(slash){
      start=lines.findLastIndex(l=>prompt.test(l));
      if(start<0||lines.slice(start+1).some(l=>/^\s*[•●⏺]\s+/.test(l)))return null;
      // Some agents put suggestions above the prompt.
      const row=/^\s*(?:[❯›»▶>]\s*)?\/[\w.:-]+(?:\s|$)/;
      while(start>0&&(row.test(lines[start-1])||edge(lines[start-1])||/^\s{8,}\S/.test(lines[start-1])))start--;
      selected=lines.findIndex((l,i)=>i>=start&&pointer.test(l)&&!prompt.test(l));
      if(selected<0)selected=tail.findIndex((l,i)=>i>=start&&inverse.test(l));
    }else{
      menu=scaleMenu(lines);
      if(menu)selected=menu.start;
      else{
        // Reverse video can stand in for a cursor. It also covers every line
        // of a wrapped option and marks a question tab, so try the cursor first.
        const marked=lines.findLastIndex((l,i)=>inverse.test(tail[i])&&l.trim()&&!legend(l));
        const arrow=lines.findLastIndex(l=>pointer.test(l));
        selected=arrow>=0&&lines.slice(arrow,marked).every(l=>l.trim())?arrow:Math.max(arrow,marked);
        if(selected>=0&&lines.slice(selected+1).some(l=>/^\s*[⏺●•]\s/.test(l)&&!effortLine.test(l)||shortcut.test(l.trim())||mode.test(l.trim())))return null;
        for(const row of [arrow,marked])if(row>=0&&!menu){
          menu=choiceMenu(lines,tail,row,expectModel,agent);
          if(menu)selected=row;
        }
      }
      if(menu){start=menu.start;selected=menu.choice.scale?-1:selected}
      else{
        // No reliable row mapping. Keep the CLI's own text and key controls.
        const hint=lines.findLastIndex(l=>!!legend(l));
        if(hint<0||hint<lines.length-4||hint<=selected)return null;
        start=selected<0?hint:selected;
        while(start&&option.test(lines[start-1]))start--;
        const edgeRow=agent==='Claude'?lines.findLastIndex(l=>/^▔{20,}$/.test(l)):-1;
        if(edgeRow>=0&&edgeRow<=start)start=edgeRow+1;
        else if(agent==='Codex'){
          while(start>0&&hint-start<40&&!/^(?:[›•■✗]|\s*Tip:|\s*Worked for \S)/.test(lines[start-1])&&!shortcut.test(lines[start-1].trim()))start--;
          while(start<hint&&!lines[start].trim())start++;
        }
        if(start===hint&&!/^(?:press )?enter to continue\b/i.test(lines[hint].trim()))return null;
      }
    }
    // Quoted CLI examples in a Markdown fence are never live controls.
    let fence='';
    for(let i=0;i<from+(menu?.sure??start);i++){
      const line=strip(raw[i]).replace(/^\s*[›❯●•⏺]\s+/,'').trim();
      if(fence){if(line===fence)fence=''}
      else fence=line.match(fences)?.[1]||'';
    }
    if(fence)return null;
    const body=raw.slice(0,from+(menu?.bodyEnd??start)).join('\n'),choice=menu?.choice;
    // The bridge compares this text with the pane again before every key.
    if(choice)choice.tail=plain.slice(menu.from).join('\n').replace(/^\n+/,'').trimEnd();
    return {rows:lines.slice(start),selected:selected<0?-1:selected-start,body,choice};
  }
  // Codex opens some menus in a window. Its input line stays in view, but the
  // cursor is not there. These rows are only shown: the terminal has the keys.
  function windowMenu(text,cursor){
    const raw=text.trimEnd().split('\n'),lines=raw.map(l=>strip(l).trimEnd());
    const input=lines.findLastIndex((l,i)=>/^[›»](?:\s|$)/.test(l)&&/^─{2,}/.test(lines[i-1])&&/^─{2,}/.test(lines[i+1]));
    if(input<0||cursor===input)return null;
    // The window covers the input line or floats above it. An older input line
    // in the scrollback has other text below.
    const covered=[lines[input-1],lines[input+1]].some(l=>/^─{2,} {2,}\S/.test(l));
    if(!covered&&lines.slice(input+2).filter(l=>l.trim()).length>3)return null;
    const last=lines.findLastIndex(l=>!shortcut.test(l.trim())&&!!legend(l)),left=last<0?0:lines[last].search(/\S/);
    let top=input-1;
    if(!covered){
      top=last;
      // Empty space or a line of the chat ends it at the top.
      for(let gap=0;top>0&&gap<3;top--){
        const l=lines[top-1];
        if(l.trim()&&(l.search(/\S/)<left-2||/^\s*(?:>_|[•■✗]|Tip:|Worked for)\s/.test(l)))break;
        gap=l.trim()?0:gap+1;
      }
    }
    if(last<0||!lines.slice(top,last).some(l=>/^\s+›\s/.test(l)))return {rows:[],selected:-1,body:raw.slice(0,input-1).join('\n')};
    const rows=lines.slice(top,last+1).map(l=>l.slice(Math.max(0,left-2)).replace(/\s+─{2,}$/,'')).filter(l=>l.trim());
    return {rows,selected:rows.findIndex(l=>/^\s*›\s/.test(l)),body:raw.slice(0,top).join('\n')};
  }
  // The agent waits at its own input line, so no menu is open.
  function atPrompt(text,agent,cursor){
    let lines=strip(text).trimEnd().split('\n').map(s=>s.trimEnd());
    if(agent==='Codex'){
      const row=lines[cursor];
      if(row===undefined)return false;
      // The list of agents can stay open on the left.
      if(/^[^│›»]*│/.test(row))lines=lines.map(l=>l.replace(/^[^│]*│ ?/,''));
      const at=lines.findLastIndex((l,i)=>i<=cursor&&/^[›»](?:\s|$)/.test(l)),below=lines.slice(at+1).map(l=>l.trim()).filter(Boolean);
      if(at<0||lines.slice(at+1,cursor+1).some(l=>rule.test(l.trim())))return false;
      if(below.length>14||!below.some(l=>shortcut.test(l)||modelInfo.test(l)))return false;
      // A list can sit right on top of the input line, with its keys last.
      const above=lines.slice(Math.max(0,at-3),at).findLast(l=>l.trim()&&!rule.test(l.trim()))||'';
      return !below.some(l=>!shortcut.test(l)&&legend(l))&&!(/^\s{2}/.test(above)&&legend(above));
    }
    // Claude rules off its input line, or draws a box around it.
    const from=Math.max(0,lines.length-40);
    for(let i=lines.length-1;i>from;i--){
      if(!/^\s*[─━╰][─━]{9,}/.test(lines[i]))continue;
      for(let j=i-1;j>=from&&!/^\s*[─━╭][─━]{2,}/.test(lines[j]);j--){
        const input=lines[j].match(/^\s*(?:│\s*)?[❯>!](?:\s+([^│]*)|$)/);
        if(input&&/^\s*[─━╭][─━]{2,}/.test(lines[j-1]||''))return !/^\/[\w.:-]*\s*$/.test(input[1]||'');
      }
      return false;
    }
    return false;
  }
  // Claude's /diff stays open beside the chat, down to the rule of its input line.
  function sidePanel(text){
    const lines=strip(text).trimEnd().split('\n'),at=lines.findLastIndex(l=>/^\s*❯/.test(l))-1;
    return at>4&&/^[─━]{40,}/.test(lines[at])&&lines.slice(at-5,at).every(l=>/^.{20,}│/.test(l));
  }
  const messages=(text,p)=>parseScreen(text,p).blocks;
  return {frame,atPrompt,sidePanel,modelName,modelLabel,applyModel,paint,anchor,restore,messages,renderMarkdown,interaction,commands,inlineMath};
})();
