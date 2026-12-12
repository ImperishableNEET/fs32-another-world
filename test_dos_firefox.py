"""Play Interplay's DOS preview through the real FS32 frontend in Firefox."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
with sync_playwright() as engine:
    cached=sorted((Path(os.environ.get('LOCALAPPDATA','.'))/'ms-playwright').glob('firefox-*/firefox/firefox.exe'))
    browser=engine.firefox.launch(executable_path=cached[-1] if cached else None)
    page=browser.new_page()
    page.goto((HERE/'private'/'Another World.private.html').as_uri())
    iframe=page.frame_locator('#cartridge-screen')
    iframe.locator('canvas').wait_for()
    frame=page.frames[-1]
    frame.evaluate("""() => {
      const mixer=window.fieldAudioMixer;
      window.fieldAudioMixer=(...args)=>{
        const bus=mixer(...args),setReply=bus.setStereoReply.bind(bus);
        bus.setStereoReply=(...values)=>{
          window.testReply=values;
          return setReply(...values);
        };
        return bus;
      };
      const connect=AudioNode.prototype.connect;window.testPeak=0;
      AudioNode.prototype.connect=function(destination,...args){
        if(destination===this.context.destination){
          const analyser=this.context.createAnalyser();
          connect.call(this,analyser);
          const samples=new Float32Array(analyser.fftSize);
          const probe=()=>{analyser.getFloatTimeDomainData(samples);
            for(const sample of samples)window.testPeak=Math.max(testPeak,Math.abs(sample));
            if(testPeak<.005)requestAnimationFrame(probe);};
          requestAnimationFrame(probe);
        }
        return connect.call(this,destination,...args);
      };
    }""")
    iframe.locator('#audio').click()
    reply=iframe.locator('#reply')
    reply.wait_for()
    assert reply.get_attribute('aria-pressed')=='true'
    assert frame.evaluate('testReply')==[.14,.10]
    iframe.locator('#water').click()
    page.keyboard.down('ArrowUp')
    frame.wait_for_function('awDiagnostics().actorY===182 && awDiagnostics().actorX===200',timeout=15000)
    page.keyboard.up('ArrowUp')
    shore=frame.evaluate('awDiagnostics()')
    page.wait_for_timeout(1900)
    page.keyboard.down('ArrowRight')
    page.keyboard.down(' ')
    frame.wait_for_function('awDiagnostics().actorX>=285',timeout=6500)
    running=frame.evaluate('awDiagnostics()')
    iframe.locator('canvas').screenshot(path=HERE/'private'/'Shore run.png')
    frame.wait_for_function('awDiagnostics().actorX<100',timeout=5000)
    next_room=frame.evaluate('awDiagnostics()')
    page.keyboard.up(' ')
    page.keyboard.up('ArrowRight')
    level=frame.evaluate('testPeak')
    assert not next_room['failure'] and level>.005 and next_room['room']!=shore['room'],(shore,next_room,level)
    print('Pool exit',shore,'Run',running,'Next room',next_room,'Audio peak',level)
    iframe.locator('#intro').click()
    frame.wait_for_function('awDiagnostics().frames>=24 && awDiagnostics().notes>0',timeout=20000)
    intro=frame.evaluate('awDiagnostics()')
    assert intro['part']==16001 and not intro['failure']
    reply.click()
    assert reply.get_attribute('aria-pressed')=='false'
    assert frame.evaluate('testReply')==[0,0]
    assert frame.evaluate('awDiagnostics().part')==16001
    print('Intro',intro)
    browser.close()


