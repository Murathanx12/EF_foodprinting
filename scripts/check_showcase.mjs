import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
const require=createRequire(import.meta.url);
globalThis.ClipperLib=require("../public/vendor/clipper.js");
globalThis.FoodPaths=require("../public/paths.js");
const {newDesign,setCookieTemplate}=await import("../public/workshop/model.js");
const {initialSettings,readBed}=await import("../public/workshop/plate.js");
const {item,mixedMesh}=await import("../public/workshop/mixed-plate.js");
const {completeCode,toolOffsets}=await import("../public/workshop/complete-code.js");
const {cleanSubmission,handle}=await import("../lib/submissions.mjs");
const ini=await readFile(new URL("../public/workshop/machine.ini",import.meta.url),"utf8");
const bed=readBed(ini),offsets=toolOffsets(ini);
for(const template of ["classic","heart","blank","round","tree","star"]){
  const design=setCookieTemplate(newDesign(),template);
  for(const pattern of ["full","honey","waves","stripes"]){
    design.parts.man.cookieFill=pattern;
    const settings=initialSettings(design),o=item(design,settings,"sample",[225,100],0,bed);
    if(!design.parts.man.strokes.length)assert.equal(settings.icing,0,"Undecorated workshop cookies use dough only");
    const code=completeCode([o],bed,offsets);
    const single=item(design,{...settings,base:1},"one layer",[225,100],0,bed);
    const singleCode=completeCode([single],bed,offsets);
    assert.deepEqual(single.job.bases.map(l=>l.z),[2.5]);
    assert.deepEqual(singleCode.match(/^; Z .* \| dough \| T0$/gm),["; Z 2.5 | dough | T0"]);
    if(single.job.surface.length)assert(single.job.layers.slice(1).every(l=>l.z===3.5));
    assert.equal(o.job.bases.length,o.job.surface.length?2:3);assert.equal((code.match(/^G28$/gm)||[]).length,1);
    assert(!/^G4\b|^M(?:190|109|0|1)\b/m.test(code));assert(!/F180\b/.test(code));
    assert(code.includes("G1 F4200"));
    if(!o.job.surface.length){
      assert(!/^T[12]$/m.test(code));
      assert(code.endsWith("T3\nG92 E0\nG1 X145 Y100 F7800\n; End with T3 selected.\n"));
      let selected=null,virtualE=0,dispensed=0;
      for(const line of singleCode.split("\n")){
        if(/^T\d$/.test(line))selected=Number(line.slice(1));
        if(line.startsWith("G1 X"))assert.equal(selected,line.includes(" E")?0:3);
        const word=line.match(/\bE(-?[\d.]+)/);
        if(word){
          const next=Number(word[1]);if(line.startsWith("G1 X"))dispensed+=next-virtualE;
          virtualE=next;
        }
      }
      const length=single.job.bases[0].paths.reduce((total,path)=>total+path.slice(1).reduce((sum,p,i)=>
        sum+Math.hypot(p[0]-path[i][0],p[1]-path[i][1]),0),0);
      assert(Math.abs(dispensed/1.004-length)<Math.max(1,length*.001),"Preserve one bead of dough across retraced edges");
    }
    if(pattern!=="full"){assert(!o.job.surface.length);assert(o.job.region.length>1);}
    if(o.job.surface.length){
      assert.equal(settings.icing,1);assert.deepEqual(o.job.bases.map(l=>l.z),[2.5,4.8]);
      assert(o.job.layers.slice(2).every(l=>l.z===5.8));
      assert.deepEqual(new Set(o.job.surface.map(l=>l.ink)),new Set(["red","green"]));
      assert(code.includes("G1 F900"));assert(code.includes("G1 X145 Y100 F7800"));
      let tool=null,z=null;
      for(const line of code.split("\n")){
        if(/^T\d$/.test(line))tool=Number(line.slice(1));
        if(line.startsWith("G1 Z"))z=Number(line.split(" ")[1].slice(1));
        if(line.startsWith("G1 X")&&!line.includes(" E"))assert.equal(tool,3);
        if(line.startsWith("G1 X")&&line.includes(" E"))assert(tool===0?[2.5,4.8].includes(z):[1,2].includes(tool)&&z===5.8);
      }
    }
    const mesh=mixedMesh([o],bed,"complete"),view=new DataView(mesh.buffer),facets=view.getUint32(80,true);
    if(!o.job.surface.length)assert.deepEqual(mesh,mixedMesh([o],bed,"base"));
    const edges=new Map();
    let maxZ=0;
    for(let i=0;i<facets;i++){
      const zs=[0,1,2].map(p=>view.getFloat32(84+i*50+20+p*12,true));
      maxZ=Math.max(maxZ,...zs);
      // A down-facing triangle at the base/icing interface would be an internal cap.
      if(zs.every(z=>Math.abs(z-o.job.bases.at(-1).z)<.00001))assert(view.getFloat32(84+i*50+8,true)>=0);
      const pts=Array.from({length:3},(_,p)=>Array.from({length:3},(_,d)=>view.getFloat32(84+i*50+12+p*12+d*4,true).toFixed(3)).join(","));
      for(let j=0;j<3;j++){const key=[pts[j],pts[(j+1)%3]].sort().join("/");edges.set(key,(edges.get(key)||0)+1);}
    }
    assert(Math.abs(maxZ-o.job.layers.at(-1).z)<.00001);
    assert([...edges.values()].every(c=>c===2),template+" "+pattern+" complete mesh must be manifold");
    assert.throws(()=>completeCode([{...o,center:[5,95]}],bed,offsets));
    const data={submissionId:randomUUID(),design,name:"阿寶"};
    assert.equal(cleanSubmission(data).id,cleanSubmission(data).id);
    assert.notEqual(cleanSubmission({...data,name:"小星"}).id,cleanSubmission(data).id);
    if(pattern!=="full")assert.equal(cleanSubmission(data).design.parts.man.strokes.length,0);
  }
}
const design=setCookieTemplate(newDesign(),"classic");
const pattern=setCookieTemplate(newDesign(),"round");
pattern.parts.man.cookieFill="waves";
const pair=[[85,100],[177,100]].map(center=>item(pattern,{...initialSettings(pattern),height:70,base:1},"wave",center,0,bed));
const batch=completeCode(pair,bed,offsets,2);
let batchTool;
for(const line of batch.split("\n")){
  if(/^T\d$/.test(line))batchTool=Number(line.slice(1));
  if(line.startsWith("G1 X"))assert.equal(batchTool,line.includes(" E")?0:2);
}
assert(batch.includes("G1 E")&&batch.endsWith("; End with T2 selected.\n"));
const custom=initialSettings(design);
custom.tools={dough:3,white:2,red:2,green:1};
const shifted=item(design,custom,"aligned",[325,100],0,bed);
const calibrated=[[0,0],[80,0],[159.5,1],[240.25,-.5]];
const remapped=completeCode([shifted],bed,calibrated,0);
assert(remapped.includes("; Z 2.5 | dough | T3")&&remapped.includes("; Z 5.8 | red | T2")&&remapped.includes("; Z 5.8 | green | T1"));
assert(remapped.includes("G1 X36.702 Y121.234 F7800"));
let selected;
for(const line of remapped.split("\n")){
  if(/^T\d$/.test(line))selected=Number(line.slice(1));
  if(line.startsWith("G1 X"))assert.equal(selected===0,!line.includes(" E"));
}
assert.throws(()=>completeCode([shifted],bed,calibrated,3),/empty travel nozzle/);
const entries=new Map();let reads=0;
const store={
  save:e=>{if(!entries.has(e.id))entries.set(e.id,e);},
  list:()=>Array.from(entries.values(),({id,createdAt})=>({id,createdAt})),
  read:id=>{reads++;return entries.get(id);}
};
async function http(method,url,body){
  let status,data;
  await handle({method,url,body,headers:{"content-type":"application/json"}},{writeHead:s=>status=s,end:json=>data=JSON.parse(json)},store);
  assert(status>=200&&status<300);return data;
}
const uploads=Array.from({length:20},(_,i)=>({name:"Cookie "+i,submissionId:randomUUID(),design}));
await Promise.all([...uploads,uploads[0]].map(body=>http("POST","/api/designs",body)));
assert.equal(entries.size,20);
const page=await http("GET","/api/designs");assert.equal(reads,12);assert.equal(page.designs.length,12);
assert(page.designs.every(row=>row.card.name&&row.card.strokes.length&&!row.design));
await http("GET","/api/designs?known="+page.designs.map(row=>row.id).join(","));assert.equal(reads,12);
await http("POST","/api/designs",{name:"New visitor",submissionId:randomUUID(),design});
const next=await http("GET","/api/designs?before="+page.next);assert.equal(next.designs.length,8);
assert.equal(new Set([...page.designs,...next.designs].map(row=>row.id)).size,20);
assert.equal((await http("GET","/api/designs?id="+page.designs[0].id)).name,page.designs[0].card.name);
console.log("Showcase checks passed for 24 cookie combinations, red and green icing, registered layers, empty-head transfers, closed meshes, nozzle reach and gallery submissions.");
