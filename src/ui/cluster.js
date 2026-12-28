'use strict';
const Cluster=(()=>{
  const area=$('cluster'),dialog=$('resourceDetail');
  let rendered=null;
  const dash='—';
  let views,statusNames,reasons,labels;
  function refreshLabels(){
    views={
      overview:tr('集群概览','Overview'),
      mine:tr('我的任务','My jobs'),
      queue:tr('全部队列','All jobs'),
      nodes:tr('节点资源','Nodes')
    };
    statusNames={
      PENDING:tr('排队中','Pending'),
      RUNNING:tr('运行中','Running'),
      COMPLETING:tr('收尾中','Completing'),
      CONFIGURING:tr('配置中','Configuring'),
      SUSPENDED:tr('已挂起','Suspended'),
      CANCELLED:tr('已取消','Canceled'),
      FAILED:tr('失败','Failed'),
      IDLE:tr('空闲','Idle'),
      ALLOCATED:tr('已分配','Allocated'),
      MIXED:tr('部分分配','Mixed'),
      DOWN:tr('离线','Down'),
      DRAIN:tr('排空中','Draining'),
      DRAINING:tr('排空中','Draining'),
      DRAINED:tr('已排空','Drained'),
      RESERVED:tr('预留','Reserved'),
      UNKNOWN:tr('未知','Unknown'),
      UP:tr('开放','Up'),
      INACTIVE:tr('停用','Inactive'),
      FAIL:tr('故障','Failed'),
      MAINT:tr('维护中','Maintenance'),
      NOT_RESPONDING:tr('未响应','Unresponsive'),
      POWERED_DOWN:tr('已关机','Powered down'),
      PLANNED:tr('已规划','Planned'),
      POWERING_UP:tr('启动中','Powering up'),
      POWERING_DOWN:tr('关闭中','Powering down'),
      INVALID_REG:tr('注册异常','Invalid registration'),
      FUTURE:tr('待启用','Future'),
      REBOOT_REQUESTED:tr('等待重启','Reboot pending'),
      REBOOT_ISSUED:tr('重启中','Rebooting')
    };
    reasons={
      Priority:tr('优先级','Priority'),
      Resources:tr('等待资源','Waiting for resources'),
      Dependency:tr('依赖未满足','Unmet dependency'),
      JobHeldUser:tr('用户挂起','Held by user'),
      ReqNodeNotAvail:tr('指定节点不可用','Requested node unavailable'),
      QOSMaxJobsPerUserLimit:tr('达到用户作业数上限','User job limit reached'),
      QOSMaxGRESPerUser:tr('达到用户资源上限','User resource limit reached'),
      PartitionTimeLimit:tr('超过分区时限','Partition time limit exceeded'),
      BeginTime:tr('等待启动时间','Waiting for start time'),
      Reservation:tr('等待预留资源','Waiting for reservation')
    };
    labels={
      IDLE:tr('空闲','Idle'),
      MIXED:tr('部分分配','Mixed'),
      ALLOCATED:tr('已分配','Allocated'),
      reserved:tr('受限','Restricted'),
      other:tr('其他','Other')
    };
    rendered=null;
  }
  refreshLabels();
  I18n.onChange(refreshLabels);
  const nice=v=>v===undefined||v===null||['','(null)','N/A','None','Unknown','UNLIMITED'].includes(v)?(v==='UNLIMITED'?tr('不限','Unlimited'):dash):String(v);
  const reason=j=>reasons[j.reason]||nice(j.reason);
  const count=(rows,state)=>rows.filter(j=>j.state===state).length;
  const mine=d=>d.jobs.filter(j=>j.mine);
  const fmt=n=>n==null?dash:Number(n).toLocaleString('en-US');
  const mem=n=>n==null?dash:n>=1048576?+(n/1048576).toFixed(2)+' TiB':+(n/1024).toFixed(1)+' GiB';
  const compactTime=t=>nice(t).replace('T',' ');
  const restricted=['DOWN','DRAIN','DRAINED','DRAINING','FAIL','FAILING','MAINT','NOT_RESPONDING','POWERED_DOWN','POWERING_UP','POWERING_DOWN','RESERVED','PLANNED','REBOOT_REQUESTED','REBOOT_ISSUED','BLOCKED','FUTURE','INVAL','INVALID_REG','COMPLETING'];
  const stateOf=n=>{
    const parts=n.state.toUpperCase().split('+');
    return parts.find(p=>restricted.includes(p))||parts[0];
  };
  const category=n=>{
    const k=stateOf(n);
    if(restricted.includes(k))return 'reserved';
    if(k==='IDLE'&&(n.used>0||n.allocated>0))return 'other';
    return ['IDLE','MIXED','ALLOCATED'].includes(k)?k:'other';
  };
  const modelOf=n=>n.model||(n.gpu===0?'CPU':n.gpu==null?tr('未知','Unknown model'):'GPU');
  const pct=(value,total)=>total?Math.max(0,Math.min(100,value*100/total)):0;
  function amounts(nodes,key,totalKey){
    let total=0,used=0,uncertain=0,missing=0;
    for(const n of nodes){
      if(n[totalKey]==null){missing++;continue}
      total+=n[totalKey];
      if(n[key]==null||n[key]>n[totalKey])uncertain+=n[totalKey];
      else used+=n[key];
    }
    return {total,used,uncertain,missing};
  }
  function rail(r){
    const b=el('span','rail');
    for(const [key,n] of [['actual',r.used],['uncertain',r.uncertain]]){
      if(!n)continue;
      const part=el('i',key);part.style.width=pct(n,r.total)+'%';b.append(part);
    }
    return b;
  }
  function quantity(r,format=fmt){
    if(!r.total&&r.missing)return dash;
    return (r.uncertain?'≥ ':'')+format(r.used)+' / '+format(r.total)+(r.missing?' *':'');
  }
  const units=(n,unit)=>fmt(n)+' '+unit+(n===1?'':'s');
  const nodeCount=n=>tr(n+' 台',units(n,'node'));
  const gpuCount=j=>tr(fmt(j.gpu)+' 张 '+(j.model||'GPU'),j.model?fmt(j.gpu)+' '+j.model:units(j.gpu,'GPU'));
  function hint(r){
    return [r.uncertain?tr('条纹部分的分配量未知','Stripes indicate unknown allocations'):'',r.missing?tr(r.missing+' 台节点未报告总量，已排除',units(r.missing,'node')+' excluded for missing capacity'):''].filter(Boolean).join(' · ');
  }
  function tag(state){
    const key=state.toUpperCase();
    let tone=['IDLE','RUNNING','UP'].includes(key)?'good':['PENDING','MIXED','DRAIN','DRAINING','CONFIGURING'].includes(key)?'wait':['DOWN','FAILED','FAIL','NOT_RESPONDING'].includes(key)?'bad':'';
    const b=el('span','clusterTag '+tone,statusNames[key]||nice(state));b.title=state;
    return b;
  }
  function meter(used,total,format=fmt){
    const box=el('div','utilBar');
    const label=el('span','',total===0?dash:format(used)+' / '+format(total));
    box.append(label);
    if(total)box.append(rail({used:used||0,total,uncertain:used==null?total:0}));
    return box;
  }
  function table(head,rows,blank){
    const wrap=el('div','dataTable scroll'),grid=el('table'),header=grid.createTHead().insertRow();
    for(const h of head)header.append(el('th','',h));
    const body=grid.createTBody();
    for(const [cols,open] of rows){
      const line=body.insertRow();
      for(const col of cols){
        const cell=line.insertCell();
        if(col instanceof Node)cell.append(col);
        else cell.textContent=nice(col);
        cell.title=col instanceof Node&&col.title?col.title:cell.textContent;
      }
      if(open){
        line.tabIndex=0;line.onclick=()=>{if(window.getSelection().isCollapsed)open()};
        line.onkeydown=e=>{if(e.key==='Enter'&&e.target===line)open()};
      }
    }
    wrap.append(grid);
    if(!rows.length)wrap.append(el('div','noData',blank||tr('当前没有匹配的记录','No matching records')));
    return wrap;
  }
  function detail(title,items,extra){
    dialog.replaceChildren(dialogHead(dialog,title));
    const dl=el('dl');
    for(const [k,v] of items)dl.append(el('dt','',k),el('dd','',nice(v)));
    dialog.append(dl);if(extra)dialog.append(extra);
    dialog.showModal();
  }
  function describeJobs(d){
    const lookup=new Map(d.nodes.map(n=>[n.name,n]));
    d.login=lookup.get(d.sshNode||d.host);
    const groups=new Map();
    for(const j of d.jobs){
      const pending=j.state==='PENDING';
      if(d.login&&onNode(j,d.login.name))j.here=true;
      if(pending){
        if(j.gpu==null&&j.cpuRequest)j.gpu=0;
        continue;
      }
      if(!j.count||!j.nodes||j.nodes.length>=512||nice(j.nodes)===dash)continue;
      let nodes=groups.get(j.nodes);
      if(!nodes){
        nodes=j.nodes.includes('[')?d.nodes.filter(n=>onNode(j,n.name)):j.nodes.split(',').map(k=>lookup.get(k)).filter(Boolean);
        groups.set(j.nodes,nodes);
      }
      if(nodes.length!==j.count)continue;
      const type=nodes[0]?.model;
      if(type&&!type.includes('/')&&nodes.every(n=>n.model===type&&n.gpu>0)){
        j.nodeModel=type;
        if(j.gpu>0&&!j.model)j.model=type;
      }
      if(j.gpu==null&&nodes.every(n=>n.gpu===0))j.gpu=0;
    }
    d.ownNodeCount=d.nodes.filter(n=>assigned(d).has(n.name)).length;
  }
  function jobSpec(j){
    const pending=j.state==='PENDING';
    const prefix=pending?tr('申请 ','Requested '):'';
    const cpu=j.cpu==null?'':tr(fmt(j.cpu)+' CPU',units(j.cpu,'CPU'));
    if(j.gpu===0)return [pending?tr('仅申请 CPU','CPU only'):tr('仅 CPU','CPU only'),cpu];
    if(j.gpu==null){
      if(j.nodeModel)return [j.nodeModel+tr(' 节点',' node'),tr('用卡数未报告','GPU count unavailable')];
      return [cpu||tr('资源未报告','Unavailable'),tr('GPU 信息未知','GPU details unknown')];
    }
    const text=prefix+gpuCount(j);
    return [text,j.model?'':pending?tr('型号未指定','Model not specified'):tr('型号未报告','Model not reported')];
  }
  function duration(value){
    const m=String(value).match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
    if(!m)return nice(value)===dash?'':nice(value);
    const [,d,h,min,sec]=m;
    if(+d)return +d+tr('天','d')+(+h?' '+Number(h)+tr('小时','h'):'');
    if(+h)return +h+tr('小时','h')+(+min?' '+Number(min)+tr('分','m'):'');
    return +min?+min+tr('分钟','m'):+sec+tr('秒','s');
  }
  function connectionInfo(s,d){
    const row=el('div','connectionInfo'),n=d?.login;
    const kind=n?.gpu===0?tr('仅 CPU','CPU only'):n?.gpu>0?(n.model||'GPU')+tr(' 节点',' node'):'';
    const label=(n?tr('SSH 所在节点 ','SSH node '):tr('SSH 主机 ','SSH host '))+s.machine+(kind?tr('（'+kind+'）',' ('+kind+')'):'');
    if(n){
      const host=textButton(label,()=>nodeDetail(n),'sshHost');
      host.title=tr('查看当前 SSH 连接所在节点及其作业','View the SSH node and its jobs');row.append(host);
    }else row.append(el('span','',label));
    if(d?.ownNodeCount){
      const own=textButton(tr('我的作业分布在 '+d.ownNodeCount+' 台节点','My jobs on '+units(d.ownNodeCount,'node')),()=>navigate(s,'nodes',{owned:true}),'myHosts');
      own.title=tr('查看我的作业所在的节点','Show nodes running my jobs');row.append(own);
    }
    return row;
  }
  function jobDetail(d,j){
    const block=el('div','controls'),id=textButton(tr('复制作业号','Copy job ID'),async()=>{
      try{await local('copy',{text:j.id});id.textContent=tr('已复制','Copied')}catch(e){id.textContent=tr('复制失败','Copy failed')}
    },'outline');
    block.append(id);
    if(j.state!=='PENDING'&&nice(j.nodes)!==dash)block.append(textButton(tr('查看分配节点','View assigned nodes'),()=>{
      dialog.close();navigate(current,'nodes',{hostList:j.nodes});
    },'primary'));
    const pending=j.state==='PENDING',spec=jobSpec(j);
    const info=[[tr('任务名称','Job name'),j.name],[tr('用户','User'),j.owner],[tr('状态','State'),statusNames[j.state]||j.state],[tr('分区','Partition'),j.part]];
    if(pending)info.push([tr('等待原因','Pending reason'),nice(reason(j))===dash?tr('暂未报告','Not reported'):reason(j)]);
    if(j.gpu===0)info.push([pending?tr('申请资源','Requested'):tr('作业资源','Resources'),spec[0]+(spec[1]?' · '+spec[1]:'')]);
    else{
      const gpu=j.gpu==null?tr('数量未报告','Count not reported')+(j.nodeModel?tr('（'+j.nodeModel+' 节点）',' ('+j.nodeModel+' node)'):''):
        gpuCount(j)+(j.model?'':tr('（'+spec[1]+'）',' ('+spec[1]+')'));
      const byNode=j.gpuSource==='node'&&j.count>1&&j.gpu>0&&j.gpu%j.count===0;
      info.push([pending?tr('申请 GPU','GPUs requested'):j.gpuSource==='total'?tr('已分配 GPU','GPUs allocated'):tr('作业 GPU','Job GPUs'),gpu+(byNode?tr('（每台 '+j.gpu/j.count+' 张）',' ('+j.gpu/j.count+' per node)'):'')]);
      if(j.cpu!=null)info.push([pending?tr('申请 CPU','CPUs requested'):tr('CPU 数量','CPUs'),fmt(j.cpu)]);
    }
    if(j.count!=null)info.push([pending?tr('申请节点','Nodes requested'):tr('节点数','Node count'),tr(j.count+' 台',fmt(j.count))]);
    if(!pending&&nice(j.nodes)!==dash)info.push([tr('运行节点','Assigned nodes'),j.nodes+(j.here?tr('（含当前 SSH 节点）',' (includes SSH node)'):'')]);
    if(!pending&&nice(j.elapsed)!==dash)info.push([tr('已运行','Elapsed'),duration(j.elapsed)+tr('（'+j.elapsed+'）',' ('+j.elapsed+')')]);
    if(nice(j.limit)!==dash)info.push([tr('时限','Time limit'),duration(j.limit)||nice(j.limit)]);
    if(nice(j.qos)!==dash)info.push([tr('服务等级','QoS'),j.qos]);
    const zone=d.timeZone?' '+d.timeZone:'';
    if(nice(j.submit)!==dash)info.push([tr('提交时间','Submitted'),compactTime(j.submit)+zone]);
    if(nice(j.start)!==dash)info.push([pending?tr('预计开始','Estimated start'):tr('开始时间','Started'),compactTime(j.start)+zone]);
    detail(tr('作业  ','Job ')+j.id,info,block);
  }
  function nodeDetail(n){
    const d=current.data,actions=el('div','controls');
    const copy=textButton(tr('复制节点名','Copy node name'),async()=>{
      try{await local('copy',{text:n.name});copy.textContent=tr('已复制','Copied')}catch{copy.textContent=tr('复制失败','Copy failed')}
    },'outline');
    actions.append(copy);
    const jobs=d.hasJobs?d.jobs.filter(j=>onNode(j,n.name)):[];
    if(jobs.length)actions.append(textButton(tr('查看关联作业 · ','View jobs · ')+jobs.length,()=>{
      dialog.close();navigate(current,'queue',{jobNode:n.name,resource:'all'});
    },'primary'));
    const info=[[tr('节点类型','Node type'),n.gpu===0?tr('仅 CPU','CPU only'):n.gpu>0?tr('GPU 计算节点','GPU compute node'):tr('计算节点','Compute node')],[tr('调度状态','Node state'),statusNames[stateOf(n)]||n.state],[tr('所属分区','Partitions'),n.parts.join(' · ')]];
    if(n===d.login)info.unshift([tr('当前位置','SSH node'),tr('SSH 连接及 tmux 所在的节点。作业由 Slurm 分配到本机或其他节点。','Your SSH connection and tmux run here. Slurm can assign jobs to this node or others.')]);
    if(n.gpu!==0)info.push([tr('GPU 型号','GPU model'),n.model],[tr('GPU 已分配 / 总数','GPUs allocated / total'),fmt(n.used)+' / '+fmt(n.gpu)]);
    info.push([tr('CPU 已分配 / 总数','CPUs allocated / total'),fmt(n.allocated)+' / '+fmt(n.cpus)],[tr('内存已分配 / 总量','Memory allocated / total'),mem(n.allocatedMem)+' / '+mem(n.mem)]);
    if(d.hasJobs){
      const own=jobs.filter(j=>j.mine),users=new Set(jobs.map(j=>j.owner)).size;
      if(jobs.length===1&&own.length===1)info.push([tr('可见作业','Visible jobs'),tr('我的作业 ','My job ')+own[0].id]);
      else info.push([tr('可见作业','Visible jobs'),tr(jobs.length+' 项，其中我的 '+own.length+' 项'+(users>1?' · '+users+' 位用户共用':''),units(jobs.length,'job')+' · '+own.length+' mine'+(users>1?' · '+units(users,'user'):''))]);
    }
    detail(n.name+(n===d.login?tr(' · 当前 SSH 节点',' · SSH node'):''),info,actions);
  }
  const locationCache=new WeakMap();
  function onNode(job,name){
    if(job.state==='PENDING'||!job.nodes||nice(job.nodes)===dash)return false;
    if(!job.nodes.includes('[')&&!job.nodes.includes(','))return job.nodes===name;
    if(!locationCache.has(job))locationCache.set(job,nodeMatcher(job.nodes));
    return locationCache.get(job)(name);
  }
  const assignedCache=new WeakMap();
  function assigned(d){
    if(!assignedCache.has(d)){
      const found=new Set(),groups=[];
      for(const job of mine(d)){
        if(job.state==='PENDING'||!job.nodes||nice(job.nodes)===dash)continue;
        if(job.nodes.includes('['))groups.push(job);
        else for(const name of job.nodes.split(','))found.add(name);
      }
      if(groups.length)for(const n of d.nodes){
        if(!found.has(n.name)&&groups.some(j=>onNode(j,n.name)))found.add(n.name);
      }
      assignedCache.set(d,found);
    }
    return assignedCache.get(d);
  }
  function nodeMatcher(expr){
    // Slurm hostlists can have several zero-padded numeric ranges per name.
    const labels=expr.split(/,(?![^\[]*\])/);
    const specs=labels.map(label=>{
      const tokens=label.split(/(\[[0-9,-]+\])/g);
      const groups=[];
      const pattern=tokens.map((part,i)=>{
        if(i%2===0)return part.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&');
        groups.push(part.slice(1,-1).split(',').map(seg=>seg.split('-')));return '(\\d+)';
      }).join('');
      return {re:new RegExp('^'+pattern+'$'),groups};
    });
    return name=>specs.some(({re,groups})=>{
      const hit=name.match(re);
      return hit&&groups.every((ranges,i)=>ranges.some(([a,b])=>+hit[i+1]>=+a&&+hit[i+1]<=+(b||a)&&(!a.startsWith('0')||a.length<=1||a.length===hit[i+1].length)));
    });
  }
  function section(label,actionLabel,actionFn){
    const row=el('div','sectionTitle');row.append(el('h3','',label));
    if(actionLabel)row.append(textButton(actionLabel,actionFn));return row;
  }
  function jobSummary(s,d){
    const box=el('section','viz jobsViz'),own=mine(d);
    const running=own.filter(j=>j.state==='RUNNING'),pending=count(own,'PENDING');
    const other=own.length-running.length-pending;
    const head=section(tr('我的任务','My jobs'),tr('全部','All'),()=>navigate(s,'mine',{}));
    box.append(head);
    if(!d.hasJobs){box.append(el('p','emptyChart',tr('队列数据不可用','Queue unavailable')));return box}
    const body=el('div','jobBody'),ring=textButton('',()=>navigate(s,'mine',{}),'jobRing');
    ring.setAttribute('aria-label',tr('查看我的全部 '+own.length+' 项任务','View my jobs ('+fmt(own.length)+')'));
    const arc=pct(running.length,own.length),end=arc+pct(pending,own.length);
    if(own.length)ring.style.background='conic-gradient(var(--running) '+arc+'%,var(--waiting) '+arc+'% '+end+'%,#909da9 '+end+'%)';
    const center=el('span');center.append(el('b','',fmt(own.length)),el('small','',tr('项任务',own.length===1?'job':'jobs')));ring.append(center);
    const links=el('div','jobKey');
    for(const [key,label,n] of [['RUNNING',tr('运行中','Running'),running.length],['PENDING',tr('排队中','Pending'),pending],['rest',tr('其他','Other'),other]]){
      if(!n&&key==='rest')continue;
      const link=textButton('',()=>navigate(s,'mine',{jobState:key}),'keyRowBtn');
      link.disabled=!n;link.dataset.state=key;
      link.append(el('i'),el('span','',label),el('b','',fmt(n)),icon('caret'));links.append(link);
    }
    const gpu=running.reduce((used,j)=>used+(j.gpu||0),0),unclear=running.some(j=>j.gpu==null);
    const cards=el('div','gpuKey');
    cards.append(el('span','',tr('我的 GPU','My GPUs')),el('b','',unclear?(gpu?'≥ '+fmt(gpu):dash):fmt(gpu)));
    cards.title=unclear?tr('部分运行作业未报告 GPU 数量','Some running jobs have no GPU count'):tr('运行作业合计分配的 GPU 数量','GPUs allocated to my running jobs');
    if(hasGpuMetric(d))links.append(cards);
    body.append(ring,links);box.append(body);return box;
  }
  function hasGpuMetric(d){
    return !d.hasNodes||!d.nodes.length||d.nodes.some(n=>n.gpu!==0)||d.jobs.some(j=>j.gpu>0);
  }
  function resources(s,d){
    const box=el('section','viz resourcesViz');
    box.append(section(tr('集群资源分配','Cluster allocation'),tr('节点详情','Nodes'),()=>navigate(s,'nodes',{})));
    if(!d.hasNodes||!d.nodes.length){box.append(el('p','emptyChart',d.hasNodes?tr('无可见节点','No visible nodes'):tr('节点数据不可用','Node data unavailable')));return box}
    for(const [name,key,total,format] of [['GPU','used','gpu',fmt],['CPU','allocated','cpus',fmt],[tr('内存','Memory'),'allocatedMem','mem',mem]]){
      if(total==='gpu'&&d.nodes.every(n=>n.gpu===0))continue;
      const r=amounts(d.nodes,key,total);
      const line=el('div','summaryLine'),row=el('div','summaryText');
      line.dataset.metric=total;
      const rate=r.total?(r.uncertain?'≥ '+Math.floor(pct(r.used,r.total)):Math.round(pct(r.used,r.total)))+'%':dash;
      row.append(el('b','',name),el('span','',quantity(r,format)),el('strong','',rate));
      line.append(row,rail(r));line.title=hint(r)||name+tr(' 已分配 / 总量',' allocated / total');
      box.append(line);
    }
    return box;
  }
  // Counts are Slurm allocations. Node state can be MIXED even if all cards are assigned.
  const gpuRestricted=n=>category(n)==='reserved'||!['IDLE','ALLOCATED','MIXED'].includes(stateOf(n));
  const hasSpareGpu=n=>n.gpu>0&&!gpuRestricted(n)&&n.used!=null&&n.used<n.gpu;
  function spare(s){
    if(!s.data?.nodes.length)return null;
    return s.data.nodes.filter(hasSpareGpu).reduce((sum,n)=>sum+n.gpu-n.used,0);
  }
  function gpuMap(s,d){
    const nodes=d.nodes.filter(n=>n.gpu>0);
    const byType=new Map();
    for(const n of nodes){
      const name=modelOf(n);
      if(!byType.has(name))byType.set(name,[]);
      byType.get(name).push(n);
    }
    const panels=[...byType.entries()].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]));
    if(!byType.has(s.gpuType))s.gpuType=panels[0][0];
    const mine=assigned(d),box=el('section','gpuMap');
    const types=el('div','gpuTypes scroll'),controls=el('div','gpuControls');
    const selectors=el('div','gpuFilters'),search=el('input','gpuSearch');
    const grid=el('div','gpuGrid'),more=el('div','gpuMore');
    search.type='search';search.spellcheck=false;search.placeholder=tr('搜索节点','Find a node');search.setAttribute('aria-label',search.placeholder);
    search.value=s.gpuQuery||'';
    const modes=[['all',tr('全部','All'),()=>true],['spare',tr('有余卡','Free GPUs'),hasSpareGpu],['own',tr('我的','Mine'),n=>mine.has(n.name)]];
    const typeButtons=[];
    for(const [model,ns] of panels){
      const r=amounts(ns,'used','gpu');
      const b=textButton('',()=>{
        if(s.gpuType===model)return;
        s.gpuType=model;s.gpuQuery=search.value='';s.gpuLimit=0;draw();
      },'gpuType');
      const line=el('span','typeTop');line.append(el('b','',model),el('small','',nodeCount(ns.length)));
      const limited=ns.reduce((sum,n)=>sum+(gpuRestricted(n)&&n.used!=null?n.gpu-n.used:0),0);
      const total=el('span','typeTotal',r.uncertain?tr('已知分配 '+fmt(r.used)+' 张 · '+fmt(r.uncertain)+' 张未知',fmt(r.used)+' allocated · '+fmt(r.uncertain)+' unknown'):tr('已分配 '+fmt(r.used)+' / '+fmt(r.total)+' 张',fmt(r.used)+' / '+fmt(r.total)+' allocated'));
      if(limited)total.append(el('span','limitedNote',' · '+fmt(limited)+tr(' 张受限',' restricted')));
      b.append(line,rail(r),total);b.title=model+' · '+total.textContent;b.dataset.model=model;
      typeButtons.push(b);types.append(b);
    }
    for(const [key,label] of modes){
      const btn=textButton(label,()=>{s.gpuFilter=key;s.gpuLimit=0;draw()});
      btn.dataset.filterGpu=key;
      if(key==='spare')btn.title=tr('有未分配 GPU，排除离线、预留、维护等受限节点。实际调度还需满足分区和配额。','Nodes with free GPUs, excluding restricted nodes. Partition and quota rules still apply.');
      if(key==='own')btn.title=tr('有我的作业的节点','Nodes running my jobs');
      btn.append(el('small'));selectors.append(btn);
    }
    controls.append(selectors,search);
    const guide=el('div','gpuGuide');
    guide.append(el('span','',tr('每台节点 · 已分配 / 总卡数','Allocated / total per node')),el('span','legendUsed',tr('已分配','Allocated')),el('span','legendLeft',tr('未分配','Free')));
    box.append(types,controls,guide,grid,more);
    function card(n){
      const limited=gpuRestricted(n);
      const unknown=n.used==null;
      const caption=(unknown?'?':n.used)+'/'+n.gpu;
      const state=statusNames[stateOf(n)]||n.state;
      const item=textButton('',()=>nodeDetail(n),'gpuNode'+(limited?' limited':'')+(unknown?' unknown':''));
      const row=el('span','gpuNodeName');
      row.append(el('span','',n.name));
      if(mine.has(n.name))row.append(el('i','',tr('我','me')));
      row.append(el('b','',caption));item.append(row);
      const strip=el('span','gpuStrip');
      if(unknown)strip.classList.add('noReading');
      else if(n.gpu<=16){
        for(let i=0;i<n.gpu;i++)strip.append(el('i',i<n.used?'taken':''));
      }else{
        strip.classList.add('dense');
        const fill=el('i','taken');fill.style.width=pct(n.used,n.gpu)+'%';strip.append(fill);
      }
      item.append(strip);
      if(unknown||limited)item.append(el('small','nodeWarning',[limited?state:'',unknown?tr('分配未知','Unknown allocation'):''].filter(Boolean).join(' · ')));
      item.title=[n.name,modelOf(n),unknown?tr('分配量未知','Unknown allocation'):tr('已分配 '+n.used+' 张，未分配 '+(n.gpu-n.used)+' 张',n.used+' allocated, '+(n.gpu-n.used)+' free'),state,mine.has(n.name)?tr('有我的作业','Running my jobs'):''].filter(Boolean).join(' · ');
      item.setAttribute('aria-label',item.title);
      return item;
    }
    function draw(){
      const selected=s.gpuType;
      for(const b of typeButtons)b.setAttribute('aria-pressed',b.dataset.model===selected);
      const query=search.value.trim().toLowerCase();
      const list=byType.get(selected).filter(n=>!query||n.name.toLowerCase().includes(query));
      const filter=s.gpuFilter||'all';
      for(const [i,[key,,test]] of modes.entries()){
        const b=selectors.children[i];b.setAttribute('aria-pressed',filter===key);
        const total=list.filter(test).length;
        b.firstElementChild.textContent=tr(total+' 台',fmt(total));
      }
      const match=modes.find(([key])=>key===filter)[2];
      const selectedNodes=list.filter(match);
      const compare=new Intl.Collator(undefined,{numeric:true}).compare;
      selectedNodes.sort((a,b)=>Number(gpuRestricted(a))-Number(gpuRestricted(b))||compare(a.name,b.name));
      grid.replaceChildren();more.replaceChildren();
      function append(from,to){
        const frag=document.createDocumentFragment();
        for(const n of selectedNodes.slice(from,to))frag.append(card(n));
        grid.append(frag);more.replaceChildren();
        if(to<selectedNodes.length)more.append(textButton(tr('显示更多节点（还剩 '+(selectedNodes.length-to)+' 台）','Show more nodes ('+(selectedNodes.length-to)+' left)'),()=>{
          s.gpuLimit=to+120;append(to,s.gpuLimit);
        }));
      }
      append(0,s.gpuLimit||120);
      if(!selectedNodes.length){
        const message=query?tr('没有匹配的节点','No matching nodes'):filter==='own'?tr('当前型号下没有查到你的作业','No jobs of yours on this model'):tr('没有查到有余卡的正常节点','No unrestricted nodes with free GPUs');
        more.append(el('p','',message),textButton(tr('显示全部','Show all'),()=>{s.gpuQuery=search.value='';s.gpuFilter='all';draw()}));
      }
    }
    search.oninput=()=>{s.gpuQuery=search.value;s.gpuLimit=0;draw()};
    draw();
    return box;
  }
  function overview(s,d,area){
    const hasGPU=d.hasNodes&&d.nodes.some(n=>n.gpu>0);
    const charts=el('div','charts');
    charts.append(jobSummary(s,d),resources(s,d));
    area.append(charts);
    if(d.nodes.some(n=>n.gpu==null||n.cpus==null||n.mem==null||n.allocated==null||n.allocatedMem==null||(n.gpu&&n.used==null))){
      area.append(el('p','clusterNote',tr('* 总量缺失的节点未计入对应资源。条纹表示分配量未知，≥ 表示已知下限。','* Totals exclude nodes with missing capacity. Stripes indicate unknown allocations. ≥ marks a lower bound.')));
    }
    let into=area;
    if(hasGPU){
      const map=gpuMap(s,d);area.append(map);
      const strip=map.querySelector('.gpuTypes'),selected=strip.querySelector('[aria-pressed="true"]');
      strip.scrollLeft=Math.max(0,selected.getBoundingClientRect().right-strip.getBoundingClientRect().right+1);
      const details=el('details','moreStats');
      details.append(el('summary','',tr('分区与队列','Partitions and queues')));
      details.open=!!s.showStats;
      details.ontoggle=()=>{if(details.isConnected)s.showStats=details.open};
      area.append(details);into=details;
    }
    if(!hasGPU&&d.hasNodes&&d.nodes.length){
      into.append(section(tr('计算节点','Compute nodes'),tr('查看全部节点 →','All nodes →'),()=>navigate(s,'nodes',{})));
      const first=d.nodes.slice(0,120);
      into.append(table([tr('节点','Node'),tr('状态','State'),tr('CPU 分配','CPU allocation'),tr('内存分配','Memory allocation')],first.map(n=>[[n.name,tag(stateOf(n)),meter(n.allocated,n.cpus),meter(n.allocatedMem,n.mem,mem)],()=>nodeDetail(n)])));
    }
    const parts=d.parts.map(p=>{
      const nodes=d.nodes.filter(n=>n.parts.includes(p.name));
      const jobs=d.jobs.filter(j=>j.part.split(',').includes(p.name));
      const r=amounts(nodes,'used','gpu');
      const models=[...new Set(nodes.map(n=>n.model).filter(Boolean))].join(' · ');
      const name=el('div','partCell');name.append(el('b','',p.name+(p.default?' *':'')),el('small','',models));
      const counts=el('div','partJobs');
      for(const state of ['RUNNING','PENDING']){
        const n=count(jobs,state),b=textButton(d.hasJobs?fmt(n):dash,e=>{
          e.stopPropagation();navigate(s,'queue',{part:p.name,jobState:state});
        });
        b.dataset.state=state;b.prepend(el('i'));b.title=p.name+' · '+statusNames[state];b.setAttribute('aria-label',b.title+' '+b.textContent);counts.append(b);
      }
      const gpu=el('div','utilBar');
      gpu.append(el('span','',!d.hasNodes?dash:r.total||r.missing?quantity(r):tr('无 GPU','No GPUs')));
      if(r.total)gpu.append(rail(r));
      if(r.total&&!r.uncertain&&!r.missing)gpu.title=tr('未分配 '+fmt(r.total-r.used)+' 张 GPU',units(r.total-r.used,'GPU')+' free');
      else gpu.title=hint(r);
      return [[name,tag(p.status),d.hasNodes?nodes.length:null,gpu,counts],()=>navigate(s,'nodes',{part:p.name})];
    });
    into.append(section(hasGPU?tr('分区明细','Partitions'):tr('分区与队列','Partitions and queues'),tr('查看全部作业 →','All jobs →'),()=>navigate(s,'queue',{})),
      table([tr('分区','Partition'),tr('状态','State'),tr('节点','Nodes'),tr('GPU 分配','GPU allocation'),tr('运行 / 排队','Running / pending')],parts,tr('当前无可见分区','No visible partitions')),
      el('p','clusterNote',tr('分区可能重叠，集群总量已去重。空闲节点仍可能受分区或配额限制。','Totals count each node once across overlapping partitions. Partition and quota rules may limit access to idle nodes.')));
  }
  // Slurm can report several GRES types per row. A missing count is not zero.
  function resourceTypes(row){
    if(row.gpu===0)return [];
    return (row.model||row.nodeModel||'').split('/').map(v=>v.trim().toUpperCase()).filter(Boolean);
  }
  function resourcePicker(s,d,isNodes,source,draw){
    const menu=el('select','resourcePicker');
    menu.setAttribute('aria-label',tr('资源筛选','Resource filter'));
    const types=source.map(resourceTypes);
    const models=[...new Set(types.flat())].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    const canFilter=d.nodes.some(n=>n.gpu>0)||d.jobs.some(j=>j.gpu>0);
    const initial=!isNodes&&canFilter?'hideCpu':'all';
    const value=s.resource||initial;
    const add=(parent,key,label)=>{
      const option=el('option','',label);option.value=key;parent.append(option);
    };
    add(menu,'all',tr('全部资源','All resources'));
    if(!isNodes)add(menu,'hideCpu',tr('隐藏纯 CPU','Hide CPU-only'));
    add(menu,'gpu',tr('仅 GPU','With GPUs'));
    add(menu,'cpu',tr('仅 CPU','CPU only'));
    if(source.some(r=>r.gpu==null)||value==='unknown')add(menu,'unknown',tr('用卡数未知','Unknown GPU count'));
    if(source.some((r,i)=>r.gpu>0&&!types[i].length)||value==='unspecified')add(menu,'unspecified',tr('GPU 型号未报','Unknown model'));
    if(value.startsWith('type:')&&!models.includes(value.slice(5)))models.push(value.slice(5));
    if(models.length){
      const group=el('optgroup');group.label=tr('GPU 型号','GPU model');
      for(const name of models)add(group,'type:'+name,name);
      menu.append(group);
    }
    menu.value=value;
    function change(key){
      menu.value=key;s.resource=key;menu.title=tr('资源筛选 · ','Resource filter · ')+menu.selectedOptions[0].textContent;
      draw();
    }
    menu.title=tr('资源筛选 · ','Resource filter · ')+menu.selectedOptions[0].textContent;
    menu.onchange=()=>change(menu.value);
    function matches(row,i){
      switch(menu.value){
        case 'all':return true;
        case 'hideCpu':return row.gpu!==0;
        case 'cpu':return row.gpu===0;
        case 'gpu':return row.gpu>0;
        case 'unknown':return row.gpu==null;
        case 'unspecified':return row.gpu>0&&!types[i].length;
        default:return types[i].includes(menu.value.slice(5));
      }
    }
    return {menu,matches,showAll:()=>change('all')};
  }
  function filters(s,d,into,isNodes){
    const bar=el('div','resourceFilter'),target=el('div','tableTarget');
    const input=el('input');input.type='search';input.value=s.query||'';input.spellcheck=false;
    input.placeholder=isNodes?tr('搜索节点或型号','Node or model'):tr('搜索作业、用户、节点或原因','Job, user, node or reason');
    input.setAttribute('aria-label',input.placeholder);
    const select=(label,entries,key)=>{
      const b=el('select');b.setAttribute('aria-label',label);
      if(s[key]&&!entries.some(([v])=>v===s[key]))entries.push([s[key],statusNames[s[key]]||s[key]]);
      for(const [v,name] of [['',label],...entries]){
        const opt=el('option','',name);opt.value=v;b.append(opt);
      }
      b.value=s[key]||'';
      b.onchange=()=>{s[key]=b.value;draw()};bar.append(b);
    };
    if(s.origin){
      const prev=s.origin;
      const back=textButton(tr('返回','Back to ')+views[prev],()=>navigate(s,prev),'backLink');into.append(back);
    }
    bar.append(input);
    select(tr('全部分区','All partitions'),d.parts.map(p=>[p.name,p.name]),'part');
    const source=isNodes?d.nodes:s.page==='mine'?mine(d):d.jobs;
    const states=[...new Set(source.map(j=>isNodes?stateOf(j):j.state))];
    const options=states.map(k=>[k,statusNames[k]||k]);
    if(isNodes){
      if(d.nodes.some(n=>n.gpu>0)||s.jobState==='spare')options.unshift(['spare',tr('有余卡','Free GPUs')]);
      for(const k of ['IDLE','MIXED','ALLOCATED']){
        const entry=options.find(o=>o[0]===k);
        if(entry)entry[0]='group:'+k;
      }
      options.push(['group:reserved',tr('受限节点','Restricted nodes')],['group:other',tr('其他节点','Other nodes')]);
      if(s.jobState?.startsWith('group:')&&!options.some(([v])=>v===s.jobState))options.push([s.jobState,labels[s.jobState.slice(6)]]);
    }else if(s.jobState==='rest')options.push(['rest',tr('其他状态','Other states')]);
    select(tr('全部状态','All states'),options,'jobState');
    const resources=resourcePicker(s,d,isNodes,source,draw);
    bar.append(resources.menu);
    bar.append(textButton(tr('重置','Reset'),()=>navigate(s,s.page,{})));
    input.oninput=()=>{s.query=input.value;draw()};
    into.append(bar);
    const chip=s.hostList?tr('作业节点  ','Job nodes · ')+s.hostList:s.jobNode?tr('节点  ','Node · ')+s.jobNode:s.owned?tr('有我的作业的节点','Nodes running my jobs'):'';
    if(chip)into.append(textButton(chip+'  ×',()=>{
      s.hostList='';if(s.jobNode)s.resource='';s.jobNode='';s.owned=false;rendered=null;paint();
    },'nodeChip'));
    into.append(target);
    const hosts=s.hostList?nodeMatcher(s.hostList):null;
    const search=source.map(row=>(isNodes?[row.name,modelOf(row),row.parts]:[row.id,row.name,row.part,row.nodes,row.owner,row.reason,reason(row),...jobSpec(row),row.nodeModel,row.here?tr('当前 SSH 节点','SSH node'):'']).join(' ').toLowerCase());
    function draw(){
      const words=(s.query||'').toLowerCase().trim().split(/\s+/);
      let hiddenCpu=0;
      const filtered=source.filter((row,i)=>{
        if(s.part&&!(isNodes?row.parts:row.part.split(',')).includes(s.part))return false;
        const k=s.jobState;
        if(k){
          if(isNodes&&k==='spare'){
            if(!hasSpareGpu(row))return false;
          }else if(isNodes){
            if(k.startsWith('group:')?category(row)!==k.slice(6):stateOf(row)!==k)return false;
          }else if(k==='rest'?['PENDING','RUNNING'].includes(row.state):row.state!==k)return false;
        }
        if(hosts&&!hosts(row.name))return false;
        if(s.owned&&!assigned(d).has(row.name))return false;
        if(s.jobNode&&!onNode(row,s.jobNode))return false;
        if(!words.every(w=>search[i].includes(w)))return false;
        if(resources.menu.value==='hideCpu'&&row.gpu===0)hiddenCpu++;
        return resources.matches(row,i);
      });
      const result=filtered.slice(0,500);
      const note=el('div','rowCount',tr(filtered.length+' 条',units(filtered.length,'result'))+(filtered.length>500?tr('，只展示前 500 条，请缩小筛选范围',' · Showing the first 500. Refine your filters to see more.'):''));
      if(hiddenCpu)note.append(tr(' · 已隐藏 '+hiddenCpu+' 条纯 CPU 作业',' · '+units(hiddenCpu,'CPU-only job')+' hidden'),textButton(tr('显示全部','Show all'),resources.showAll,'showAllResources'));
      else note.append(tr(' · 点击查看详情',' · Click for details'));
      if(isNodes){
        const rows=result.map(n=>[[n===d.login?el('b','hereNode',n.name+' · SSH'):n.name,tag(stateOf(n)),modelOf(n),meter(n.used,n.gpu),
          meter(n.allocated,n.cpus),meter(n.allocatedMem,n.mem,mem),n.parts.join(', ')],()=>nodeDetail(n)]);
        target.replaceChildren(note,table([tr('节点','Node'),tr('状态','State'),tr('型号','Model'),tr('GPU 分配','GPU allocation'),tr('CPU 分配','CPU allocation'),tr('内存分配','Memory allocation'),tr('分区','Partition')],rows,d.hasNodes?tr('无匹配节点','No matching nodes'):tr('节点数据不可用','Node data unavailable')));
      }else{
        const rows=result.map(j=>{
          const first=el('div','partCell'),status=el('div','jobStatus');
          first.append(el('b','',j.name),el('small','',j.id+'  ·  '+(j.mine?tr('我','me'):j.owner)));
          status.append(tag(j.state));
          const pending=j.state==='PENDING',spec=el('div','partCell jobResource'),location=el('div','partCell jobLocation');
          if(!pending&&duration(j.elapsed))status.append(el('small','',duration(j.elapsed)));
          const [main,sub]=jobSpec(j);
          spec.append(el('b','',main),el('small','',sub));spec.title=[main,sub].filter(Boolean).join(' · ');
          if(pending){
            location.append(el('span','',nice(reason(j))===dash?tr('等待调度','Awaiting scheduling'):reason(j)));
            if(nice(j.start)!==dash)location.append(el('small','',tr('预计 ','Est. ')+compactTime(j.start)));
          }else{
            const host=j.count>1?tr(fmt(j.count)+' 台节点',units(j.count,'node')):nice(j.nodes)===dash?tr('未报告节点','Node not reported'):j.nodes;
            location.append(el('span','',host));
            if(j.here)location.append(el('small','hereNode',j.count>1?tr('含当前 SSH 节点','Includes SSH node'):tr('当前 SSH 节点','SSH node')));
            location.title=j.nodes;
          }
          return [[first,status,j.part,spec,location],()=>jobDetail(d,j)];
        });
        target.replaceChildren(note,table([tr('作业 / 用户','Job / user'),tr('状态 / 已运行','State / elapsed'),tr('分区','Partition'),tr('资源','Resources'),tr('运行节点 / 等待原因','Nodes / pending reason')],rows,hiddenCpu?tr('符合条件的作业都只使用 CPU','All matching jobs are CPU only'):d.hasJobs?tr('当前没有匹配的作业','No matching jobs'):tr('队列数据不可用','Queue unavailable')));
      }
    }
    draw();
  }
  const criteria=['part','query','jobState','resource','hostList','owned','jobNode'];
  function savePosition(s){
    if(!s||rendered!==s)return;
    const table=area.querySelector('.tableTarget .dataTable');
    s.position={top:area.scrollTop,row:table?.scrollTop||0,col:table?.scrollLeft||0};
  }
  function recent(s){
    const valid=t=>t&&t.server===s&&!t.missing&&tabs.includes(t);
    return valid(s.recentTab)?s.recentTab:tabs.filter(valid).at(-1);
  }
  function resume(){
    const t=recent(current);
    if(!t||area.hidden)return false;
    selectTab(t);return true;
  }
  function homeBtn(s){
    const back=$('backToPane');if(!back)return;
    const t=recent(s);
    back.hidden=!t;
    if(t){
      const label=t.label||t.pane.session;
      back.title=tr('返回 ','Back to ')+label+' · Ctrl+Tab';
      back.querySelector('span').textContent=label;
    }
  }
  function navigate(s,page,options){
    savePosition(s);
    const pages=s.pages||(s.pages=Object.create(null));
    const prev=s.page;
    if(prev){
      const saved={position:s.position};
      for(const k of criteria)saved[k]=s[k];
      pages[prev]=saved;
    }
    if(options&&prev!==page)s.origin=prev;
    else if(prev!==page)s.origin=null;
    Object.assign(s,{page,query:'',part:'',resource:'',jobState:'',hostList:'',owned:false,jobNode:'',position:null},options||pages[page]||{});
    rendered=null;
    if(active||!$('files').hidden)activate(null,s);else paint();
  }
  function show(){
    if(active)activate(null,current);
    else navigate(current,'overview');
  }
  function paint(){
    const s=current,enabled=s.online&&s.slurm;
    const d=s.data,show=enabled&&!active;
    if(rendered&&(!show||rendered!==s))savePosition(rendered);
    $('overview').hidden=!enabled;
    $('overview').classList.toggle('chosen',show);
    $('quickJobs').textContent=enabled&&d?.hasJobs?count(mine(d),'RUNNING')+tr(' 运行 · ',' running · ')+count(mine(d),'PENDING')+tr(' 排队',' pending'):enabled&&s.loading?tr('查询中','Loading…'):'Slurm';
    document.querySelector('main>header').hidden=show;
    area.hidden=!show;
    if(!show){
      if(rendered){area.replaceChildren();area.snapshot=null;rendered=null}
      return;
    }
    $('blank').hidden=true;
    s.page=s.page||'overview';
    if(rendered===s&&area.dataset.view===s.page&&area.snapshot===d&&area.lastError===s.loadError){
      const reload=$('updateCluster');if(reload)reload.disabled=!!s.loading;
      const add=area.querySelector('.clusterHead .primary');if(add)add.disabled=!s.tmux;
      homeBtn(s);return;
    }
    if(rendered===s&&area.snapshot)savePosition(s);
    const old=area.querySelector('.resourceFilter input,.gpuSearch'),focus=old&&document.activeElement===old;
    const cursor=focus?old.selectionStart:0;
    rendered=s;area.dataset.view=s.page;area.snapshot=d;area.lastError=s.loadError;
    area.replaceChildren();
    const header=el('div','clusterHead'),heading=el('div');
    heading.append(el('h2','',s.name+tr('  /  集群看板','  /  Cluster')),connectionInfo(s,d));
    const reload=action('reload',tr('刷新调度数据','Refresh Slurm data'),()=>load(s));reload.id='updateCluster';reload.disabled=!!s.loading;
    const back=textButton('',resume,'resume');back.id='backToPane';back.append(icon('terminal'),el('span'));
    const add=textButton(tr('新建会话','New session'),createModal,'primary');add.prepend(icon('plus'));add.disabled=!s.tmux;
    const files=action('folder',tr('远程文件','Remote files'),()=>$('showFiles').click());files.id='clusterFiles';
    header.append(heading,back,reload,files,add);area.append(header);homeBtn(s);
    const nav=el('div','resourceNav');
    for(const [key,label] of Object.entries(views)){
      const b=textButton(label,()=>navigate(s,key),s.page===key?'chosen':'');b.dataset.page=key;nav.append(b);
    }
    if(d)nav.append(el('span','updateTime',tr('Slurm · ','Slurm · Updated ')+new Date(d.at*1000).toLocaleTimeString(I18n.en?'en-GB':'zh-CN',{hour12:false})+tr(' 更新','')));
    area.append(nav);
    if(s.loadError)area.append(el('div','clusterError',s.loadError+(d?tr(' · 以下为上次成功读取的数据。',' · Showing the last successful update.'):'')));
    if(!d){if(!s.loadError)area.append(el('div','loadingData',tr('正在读取 Slurm 队列和节点…','Loading Slurm jobs and nodes…')));return}
    if(d.errors.length)area.append(el('div','clusterError',d.errors.join('\n')));
    if(s.page==='overview')overview(s,d,area);
    else filters(s,d,area,s.page==='nodes');
    area.append(el('p','clusterNote',tr('每分钟刷新 · 资源按 Slurm 分配量统计 · 作业数组可能合并显示','Updates every minute · Slurm allocations · Job arrays may be grouped')));
    area.scrollTop=s.position?.top||0;
    const grid=area.querySelector('.tableTarget .dataTable');
    if(grid){grid.scrollTop=s.position?.row||0;grid.scrollLeft=s.position?.col||0}
    if(focus){
      const field=area.querySelector('.resourceFilter input,.gpuSearch');
      if(field){field.focus({preventScroll:true});field.setSelectionRange(cursor,cursor)}
    }
  }
  async function load(s){
    if(s.loading||!s.online||!s.slurm)return;
    s.loading=true;const epoch=s.epoch;
    if(current===s)paint();
    try{
      const data=await rpc(s,'slurm');
      if(s.epoch!==epoch)return;
      describeJobs(data);s.data=data;s.loadError='';s.loadedAt=Date.now();
    }catch(e){if(s.epoch===epoch){s.loadError=errorMessage(e);s.loadedAt=Date.now()}}
    finally{if(s.epoch===epoch){s.loading=false;if(current===s)paint()}}
  }
  function reset(s){
    if(current===s&&dialog.open)dialog.close();
    s.data=null;s.loading=false;s.loadError='';s.slurm=false;s.loadedAt=0;
  }
  function update(){
    if(document.hidden)return;
    for(const s of Object.values(servers))if(s.online&&s.slurm&&Date.now()-s.loadedAt>=60000)load(s);
  }
  $('overview').onclick=show;
  document.addEventListener('keydown',e=>{
    if(mod(e)&&!e.shiftKey&&!e.altKey&&e.code==='KeyF'&&!area.hidden&&$('files').hidden&&!modalOpen()){
      const input=area.querySelector('.resourceFilter input,.gpuSearch');
      if(input){e.preventDefault();input.focus();input.select()}
    }
  });
  setInterval(update,10000);
  document.addEventListener('visibilitychange',update);
  return {paint,reset,load,navigate,resume,spare};
})();
