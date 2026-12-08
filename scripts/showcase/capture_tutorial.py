"""Capture the real app interactions and their positions for both tutorial languages."""
import argparse
import json
from pathlib import Path

import fitz
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
VIEWPORT = {"width": 400, "height": 640}


def worksheet(directory, poly):
    """Create the photo subsequently selected in the browser's file chooser."""
    with fitz.open(ROOT / "public/downloads/worksheet.pdf") as doc:
        page = doc[0]
        pix = page.get_pixmap(matrix=fitz.Matrix(1000/page.rect.width, 1414/page.rect.height))
        paper = Image.frombytes("RGB", (pix.width, pix.height), pix.samples).resize((1000, 1414))
    paper.save(directory / "sheet.png")
    width = max(x for x,y in poly)
    points = [[round(500+(x-width/2)*4.25), round(373+y*4.25)] for x,y in poly]
    points.append(points[0])
    (directory / "outline.json").write_text(json.dumps(points))
    draw = ImageDraw.Draw(paper)
    draw.line([tuple(p) for p in points], fill="#352d27", width=9, joint="curve")
    draw.ellipse((385,1102,415,1132),fill="#352d27")
    paper.save(directory / "Gingerbread.jpg", quality=96, subsampling=0)
    return directory / "Gingerbread.jpg"


def capture(browser, directory, url, lang):
    dest = directory / lang
    dest.mkdir(exist_ok=True)
    ctx = browser.new_context(viewport=VIEWPORT, device_scale_factor=4, locale="en-HK" if lang=="en" else "zh-HK")
    page = ctx.new_page()
    page.goto(url)
    page.locator("#canvas .cookie-shadow").wait_for()
    page.locator("#language").select_option(lang)
    page.evaluate("document.fonts.ready")
    meta = {"points": {}, "sequences": {}, "actions": {}}
    def mid(selector):
        box = page.locator(selector).bounding_box()
        assert box,selector
        return [box["x"]+box["width"]/2,box["y"]+box["height"]/2]
    def snap(name):
        page.screenshot(path=str(dest/(name+".jpg")), quality=91, type="jpeg",
                        animations="disabled", caret="hide")
        return name
    def scroll_to(name, anchor, level=407):
        y=page.evaluate("scrollY")
        target=page.locator(anchor).evaluate("(e,level)=>Math.min(document.documentElement.scrollHeight-innerHeight,Math.max(0,scrollY+e.getBoundingClientRect().top-level))",level)
        seq = []
        # Sample every frame of a 0.65-second touch scroll.
        for i in range(20):
            t=(i+1)/20
            page.evaluate("y=>window.scrollTo({top:y,behavior:'instant'})",y+(target-y)*(t*t*(3-2*t)))
            seq.append(snap(f"{name}-{i:02d}"))
        meta["sequences"][name] = seq
    def click(name, selector, position=None):
        target=page.locator(selector)
        point=position or mid(selector)
        hit=target.evaluate("""(el,[x,y])=>{
          const r=el.getBoundingClientRect(), hit=document.elementFromPoint(x,y);
          return {matches:el.contains(hit), rect:[r.x,r.y,r.right,r.bottom],
            point:[x,y], label:el.innerText||el.getAttribute('aria-label')||el.id}
        }""",point)
        assert hit["matches"],(name,selector,hit)
        page.mouse.move(*point)
        snap(name+"-before")
        page.mouse.down()
        snap(name+"-down")
        page.mouse.up()
        meta["actions"][name]={**hit,"selector":selector}
        meta["points"][name]=point
    def coords(points):
        return page.locator("#canvas").evaluate("""(e,ps)=>ps.map(([x,y])=>{
          const p=new DOMPoint(x,y).matrixTransform(e.getScreenCTM()); return [p.x,p.y]})""",points)
    def record_point(name,selector):
        meta["points"][name]=mid(selector)

    poly=page.evaluate("""async()=>{const m=await import('/workshop/model.js');return m.geometry(m.newDesign(),'man').poly}""")
    imagefile=worksheet(directory,poly)
    assert page.locator("[data-fill=full]").get_attribute("aria-pressed")=="true"
    assert page.locator("#canvas .cookie-shadow g[stroke-linecap=round]").count()==0
    snap("welcome")
    with page.expect_file_chooser() as chooser:
        click("add","#upload-outline")
    chooser.value.set_files(str(imagefile))
    page.wait_for_function("""document.querySelector('[data-fill=honey]').getAttribute('aria-pressed')==='true'""")
    page.wait_for_function("!document.querySelector('#notice').textContent",timeout=12000)
    snap("honey")
    meta["points"]["cookie"]=mid("#canvas")
    click("styles","#choose-template")
    snap("styles")
    click("blank","[data-preset=blank]")
    assert page.locator("[data-fill=full]").get_attribute("aria-pressed")=="true"
    assert page.locator("[data-preset=blank]").get_attribute("aria-pressed")=="true"
    snap("reset")
    scroll_to("scroll-fill","#fill-options",372)
    click("full","[data-fill=full]")
    snap("full")
    click("draw","[data-tool=draw]")
    snap("ready")
    w=max(x for x,y in poly)
    eye1,eye2=coords([[w*.425,15],[w*.575,15]])
    smile=coords([[w*(.421+.158*i/40),22+5*(1-(2*i/40-1)**2)] for i in range(41)])
    meta["points"].update({"eye1":eye1,"eye2":eye2,"smile":smile})
    for n,p in enumerate((eye1,eye2),1):
        click(f"eye{n}","#canvas",p)
        snap(f"eye{n}")
    # Sample the browser's actual SVG gesture as it is drawn. Each frame and
    # its pointer position stay together when the video is projected.
    page.mouse.move(*smile[0]); page.mouse.down()
    for i,pt in enumerate(smile[1:],1):
        page.mouse.move(*pt)
        snap(f"smile-{i:02d}")
    page.mouse.up()
    snap("face")
    canvas_view=page.locator("#canvas").get_attribute("viewBox")
    meta["canvas_view"]=canvas_view
    scroll_to("scroll-upload","#submit-design",422)
    click("upload","#submit-design")
    snap("dialog")
    click("name","#visitor-name")
    for i,letter in enumerate("Mia",1):
        page.locator("#visitor-name").press_sequentially(letter)
        snap(f"type{i}")
    with page.expect_response(lambda r:"/api/designs" in r.url and r.request.method=="POST") as posted:
        click("send","#name-form button[type=submit]")
    assert posted.value.ok,posted.value.status
    saved=posted.value.request.post_data_json
    strokes=saved["design"]["parts"]["man"]["strokes"]
    assert saved["name"]=="Mia" and len(strokes)==3 and all(s["ink"]=="white" for s in strokes),len(strokes)
    page.wait_for_function("document.querySelector('#upload-status').textContent.includes('Mia')")
    record_point("success","#upload-status")
    snap("sent")
    print(lang, "submitted",len(strokes),"white strokes",posted.value.status)
    (dest/"screens.json").write_text(json.dumps(meta),encoding="utf-8")
    ctx.close()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("directory",type=Path)
    parser.add_argument("--url",default="http://127.0.0.1:4257")
    parser.add_argument("--language",choices=["en","yue","both"],default="both")
    args=parser.parse_args()
    directory=args.directory.resolve()
    directory.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="msedge")
        for lang in ["en","yue"] if args.language=="both" else [args.language]:
            capture(browser,directory,args.url,lang)
        browser.close()


if __name__=="__main__":
    main()
