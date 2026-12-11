"""Rehearse a shared-tablet workshop using 20 isolated browser sessions.

Default: a disposable local SQLite server. For an explicitly requested production
rehearsal, pass --url and --receipts to record the exact synthetic uploads for cleanup.
"""
import argparse
import asyncio
from io import BytesIO
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import time
import uuid

import fitz
from PIL import Image, ImageDraw, ImageEnhance, ImageStat
from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
FORMATS = [("JPEG", "jpeg"), ("PNG", "png"), ("WEBP", "webp")]
FILLS = ["full", "honey", "waves", "stripes"]


def worksheet_photo(index):
    with fitz.open(ROOT / "public/downloads/worksheet.pdf") as document:
        pixels = document[0].get_pixmap(matrix=fitz.Matrix(1.7, 1.7))
    sheet = Image.frombytes("RGB", (pixels.width, pixels.height), pixels.samples)
    w, h = sheet.size
    pen = ImageDraw.Draw(sheet)
    pen.rounded_rectangle((w*.29, h*.31, w*(.62 + index*.005), h*.55),
                          radius=24 + index, outline="black", width=8)
    cx, cy, r = w*(.2 + (index % 4)*.2), h*.79, w*.015
    pen.ellipse((cx-r, cy-r, cx+r, cy+r), fill="black")
    if index % 2:
        sheet = sheet.rotate(180)
    if index % 3 == 0:
        # Phone photos in a shadow can put unmarked paper below gray level 165.
        sheet = ImageEnhance.Brightness(sheet).enhance(.58)
    width = (640, 900, 1300)[index % 3]
    sheet = sheet.resize((width, round(width*h/w)), Image.Resampling.LANCZOS)
    fmt, ext = FORMATS[index % 3]
    buffer = BytesIO()
    sheet.save(buffer, fmt, quality=85)
    return {"name": f"worksheet.{ext}", "mimeType": "image/"+ext, "buffer": buffer.getvalue()}


