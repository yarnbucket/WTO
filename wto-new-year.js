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
  // Trace the roof rails on the 678 × 452 clean plate. The 3:2 photo is
  // bottom-aligned inside our 4:3 canvas, leaving 40 stage units above it.
  const roofs=[
    {starts:[.77,2.65,4.93,6.97], points:[[94,215],[105,217],[116,219],[128,222],[140,224],
      [152,227],[165,230],[179,233],[195,236]]},
    {starts:[.92,3.36,4.82,6.24], points:[[423,203],[438,205],[453,207],[468,208],[482,210],
      [495,212],[509,214],[522,216],[534,218],[545,219],[554,221],[562,222]]}
  ];
  // Seed each spray once so its sparks keep their paths across frames and loops.
  function fountain(seed,dx,height,duration){
    return Array.from({length:21},(_,i)=>{
      const a=seed+i*2.39996;
      const rise=.28+.72*(.5+.5*Math.cos(a*3.7));
      return {
        delay:(i+.45+.4*Math.sin(a*11))*.036,
        life:duration*(.53+.46*rise), phase:a,
        reach:height*rise, drift:dx*rise+Math.sin(a)*(.22*height),
        size:1.3+.8*Math.cos(a*5)**2
      };
    });
  }
  function glitter(x,y,size,light){
    ctx.fillStyle='#ffaf38';ctx.globalAlpha=light*.21;
    ctx.fillRect(x-size,y-size,2*size,2*size);
    ctx.fillStyle='#fff5bd';ctx.globalAlpha=light;
    ctx.fillRect(x-size/2,y-size/2,size,size);
    if(light>.74){
      // Thin rays flare only at a twinkle's peak.
      const ray=size*(1.4+2*(light-.74));
      ctx.globalAlpha=light*.6;
      ctx.fillRect(x-.48,y-ray*1.35,.96,ray*2.7);
      ctx.fillRect(x-ray,y-.48,ray*2,.96);
    }
  }
  function drawFountain(x,y,spray,age){
    for(const {delay,life,phase,reach,drift,size} of spray){
      const t=(age-delay)/life;
      if(t<=0||t>=1)continue;
      // Each spark shoots up from the rail, slows near its apex and burns out.
      const sx=x+drift*t, sy=y-reach*t*(1.72-.72*t);
      const pulse=.5+.5*Math.sin(phase+age*26);
      const light=Math.min(1,t*10,(1-t)*3)*(.25+.75*pulse**2);
      ctx.fillStyle='#ffab38';ctx.globalAlpha=light*.55;
      ctx.fillRect(sx-.56,sy,1.12,1+4*(1-t));
      glitter(sx,sy,size,light);
    }
  }
  // Fire paired comets from each bracket. Offset the ignition along the roof
  // and reverse the sweep on alternate volleys, without a second frame loop.
  const jets=[];
  for(const {starts,points} of roofs){
    points.forEach(([x,y],i)=>{
      for(const direction of [-1,1]){
        const seed=i*2.4+direction+starts[0]*8;
        const dx=direction*(28+7*Math.sin(seed))+(x<339?6:-6);
        const height=121+14*Math.cos(seed*3),duration=.78+.07*Math.cos(seed);
        jets.push({
          x,y,starts,sweep:i/(points.length-1),dx,height,duration,
          spray:fountain(seed,dx,height,duration)
        });
      }
    });
  }
  function drawRoofJets(time){
    ctx.save();
    ctx.translate(0,40);
    ctx.scale(480/678,480/678);
    ctx.lineCap='butt';
    for(const {x,y,starts,spray,sweep,dx,height,duration} of jets){
      let age=8;
      for(let n=0;n<starts.length;n++){
        const start=starts[n]+.38*(n%2?1-sweep:sweep);
        age=Math.min(age,(time+8-start)%8);
      }
      if(age<=0||age>duration+.75)continue;
      drawFountain(x,y,spray,age);
      if(age>duration+.59)continue;
      // A moving head and a delayed tail, both mapped to the same rising arc.
      const u=Math.min(1,age/duration), v=Math.max(0,(age-.59)/duration);
      const px=x+dx*u,py=y-height*u*(1.25-.25*u);
      const tx=x+dx*v,ty=y-height*v*(1.25-.25*v);
      const fade=1-Math.max(0,age-duration)/.59;
      if(age<.73){
        const glow=ctx.createRadialGradient(x,y,0,x,y,11);
        glow.addColorStop(0,'#ffe483');glow.addColorStop(1,'#ff660000');
        ctx.globalAlpha=.38*Math.sin(age/.73*Math.PI);
        ctx.fillStyle=glow;ctx.fillRect(x-11,y-11,22,22);
      }
      const trail=ctx.createLinearGradient(tx,ty,px,py);
      trail.addColorStop(0,'#ff63000a');
      trail.addColorStop(.43,'#ff972ac0');
      trail.addColorStop(.94,'#ffe793');
      trail.addColorStop(1,'#fffbdc');
      ctx.strokeStyle=trail;
      ctx.beginPath();
      ctx.moveTo(tx,ty);
      ctx.quadraticCurveTo((tx+px)/2,ty-height*(u-v)*(.625-.25*v),px,py);
      ctx.globalAlpha=fade*.072;ctx.lineWidth=10;ctx.stroke();
      ctx.globalAlpha=fade*.23;ctx.lineWidth=4;ctx.stroke();
      ctx.globalAlpha=fade*.78;ctx.lineWidth=1.65;ctx.stroke();
      glitter(px,py,3.4,fade**4);
    }
    ctx.restore();
  }
  // One circuit spans two fireworks shows. The broadside view narrows at
  // each end of the oval, where the bow or stern faces the viewer.
  const orbitSeconds=32;
  const blimp=scene.querySelector('.ny-flight');
  function fly(time){
    if(reduce.matches || !blimp.naturalWidth)return;
    const angle=(time-1.6)*2*Math.PI/orbitSeconds-Math.PI/4;
    const side=Math.sin(angle),depth=Math.cos(angle);
    const scale=.81+.21*depth;
    const broadside=Math.abs(depth);
    const width=scale*Math.sqrt(.065+.935*broadside*broadside);
    const turn=Math.max(0,1-broadside/.36);
    ctx.save();
    ctx.globalCompositeOperation='source-over';
    ctx.translate(240+208*side,164+14*depth);
    ctx.rotate(-.046*side*depth);
    ctx.scale(width*156/540,scale*156/540);
    ctx.globalAlpha=Math.min(1,1+depth*.16,14*broadside);
    if(depth<0)ctx.scale(-1,1);
    ctx.drawImage(blimp,-270,-80,540,160);
    if(depth<0){
      // Reverse the hull, but restore the decal in its original reading order.
      ctx.scale(-1,1);
      ctx.drawImage(blimp,102,38,387,51,-219,-42,387,51);
      ctx.drawImage(blimp,192,21,175,79,-129,-59,175,79);
    }
    if(turn>0){
      // Round end view conceals the change of heading at the two turns.
      ctx.globalAlpha=turn*(2-turn);
      const cap=ctx.createRadialGradient(-48,-41,0,0,-5,74);
      cap.addColorStop(0,'#558fff');cap.addColorStop(.44,'#123987');
      cap.addColorStop(.8,'#081749');cap.addColorStop(1,'#04102c');
      ctx.fillStyle=cap;
      ctx.beginPath();ctx.ellipse(0,-9,253,67,0,0,Math.PI*2);ctx.fill();
      const nose=depth*side*420;
      ctx.fillStyle='#ffe274';ctx.fillRect(nose-10,-70,20,119);
      if(side>0){
        ctx.fillStyle='#e9a331';
        ctx.fillRect(-12,-79,24,136);ctx.fillRect(-257,-10,514,5);
      }
      ctx.fillStyle='#e6a229';ctx.fillRect(-55,57,110,4);
      ctx.fillStyle='#17213b';ctx.fillRect(-52,61,104,15);
      ctx.fillStyle=side<0?'#fff4ce':'#ff6857';ctx.fillRect(-19,63,38,9);
    }
    ctx.restore();
  }
  function draw(time){
    ctx.clearRect(0,0,480,360);
    ctx.globalCompositeOperation='lighter';
    for(const shell of shells)drawShell(shell,time);
    // Half-speed roof sweep, with the same opening frame as the aerial show.
    drawRoofJets((time+1.6)/2);
    // Tiny tumbling pieces of gold in the sky, kept off the scoreboard.
    ctx.fillStyle='#ffda77';
    for(let i=0;i<32;i++){
      const fall=(time/8+i*.337)%1, angle=fall*15+i*3.11;
      const x=(i*137)%480+8*Math.sin(angle*.43),y=205*fall;
      ctx.globalAlpha=Math.sin(fall*Math.PI)*.8;
      ctx.fillRect(x,y,1.7*Math.cos(angle),2.7*Math.sin(angle));
    }
    fly(time);
  }
  function tick(now){
    if(!previous || now-previous>=32){
      if(previous)elapsed=(elapsed+Math.min(100,now-previous)/1000)%orbitSeconds;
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
