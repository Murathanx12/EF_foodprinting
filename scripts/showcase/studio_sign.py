"""Build the A4 visitor sign from the Studio destination and supplied event artwork."""
from pathlib import Path
from base64 import b64encode

from playwright.sync_api import sync_playwright
from reportlab.graphics.barcode.qr import QrCodeWidget

ROOT = Path(__file__).resolve().parents[2]
STUDIO = "https://ef-foodprinting.vercel.app/"


def wordmark(name, width):
    image = (ROOT / "public/workshop/brand" / f"{name}.png").read_bytes()
    return f'<img width="{width}" src="data:image/png;base64,{b64encode(image).decode()}">'


def qr_svg():
    qr = QrCodeWidget(STUDIO, barLevel="M").qr
    qr.make()
    count = qr.getModuleCount()
    shape = " ".join(f"M{col+4} {row+4}h1v1h-1z" for row in range(count)
                     for col in range(count) if qr.isDark(row, col))
    return f'<svg viewBox="0 0 {count+8} {count+8}" shape-rendering="crispEdges"><path d="{shape}"/></svg>'


def main():
    html = f"""<!doctype html><html lang="zh-Hant-HK"><meta charset="utf-8"><style>
    @page{{size:A4;margin:0}} *{{box-sizing:border-box}} body{{margin:0;font-family:"Microsoft JhengHei","Segoe UI",sans-serif;
    color:#263f38}} main{{width:210mm;padding:18mm 20mm 14mm}} .brand{{border-bottom:1px solid #a2ada6;padding-bottom:6mm}}
    h1{{font-size:35pt;margin:13mm 0 0;line-height:1.3}} h2{{font:italic 25pt Georgia,serif;margin:1mm 0 8mm;color:#743046}}
    svg{{width:92mm;height:92mm;display:block;margin:0 auto}} .scan{{text-align:center;margin:4mm 0 1mm;font-size:17pt}}
    .en{{font:15pt "Segoe UI",sans-serif;color:#4a5b56;margin:0;text-align:center}}
    .url{{text-align:center;font:15pt "Segoe UI",sans-serif;margin:7mm 0 13mm}} a{{color:#743046}}
    footer{{display:flex;align-items:center;justify-content:space-between;border-top:1px solid #a2ada6;padding-top:6mm}}
    </style><main><div class="brand">{wordmark("elevatefoods",236)}</div><h1>薑餅工作室</h1>
    <h2>Gingerbread Studio</h2>{qr_svg()}<p class="scan">掃描二維碼，設計你的薑餅人。</p>
    <p class="en">Scan to design your gingerbread person.</p>
    <p class="url"><a href="{STUDIO}">ef-foodprinting.vercel.app</a></p>
    <footer>{wordmark("foodx-academy",185)}{wordmark("swallowing-day",86)}</footer></main></html>"""
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        page = browser.new_page()
        page.set_content(html, wait_until="load")
        page.evaluate("document.fonts.ready")
        page.pdf(path=str(ROOT / "public/downloads/studio-qr.pdf"), prefer_css_page_size=True, print_background=True)
        browser.close()


if __name__ == "__main__":
    main()
