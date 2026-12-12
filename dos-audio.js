'use strict';
const awWord=(bytes,at)=>(bytes[at]<<8)|bytes[at+1];
class DOSAudio {
  constructor(resource,sync){
    this.resource=resource;this.sync=sync;this.voices=[];this.cache=new Map();this.playing=null;
    this.soundEvents=0;this.notes=0;
  }
  async enable(){
    if(!this.context){
      this.context=new AudioContext();
      this.master=this.context.createGain();
      this.master.gain.value=.32;
      this.master.connect(this.context.destination);
      this.mixer=window.fieldAudioMixer?.(this.context,this.master,'arcade');
      this.input=this.mixer?.effects??window.fieldMixBus?.(this.context,this.master,'arcade')??this.master;
      this.musicInput=this.mixer?.music??this.input;
    }
    await this.context.resume();
  }
  setStereoReply(enabled){this.mixer?.setStereoReply?.(enabled ? .14 : 0,enabled ? .10 : 0)}
  stop(channel){
    const voice=this.voices[channel];
    if(!voice)return;
    this.voices[channel]=null;
    const now=this.context.currentTime;
    const release=now+.006;
    voice.gain.gain.setValueAtTime(voice.gain.gain.value,now);
    voice.gain.gain.linearRampToValueAtTime(0,release);
    voice.source.stop(release);
  }
  reset(){
    for(let i=0;i<4;i++)this.stop(i);
    this.playing=null;
  }
  sample(id,rate,volume,channel,input=this.input,cue){
    this.soundEvents++;
    if(!this.context || this.context.state!=='running')return;
    this.stop(channel);
    const data=this.resource(0,id);
    if(!data||!volume)return;
    const first=awWord(data,0)*2,loop=awWord(data,2)*2;
    const len=Math.min(first+loop,data.length-8);
    if(len<=0)return;
    let buffer=this.cache.get(id);
    if(!buffer){
      buffer=this.context.createBuffer(1,len,22050);
      const output=buffer.getChannelData(0);
      for(let i=0;i<len;i++)output[i]=(data[i+8]<<24>>24)/128;
      this.cache.set(id,buffer);
    }
    const source=this.context.createBufferSource(),gain=this.context.createGain();
    gain.gain.value=Math.min(63,volume)/63;
    source.buffer=buffer;
    source.playbackRate.value=rate/22050;
    if(loop && len>first){source.loop=true;source.loopStart=first/22050;source.loopEnd=len/22050;}
    source.connect(gain);
    const spatial=cue&&window.fieldSpatialVoice?.(this.context,gain,input,input);
    if(spatial)spatial.set(cue,true);
    else gain.connect(input);
    const voice={source,gain};
    source.onended=()=>{
      source.disconnect();
      if(this.voices[channel]===voice)this.voices[channel]=null;
      if(spatial)spatial.finish();
      else gain.disconnect();
    };
    this.voices[channel]=voice;source.start();
  }
  effect(id,pitch,volume,channel,cue){
    const periods=[1076,1016,960,906,856,808,762,720,678,640,604,570,538,508,480,453,428,404,381,360,339,320,302,285,269,254,240,226,214,202,190,180,170,160,151,143,135,127,120,113];
    this.sample(id,3579546/periods[Math.min(39,pitch)],volume,channel&3,this.input,cue);
  }
  music(id,delay,pos){
    if(!id){
      if(delay&&this.playing)this.playing.delay=delay;
      else this.reset();
      return;
    }
    const data=this.resource(1,id);
    if(!data)return;
    this.playing={data,delay:delay||awWord(data,0),order:pos,row:0,left:0};
  }
  advance(ms){
    const song=this.playing;
    if(!song)return;
    song.left-=ms;
    const data=song.data;
    while(song.left<=0){
      if(song.order>=data[63]){this.playing=null;break;}
      const base=192+1024*data[64+song.order]+16*song.row;
      for(let ch=0;ch<4;ch++){
        const period=awWord(data,base+4*ch),cmd=awWord(data,base+4*ch+2);
        if(period===65533){this.sync(cmd);continue;}
        if(period===65534){this.stop(ch);continue;}
        const instrument=cmd>>>12;
        if(!instrument||!period)continue;
        const ins=2+4*(instrument-1),sample=awWord(data,ins);
        let volume=awWord(data,ins+2);
        if((cmd>>8&15)===5)volume+=cmd&255;
        if((cmd>>8&15)===6)volume-=cmd&255;
        this.notes++;
        this.sample(sample,7159092/(period*2),Math.max(0,volume),ch,this.musicInput);
      }
      if(++song.row===64){song.row=0;song.order++;}
      song.left+=Math.max(1,song.delay*60000/7159092);
    }
  }
}

