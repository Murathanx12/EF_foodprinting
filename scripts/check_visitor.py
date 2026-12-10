"""Exercise the public visitor flow in real browser sessions against a temporary database."""
import os
import socket
import subprocess
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
DRAWING = b"""<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">
<rect width="300" height="300" fill="white"/><rect x="42" y="20" width="218" height="258"
rx="44" fill="white" stroke="black" stroke-width="7"/><circle cx="110" cy="125" r="7"/>
<circle cx="190" cy="125" r="7"/></svg>"""


def verify(browser, url):
    phone = browser.new_page(viewport={"width": 390, "height": 740}, is_mobile=True, has_touch=True)
    tablet = browser.new_page(viewport={"width": 1024, "height": 768})
    for page in (phone, tablet):
        page.goto(url)
        expect(page.locator("#empty-tray")).to_be_visible()
        expect(page.locator("#submit-design")).to_be_hidden()
        expect(page.locator("#canvas .cookie-shadow")).to_have_count(0)
        expect(page.locator("#draw-outline")).to_be_visible()
        expect(page.locator("#presets")).to_be_hidden()
        expect(page.locator("#decorate")).to_be_hidden()
    expect(phone.locator("html")).to_have_attribute("lang", "zh-Hant-HK")
    phone.select_option("#language", "en")
    expect(phone.locator("#upload-outline")).to_have_text("Add photo")
    phone.evaluate("""() => {navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('Permission denied', 'NotAllowedError');
    }}""")
    phone.click("#upload-outline")
    expect(phone.locator("#camera-status")).to_contain_text("Camera unavailable")
    with phone.expect_file_chooser() as chooser:
        phone.click("#choose-file")
    chooser.value.set_files({"name": "drawing.svg", "mimeType": "image/svg+xml", "buffer": DRAWING})
    expect(phone.locator("#photo-status[data-state=success]")).to_have_text("Photo added! Choose a filling.")
    expect(phone.locator("#canvas .cookie-shadow")).to_be_visible()
    expect(phone.locator("[data-fill][aria-pressed=true]")).to_have_count(0)
    expect(phone.locator("#submit-design")).to_be_disabled()
    expect(tablet.locator("#empty-tray")).to_be_visible()
    for fill in ("full", "honey", "waves", "stripes"):
        phone.click(f"[data-fill={fill}]")
        expect(phone.locator(f"[data-fill={fill}]")).to_have_attribute("aria-pressed", "true")
        expect(phone.locator("#photo-status")).to_have_text("Filling selected.")
        expect(phone.locator("#submit-design")).to_be_enabled()

    tablet.select_option("#language", "zh-Hant-HK")
    expect(tablet.locator("html")).to_have_attribute("lang", "zh-Hant-HK")
    tablet.click("#choose-template")
    expect(tablet.locator("[data-preset]")).to_have_count(6)
    tablet.click("[data-preset=tree]")
    expect(tablet.locator("#submit-design")).to_be_disabled()
    tablet.click("[data-fill=full]")
    expect(tablet.locator("#photo-status")).to_have_text("已選擇花紋。")

    for page, name, fill in [(phone, "Kai", "stripes"), (tablet, "Mia", "full")]:
        page.click("#submit-design")
        expect(page.locator("#visitor-name")).to_be_focused()
        page.fill("#visitor-name", name)
        with page.expect_response(lambda r: r.url.endswith("/api/designs") and r.request.method == "POST") as posted:
            page.locator("#name-form button[type=submit]").click()
        assert posted.value.status == 201
        item = page.request.get(url + "/api/designs?id=" + posted.value.json()["id"]).json()
        cfg = item["design"]["parts"]["man"]
        assert item["name"] == name and cfg["cookieFill"] == fill
        assert {s["ink"] for s in cfg["strokes"]} == ({"red"} if fill == "full" else set())
        expect(page.locator("#upload-status")).to_contain_text(name)
        expect(page.locator("#photo-status")).to_have_text(
            "Filling selected." if page is phone else "已選擇花紋。")
    assert len(tablet.request.get(url + "/api/designs").json()["designs"]) == 2
    phone.click("#next-visitor")
    expect(phone.locator("html")).to_have_attribute("lang", "zh-Hant-HK")
    expect(phone.locator("#visitor-name")).to_have_value("")
    expect(phone.locator("#upload-status")).to_be_empty()
    phone.select_option("#language", "en")
    expect(phone.locator("#empty-tray")).to_be_visible()
    expect(phone.locator("#canvas .cookie-shadow")).to_have_count(0)
    verify_drawing(phone)
    verify_camera(phone)
    print("Fresh empty trays, drawing import, four fills, Traditional Chinese and English and independent named uploads passed.")


