'use strict';

class SceneVM {
  constructor(script, shapes, palette, present, span=null, tags=null) {
    this.code = script;
    this.shapes = shapes;
    this.palette = palette;
    this.present = present;
    this.pc = 0;
    this.stack = [];
    this.vars = new Int16Array(256);
    this.vars[255] = 1;
    this.span = span;
    this.tags = span&&tags?.mark&&tags?.copy ? tags : null;
    if(this.tags){
      this.restoreLeft=new Int16Array(200).fill(-1);
      this.restoreEnd=new Int16Array(200);
      this.restoreRows=[];
    }
    this.restoredByTags=0;
    this.shadedByTags=0;
    this.pages = span ? null : Array.from({length:4}, () => new Uint8Array(320 * 200));
    this.rgb = new Uint8Array(768);
    this.front = 2;
    this.back = 1;
    this.draw = 0;
    this.pal = 0;
    this.done = false;
    this.services = {};
    this.tasks = [];
    this.resetTasks();
  }
  resetTasks() {
    this.tasks=Array.from({length:64},()=>({pc:-1,next:null,paused:false,nextPaused:false}));
    this.tasks[0].pc=0;
    this.done=false;
  }
  byte() {
    if (this.pc >= this.code.length) throw Error('Unexpected end of scene bytecode');
    return this.code[this.pc++];
  }
  word() { return (this.byte() << 8) | this.byte(); }
  page(n) {
    if (n === 254) return this.front;
    if (n === 255) return this.back;
    if (n > 3) throw Error('Unsupported page ' + n);
    return n;
  }
  markRestore(col,row,count){
    const start=this.restoreLeft[row],end=this.restoreEnd[row],right=col+count,scan=row<<16;
    if(start<0)this.restoreRows.push(row);
    else if(col>end)this.tags.mark(scan|end,col-end,0);
    else if(right<start)this.tags.mark(scan|right,start-right,0);
    this.tags.mark(scan|col,count,1);
    this.restoreLeft[row]=start<0?col:Math.min(start,col);
    this.restoreEnd[row]=start<0?right:Math.max(end,right);
  }
  flushRestore(){
    if(!this.tags)return;
    for(const row of this.restoreRows){
      const col=this.restoreLeft[row],spot=(row<<16)|col;
      const count=this.restoreEnd[row]-col;
      const destination=(this.draw<<24)|spot;
      this.restoredByTags+=this.tags.copy(2,spot,destination,count,0,1<<1);
      if(this.tags.shade)this.shadedByTags+=this.tags.shade(destination,count,1<<1);
      this.restoreLeft[row]=-1;
    }
    this.restoreRows.length=0;
  }
  shape(offset, x, y, zoom, override=255, depth=0, data=this.shapes) {
    const read = () => {
      if (offset >= data.length) throw Error('Truncated polygon resource');
      return data[offset++];
    };
    const scale = () => Math.trunc(read() * zoom / 64);
    const kind = read();
    if (++this.work > 65536 || depth > 32) throw Error('Polygon budget exceeded');
    if ((kind & 63) === 2 && kind < 192) {
      const left=x-scale(), top=y-scale(), count=read()+1;
      for (let i=0; i<count; i++) {
        const addr=(read()<<8)|read(), cx=left+scale(), cy=top+scale();
        let color=255;
        if (addr & 32768) {color=read()&127; read();}
        this.shape((addr&32767)*2,cx,cy,zoom,color,depth+1,data);
      }
      return;
    }
    if (kind < 192) throw Error('Unsupported polygon record ' + kind);
    const color=override===255 ? kind&63 : override;
    // A compound restore can have holes. Flush it before any differently
    // colored polygon so the original draw order remains authoritative.
    if(color!==17)this.flushRestore();
    const w=scale(), h=scale(), left=x-(w>>1), top=y-(h>>1), count=read();
    const vertices=Array.from({length:count},()=>[left+scale(),top+scale()]);
    const run=(col,row,count)=>{
      if(count<=0)return;
      if(color===17&&this.tags&&this.draw!==0)this.markRestore(col,row,count);
      else if(this.span){
        const spot=(row<<16)|col;
        this.span(color===17?2:color===16?1:0,spot,(this.draw<<24)|spot,count,color===16?8:color&15);
      }else{
        const page=this.pages[this.draw], at=row*320+col;
        if(color===17)page.set(this.pages[0].subarray(at,at+count),at);
        else if(color===16)for(let i=at;i<at+count;i++)page[i]|=8;
        else page.fill(color&15,at,at+count);
      }
    };
    if (w===0 && h<=1 && count===4) {
      if (x>=0 && x<320 && y>=0 && y<200) run(x,y,1);
      return;
    }
    if(this.dosStrips && count>=4 && !(count&1)){
      // DOS shape resources store paired edges from top to bottom. Both
      // endpoints belong to the span, including one-pixel-wide detail.
      let row=Math.min(vertices[0][1],vertices[count-1][1]);
      let leftEdge=vertices[count-1][0]*65536,rightEdge=vertices[0][0]*65536;
      for(let pair=1;pair<count/2;pair++){
        const a=vertices[count-pair],b=vertices[count-pair-1];
        const c=vertices[pair-1],d=vertices[pair];
        const step=(v,w)=>(w[0]-v[0])*Math.floor(16384/Math.max(1,w[1]-v[1]))*4;
        const dl=step(a,b),dr=step(c,d), rows=d[1]-c[1];
        leftEdge=(leftEdge&~65535)+32767;
        rightEdge=(rightEdge&~65535)+32768;
        if(!rows){leftEdge+=dl;rightEdge+=dr;continue;}
        for(let n=0;n<rows && row<200;n++,row++,leftEdge+=dl,rightEdge+=dr){
          if(row<0)continue;
          const x1=Math.max(0,leftEdge>>16),x2=Math.min(319,rightEdge>>16);
          run(x1,row,x2-x1+1);
        }
      }
      return;
    }
    for (let row=Math.max(top,0);row<Math.min(top+h,200);row++) {
      const crossings=[];
      const scan=row+0.5;
      for (let i=0;i<count;i++) {
        const [ax,ay]=vertices[i], [bx,by]=vertices[(i+1)%count];
        if ((ay<=scan && by>scan)||(by<=scan && ay>scan))
          crossings.push(ax+(scan-ay)*(bx-ax)/(by-ay));
      }
      crossings.sort((a,b)=>a-b);
      for(let i=1;i<crossings.length;i+=2){
        const left=Math.max(0,Math.ceil(crossings[i-1]-.5));
        const end=Math.min(320,Math.ceil(crossings[i]-.5));
        run(left,row,end-left);
      }
    }
  }
  frame() {
    const start=this.pal*32;
    if (start+32>this.palette.length) throw Error('Palette outside scene resource');
    for(let i=0;i<16;i++) {
      const hi=this.palette[start+2*i], lo=this.palette[start+2*i+1];
      this.rgb.set([(hi&15)*17,(lo>>4)*17,(lo&15)*17],3*i);
    }
    this.present(this.span?this.front:this.pages[this.front],this.rgb);
  }
  tick() {
    this.work=0;
    this.frameDelay=0;
    for(const task of this.tasks){
      if(task.next!==null){task.pc=task.next;task.next=null;}
      task.paused=task.nextPaused;
    }
    for(const task of this.tasks){
      if(task.paused || task.pc<0)continue;
      this.pc=task.pc;
      this.stack.length=0;
      this.runTask();
      task.pc=this.pc;
    }
    this.done=this.tasks.every(task=>task.pc<0&&task.next===null);
  }
  runTask() {
    const v=this.vars;
    for(let steps=0;steps<8192&&!this.done;steps++) {
      const address=this.pc, op=this.byte();
      if(op&128) {
        const offset=(((op&127)<<8)|this.byte())*2;
        let x=this.byte(), y=this.byte();
        if(y>199) {x+=y-199;y=199;}
        this.shape(offset,x,y,64);
        this.flushRestore();
        continue;
      }
      if(op&64) {
        const offset=(this.word()*2)&65535;
        const x=(op&32) ? this.byte()+((op&16)?256:0) : (op&16)?v[this.byte()]:(this.word()<<16>>16);
        const y=(op&8)?this.byte():(op&4)?v[this.byte()]:(this.word()<<16>>16);
        const mode=op&3;
        const zoom=mode===1?v[this.byte()]:mode===2?this.byte():64;
        const shapes=mode===3?this.otherShapes:this.shapes;
        if(!shapes)throw Error('Secondary polygon bank required');
        this.shape(offset,x,y,zoom,255,0,shapes);
        this.flushRestore();
        continue;
      }
      switch(op) {
      case 0: v[this.byte()]=this.word(); break;
      case 1: v[this.byte()]=v[this.byte()]; break;
      case 2: v[this.byte()]+=v[this.byte()]; break;
      case 3: v[this.byte()]+=this.word(); break;
      case 4: {const target=this.word();this.stack.push(this.pc);this.pc=target;break;}
      case 5: if(!this.stack.length) throw Error('Empty return stack'); this.pc=this.stack.pop();break;
      case 6: return;
      case 7: this.pc=this.word();break;
      case 8: {
        const task=this.byte(),addr=this.word();
        if(task>=64)throw Error('Invalid task number');
        this.tasks[task].next=addr;break;
      }
      case 9: {const id=this.byte(),target=this.word();if(--v[id])this.pc=target;break;}
      case 10: {
        const mode=this.byte(),a=v[this.byte()];
        const b=(mode&128)?v[this.byte()]:(mode&64)?(this.word()<<16)>>16:this.byte();
        const target=this.word();
        if([a===b,a!==b,a>b,a>=b,a<b,a<=b][mode&7])this.pc=target;
        break;
      }
      case 11: this.pal=this.word()>>8;break;
      case 12: {
        const start=this.byte(),end=this.byte(),state=this.byte();
        if(end>=64 || state>2)throw Error('Invalid task state range');
        for(let i=start;i<=end;i++){
          if(state===2)this.tasks[i].next=-1;
          else this.tasks[i].nextPaused=Boolean(state);
        }
        break;
      }
      case 13: this.draw=this.page(this.byte());break;
      case 14: {
        const page=this.page(this.byte()),color=this.byte()&15;
        if(this.span)for(let y=0;y<200;y++)this.span(0,0,(page<<24)|(y<<16),320,color);
        else this.pages[page].fill(color);
        break;
      }
      case 15: {
        const src=this.byte(),dst=this.page(this.byte());
        const from=this.page(src>=254?src:src&3);
        const dy=(src<254 && (src&128))?v[249]:0;
        if(from!==dst && Math.abs(dy)<200) {
          const delta=dy*320;
          if(this.span){
            for(let y=Math.max(0,dy);y<200+Math.min(0,dy);y++)
              this.span(2,(from<<24)|((y-dy)<<16),(dst<<24)|(y<<16),320,0);
          }else this.pages[dst].set(this.pages[from].subarray(Math.max(0,-delta),64000-Math.max(0,delta)),Math.max(0,delta));
        }
        break;
      }
      case 16: {
        const n=this.byte();
        if(n===255) [this.front,this.back]=[this.back,this.front];
        else this.front=this.page(n);
        this.frame();this.frameDelay+=Math.max(1,v[255])*20;v[247]=0;break;
      }
      case 17: this.pc=-1;return;
      case 18: {
        const id=this.word(),x=this.byte(),y=this.byte(),color=this.byte();
        this.services.text?.(id,x,y,color);
        break;
      }
      case 19: v[this.byte()]-=v[this.byte()];break;
      case 20: v[this.byte()]&=this.word();break;
      case 21: v[this.byte()]|=this.word();break;
      case 22: v[this.byte()]<<=this.word()&15;break;
      case 23: {const id=this.byte();v[id]=(v[id]&65535) >>> (this.word()&15);break;}
      case 24: {
        const id=this.word(),pitch=this.byte(),volume=this.byte(),voice=this.byte();
        this.services.sound?.(id,pitch,volume,voice);break;
      }
      case 25: this.services.load?.(this.word());break;
      case 26: {
        const id=this.word(),delay=this.word(),pos=this.byte();
        this.services.music?.(id,delay,pos);break;
      }
      default: throw Error('Unsupported scene opcode 0x'+op.toString(16)+' at 0x'+address.toString(16));
      }
    }
    if(!this.done) throw Error('Scene did not yield within 8192 instructions');
  }
}
if(typeof module!=='undefined') module.exports=SceneVM;
