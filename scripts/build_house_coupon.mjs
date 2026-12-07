import assert from "node:assert/strict";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {join} from "node:path";

// Use the same nominal part outlines and layer planner as the event fit test.
// Usage: node scripts/build_house_coupon.mjs <Engineering/components.json> <output-directory>
const [manifest,folder]=process.argv.slice(2);
if(!manifest||!folder)throw Error("Provide the house components.json and the output directory.");
const parts=JSON.parse(readFileSync(manifest,"utf8"));
const require=createRequire(import.meta.url);
globalThis.ClipperLib=require("../public/vendor/clipper.js");
globalThis.FoodPaths=require("../public/paths.js");
const {newDesign}=await import("../public/workshop/model.js");
const {plan,gcode}=await import("../public/workshop/planner.js");
const gauge=parts.find(p=>p.name==="12 Slot coupon");
const key=parts.find(p=>p.name==="08 Roof key");
assert(gauge?.thickness===4.8&&key?.thickness===4.8,"This food profile is for two layers totaling 4.8 mm.");

function bounds(loops){
  const points=loops.flat(),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return {left:Math.min(...xs),right:Math.max(...xs),top:Math.max(...ys),bottom:Math.min(...ys)};
}
const g=bounds(gauge.loops),k=bounds(key.loops);
const dx=g.right+10-k.left,dy=(g.top+g.bottom-k.top-k.bottom)/2;
const loops=[...gauge.loops,...key.loops.map(p=>p.map(([x,y])=>[x+dx,y+dy]))];
const {top,bottom,left,right}=bounds(loops);
const region=loops.map(line=>line.map(([x,y])=>({X:Math.round(1000*(x-left)),Y:Math.round(1000*(top-y))})));
// The material loops run counterclockwise in Clipper's coordinates.
if(!ClipperLib.Clipper.Orientation(region[0]))region.forEach(p=>p.reverse());
const state=newDesign();
state.center=[225,100];
state.tools.dough=1;
const part={id:"house-fit-coupon-and-key",w:right-left,h:top-bottom};
const job=plan(state,"man",{part,region,baseLayers:2,settings:{opening:"none",pattern:"plain",strokes:[]}});
mkdirSync(folder,{recursive:true});
for(const [i,layer] of job.bases.entries()){
  for(const dry of [false,true]){
    const name=(i+1)+"-"+(dry?"air-trace":"dough-T1")+".gcode";
    writeFileSync(join(folder,name),gcode(job,layer,state,dry));
  }
}