async def run(base, receipts_path, mixed_engines=False):
    group = uuid.uuid4().hex[:8]
    name = "試印/"+group  # same visible nickname for every visitor, including a filename separator
    receipts, visitors, errors = {}, [], []
    filenames = set()

    def record(i, receipt):
        assert re.fullmatch(r"[0-9a-f]{24}", receipt)
        assert i not in receipts or receipts[i]["id"] == receipt
        receipts[i] = {"id": receipt, "name": name, "fill": FILLS[i % 4]}
        if receipts_path:
            receipts_path.write_text(json.dumps(list(receipts.values()), ensure_ascii=False), encoding="utf8")

    async def start(browser, i, device):
        context = await browser.new_context(**device)
        page = await context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        await page.goto(base+"/?lang=en")
        await expect(page.locator("#language option")).to_have_count(2)
        await expect(page.locator("#language")).to_have_value("en")
        await expect(page.locator("[data-fill]")).to_have_count(4)
        await expect(page.locator("#empty-tray")).to_be_visible()
        if i == 0:
            await page.locator("#image-file").set_input_files({"name":"damaged.jpg","mimeType":"image/jpeg","buffer":b"bad"})
            await expect(page.locator("#photo-status")).to_contain_text("readable")
            await expect(page.locator("#submit-design")).to_be_hidden()
        await page.locator("#image-file").set_input_files(worksheet_photo(i))
        fill = FILLS[i % 4]
        await expect(page.locator(f"[data-fill={fill}]")).to_have_attribute("aria-pressed", "true", timeout=20000)
        await page.locator("#submit-design").click()
        await page.locator("#visitor-name").fill(name)
        return page

    async def send(page, i):
        async with page.expect_response(lambda r: r.request.method=="POST" and "/api/designs" in r.url,
                                        timeout=60000) as request:
            await page.locator("#name-form button[type=submit]").click()
        response = await request.value
        assert response.status == 201, response.status
        key = (await response.json())["id"]
        record(i, key)
        await expect(page.locator("#upload-status")).to_contain_text(key[:8])

    async def check_download(page, selector, extension, key):
        async with page.expect_download(timeout=30000) as request:
            await page.locator(selector).click()
        file = await request.value
        filename = file.suggested_filename
        assert filename.startswith("試印-"+group+"_picture_") and key in filename and filename.endswith("."+extension), filename
        assert not re.search(r'[<>:"/\\|?*]', filename) and filename not in filenames
        filenames.add(filename)
        path = await file.path()
        assert path.stat().st_size > 1000
        if extension == "png":
            with Image.open(path) as image:
                assert image.size == (1024,1024) and min(ImageStat.Stat(image.convert("RGB")).stddev) > 5
        elif extension == "gcode":
            assert "G28" in path.read_text() and "G1 " in path.read_text()
        elif extension == "stl":
            with path.open("rb") as mesh:
                mesh.seek(80)
                assert path.stat().st_size == 84 + 50 * int.from_bytes(mesh.read(4),"little")
        return filename.split("_"+key+"_")[0]

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel="msedge" if os.name=="nt" else None)
        engines=[browser]
        try:
            if mixed_engines:
                engines.append(await pw.chromium.launch(channel="chrome"))
                engines.append(await pw.webkit.launch())
            for first in range(0,20,4):
                pending=[]
                for i in range(first, first+4):
                    if mixed_engines:
                        engine=engines[i%3]
                        device=[{"viewport":{"width":1180,"height":844}},pw.devices["Pixel 7"],pw.devices["iPhone 13"]][i%3]
                    else:
                        engine=browser
                        device={"viewport":{"width":390 if i%2 else 1100,"height":844},
                                "is_mobile":bool(i%2),"has_touch":bool(i%2)}
                    pending.append(start(engine,i,device))
                visitors.extend(await asyncio.gather(*pending))
            first = visitors[0]
            # Simulate a lost acknowledgement after storage accepts the first attempt.
            async def lose_ack(route):
                actual=await route.fetch()
                assert actual.status==201
                record(0,(await actual.json())["id"])
                await route.fulfill(status=503,body='{}',content_type='application/json')
            await first.route("**/api/designs",lose_ack,times=1)
            await first.locator("#name-form button[type=submit]").click()
            await expect(first.locator("#upload-status")).to_contain_text("try again",ignore_case=True)
            await first.locator("#submit-design").click()
            await expect(first.locator("#visitor-name")).to_have_value(name)
            started=time.perf_counter()
            sent=await asyncio.gather(*(send(page,i) for i,page in enumerate(visitors)),return_exceptions=True)
            for result in sent:
                if isinstance(result,BaseException): raise result
            elapsed=time.perf_counter()-started
            assert len({r["id"] for r in receipts.values()}) == 20
            bench=await browser.new_page(viewport={"width":1280,"height":850})
            bench.on("pageerror",lambda error:errors.append(str(error)))
            await bench.goto(base+"/operator.html?lang=en")
            await expect(bench.locator("#upload-grid button").first).to_be_visible(timeout=30000)
            target={r["id"] for r in receipts.values()}
            while True:
                cards=set(await bench.locator("#upload-grid button").evaluate_all("a=>a.map(x=>x.dataset.upload)"))
                if target <= cards: break
                assert await bench.locator("#more-uploads").is_visible(), "Missing submitted cards"
                size=len(cards)
                await bench.locator("#more-uploads").click()
                await bench.wait_for_function("n=>document.querySelectorAll('#upload-grid button').length>n",arg=size)
            for i,page in enumerate(visitors):
                row=receipts[i];key=row["id"]
                card=bench.locator(f'#upload-grid [data-upload="{key}"]')
                await expect(card.locator("strong")).to_have_text(name)
                await expect(card.locator("small")).to_have_text(key[:8])
                await expect(card.locator("svg path").first).to_be_attached()
                await card.click()
                await expect(bench.locator("#inbox-status")).to_contain_text(key[:8])
                full=await (await bench.request.get(base+"/api/designs?id="+key)).json()
                assert full["id"]==key and full["design"]["parts"]["man"]["cookieFill"]==row["fill"]
                stems=[await check_download(page,"#visitor-png","png",key)]
                for selector,ext in [("#operator-png","png"),("#stl","stl"),("#food","gcode")]:
                    stems.append(await check_download(bench,selector,ext,key))
                if i==0:
                    stems.append(await check_download(bench,"#food","gcode",key))
                    async with bench.expect_download() as saved:
                        await bench.locator("#save").click()
                    plate_file=await saved.value
                    await bench.locator("#file").set_input_files(await plate_file.path())
                    await expect(bench.locator("#design-status")).to_contain_text("Opened")
                    stems.append(await check_download(bench,"#operator-png","png",key))
                assert len(set(stems))==1
                await page.locator("#next-visitor").click()
                await expect(page.locator("#empty-tray")).to_be_visible()
                await expect(page.locator("#visitor-name")).to_have_value("")
            assert not errors, errors
            clients="7 desktop Edge, 7 Chrome/Pixel 7 emulations, 6 WebKit/iPhone 13 emulations" if mixed_engines else "20 Edge contexts"
            print(f"20 independent sessions ({clients}), 20 distinct records, {len(filenames)} unique downloads. "
                  f"20 concurrent submissions acknowledged in {elapsed:.2f}s. Duplicate nicknames, "
                  "PNG/JPEG/WebP, resized/rotated sheets, failed image, idempotent retry, "
                  "gallery pagination, exports and tablet reset passed.")
        finally:
            for engine in engines:
                await engine.close()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--url")
    parser.add_argument("--receipts",type=Path)
    parser.add_argument("--mixed-engines",action="store_true",help="Use installed Chrome, Edge and Playwright WebKit")
    args=parser.parse_args()
    if args.url and (not args.receipts or args.receipts.exists()):
        parser.error("External rehearsals require a new --receipts path for exact cleanup.")
    if args.url:
        asyncio.run(run(args.url.rstrip("/"),args.receipts,args.mixed_engines))
        return
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0)); port=str(sock.getsockname()[1])
    server=subprocess.Popen(["node","scripts/serve.mjs"],cwd=ROOT,env={**os.environ,"STUDIO_DB":":memory:","PORT":port})
    try:
        from urllib.request import urlopen
        url="http://127.0.0.1:"+port
        for _ in range(80):
            try:
                with urlopen(url,timeout=1):break
            except OSError:time.sleep(.1)
        asyncio.run(run(url,None,args.mixed_engines))
    finally:
        server.terminate();server.wait()


if __name__=="__main__": main()
