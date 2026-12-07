import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";

const require = createRequire(import.meta.url);
globalThis.ClipperLib = require("../public/vendor/clipper.js");
globalThis.FoodPaths = require("../public/paths.js");
const {newDesign,geometry,thickness} = await import("../public/workshop/model.js");
const {plan,beadContours} = await import("../public/workshop/planner.js");
const {arrange,checkedPlate,initialSettings,layoutError,loadLayout,meshFor,passCode,pieces,plateKit,printJob,readBed,saveLayout} =
  await import("../public/workshop/plate.js");
const ini = readFileSync(new URL("../public/workshop/machine.ini",import.meta.url),"utf8");
const bed = readBed(ini);
assert.deepEqual(bed,{width:450,height:200});

function meshBounds(bytes) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), count = view.getUint32(80,true);
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity], edges = new Map();
  for (let f=0;f<count;f++) {
    const triangle = [];
    for (let v=0;v<3;v++) {
      const point = [0,1,2].map(d => view.getFloat32(84+f*50+12+v*12+d*4,true));
      for (let d=0;d<3;d++) {min[d]=Math.min(min[d],point[d]);max[d]=Math.max(max[d],point[d]);}
      triangle.push(point.join(","));
    }
    triangle.forEach((a,k) => {
      const key = [a,triangle[(k+1)%3]].sort().join("|"); edges.set(key,(edges.get(key)||0)+1);
    });
  }
  assert(count>0 && [...edges.values()].every(n => n===2),"STL edges form closed surfaces");
  return [min,max];
}
const near = (a,b) => assert(Math.abs(a-b)<0.001,`${a} differs from ${b}`);
for (const size of ["mini","display"]) {
  const design = newDesign(size);
  for (const id of Object.keys(pieces)) {
    const settings = initialSettings(design,id);
    const native = plan(design,id), actual = printJob(design,settings,bed);
    assert.deepEqual(actual.part,native.part); assert.deepEqual(actual.layers,native.layers);
    assert.equal(layoutError(actual,arrange(actual,1,bed),bed),"");
  }
}
const design = newDesign();
design.outline = [[0,0],[50,0],[50,100],[0,100]];
design.parts.man = {opening:"none",pattern:"plain",spacing:12,strokes:[
  {ink:"red",points:[[10,20],[25,20]]},{ink:"red",points:[[25,20],[40,20]]}
]};
const settings = {...initialSettings(design),base:3,icing:2,height:150,tools:{dough:0,red:3,white:1,green:2}};
const job = printJob(design,settings,bed);
assert.deepEqual([job.part.w,job.part.h],[75,150]);
assert.equal(beadContours(job.surface[0].paths).length,1,"Joined red strokes export as one closed icing outline");
const centers = [[105,105],[285,105]];
const layout = checkedPlate(job,centers,bed);
assert.equal(layoutError(job,[[100,100],[174.99,100]],bed).includes("overlap"),true);
assert.equal(layoutError(job,[[100,100],[175,100]],bed).includes("touch"),true);
assert.equal(layoutError(job,[[100,70]],bed).includes("beyond"),true);
assert.throws(()=>checkedPlate(job,[[300,100],[300,100]],bed),/overlap/);
assert.throws(()=>arrange(job,12,bed),/fit/);
const base = meshBounds(meshFor(job,layout,"base")), icing = meshBounds(meshFor(job,layout,"icing"));
[[67.5,30,0],[322.5,180,thickness(3)]].forEach((point,i)=>point.forEach((n,k)=>near(n,base[i][k])));
near(icing[0][2],thickness(3));near(icing[1][2],thickness(5));near((icing[1][1]+icing[0][1])/2,150);
assert.equal(layout.layers.length,5);
for (const [i,layer] of layout.layers.entries()) {
  near(layer.z,thickness(i+1));
  const food = passCode(layout,i,settings.tools), air = passCode(layout,i,settings.tools,true);
  assert.deepEqual(food.match(/^T\d$/gm),[i<3?"T0":"T3"]);assert(!/^T\d|\bE-?\d/m.test(air));
  let z;const points=[];
  for (const line of food.split("\n")) {
    if (line.startsWith("G1 Z")) z=Number(line.match(/Z([\d.]+)/)[1]);
    const m=line.match(/^G1 X([\d.]+) Y([\d.]+) E/);
    if(m){near(z,layer.z);points.push([Number(m[1]),Number(m[2])]);}
  }
  const half = points.length/2;
  assert(Number.isInteger(half) && half>0);
  for(let n=0;n<half;n++) {near(points[n+half][0]-points[n][0],180);near(points[n+half][1],points[n][1]);}
}
const restored = loadLayout(JSON.parse(saveLayout(design,settings,centers)),bed);
assert.deepEqual(restored.settings,settings); assert.deepEqual(restored.positions,centers);
assert.deepEqual(loadLayout({design},bed).design,design);
const blank=printJob(design,{...settings,icing:0},bed);
assert.equal(blank.layers.length,3);assert.throws(()=>meshFor(blank,checkedPlate(blank,centers,bed),"icing"),/no icing/);
assert.throws(()=>printJob(design,{...settings,height:0},bed),/height/);
assert.throws(()=>printJob(design,{...settings,base:0},bed),/layers/);
assert.throws(()=>printJob(design,{...settings,tools:{...settings.tools,red:5}},bed),/nozzle/);
assert((await plateKit(design,settings,job,centers,bed).arrayBuffer()).byteLength>15000);
console.log("Plate checks passed for native house sizes, physical scaling, separate base/icing heights, translated copies, T0–T3 assignments, overlap checks and closed STL geometry.");
