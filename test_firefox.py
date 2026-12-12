"""Check firmware mount, indexed polygon scanout and keyboard steering in Firefox."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE=Path(__file__).resolve().parent
PIXELS="""canvas => {
    const rgba=canvas.getContext('2d').getImageData(0,0,320,240).data;
    let count=0,total=0;
    for(let i=0;i<rgba.length;i+=4) {
        if(rgba[i]>200 && rgba[i+1]>140) { total+=(i/4)%320; count++; }
    }
    return [count,total/count];
}"""
MAST="""canvas => {
    const ctx=canvas.getContext('2d');
    return [[60,158],[160,158]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data));
}"""
with sync_playwright() as engine:
    cached=sorted((Path(os.environ.get('LOCALAPPDATA','.'))/'ms-playwright').glob('firefox-*/firefox/firefox.exe'))
    browser=engine.firefox.launch(executable_path=cached[-1] if cached else None)
    page=browser.new_page()
    page.goto((HERE/'Motion Study.html').as_uri())
    canvas=page.frame_locator('#cartridge-screen').locator('canvas')
    canvas.wait_for()
    canvas.element_handle().wait_for_element_state('visible')
    page.wait_for_function("""() => {
        const canvas=document.querySelector('#cartridge-screen')?.contentDocument.querySelector('canvas');
        return canvas?.getContext('2d').getImageData(160,98,1,1).data[0]>200;
    }""")
    start=canvas.evaluate(PIXELS)
    page.keyboard.down('ArrowRight')
    page.wait_for_timeout(450)
    page.keyboard.up('ArrowRight')
    end=canvas.evaluate(PIXELS)
    assert start[0]==end[0] and start[0]>100 and end[1]>start[1]+5,(start,end)
    restored=int(canvas.get_attribute('data-restored-pixels'))
    assert restored>0,restored
    print('Pixels restored through the FS32 tag plane:',restored)
    light=page.frame_locator('#cartridge-screen').locator('#light')
    assert light.is_checked()
    page.frames[-1].wait_for_function("Number(document.querySelector('canvas').dataset.shadedPixels)>0")
    lit=canvas.evaluate(MAST)
    light.uncheck()
    page.frames[-1].wait_for_function(
        "(lit) => document.querySelector('canvas').getContext('2d')"
        ".getImageData(60,158,1,1).data.some((value,i)=>value!==lit[i])",arg=lit[0])
    mast=canvas.evaluate(MAST)
    assert lit[0]!=mast[0] and lit[1]==mast[1],(mast,lit)
    print('Visible sail pixels and horizontal centroid:',start,end)
    browser.close()
