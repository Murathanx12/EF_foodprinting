"""Build the A4 workshop sheet and optional marked examples for the video and camera tests."""
import argparse
import base64
import math
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
PAGE_H = 1414.2857
INK, RUST, PALE = "#233f38", "#a23d24", "#e9ede5"


def text(x, y, s, size, bold=False, color=INK, anchor="start"):
    return f'<text x="{x}" y="{y}" fill="{color}" font-size="{size}" font-weight="{700 if bold else 400}" text-anchor="{anchor}">{s}</text>'


def shape_icon(cx, cy, kind):
    clip = f'clip-{kind}'
    r = 31
    paths = []
    if kind == "honey":
        for col in range(-3, 4):
            for row in range(-3, 4):
                x, y = cx + 15*col, cy + math.sqrt(3)*10*(row+(col%2)/2)
                pts = " ".join(f"{x+10*math.cos(i*math.pi/3):.1f},{y+10*math.sin(i*math.pi/3):.1f}" for i in range(6))
                paths.append(f'<polygon points="{pts}"/>')
    elif kind == "wave":
        for j in range(-3, 4):
            pts = " ".join(f"{cx+i},{cy+12*j+4*math.sin(i/7):.1f}" for i in range(-35,36,2))
            paths.append(f'<polyline points="{pts}"/>')
    elif kind == "lines":
        for i in range(-4, 5):
            paths.append(f'<path d="M{cx-35} {cy+i*11+16}l70 -32"/>')
    else:
        paths.append(f'<circle cx="{cx}" cy="{cy}" r="29" fill="#bb8058" stroke="none"/>')
    return (f'<defs><clipPath id="{clip}"><circle cx="{cx}" cy="{cy}" r="{r}"/></clipPath></defs>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#fff8ea" stroke="{INK}" stroke-width="2"/>'
            f'<g clip-path="url(#{clip})" fill="none" stroke="#a26039" stroke-width="2.5">{"".join(paths)}</g>')


def artwork():
    h = PAGE_H
    els = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 {h}" style="width:210mm;height:297mm;display:block;font-family:Microsoft JhengHei, sans-serif">',
           '<rect width="1000" height="1415" fill="white"/>']
    side=1000*5/210
    for x in (70,930):
        for y in (.07*h,.93*h):
            els.append(f'<rect x="{x-side/2}" y="{y-side/2}" width="{side}" height="{side}" fill="#000"/>')
    for name,x,y,width,height in [("foodx-academy",110,81,222,26),("elevatefoods",415,81,210,26),("swallowing-day",766,47,112,78)]:
        source=ROOT/"public/workshop/brand"/f"{name}.png"
        data=base64.b64encode(source.read_bytes()).decode("ascii")
        els.append(f'<image x="{x}" y="{y}" width="{width}" height="{height}" href="data:image/png;base64,{data}"/>')
    els.extend([
                text(110,183,"我嘅薑餅人",72,True),text(111,224,"用深色筆畫薑餅人嘅外形，將兩端連埋。",29),
                text(110,280,"①  畫個薑餅人",34,True),text(590,279,"花名",23),
                '<path d="M650 281H870" stroke="#8b9e92" stroke-width="1.5"/>',
                f'<rect x="124" y="{.219*h}" width="752" height="{.477*h}" rx="15" fill="white" stroke="#8b9e92" stroke-width="2.4"/>',
                text(110,1045,"②  揀一款，填黑下面一個圓圈。",34,True)])
    for cx, kind, name in zip((200,400,600,800),("solid","honey","wave","lines"),("實心","蜂巢","波浪","直線")):
        els.append(f'<circle cx="{cx}" cy="{.79*h}" r="{1000*4/210}" fill="white" stroke="#233f38" stroke-width="2.3"/>')
        els.extend([shape_icon(cx,1189,kind),text(cx,1261,name,30,True,INK,"middle")])
    els.extend([text(500,1319,"影低成張紙。揀實心，就可以喺螢幕上用白色糖霜畫笑臉。",23,False,INK,"middle"),"</svg>"])
    return "".join(els)


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--png",type=Path)
    args=p.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="msedge")
        page=browser.new_page(viewport={"width":1000,"height":1415},device_scale_factor=1)
        page.set_content('<meta charset="utf-8"><style>@page{size:A4;margin:0}*{margin:0}html{-webkit-print-color-adjust:exact}</style>'+artwork())
        page.evaluate("document.fonts.ready")
        out=ROOT/"public/downloads/worksheet.pdf"
        page.pdf(path=str(out),prefer_css_page_size=True,print_background=True)
        if args.png:
            page.locator("svg").evaluate("s=>{s.style.width='1000px';s.style.height='1414px'}")
            page.locator("svg").screenshot(path=str(args.png))
        browser.close()


if __name__ == "__main__":
    main()
