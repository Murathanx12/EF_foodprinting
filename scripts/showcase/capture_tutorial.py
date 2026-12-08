"""Capture the real visitor UI and completed printed-sheet examples on a local test server."""
import argparse
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("directory",type=Path)
    cli.add_argument("--url",default="http://127.0.0.1:4926")
    a=cli.parse_args()
    work=a.directory.resolve()
    metadata={}
    with sync_playwright() as p:
        b=p.chromium.launch(channel="msedge")
        page=b.new_page(viewport={"width":400,"height":600},device_scale_factor=2,locale="zh-HK")
        page.goto(a.url)
        page.locator("[data-preset=classic]").wait_for()
        page.evaluate("document.fonts.ready")
        def focus(selector):
            page.locator(selector).evaluate("e=>window.scrollBy(0,e.getBoundingClientRect().y-390)")
            page.wait_for_timeout(180)
        def snap(name,target=None):
            coords=None
            if target:
                box=page.locator(target).bounding_box()
                coords=[box["x"]+box["width"]/2,box["y"]+box["height"]/2]
            metadata[name]=coords
            page.screenshot(path=str(work/(name+".png")),animations="disabled")

        poly=page.evaluate("""async()=>{const m=await import('/workshop/model.js');return m.geometry(m.newDesign(),'man').poly}""")
        xs,ys=zip(*poly)
        w,h=max(xs)-min(xs),max(ys)-min(ys)
        points=[(round(500+(x-w/2)*4.25),round(373+y*4.25)) for x,y in poly]
        points.append(points[0])
        paper=Image.open(work/"sheet.png").convert("RGB")
        def sheet(name,mark,face):
            im=paper.copy()
            dr=ImageDraw.Draw(im)
            dr.line(points,fill="#352d27",width=9,joint="curve")
            dr.ellipse((mark-15,1117-15,mark+15,1117+15),fill="#352d27")
            if face:
                for x in (471,529):
                    dr.ellipse((x-8,438-8,x+8,438+8),fill="#352d27")
                dr.arc((474,456,526,486),0,180,fill="#352d27",width=8)
            im.save(work/(name+".png"))
        sheet("paper-honey",400,False)
        sheet("paper-full",200,True)
        (work/"outline.json").write_text(json.dumps(points))
        snap("welcome")
        focus("#shape-tools")
        snap("choices","#choose-template")
        snap("choose-photo","#upload-outline")
        def upload(name,fill):
            page.locator("#image-file").set_input_files(str(work/(name+".png")))
            page.wait_for_function("(f)=>document.querySelector('[data-fill='+f+']').getAttribute('aria-pressed')==='true' && document.querySelector('#upload-outline').getAttribute('aria-pressed')==='true'",arg=fill,timeout=15000)
            page.wait_for_timeout(5100)
        upload("paper-honey","honey")
        focus("#fill-options")
        snap("honey","[data-fill=honey]")
        page.locator("[data-fill=waves]").click()
        snap("wave","[data-fill=waves]")
        page.locator("[data-fill=stripes]").click()
        snap("lines","[data-fill=stripes]")
        upload("paper-full","full")
        focus("#fill-options")
        snap("face","[data-fill=full]")
        page.locator("[data-tool=stamp]").click()
        page.locator("[data-stamp=button]").click()
        focus("#stamps")
        snap("stamp-select","[data-stamp=button]")
        def stamp_at(fx,fy):
            xy=page.locator("#canvas").evaluate("""(c,[x,y])=>{const v=c.viewBox.baseVal;const p=new DOMPoint(v.x+v.width*x,v.y+v.height*y).matrixTransform(c.getScreenCTM());return [p.x,p.y]}""",[fx,fy])
            page.mouse.click(*xy)
            return xy
        at=stamp_at(.5,.48)
        snap("stamped")
        metadata["stamped"]=at
        focus("#submit-design")
        snap("upload","#submit-design")
        page.locator("#submit-design").click()
        page.locator("#visitor-name").fill("小豆")
        snap("name","#name-form button[type=submit]")
        with page.expect_response(lambda r:"/api/designs" in r.url and r.request.method=="POST") as response:
            page.locator("#name-form button[type=submit]").click()
        assert response.value.ok, response.value.status
        page.wait_for_function("document.querySelector('#upload-status').textContent.includes('小豆')")
        focus("#submit-design")
        snap("sent","#upload-status")
        print("confirmed local upload",response.value.status, page.locator("#upload-status").inner_text())
        page.goto(a.url)
        page.locator("#draw-outline").click()
        focus("#draw-outline")
        coords=page.locator("#canvas").evaluate("""(c,ps)=>ps.map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(c.getScreenCTM());return [p.x,p.y]})""",[[80+(x-w/2)*.85,9+y*.85] for x,y in poly+[poly[0]]])
        snap("draw-empty")
        page.mouse.move(*coords[0]); page.mouse.down()
        for i,xy in enumerate(coords):
            page.mouse.move(*xy)
            if i%max(1,len(coords)//32)==0:
                n=f"draw-{i:03d}";snap(n);metadata[n]=xy
        page.mouse.up()
        page.locator("#finish-outline").click()
        snap("draw-final")
        print("captured canvas outline",len(coords))
        b.close()
    (work/"screens.json").write_text(json.dumps(metadata))


if __name__=="__main__":
    main()
