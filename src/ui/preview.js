'use strict';
const FilePreview=(()=>{
  const dialog=el('dialog');dialog.id='filePreview';dialog.setAttribute('aria-labelledby','previewName');
  const top=el('div','previewHead'),heading=el('div','previewHeading'),nameText=el('b'),where=el('span');
  nameText.id='previewName';heading.append(nameText,where);
  const toggle=el('button','previewToggle'),save=el('button','previewSave'),exit=action('x',tr('关闭预览 · Esc','Close preview · Esc'),close);
  toggle.id='previewToggle';save.id='previewSave';save.append(icon('download'),tr('下载','Download'));
  exit.setAttribute('aria-label',tr('关闭预览','Close preview'));exit.autofocus=true;
  I18n.onChange(()=>{
    save.lastChild.data=tr('下载','Download');
    exit.title=tr('关闭预览 · Esc','Close preview · Esc');exit.setAttribute('aria-label',tr('关闭预览','Close preview'));
  });
  top.append(icon('file'),heading,toggle,save,exit);
  const body=el('div','scroll'),bottom=el('div','previewFoot'),info=el('span'),hint=el('span');
  body.id='previewBody';body.tabIndex=0;info.setAttribute('aria-live','polite');
  bottom.append(info,hint);dialog.append(top,body,bottom);document.body.append(dialog);
  let currentFile=null;
  const supports=name=>/\.(png|jpe?g|gif|webp|bmp|txt|pyw?|md|markdown)$/i.test(name);
  const valid=job=>currentFile===job&&dialog.open&&job.server===current&&job.tab===active&&
    job.server.online&&job.epoch===job.server.epoch;
  function clear(){
    currentFile=null;toggle.onclick=null;toggle.hidden=true;
    body.replaceChildren();body.className='scroll';info.textContent=hint.textContent='';
  }
  function close(){
    if(dialog.open)dialog.close();
    clear();
  }
  dialog.oncancel=e=>{e.preventDefault();close()};
  dialog.onclose=()=>{if(!dialog.open)clear()};
  save.onclick=()=>{
    const job=currentFile;
    if(!job||!valid(job))return;
    close();download(job.name,job.path);
  };
  function status(text){
    body.className='scroll previewMessage';body.replaceChildren(el('div','',text));
  }
  function textView(data){
    const {kind,text,size,truncated,encoding}=data;
    info.textContent=({text:'TXT',markdown:'Markdown',python:'Python'})[kind]+' · '+encoding+' · '+human(size);
    hint.textContent=truncated?tr('仅显示前 256 KB，下载可获取完整文件','Showing the first 256 KB. Download for the full file.'):tr('只读预览','Read-only preview');
    hint.classList.toggle('limited',truncated);
    if(!text.length){status(tr('文件为空','Empty file'));return}
    const python=kind==='python',md=kind==='markdown';
    let rich=md,article,pre;
    function draw(){
      body.scrollTop=body.scrollLeft=0;
      if(rich){
        if(!article)article=Reader.renderMarkdown(text);
        body.className='scroll previewArticle';body.replaceChildren(article);
        toggle.textContent=tr('查看原文','Source');
      }else{
        if(!pre){
          pre=el('pre');
          const code=el('code',python?'language-python':'',text);
          pre.append(code);
          if(python&&text.length<=150000&&hljs.getLanguage('python')){
            try{hljs.highlightElement(code)}catch{code.textContent=text}
          }
        }
        body.className='scroll '+(python?'previewPython':'previewText');
        body.replaceChildren(pre);toggle.textContent=tr('排版预览','Preview');
      }
    }
    toggle.hidden=!md;
    if(md)toggle.onclick=()=>{rich=!rich;draw()};
    draw();
  }
  async function imageView(job,first){
    const {mime,size,part,fingerprint}=first;
    if(!/^image\/(?:png|jpeg|gif|webp|bmp)$/.test(mime)||part!==589824||!(size>0&&size<=12*1024*1024))
      throw Error(tr('图片格式或大小不支持预览。','This image size or format cannot be previewed.'));
    const pieces=[first.data];
    info.textContent=mime.slice(6).toUpperCase()+' · '+human(size);
    // Each complete segment is a multiple of three bytes, so only the last
    // base64 segment can have padding. No local files or object URLs are needed.
    for(let offset=part;offset<size;offset+=3*part){
      if(!valid(job))return;
      hint.textContent=tr('正在读取 ','Loading ')+Math.round(100*offset/size)+'%';
      const group=[];
      for(let pos=offset;pos<Math.min(offset+3*part,size);pos+=part){
        group.push(rpc(job.server,'preview',{path:job.path,offset:pos,fingerprint}));
      }
      const batch=await Promise.all(group);
      for(const next of batch){
        if(next.fingerprint!==fingerprint||next.kind!=='image')throw Error(tr('远端图片已变化，请重新打开。','The remote image has changed. Reopen it to refresh.'));
        pieces.push(next.data);
      }
    }
    if(!valid(job))return;
    const img=new Image();img.alt=job.name;img.draggable=false;
    img.src='data:'+mime+';base64,'+pieces.join('');
    try{await img.decode()}catch{throw Error(tr('图片无法显示，请检查原图是否完整。','Cannot display this image. Check the original file.'))}
    if(!valid(job))return;
    hint.textContent=img.naturalWidth+' × '+img.naturalHeight+' px';
    body.className='scroll previewImage';
    body.replaceChildren(img);body.scrollTop=body.scrollLeft=0;
    const fits=img.naturalWidth<=body.clientWidth-40&&img.naturalHeight<=body.clientHeight-40;
    if(!fits){
      toggle.hidden=false;toggle.textContent=tr('实际大小','Actual size');
      img.className='zoomable';
      img.onclick=toggle.onclick=()=>{
        const full=body.classList.toggle('actual');
        toggle.textContent=full?tr('适应窗口','Fit to window'):tr('实际大小','Actual size');
        body.scrollTop=body.scrollLeft=0;
      };
    }
  }
  async function open(name,path){
    if(!current.online||!supports(name))return;
    clear();
    const job=currentFile={name,path,server:current,tab:active,epoch:current.epoch};
    nameText.textContent=name;nameText.title=name;
    where.textContent=job.server.name+' · '+short(path,job.server);where.title=path;
    info.textContent=tr('只读预览','Read-only preview');hint.classList.remove('limited');
    status(tr('正在读取远程文件…','Loading remote file…'));
    if(!dialog.open)dialog.showModal();
    body.focus({preventScroll:true});
    try{
      const data=await rpc(job.server,'preview',{path});
      if(!valid(job))return;
      if(data.kind==='image')await imageView(job,data);
      else textView(data);
    }catch(e){
      if(!valid(job))return;
      status(errorMessage(e));info.textContent=tr('无法预览','Preview unavailable');hint.textContent=tr('可下载到本地查看','Download to view locally');
    }
  }
  return {supports,open,close,showing:()=>dialog.open};
})();
