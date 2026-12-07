import http from "node:http";
import {createReadStream} from "node:fs";
import {stat} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {handle} from "../lib/submissions.mjs";
const root=path.resolve(process.env.STUDIO_PUBLIC_DIR || fileURLToPath(new URL("../public/",import.meta.url)));
if(!process.env.GINGERBREAD_OPERATOR_KEY || !process.env.STUDIO_DB)throw Error("Set GINGERBREAD_OPERATOR_KEY and STUDIO_DB outside the public directory.");
const db=new DatabaseSync(process.env.STUDIO_DB);
db.exec("CREATE TABLE IF NOT EXISTS designs (id TEXT PRIMARY KEY, createdAt TEXT NOT NULL, design TEXT NOT NULL)");
const store={
 save({id,createdAt,design}){db.prepare("INSERT OR IGNORE INTO designs VALUES (?,?,?)").run(id,createdAt,JSON.stringify(design));},
 list(){return db.prepare("SELECT id, createdAt FROM designs ORDER BY createdAt DESC").all();},
 read(id){const r=db.prepare("SELECT * FROM designs WHERE id=?").get(id);return r && {...r,design:JSON.parse(r.design)};}
};
const types={".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".json":"application/json",".mp4":"video/mp4",".vtt":"text/vtt",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp"};
http.createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
  if(pathname==="/api/designs")return await handle(req,res,store,process.env.GINGERBREAD_OPERATOR_KEY);
  if(!["HEAD","GET"].includes(req.method)){res.writeHead(405);return res.end();}
  const filename=path.resolve(root,"."+pathname+(pathname.endsWith("/")?"index.html":""));
  if(!filename.startsWith(root+path.sep))throw Error("outside");
  const file=await stat(filename); if(!file.isFile())throw Error("file");
  const headers={"Content-Type":types[path.extname(filename)] || "application/octet-stream","Content-Length":file.size,"Accept-Ranges":"bytes"};
  let range;
  if(req.headers.range){
    const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    const start=match && (match[1]?Number(match[1]):Math.max(0,file.size-Number(match[2])));
    const end=match && (match[1] && match[2]?Math.min(file.size-1,Number(match[2])):file.size-1);
    if(!match||(!match[1]&&!match[2])||start>=file.size||start>end){res.writeHead(416,{"Content-Range":"bytes */"+file.size});return res.end();}
    range={start,end};headers["Content-Range"]=`bytes ${start}-${end}/${file.size}`;headers["Content-Length"]=end-start+1;
  }
  res.writeHead(range?206:200,headers);
  if(req.method==="HEAD")res.end();else createReadStream(filename,range).on("error",()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404);res.end("Not found");}
}).listen(Number(process.env.PORT || 4197),"127.0.0.1");
