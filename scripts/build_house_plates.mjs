import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";

const require=createRequire(import.meta.url);
globalThis.ClipperLib=require("../public/vendor/clipper.js");
globalThis.FoodPaths=require("../public/paths.js");
const {cadPart,cadSettings}=await import("../public/workshop/cad-part.js");
const {item,objectError,readPlate,writePlate,allPasses,mixedKit}=await import("../public/workshop/mixed-plate.js");
const {readBed}=await import("../public/workshop/plate.js");

const root=new URL("../public/downloads/slot-house-v2/",import.meta.url);
const ini=readFileSync(new URL("../public/workshop/machine.ini",import.meta.url),"utf8");
const bed=readBed(ini);
const source=JSON.parse(readFileSync(new URL("parts.json",root),"utf8"));
const byName=new Map(source.map(row=>[row.name,row]));
const batches=[
  [["02 Left wall",90],["01 Base",0],["03 Right wall",90]],
  [["04 Front gable",0],["05 Back gable",0]],
  [["06 Left roof",0],["07 Right roof",0]]
];
assert.deepEqual(new Set(batches.flat().map(([name])=>name)),new Set(byName.keys()));
for(const [i,batch] of batches.entries()){
  const gap=16;
  const row=batch.map(([name,angle])=>{
    const raw=byName.get(name),[lo,hi]=raw.flat_bounds_mm;
    const design=cadPart(raw),settings=cadSettings(design);
    return {design,settings,angle,width:angle===90?hi[1]-lo[1]:hi[0]-lo[0]};
  });
  const width=row.reduce((sum,r)=>sum+r.width,0)+(row.length-1)*gap;
  let x=(bed.width-width)/2;
  assert(x>5,"Insufficient bed margin");
  const objects=row.map(({design,settings,angle,width})=>{
    const center=[x+width/2,bed.height/2];
    x+=width+gap;
    return item(design,settings,design.name,center,angle,bed);
  });
  assert(!objectError(objects,bed),objectError(objects,bed));
  const layout=writePlate(objects);
  const restored=readPlate(JSON.parse(layout),bed,"House plate "+(i+1));
  const z=allPasses(restored).map(p=>Number(p.z.toFixed(3)));
  assert.deepEqual(z,[2.5,i===0?5:4.8],"Unexpected slicing heights");
  for(const o of restored){
    assert(o.design.mesh?.vertices.length && o.design.print_layers?.length===2,"Missing native mesh or profiles");
  }
  const kit=await mixedKit(restored,bed,ini);
  writeFileSync(new URL("plate-"+(i+1)+".json",root),layout);
  writeFileSync(new URL("plate-"+(i+1)+".zip",root),Buffer.from(await kit.arrayBuffer()));
  console.log("Plate",i+1,objects.map(o=>o.name).join(", "),"|",z,"mm");
}
