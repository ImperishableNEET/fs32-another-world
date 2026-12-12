'use strict';
(() => {
  const canvas=document.querySelector('canvas');
  const light=document.querySelector('#light');
  const canShade=typeof window.fieldIndexedShadeEntry==='function'&&typeof window.fieldIndexedShadeSpan==='function';
  if(canShade)window.fieldIndexedShadeEntry(4,6);
  light.disabled=!canShade;
  const vm=new SceneVM(fieldResource('script.bin'),fieldResource('shapes.bin'),fieldResource('palette.bin'),
    (pixels,rgb)=>{
      fieldIndexedFrame(pixels,rgb,canvas);
      canvas.dataset.restoredPixels=vm.restoredByTags;
      canvas.dataset.shadedPixels=vm.shadedByTags;
    },window.fieldIndexedSpan,{
      mark:window.fieldIndexedTagSpan,copy:window.fieldIndexedTaggedSpan,
      shade:(...args)=>canShade&&light.checked ? window.fieldIndexedShadeSpan(...args) : 0,
    });
  const held=new Set();
  function input() {
    const down=(...keys)=>Number(keys.some(key=>held.has(key)));
    const x=down('ArrowRight','d')-down('ArrowLeft','a');
    const y=down('ArrowDown','s')-down('ArrowUp','w');
    vm.vars[252]=x;
    vm.vars[251]=vm.vars[229]=y;
    vm.vars[250]=down(' ','Enter');
    vm.vars[253]=(x>0?1:x<0?2:0)|(y>0?4:y<0?8:0);
    vm.vars[254]=vm.vars[253]|(vm.vars[250]?128:0);
  }
  window.addEventListener('keydown',e=>{held.add(e.key);input();});
  window.addEventListener('keyup',e=>{held.delete(e.key);input();});
  window.addEventListener('blur',()=>{held.clear();input();});
  let due=0;
  function run(now) {
    if(now>=due) {
      try { vm.tick(); } catch(error) {
        document.getElementById('hint').textContent=error.message;
        return;
      }
      due=Math.max(now-20,due)+20*Math.max(1,vm.vars[255]);
    }
    if(!vm.done) requestAnimationFrame(run);
  }
  requestAnimationFrame(run);
})();
