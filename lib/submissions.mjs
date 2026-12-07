import { createHash, timingSafeEqual } from "node:crypto";
import { validateDesign, panelNames, colors } from "../public/workshop/model.js";

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const digest = value => createHash("sha256").update(value).digest();
const maxBytes = 1024 * 1024;

export function cleanSubmission(input) {
  if (!uuid.test(input?.submissionId || "")) throw Error("Invalid upload reference.");
  const d = validateDesign(input.design);
  const ids = ["man", ...Object.keys(panelNames), "tree"];
  const parts = Object.fromEntries(ids.map(id => {
    const { opening, pattern, patternInk, spacing, strokes } = d.parts[id];
    const preset=["classic","heart","blank"].includes(d.parts[id].preset) ? d.parts[id].preset : undefined;
    return [id, { opening, pattern, patternInk, spacing, preset, strokes: strokes.map(({ ink, points, sourceDetail }) => ({
      ink, points, sourceDetail:Number.isInteger(sourceDetail) && sourceDetail>0 && sourceDetail<=500 ? sourceDetail : undefined
    })) }];
  }));
  const tab = d.view?.tab === "house" ? "house" : "man";
  const partId = tab === "man" ? "man" : Object.hasOwn(panelNames, d.view?.partId) ? d.view.partId : "front";
  // Machine coordinates and tool assignments belong to the operator.
  const design = {version:1,size:d.size,parts,outline:d.outline || undefined,center:[200,120],
    shapeSource:["picture","draw"].includes(d.shapeSource)?d.shapeSource:undefined,
    manLayers:d.manLayers,houseLayers:d.houseLayers,tools:Object.fromEntries(["dough", ...colors].map(c=>[c,1])),
    view:{tab,partId,overview:tab==="house" && Boolean(d.view?.overview)}};
  const id = digest(input.submissionId.toLowerCase() + JSON.stringify(design)).toString("hex").slice(0,24);
  return { id, design, createdAt: new Date().toISOString() };
}

export async function handle(req,res,store,operatorKey) {
  const send = (status,data) => { res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}); res.end(JSON.stringify(data)); };
  try {
    if (req.method === "POST") {
      if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) return send(415,{error:"Send JSON."});
      if (req.headers["sec-fetch-site"] === "cross-site") return send(403,{error:"Use this studio to upload."});
      let size=0; const chunks=[];
      if (Number(req.headers["content-length"]) > maxBytes) return send(413,{error:"Design exceeds 1 MB."});
      let entry;
      try {
        if (req.body !== undefined) {
          const raw=typeof req.body==="string" ? req.body : JSON.stringify(req.body);
          if (Buffer.byteLength(raw)>maxBytes) return send(413,{error:"Design exceeds 1 MB."});
          entry=cleanSubmission(JSON.parse(raw));
        } else {
          for await (const chunk of req) { size+=chunk.length; if(size>maxBytes)return send(413,{error:"Design exceeds 1 MB."});chunks.push(chunk); }
          entry=cleanSubmission(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        }
      } catch { return send(400,{error:"Choose a valid Gingerbread Studio design."}); }
      await store.save(entry); return send(201,{id:entry.id});
    }
    if (req.method !== "GET") return send(405,{error:"Method unavailable."});
    const supplied=(req.headers.authorization || "").replace(/^Bearer /,"");
    if (!operatorKey || !supplied || !timingSafeEqual(digest(operatorKey),digest(supplied))) return send(401,{error:"Enter the operator key."});
    const params=new URL(req.url,"http://localhost").searchParams;
    if (params.has("id")) {
      const id=params.get("id");
      if(!/^[a-f0-9]{24}$/.test(id))return send(400,{error:"Invalid design reference."});
      const entry=await store.read(id); return entry?send(200,entry):send(404,{error:"Design unavailable."});
    }
    return send(200,{designs:await store.list()});
  } catch (err) { console.error("Design storage error",err.name);return send(503,{error:"Design storage is unavailable. Try again."}); }
}
