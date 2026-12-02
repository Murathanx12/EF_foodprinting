"""Serve the gingerbread editor on this computer. Run from any directory."""
import json
import argparse
import io
import mimetypes
import tempfile
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from slicer import (ROOT, PATTERNS, trace_image, gingerbread, size_shape,
                    native_slice, deposition_paths, finished_gcode, previews, prusa_exe)

LOCK=threading.Lock()
STATIC={"/":ROOT/"studio"/"index.html"}
STATIC.update({"/"+n:ROOT/"studio"/n for n in ("app.js","examples.js","style.css")})
STATIC.update({"/tests/"+p.name:p for p in (ROOT/"tests").glob("*.gcode")})
STATIC["/Gingerbread_Toolpaths.png"]=ROOT/"Gingerbread_Toolpaths.png"


def kit_bytes():
    out=io.BytesIO()
    with ZipFile(out,"w",ZIP_DEFLATED) as archive:
        for p in sorted(ROOT.iterdir()):
            if p.is_file() and p.suffix.lower() in {".cmd",".ps1",".txt",".md",".png",".csv"}:
                archive.write(p,p.name)
        for directory in ("studio","profiles","tests","projects","models"):
            for p in sorted((ROOT/directory).iterdir()):
                if p.is_file() and p.suffix.lower() in {".py",".js",".css",".html",".ini",".gcode",".3mf",".stl"}:
                    archive.write(p,p.relative_to(ROOT))
    return out.getvalue()


def number(data,key,low,high,integer=False):
    value=float(data[key])
    if not low<=value<=high or (integer and not value.is_integer()):
        raise ValueError(f"{key} must be between {low} and {high}.")
    return int(value) if integer else value


class Studio(BaseHTTPRequestHandler):
    def reply(self,status,kind,body):
        self.send_response(status)
        self.send_header("Content-Type",kind)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("X-Content-Type-Options","nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path=="/Elevate_Gingerbread_Print_Kit.zip":
            return self.reply(200,"application/zip",kit_bytes())
        path=STATIC.get(self.path)
        if path:
            self.reply(200,mimetypes.guess_type(path)[0] or "application/octet-stream",path.read_bytes())
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path!="/slice":
            return self.send_error(404)
        address=f"127.0.0.1:{self.server.server_port}"
        if self.headers.get("Host")!=address or self.headers.get("Origin")!="http://"+address:
            return self.send_error(403)
        if self.headers.get_content_type()!="application/json":
            return self.send_error(415)
        try:
            n=int(self.headers.get("Content-Length","0"))
            if not 1<=n<=7_000_000:
                raise ValueError("Upload a PNG or JPEG smaller than 5 MB.")
            d=json.loads(self.rfile.read(n))
            pattern=d["pattern"]
            if pattern not in PATTERNS:
                raise ValueError("Choose a listed infill pattern.")
            density=number(d,"density",0 if pattern=="outline" else 12,65,True)
            count=number(d,"count",1,3,True)
            first=number(d,"first",1.5,2.5)
            angle=number(d,"angle",0,180,True)
            height=number(d,"height",45,90)
            threshold=number(d,"threshold",20,245,True)
            with LOCK,tempfile.TemporaryDirectory() as tmp:
                source=trace_image(d["image"],threshold) if d.get("image") else gingerbread()
                poly=size_shape(source,height)
                raw=native_slice(Path(tmp),poly,pattern,density,count,first,angle)
                paths=deposition_paths(raw)
                slices=previews(paths)
                if len(slices)!=count:
                    raise ValueError("The silhouette did not produce the requested layer count.")
                result=dict(layers=slices,code=finished_gcode(paths,"Custom "+PATTERNS[pattern][1]),
                            dry=finished_gcode(paths,"Motion only | custom",True))
            self.reply(200,"application/json",json.dumps(result,separators=(",",":")).encode())
        except (ValueError,KeyError,TypeError,OSError,RuntimeError) as err:
            self.reply(400,"application/json",json.dumps({"error":str(err)}).encode())


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--no-browser",action="store_true")
    parser.add_argument("--port",type=int,default=0)
    args=parser.parse_args()
    print("Slicer:",prusa_exe(),flush=True)
    server=ThreadingHTTPServer(("127.0.0.1",args.port),Studio)
    url=f"http://127.0.0.1:{server.server_port}"
    print(f"Gingerbread Studio is open at {url}. Close this window to stop.",flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    server.serve_forever()
