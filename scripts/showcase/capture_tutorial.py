"""Capture the real app interactions and their positions for both tutorial languages."""
import argparse
import json
import math
from pathlib import Path

import fitz
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[2]
VIEWPORT = {"width": 400, "height": 640}


def worksheet(directory, poly, lang):
    """Create the photo subsequently selected in the browser's file chooser."""
    filename = "worksheet.en.pdf" if lang == "en" else "worksheet.pdf"
    with fitz.open(ROOT / "public/downloads" / filename) as doc:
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
    paper.save(directory / "drawn.png")
    # Shade just the second answer circle, at 40% of A4 width and 79% of height.
    mark = []
    for step in range(241):
        t = step / 240
        angle = 2 * math.pi * 5 * t
        mark.append([400 + 15*t*math.cos(angle), .79*1414 + 15*t*math.sin(angle)])
    (directory / "mark.json").write_text(json.dumps(mark))
    draw.line([tuple(p) for p in mark], fill="#352d27", width=5, joint="curve")
    paper.save(directory / "Gingerbread.jpg", quality=96, subsampling=0)
    return directory / "Gingerbread.jpg"


def capture(browser, directory, url, lang):
    dest = directory / lang
    dest.mkdir(exist_ok=True)
    ctx = browser.new_context(viewport=VIEWPORT, device_scale_factor=4, locale="en-HK" if lang=="en" else "zh-HK")
    page = ctx.new_page()
    page.goto(url)
    page.locator("#empty-tray").wait_for()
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
    poly=page.evaluate("""async()=>{const m=await import('/workshop/model.js');return m.geometry(m.newDesign(),'man').poly}""")
    imagefile=worksheet(dest,poly,lang)
    assert page.locator("#canvas .cookie-shadow").count()==0
    snap("welcome")
    click("add","#upload-outline")
    with page.expect_file_chooser() as chooser:
        click("choose-file","#choose-file")
    chooser.value.set_files(str(imagefile))
    page.locator('#photo-status[data-state="success"]').wait_for()
    page.locator("#canvas .cookie-shadow").wait_for()
    assert page.locator("[data-fill=honey]").get_attribute("aria-pressed")=="true"
    assert page.locator("#submit-design").is_enabled()
    snap("traced")
    scroll_to("scroll-fill","#fill-options",345)
    snap("pattern")
    # Capture the same real cookie without the tray button for the product close-up.
    page.screenshot(path=str(dest/"pattern-detail.jpg"),quality=91,type="jpeg",
                    animations="disabled",caret="hide",style="#tray-actions{visibility:hidden}")
    meta["points"]["cookie"]=mid("#canvas .cookie-shadow")
    scroll_to("scroll-upload","#submit-design",422)
    click("upload","#submit-design")
    snap("dialog")
    for i,letter in enumerate("Mia",1):
        page.locator("#visitor-name").press_sequentially(letter)
        snap(f"type{i}")
    with page.expect_response(lambda r:"/api/designs" in r.url and r.request.method=="POST") as posted:
        click("send","#name-form button[type=submit]")
    assert posted.value.ok,posted.value.status
    saved=posted.value.request.post_data_json
    part=saved["design"]["parts"]["man"]
    assert saved["name"]=="Mia" and part["cookieFill"]=="honey" and not part["strokes"]
    page.wait_for_function("document.querySelector('#upload-status').textContent.includes('Mia')")
    snap("sent")
    print(lang, "paper mark recognised as honeycomb on import, Mia submitted",posted.value.status)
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