def verify_drawing(page):
    page.click("#draw-outline")
    canvas = page.locator("#canvas")
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    points = [(.35, .35), (.65, .35), (.65, .65), (.35, .65), (.35, .35)]
    for i, (x, y) in enumerate(points):
        page.mouse.move(box["x"] + x * box["width"], box["y"] + y * box["height"], steps=4)
        if i == 0:
            page.mouse.down()
    page.mouse.up()
    page.click("#finish-outline")
    page.click("[data-fill=full]")
    page.click("#decorate summary")
    page.click("[data-tool=stamp]")
    page.click("[data-stamp=heart]")
    canvas.click()
    expect(page.locator("#undo-icing")).to_be_enabled()
    page.click("#undo-icing")
    expect(page.locator("#undo-icing")).to_be_disabled()
    page.click("[data-tool=draw]")
    canvas.click()
    expect(page.locator("#undo-icing")).to_be_enabled()


def verify_camera(page):
    # A real MediaStream with a known silhouette and a deep paper shadow.
    page.evaluate("""() => {navigator.mediaDevices.getUserMedia = async options => {
      if(options.audio !== false || !options.video) throw Error("Unexpected media request");
      const c=document.createElement("canvas"); c.width=400; c.height=400;
      const ctx=c.getContext("2d"), paper=ctx.createLinearGradient(0,0,0,400);
      paper.addColorStop(0,"#ddd");paper.addColorStop(.5,"#ccc");paper.addColorStop(1,"#777");
      function paint(){ctx.fillStyle=paper;ctx.fillRect(0,0,400,400);
        ctx.strokeStyle="#333";ctx.lineWidth=6;ctx.strokeRect(70,50,240,150);}
      paint();window.testStream=c.captureStream(10);requestAnimationFrame(paint);
      return window.testStream;
    }}""")
    page.click("#upload-outline")
    expect(page.locator("#take-photo")).to_be_enabled()
    page.click("#take-photo")
    expect(page.locator("#photo-status[data-state=success]")).to_be_visible()
    expect(page.locator("#camera-dialog")).to_be_hidden()
    # 246 x 156 including the pen width, normalized to 150 mm wide.
    width, height = map(int, page.locator("#mat-size").inner_text().removesuffix(" mm").split(" × "))
    assert width == 150 and abs(height - 95) <= 4, (width, height)
    assert page.evaluate("window.testStream.getTracks().every(t=>t.readyState==='ended')")


def main():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    url = "http://127.0.0.1:" + port
    process = subprocess.Popen(["node", "scripts/serve.mjs"], cwd=ROOT,
                               env={**os.environ, "STUDIO_DB": ":memory:", "PORT": port})
    try:
        for _ in range(80):
            try:
                with urlopen(url, timeout=1):
                    break
            except OSError:
                if process.poll() is not None:
                    raise RuntimeError("Local test server exited")
                time.sleep(.1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="msedge" if os.name == "nt" else None)
            try:
                verify(browser, url)
            finally:
                browser.close()
    finally:
        process.terminate()
        process.wait()


if __name__ == "__main__":
    main()
