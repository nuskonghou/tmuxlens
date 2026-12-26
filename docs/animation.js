// A tiny offline pixel scene. All distances are in logical pixels.
(() => {
 const canvas=$('sprite'), g=canvas.getContext('2d',{alpha:false}), toggle=$('play');
 const mint='#4dfbc3',deep='#0c3d36',ink='#102e35',aqua='#00bc95',cream='#fffcd6',white='#ffffff',gold='#ffbf35';
 const snap=Math.round, unit=v=>Math.min(1,Math.max(v,0)), tween=(x,a,b)=>unit((x-a)/(b-a));
 const box=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(snap(x),snap(y),snap(w),snap(h))};
 function disc(x,y,r,c){
   r=snap(r);
   for(let i=-r;i<=r;i++){
     const d=snap(Math.sqrt(r*r-i*i)); box(x-d,y+i,2*d+1,1,c);
   }
 }
 function gem(x,y,r,c){if(r>0){box(x-r,y,r*2+1,1,c);box(x,y-r,1,r*2+1,c);if(r>=3)box(x-1,y-1,3,3,c)}}
 function oval(x,y,w,h,c){
   box(x-w+3,y-h,2*w-6,2*h+1,c);box(x-w,y-h+1,2*w,2*h-1,c)
 }
 // Five-by-seven capitals to keep the lettering crisp at every scale.
 const abc={
 A:'0e11111f111111',B:'1e11111e11111e',C:'0f10101010100f',D:'1e11111111111e',E:'1f10101e10101f',
 F:'1f10101e101010',G:'0f10101711110f',H:'1111111f111111',I:'0e04040404040e',J:'0702020212120c',
 K:'11121418141211',L:'1010101010101f',M:'111b1515111111',N:'11191915131311',O:'0e11111111110e',
 P:'1e11111e101010',Q:'0e11111115120d',R:'1e11111e141211',S:'0f10100e01011e',T:'1f040404040404',
 U:'1111111111110e',V:'11111111110a04',W:'11111115151b11',X:'11110a040a1111',Y:'11110a04040404',
 Z:'1f01020408101f','!':'04040404040004','.':'00000000000606','-':'0000000e000000'
 };
 function label(s,cx,y,scale,c,b=0){
   const left=cx-(s.length*6-1)*scale/2;
   for(let k=0;k<s.length;k++){
    if(!abc[s[k]])continue;
    for(let j=0;j<7;j++){
     const row=parseInt(abc[s[k]].slice(j*2,j*2+2),16);
     for(let i=0;i<5;i++) if(row & (16>>i))box(left+(k*6+i)*scale-b,y+j*scale-b,scale+b*2,scale+b*2,c);
    }
   }
 }
 function sky(w,h,f,t){
   box(0,0,w,h,'#dcf4ed');
   box(0,18,w,h-18,'#e4f7ed');box(0,37,w,h-37,'#edf9eb');
   disc(w*.32,31,16,'#fffae1');disc(w*.32,31,12,'#ffedac');
   for(let i=0;i<7;i++){
    const x=((i*139+37+t*1.8)%(w+80))-40, y=10+(i*23%39);
    box(x,y,36,2,'#fafff8');box(x+5,y-3,25,4,'#fafff8');box(x+11,y-6,13,3,'#fafff8');box(x+39,y,4,2,white);
   }
   for(let i=0;i<w;i+=4){
    const j=snap(5+4*Math.sin(i*.036)+2*Math.cos(i*.12));
    box(i,f-20-2*j,4,22+2*j,'#cbe8d7');
   }
   // Distant towers echo a bank of compute nodes.
   for(let i=0;i<Math.ceil(w/17);i++){
     const x=i*17-3, hh=11+(i*43%31),y=f-hh;
     box(x,y,15,hh,'#b5dccc');box(x+1,y-2,12,2,'#b5dccc');
     if(i%4===1){box(x+7,y-11,1,10,'#99caba');box(x+6,y-11,3,2,'#f6b666')}
     for(let j=0;j<hh/5-1;j++){
       box(x+2,y+j*5+2,11,3,'#a4d2c2');box(x+4,y+j*5+3,2,1,(i+j)%5?'#d1eed8':cream);
     }
   }
   for(let x=0;x<w+12;x+=8){
    const ht=5+snap(3*Math.sin(x*.15)+2*Math.cos(x*.04));
    box(x-6,f-ht,14,ht,'#8ec9ad');box(x-3,f-ht-2,9,3,'#8ec9ad');
    if(x%24===0){box(x+2,f-5,2,5,'#60b996');box(x+4,f-6,2,1,'#60b996')}
   }
   box(0,f,w,h-f,'#479577');box(0,f,w,2,'#14664f');box(0,f+2,w,3,'#71d38c');box(0,f+2,w,1,'#bdf494');
   for(let x=2;x<w;x+=8){
    box(x,f+5,2,2+x%3,'#68c98b');box(x+1,f+9+(x%3),4,1,'#397e6c');
    if((x+14)%56===0){box(x,f-4,1,4,deep);gem(x,f-5,1,gold);box(x,f-5,1,1,cream)}
   }
   box(0,h-2,w,2,'#306f61');
 }
 // Mirrored hood and visor of the TmuxLens mascot.
 const colors={x:'#021e17',s:'#003e2c',g:'#007338',e:'#10ad5e',l:'#64f49c',b:'#050e15',
  t:'#68748c',m:'#a3adbf',i:'#e2e6f4',v:'#171e29'};
 const half=[
 '.................xx',
 '...............xxlg',
 '..............xllee',
 '............xxllgee',
 '...........xlleggee',
 '..........xllegggge',
 '.........xlleggggge',
 '........xllggggggge',
 '.......xllgggggggee',
 '......xlleggggggeee',
 '.....xxleggggggeeex',
 '.....xlegggggeeeexx',
 '....xxeggggeeeexxxx',
 '....xeggggeeexxxxmm',
 '...xxegggeexxxxmmmm',
 '...xegggexxxmmmmmmm',
 '..xxeggeexxtmmiiimm',
 '..xegggexxttmmmiimm',
 '.xxeggexxmtbbbmmmii',
 '.xegggeexttbbbbbbbb',
 '.xegggexxtmbbbbbbbb',
 'xxeggexxttmbbbbbbbb',
 'xegggeexttmbbbbbbbb',
 'xeggseexmtmibbbbbbb',
 'xeggsexxtmtmiiiiiii',
 'xeggsexxxtttmmmmmmm',
 'xgggssxxxxtttmmiiii',
 'xgggssxxxxxttmiimmm',
 'xgggssxxxxxttmmmbmm',
 'xgggssxxxxxxtmmmbmm',
 'xxgggsxxxxxxxtmmbmm',
 '.xxggsxxxxxxxtmmbmm',
 '..xxggsxxxxxxxtmmmm',
 '....xxsxxxxxxxxtttt',
 '......xxxxxxxxxxxxx'
 ];
 function bot(x,f,t){
   const load=tween(t,1.15,2.25)-tween(t,2.25,2.42),kick=Math.sin(tween(t,2.34,2.84)*Math.PI);
   const win=t>=4.8,hop=Math.sin(tween(t,4.82,5.36)*Math.PI)*8,blast=t>=2.34&&t<4.35;
   const wind=tween(t,1,2.38)-tween(t,4.08,4.75),reach=tween(t,.74,1.45)-tween(t,4.12,4.65);
   const bx=snap(x-3*load-4*kick),sole=f-snap(hop);
   const by=sole-63+snap(Math.sin(4*t)*.8+load*4-kick*2),coat=by+34;
   oval(x,f,20-snap(hop*.45),2,'#317f65');
   oval(x,f,14-snap(hop*.4),1,'#1e6951');
   // A wind-blown cape. The pleats trail the movement of the shoulders.
   for(let i=0;i<24;i++){
     const wave=Math.sin(i*.35-6*t),u=i/23;
     const l=snap(bx-11-u*(16+4*wind)+u*wave*2),r=snap(bx+11+u*(6-8*wind));
     const yy=coat+i-snap((2*load+2*wind)*u);
     const width=r-l;
     box(l,yy,width+1,2,'#03241c');
     box(l+1,yy,width-1,1,'#07503b');
     box(l+1,yy,2,1,'#0aab6a');box(l+3,yy,2+i*.12,1,'#078452');
     box(l+6+i*.12,yy,2,1,'#032e2a');box(l+8+i*.11,yy,2,1,'#087c4a');
     box(r-3,yy,2,1,'#147451');
     if(i===23){box(l,yy,width+1,1,ink);box(l+2,yy-1,width-3,1,'#149860')}
   }
   // Both boots plant on the ground before the beam fires.
   for(const side of [-1,1]){
     const ax=x+7*side,py=sole;
     box(ax-4,py-13,9,13,ink);box(ax-3,py-12,7,6,'#38465b');
     box(ax-3,py-7,7,1,'#8998aa');box(ax-3,py-6,7,4,'#263546');
     box(ax-5,py-4,12,5,ink);box(ax-4,py-5,9,1,ink);
     box(ax-4,py-4,9,3,'#4c6174');box(ax+2,py-4,3,2,'#899eae');
     box(ax-4,py-1,10,1,'#1b2b30');box(ax+4,py-3,2,2,'#c4d6d8');
   }
   // Tunic, shoulder guards, belt and buckle.
   box(bx-10,coat+2,22,14,ink);box(bx-9,coat+2,20,12,'#078155');
   box(bx-7,coat+4,6,9,'#06573d');box(bx+6,coat+3,3,8,'#2bb87b');
   box(bx+2,coat+4,1,9,'#084237');
   box(bx-10,coat+11,22,5,ink);box(bx-9,coat+12,19,2,'#60452c');
   box(bx-1,coat+11,6,4,gold);box(bx,coat+12,4,2,'#674636');
   box(bx-11,coat+15,23,3,ink);box(bx-9,coat+15,10,2,'#116844');box(bx+2,coat+15,9,2,'#109b64');
   for(const side of [-1,1]){
     const px=bx+side*11;
     box(px-4,coat+2,9,7,ink);box(px-3,coat+2,7,5,'#798fa2');box(px-2,coat+2,5,2,'#dce2e6');
   }
   // A gauntlet leads the cast, with the elbow following the hand.
   for(const side of [-1,1]){
     const forward=side===1;
     const sx=bx+side*11,sy=coat+6;
     const hx=snap(sx+side*(2+(forward?reach*(9-load):reach*2)+(win?3:0)));
     const hy=snap(sy+6-(forward?reach*6:reach*2)-(win&&forward?11:0));
     for(let i=0;i<8;i++){
       const xx=sx+(hx-sx)*i/8,yy=sy+(hy-sy)*i/8+Math.sin(Math.PI*i/8)*2;
       box(xx-3,yy-3,7,7,ink);box(xx-2,yy-2,5,5,'#41546a');
     }
     box(hx-4,hy-4,9,9,ink);box(hx-5,hy-3,11,7,ink);
     box(hx-4,hy-3,9,7,'#677e96');box(hx-3,hy-3,7,5,'#b3bfce');
     box(hx-2,hy-3,5,2,'#e5edf7');box(hx+2,hy,2,2,'#effcff');
     if(forward&&reach>.7){box(hx+4,hy-2,1,5,mint);box(hx+2,hy-4,3,2,'#cefbe2')}
   }
   // Both ends of the scarf respond to the blast.
   for(let k=0;k<2;k++){
     const length=snap(15+5*wind+k*6);
     for(let i=0;i<length;i++){
       const y=by+34+snap(Math.sin(i*.36-t*(6+3*wind)+k)*1.6+i*(.40-.31*k-.49*wind));
       const dx=bx-9-i;
       box(dx,y-1,1,7,ink);
       if(i!==length-1){
         box(dx,y,1,5,k?'#f07828':'#b83e20');
         box(dx,y,1,1,k?'#ffcc66':'#e77425');
         if(i===length-4||i===length-5)box(dx,y,1,5,k?'#ffcb58':'#df7132');
       }
     }
   }
   for(let j=0;j<half.length;j++){
     for(let i=0;i<19;i++){
       const c=colors[half[j][i]];
       if(!c)continue;
       box(bx-18+i,by+j,1,1,c);
       if(i!==18)box(bx+18-i,by+j,1,1,c);
     }
   }
   for(const sign of [-1,1]){
     const px=bx+5*sign,py=by+20;
     const light=blast?'#afffd7':'#60ff9f';
     if(win){box(px-2,py+1,1,1,light);box(px-1,py,3,1,light);box(px+2,py+1,1,1,light)}
     else if(t>.5&&t<.63)box(px-2,py+1,5,1,light);
     else{
       box(px-2,py+1,5,2,light);box(px-1+sign,py,3,1,light);
       box(px+2*sign,py-1,1,2,light);
       if(blast||load>.6)box(px-1,py+1,3,1,white);
     }
   }
   box(bx-12,by+33,24,5,ink);box(bx-10,by+37,20,2,ink);
   box(bx-11,by+34,22,3,'#d34e20');box(bx-9,by+35,18,3,'#ed7221');
   box(bx-8,by+34,18,1,'#ffcb59');box(bx-12,by+34,5,4,'#f58431');box(bx-12,by+34,4,1,'#ffbf45');
   if(win){gem(bx+16,by+1,2,'#f5ab25');gem(bx-17,by+8,1,white)}
 }
 function draw(t){
   const w=canvas.width,h=canvas.height,f=h-14, narrow=w<512,cols=narrow?2:3,rows=6/cols;
   const x=snap(w*(narrow?.112:.11)),src=x+27,sy=f-23,mid=h*.49;
   const x0=snap(w*(narrow?.31:.32)),end=w-(narrow?12:20),span=(end-x0)/cols;
   const forward=tween(t,2.36,4.12),front=src+(w+28-src)*forward;
   const beamY=xx=>sy-(sy-mid)*tween(xx,src,x0+span*.7);
   sky(w,h,f,t);
   const targets=['SSH RECONNECTS','TERMINAL SPRAWL','AGENT LOG NOISE','TMUX SHORTCUTS','RAW OUTPUT','CLUSTER TOIL'];
   const tiles=targets.map((text,i)=>{
     const r=Math.floor(i/cols),c=i%cols;
     const cx=x0+span*(c+.5)+(r%2?3:-3),cy=mid+(r-(rows-1)/2)*(narrow?29:34)+snap(1.6*Math.sin(t*3.6+i));
     const dt=t-(2.36+1.76*(cx-src-24)/(w+28-src)+r*.074);
     return {cx,cy,dt,text};
   });
   for(const {cx,cy,dt,text} of tiles){
     if(dt>.09)continue;
     const x=cx+Math.max(0,dt*95),y=cy-12-Math.max(0,dt*60),bw=51;
     box(x-bw+2,y+2,bw*2,25,'#73aa94');box(x-bw,y+2,2*bw,21,ink);box(x-bw+2,y,2*bw-4,25,ink);
     box(x-bw+2,y+2,2*bw-4,5,dt>0?gold:'#387365');
     box(x-bw+2,y+8,2*bw-4,15,dt>0?cream:'#173e39');
     for(let k=0;k<3;k++)box(x-bw+5+k*4,y+3,2,2,['#ff9668','#ffd06b','#75ecbb'][k]);
     box(x+bw-10,y+4,5,1,'#b6e5cc');
     label(text,x,y+12,1,dt>0?ink:'#fffde8');
   }
   if(t>1 && t<4.56){
     const a=tween(t,1,2.36),fade=1-tween(t,4,4.56);
     const rad=snap((a*9+1+Math.sin(t*23)*1.1)*fade);
     const cx=src+4,cy=sy+snap(3*Math.sin(tween(t,1.1,2.38)*Math.PI));
     if(t<2.36){
       for(let i=0;i<12;i++){
         const angle=i*2.4+t*.9,rr=rad+((i*29+60-t*27)%30);
         const gx=cx+Math.cos(angle)*rr,gy=cy+Math.sin(angle)*rr;
         if(gy<f-1)gem(gx,gy,1,i%3?white:aqua);
       }
     }else{
       const width=fade*(narrow?30:25);
       for(let xx=src;xx<front;xx+=2){
         const yy=beamY(xx),d=width*tween(xx,src-18,x0+span*.9)*(1+.05*Math.sin(.22*xx-t*30));
         for(const [ratio,col] of [[1,'#029879'],[.9,mint],[.71,'#abffe1'],[.48,white]]){
           const r=Math.max(1,snap(d*ratio));
           box(xx,yy-r,2,2*r+1,col);
         }
       }
       for(let j=0;j<18;j++){
         const xx=src+((t*236+j*71)%w),side=j%2?1:-1;
         if(xx+15<front)box(xx,beamY(xx)+side*(5+j%13),8+j%11,1,j%3?white:aqua);
       }
       for(let z=0;z<3;z++){
        const xx=src+((t*212+z*116)%w);
        if(xx+9<front)for(let i=-16;i<=16;i++){
         const v=i*.17;box(xx-8*Math.cos(v),beamY(xx)+width*1.22*Math.sin(v),2,3,white);
        }
       }
       if(forward<1){disc(front,beamY(front),13,mint);disc(front,beamY(front),8,white)}
     }
     if(rad>0){disc(cx,cy,rad+1,'#0a937c');disc(cx,cy,rad,mint);disc(cx,cy,rad*.69,white)}
   }
   bot(x,f,t);
   for(const {cx,cy,dt} of tiles){
     if(dt<0||dt>1.1)continue;
     const p=dt/.85;
     if(dt<.3){
       const size=snap(18*Math.sin(Math.PI*dt/.3));
       gem(cx,cy,size+4,gold);gem(cx,cy,size,white);
       gem(cx-12,cy-7,5,cream);
     }
     for(let j=0;j<31;j++){
       const angle=j*2.4,distance=(55+j%6*10)*(1-(1-p)**2);
       const xx=cx+distance*Math.cos(angle)+22*p,yy=cy+.61*distance*Math.sin(angle)-18*p+63*p*p;
       const s=snap((2+j%4)*(1-p));
       if(yy>f||s<=0)continue;
       box(xx,yy,s+1,s,[deep,gold,'#ee783c',mint,white][j%5]);
     }
   }
   if(t>4.34){
     const k=tween(t,4.34,4.75),s=snap((narrow?4:5)*(1+.19*Math.sin(k*Math.PI)));
     const u=w*.54,v=snap(mid-3.5*s-26*(1-k)**3);
     const word='KO!';
     label(word,u+2,v+4,s,deep,3);label(word,u,v,s,ink,3);label(word,u,v,s,cream,1);
     label(word,u,v+1,s,'#f68f36');label(word,u,v-1,s,'#ffdc57');
     for(let i=0;i<12;i++){
       const j=i%2?1:-1,dd=12*s+7+Math.sin(i*5)*13;
       const yy=mid+(i-5.5)*5,xx=u+j*dd;
       const r=snap(2+1.5*Math.sin(t*6+i));
       if(i%3===0)gem(xx,yy,r,i%2?gold:'#14b889');
       else box(xx,yy,r+2,2,i%2?'#099979':gold);
     }
   }
 }
 const cycleSeconds=6.95, motion=matchMedia('(prefers-reduced-motion: reduce)');
 let at=0, view=false, manual=null, last=0, req=0;
 const playing=()=>manual??!motion.matches;
 function size(){
   const w=Math.max(350,Math.round(canvas.clientWidth/Math.max(1,Math.min(2,canvas.clientWidth/580))));
   const h=w<512?146:111;
   if(w!==canvas.width||h!==canvas.height){
     canvas.width=w; canvas.height=h; canvas.style.aspectRatio=w+'/'+h;
   }
   draw(at);
 }
 function controls(){
   const name=playing()?pick('暂停动画','Pause animation'):pick('播放动画','Play animation');
   toggle.setAttribute('aria-label',name);toggle.title=name;
   toggle.querySelector('path').setAttribute('d',playing()?'M9 6v12m6-12v12':'M7 5l11 7-11 7z');
   $('skyline').classList.toggle('live',playing());
   canvas.setAttribute('aria-label',pick('像素机器人用能量波击碎代表重复连接、繁琐操作和零散终端输出的词块。','A pixel robot blasts away repeated SSH connections, terminal clutter, and raw output.'));
 }
 function tick(now){
   req=0;
   if(!playing()||!view||document.hidden)return;
   if(!last)last=now;
   if(now-last>=32){
     at=(at+Math.min(100,now-last)/1000)%cycleSeconds;last=now;
     draw(at);
   }
   req=requestAnimationFrame(tick)
 }
 function resume(){
   if(req)cancelAnimationFrame(req);
   req=0;last=0;
   if(view&&playing()&&!document.hidden)req=requestAnimationFrame(tick);
   controls()
 }
 toggle.onclick=()=>{
   manual=!playing();resume()
 };
 $('lang').addEventListener('click',controls);
 document.addEventListener('visibilitychange',resume);
 motion.addEventListener('change',()=>{if(manual!==false)manual=null;resume()});
 let observedWidth=0;
 new ResizeObserver(([entry])=>{
   const width=entry.contentRect.width;
   if(width!==observedWidth){observedWidth=width;requestAnimationFrame(size)}
 }).observe($('arcade'));
 new IntersectionObserver(([entry])=>{view=entry.intersectionRatio>=.5;resume()},{threshold:.5}).observe(canvas);
 size();controls();
})();
