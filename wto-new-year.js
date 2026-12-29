// Sky coordinates use the same 480 x 360 stage as the stadium header.
(()=>{
  const head=document.getElementById('summaryHead');
  const scene=head.querySelector('.ny-scene');
  const sky=scene.querySelector('canvas');
  const ctx=sky.getContext('2d');
  if(!ctx)return;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const screen=document.getElementById('summaryScreen');
  const shells=[
    // launch from left / right roof, burst x/y, radius, fuse offset, spark colours
    [104,214,66,96,65,0,'#ffb52e','#fff8cb'],
    [371,200,410,87,67,1.1,'#8dcaff','#f6faff'],
    [85,217,46,55,45,2.24,'#ffc799','#ff88a2'],
    [354,203,414,122,58,3.35,'#ffa62f','#fff4a6'],
    [112,210,92,106,73,4.74,'#d8b4ff','#fff9ef'],
    [395,210,445,49,40,6.12,'#ffc458','#ffefbc']
  ];
  // Precompute the directions, lengths and twinkle phases once, not per frame.
  const sparks=Array.from({length:110},(_,i)=>{
    const angle=i*2.39996;
    const r=Math.sqrt(.18+.82*((i*37)%107)/107);
    return {dx:Math.cos(angle)*r,dy:Math.sin(angle)*r,phase:i*1.79};
  });
  let frameId=0, previous=0, elapsed=0, inView=true;
  function sizeSky(){
    const scale=Math.min(2,window.devicePixelRatio||1);
    sky.width=Math.round(480*scale);sky.height=Math.round(360*scale);
    ctx.setTransform(scale,0,0,scale,0,0);
  }
  function drawShell([fromX,fromY,x,y,radius,offset,gold,white],time){
    const t=(time+8-offset)%8;
    if(t>2.9)return;
    if(t<.52){
      // A short rising comet with a tapering tail.
      for(let i=0;i<18;i++){
        const u=(t-i*.012)/.52;
        if(u<0)break;
        ctx.globalAlpha=(1-i/18)*.95;
        ctx.fillStyle=i<3?white:gold;
        ctx.fillRect(fromX+(x-fromX)*u,fromY+(y-fromY)*u*(1.45-.45*u),1.7-i*.06,3);
      }
      return;
    }
    const age=(t-.52)/2.38;
    const reach=radius*(1-Math.pow(1-age,3.5));
    const fade=Math.min(1,age*24)*(1-age*age);
    const halo=ctx.createRadialGradient(x,y,0,x,y,radius);
    halo.addColorStop(0,white); halo.addColorStop(.22,gold); halo.addColorStop(1,'transparent');
    ctx.fillStyle=halo;ctx.globalAlpha=.34*fade*(1-age);
    ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
    for(let i=0;i<sparks.length;i++){
      const {dx,dy,phase}=sparks[i];
      const glimmer=.74+.26*Math.sin(phase+age*26);
      const px=x+dx*reach, py=y+dy*reach+age*age*36;
      ctx.globalAlpha=fade*glimmer;
      ctx.strokeStyle=i%3===0?white:gold;
      ctx.lineWidth=i%5===0?1.55:.98;
      const trail=(i%3===0 ? .6 : .36)*(1-age)+.075;
      ctx.beginPath();
      ctx.moveTo(px-dx*reach*trail,py-(dy*reach+age*age*54)*trail);
      ctx.lineTo(px,py);ctx.stroke();
      ctx.fillStyle=white;
      ctx.fillRect(px-1,py-1,2,2);
      if(i%4===0){
        ctx.globalAlpha*=.42;
        ctx.fillRect(px-2,py-2,4,4);
      }
    }
  }
  // Independent golden roof fountains, staggered over the existing eight-second loop.
  const fountains=[
    {x:104,y:214,starts:[0.15,2.1,4.7,6.6],seed:17},
    {x:371,y:200,starts:[0.9,3.3,5.0,7.4],seed:43}
  ];
  function drawFountains(time){
    for(const {x,y,starts,seed} of fountains){
      for(const start of starts){
        const age=(time+8-start)%8;
        if(age>1.45)continue;
        for(let i=0;i<24;i++){
          const t=age-i*.024;
          if(t<0||t>1.05)continue;
          const spread=Math.sin(i*2.39996+seed)*18;
          const speed=65+((i*37+seed)%48);
          const px=x+spread*t,py=y-speed*t+32*t*t;
          ctx.globalAlpha=(1-t/1.05)*(.65+.35*Math.sin(i*4+t*31)**2);
          ctx.strokeStyle=i%3===0?'#fff8cb':'#ffbf42';
          ctx.lineWidth=i%4===0?1.5:.8;
          ctx.beginPath();
          ctx.moveTo(px-spread*.045,py+(speed-64*t)*.045);
          ctx.lineTo(px,py);ctx.stroke();
        }
      }
    }
  }
  function draw(time){
    ctx.clearRect(0,0,480,360);
    ctx.globalCompositeOperation='lighter';
    for(const shell of shells)drawShell(shell,time);
    drawFountains(time);
    // Tiny tumbling pieces of gold in the sky, kept off the scoreboard.
    ctx.fillStyle='#ffda77';
    for(let i=0;i<32;i++){
      const fall=(time/8+i*.337)%1, angle=fall*15+i*3.11;
      const x=(i*137)%480+8*Math.sin(angle*.43),y=205*fall;
      ctx.globalAlpha=Math.sin(fall*Math.PI)*.8;
      ctx.fillRect(x,y,1.7*Math.cos(angle),2.7*Math.sin(angle));
    }
  }
  function tick(now){
    if(!previous || now-previous>=32){
      if(previous)elapsed=(elapsed+Math.min(100,now-previous)/1000)%8;
      previous=now;draw(elapsed+1.6);
    }
    frameId=requestAnimationFrame(tick);
  }
  function sync(){
    const active=document.body.dataset.theme==='newyear'&&!screen.classList.contains('app-hidden')&&
      !document.hidden&&inView&&!document.getElementById('wtoUpdateNotice');
    const play=active&&!reduce.matches;
    scene.classList.toggle('ny-paused',!play);
    if(play&&!frameId)frameId=requestAnimationFrame(tick);
    if(!play){
      cancelAnimationFrame(frameId);frameId=previous=0;
      if(active)draw(1.95);
    }
  }
  const observer=new MutationObserver(sync);
  observer.observe(document.body,{attributes:true,attributeFilter:['data-theme'],childList:true});
  observer.observe(screen,{attributes:true,attributeFilter:['class']});
  if('IntersectionObserver' in window){
    new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;sync()}).observe(head);
  }
  document.addEventListener('visibilitychange',sync);
  if(reduce.addEventListener)reduce.addEventListener('change',sync);
  else reduce.addListener(sync);
  sizeSky();sync();
})();
