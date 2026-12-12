'use strict';
(() => {
  const canvas=document.querySelector('canvas'),status=document.querySelector('#status');
  const resource=(kind,id)=>fieldResource(kind+'-'+id);
  const held=new Set();
  let part=0,nextPart=0,generation=0,frames=0,vm,failure='',due=0,lastTime=0;
  const audio=new DOSAudio(resource,value=>{vm.vars[244]=value;});
  const defaultHint='Arrows to move · Space to act';
  const poolAcoustics={pan:0,brightness:.32,send:.10,reflectionPan:0,reflectionDelay:.062};
  const bankAcoustics={pan:0,brightness:.95,send:.035,reflectionPan:0,reflectionDelay:.039};
  function sound(id,pitch,volume,channel){
    let cue;
    if(part===16002&&volume){
      const room=vm.vars[103];
      // The DOS pool script uses these samples before the surface reveal.
      if(room===0&&(id===49||id===50||id===62))cue=poolAcoustics;
      if(room===2){
        if(id===81){
          const screenX=Math.max(0,Math.min(319,vm.vars[1]));
          cue={...bankAcoustics,pan:(screenX/319*2-1)*.55};
        }else if(id===16||id===57||id===60||id===75)cue=bankAcoustics;
      }
    }
    audio.effect(id,pitch,volume,channel,cue);
  }
  function bitmap(id){
    const data=resource(2,id);
    if(!data)return;
    for(let y=0;y<200;y++){
      let left=0,previous=-1;
      for(let x=0;x<=320;x++){
        let color=-1;
        if(x<320){
          const i=y*40+(x>>3),mask=128>>(x&7);
          color=0;
          for(let p=0;p<4;p++)if(data[i+p*8000]&mask)color|=1<<p;
        }
        if(color!==previous){
          if(left<x){
            if(vm.span)vm.span(0,0,(y<<16)|left,x-left,previous);
            else vm.pages[0].fill(previous,y*320+left,y*320+x);
          }
          left=x;previous=color;
        }
      }
    }
  }
  function mount(number,cold=false){
    const base=number===16008?125:20+3*(number-16000);
    const script=resource(4,base+1),shapes=resource(5,base+2),palette=resource(3,base);
    if(!script||!shapes||!palette){
      failure='This part is outside the selected DOS data.';status.textContent=failure;
      return false;
    }
    audio.reset();
    if(!vm || cold){
      vm=new SceneVM(script,shapes,palette,(page,rgb)=>{
        fieldIndexedFrame(page,rgb,canvas);frames++;
      },window.fieldIndexedSpan,{mark:window.fieldIndexedTagSpan,copy:window.fieldIndexedTaggedSpan});
      vm.vars[188]=16;vm.vars[198]=128;vm.vars[242]=6000;
      vm.vars[220]=33;vm.vars[228]=20;vm.vars[84]=129;
      vm.draw=2;vm.dosStrips=true;
      if(vm.span)for(let p=0;p<4;p++)for(let y=0;y<200;y++)vm.span(0,0,(p<<24)|(y<<16),320,0);
    }else{
      vm.code=script;vm.palette=palette;vm.shapes=shapes;vm.resetTasks();vm.pal=0;
    }
    vm.otherShapes=resource(6,17);
    vm.services={
      load(id){
        if(id>=16000)nextPart=id;
        else if(id===0)audio.reset();
        else bitmap(id);
      },
      sound,
      music:(...args)=>audio.music(...args)
    };
    part=number;nextPart=0;due=lastTime=0;failure='';status.textContent=defaultHint;
    return true;
  }
  function input(){
    const down=(...keys)=>Number(keys.some(key=>held.has(key)));
    let pad;
    try{pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.mapping==='standard');}
    catch{} // Gamepad access can be disabled by the embedding browser.
    const pressed=i=>Boolean(pad?.buttons[i]?.pressed);
    const axis=(i,neg,pos)=>pressed(pos)-pressed(neg) || (Math.abs(pad?.axes[i]||0)>.45?Math.sign(pad.axes[i]):0);
    const x=down('ArrowRight','d')-down('ArrowLeft','a') || axis(0,14,15);
    const y=down('ArrowDown','s')-down('ArrowUp','w') || axis(1,12,13);
    vm.vars[252]=x;vm.vars[251]=vm.vars[229]=y;
    vm.vars[250]=Number(Boolean(down(' ','Enter','Control')||pressed(0)));
    vm.vars[253]=(x>0?1:x<0?2:0)|(y>0?4:y<0?8:0);
    vm.vars[254]=vm.vars[253]|(vm.vars[250]?128:0);
  }
  function run(now,token){
    if(token!==generation || failure)return;
    try{
      audio.advance(lastTime?Math.min(120,now-lastTime):0);
      lastTime=now;
      for(let i=0;i<12 && now>=due;i++){
        if(nextPart&&!mount(nextPart))return;
        input();vm.tick();
        if(vm.frameDelay)due=Math.max(now-15,due)+vm.frameDelay;
        if(vm.done&&!nextPart){status.textContent='Scene finished';return;}
      }
    }catch(e){
      failure=e.message+' (part '+part+', PC '+vm.pc.toString(16)+')';
      status.textContent=failure;console.error(failure);return;
    }
    requestAnimationFrame(t=>run(t,token));
  }
  function start(number){
    held.clear();frames=0;generation++;
    if(mount(number,true)){const token=generation;requestAnimationFrame(t=>run(t,token));}
  }
  const reply=document.querySelector('#reply');
  function enable(){audio.enable().then(async ()=>{
    document.querySelector('#audio').hidden=true;
    if(audio.mixer?.setStereoReply&&await audio.mixer.ready){
      audio.setStereoReply(reply.getAttribute('aria-pressed')==='true');
      reply.hidden=false;
    }
  }).catch(e=>{status.textContent=e.message;});}
  reply.onclick=()=>{
    const enabled=reply.getAttribute('aria-pressed')!=='true';
    reply.setAttribute('aria-pressed',String(enabled));
    reply.textContent='Stereo reply '+(enabled?'on':'off');
    audio.setStereoReply(enabled);
  };
  document.querySelector('#water').onclick=()=>start(16002);
  document.querySelector('#intro').onclick=()=>start(16001);
  document.querySelector('#audio').onclick=enable;
  window.fieldUnlockAudio=enable;
  window.addEventListener('keydown',e=>held.add(e.key));
  window.addEventListener('keyup',e=>held.delete(e.key));
  window.addEventListener('blur',()=>held.clear());
  window.awDiagnostics=()=>({part,frames,failure,pc:vm.pc,actorX:vm.vars[1],actorY:vm.vars[2],room:vm.vars[103],tasks:vm.tasks.filter(t=>t.pc>=0).length,sounds:audio.soundEvents,notes:audio.notes,
    restoredPixels:vm.restoredByTags,audio:audio.context?.state||'locked'});
  start(16002);
})();
