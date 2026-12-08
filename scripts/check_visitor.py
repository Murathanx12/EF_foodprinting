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
        assert not page.locator("#draw-outline,#icing-controls,[data-stamp],[data-tool]").count()
    expect(phone.locator("html")).to_have_attribute("lang", "yue-Hant-HK")
    phone.select_option("#language", "en")
    expect(phone.locator("#upload-outline")).to_have_text("Add photo")
    with phone.expect_file_chooser() as chooser:
        phone.click("#upload-outline")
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

    tablet.select_option("#language", "zh")
    expect(tablet.locator("html")).to_have_attribute("lang", "zh-Hans")
    tablet.click("#choose-template")
    tablet.click("[data-preset=tree]")
    expect(tablet.locator("#submit-design")).to_be_disabled()
    tablet.click("[data-fill=full]")
    expect(tablet.locator("#photo-status")).to_have_text("填充样式选好啦！")

    for page, name, fill in [(phone, "Kai", "stripes"), (tablet, "Mia", "full")]:
        page.click("#submit-design")
        expect(page.locator("#visitor-name")).to_be_focused()
        page.fill("#visitor-name", name)
        with page.expect_response(lambda r: r.url.endswith("/api/designs") and r.request.method == "POST") as posted:
            page.locator("#name-form button[type=submit]").click()
        assert posted.value.status == 201
        item = page.request.get(url + "/api/designs?id=" + posted.value.json()["id"]).json()
        cfg = item["design"]["parts"]["man"]
        assert item["name"] == name and cfg["cookieFill"] == fill and not cfg["strokes"]
        expect(page.locator("#upload-status")).to_contain_text(name)
        expect(page.locator("#photo-status")).to_have_text(
            "Filling selected." if page is phone else "填充样式选好啦！")
    assert len(tablet.request.get(url + "/api/designs").json()["designs"]) == 2
    phone.reload()
    expect(phone.locator("#empty-tray")).to_be_visible()
    expect(phone.locator("#canvas .cookie-shadow")).to_have_count(0)
    print("Fresh empty trays, drawing import, four fills, three languages and independent named uploads passed.")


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
