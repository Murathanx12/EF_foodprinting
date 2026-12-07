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

const {item,transform,allPasses,groupCode,mixedMesh,mixedKit,objectError,arrangeObjects,placeNew,readPlate,writePlate} =
  await import("../public/workshop/mixed-plate.js");
const aDesign=structuredClone(design), bDesign=structuredClone(design);
bDesign.outline=[[0,0],[30,0],[30,60],[0,60]];
bDesign.parts.man.strokes=[{ink:"red",points:[[5,12],[25,12]]}];
const a=item(aDesign,{...settings,height:null,base:1,icing:2},"Upload A",[100,100],90,bed);
const b=item(bDesign,{...settings,height:null,base:2,icing:1,tools:{...settings.tools,red:1}},"Template B",[260,100],-30,bed);
const mixed=[a,b];
assert.equal(objectError(mixed,bed),"");
assert(objectError([a,{...b,center:[110,100]}],bed).includes("overlap"));
assert(objectError([{...a,center:[45,100]}],bed).includes("beyond"));
assert.equal(objectError([{...a,center:[45,100],angle:0}],bed),"");
const grouped=allPasses(mixed);
assert.deepEqual(grouped.map(l=>[roundZ(l.z),l.tool,l.ink,l.sections.length]),[
 [2.5,0,"dough",2],[4.8,0,"dough",1],[4.8,3,"red",1],[7.1,1,"red",1],[7.1,3,"red",1]
]);
function roundZ(z){return Math.round(z*1000)/1000;}
for(const layer of grouped){
  const code=groupCode(layer,bed), air=groupCode(layer,bed,true);
  assert.deepEqual(code.match(/^T\d$/gm),["T"+layer.tool]);
  assert(!/^T\d|\bE-?\d/m.test(air));
  const expected=[];
  for(const {o,paths} of layer.sections) for(const path of paths){
    for(let i=1;i<path.length;i++){
      if(Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1])<.001)continue;
      const [u,v]=path[i], dx=u-o.job.part.w/2,dy=o.job.part.h/2-v;
      const angle=o.angle*Math.PI/180;
      expected.push([o.center[0]+dx*Math.cos(angle)-dy*Math.sin(angle),o.center[1]+dx*Math.sin(angle)+dy*Math.cos(angle)]);
    }
  }
  const actual=[];let z=0;
  for(const line of code.split("\n")){
    if(line.startsWith("G1 Z"))z=Number(line.match(/Z([\d.]+)/)[1]);
    const xyz=line.match(/^G1 X([\d.]+) Y([\d.]+) E/);
    if(xyz){near(z,layer.z);actual.push([Number(xyz[1]),Number(xyz[2])]);}
  }
  assert.equal(actual.length,expected.length);
  for(let i=0;i<actual.length;i++)for(let axis=0;axis<2;axis++)near(actual[i][axis],expected[i][axis]);
}
function subsetBounds(bytes,side) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let f=0;f<view.getUint32(80,true);f++)for(let v=0;v<3;v++){
    const p=[0,1,2].map(d=>view.getFloat32(84+50*f+12+12*v+d*4,true));
    if((p[0]<180)!==side)continue;
    for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}
  }
  return [min,max];
}
const baseMesh=mixedMesh(mixed,bed,"base"),icingMesh=mixedMesh(mixed,bed,"icing");
meshBounds(baseMesh);meshBounds(icingMesh);
const aBase=subsetBounds(baseMesh,true),bBase=subsetBounds(baseMesh,false),aIcing=subsetBounds(icingMesh,true),bIcing=subsetBounds(icingMesh,false);
[[50,75,0],[150,125,2.5]].forEach((p,i)=>p.forEach((n,j)=>near(n,aBase[i][j])));
near(bBase[1][2],4.8);
near(bBase[0][0],260-15*Math.cos(Math.PI/6)-30*Math.sin(Math.PI/6));
near(bBase[1][1],100+15*Math.sin(Math.PI/6)+30*Math.cos(Math.PI/6));
near(aIcing[0][2],2.5);near(aIcing[1][2],7.1);near(bIcing[0][2],4.8);near(bIcing[1][2],7.1);
near((aIcing[0][0]+aIcing[1][0])/2,70);
const packet=JSON.parse(writePlate(mixed));assert.equal(packet.format,"elevate-food-plate-v2");
const opened=readPlate(packet,bed);assert.equal(writePlate(opened),writePlate(mixed));
assert.deepEqual(opened.map(o=>o.settings.tools.red),[3,1]);
const migrated=readPlate(JSON.parse(saveLayout(design,settings,centers)),bed);
assert(migrated.every(o=>o.angle===0));assert.deepEqual(migrated.map(o=>o.center),centers);
migrated[0].settings.tools.red=2;assert.equal(migrated[1].settings.tools.red,3);
const packed=arrangeObjects(mixed,bed);assert.equal(objectError(mixed.map((o,i)=>({...o,center:packed[i]})),bed),"");
const location=placeNew([a],b,bed);assert.equal(objectError([a,{...b,center:location}],bed),"");
assert.throws(()=>readPlate({...packet,objects:[{...packet.objects[0],angle:null}]},bed),/rotation/);
const mixedZip=await mixedKit(mixed,bed,ini).arrayBuffer();
assert(new TextDecoder().decode(mixedZip).includes("icing/red-T1.stl"));
assert(new TextDecoder().decode(mixedZip).includes("icing/red-T3.stl"));
console.log("Mixed plate checks passed for rotated physical XY, per-object STL heights, ascending Z/material/tool groups, closure, placement and v1/v2 files.");

const {kit:singlePieceKit}=await import("../public/workshop/files.js");
for(const height of [100,43]){
 const design=newDesign(),settings={...initialSettings(design,"tree"),height};
 const tree=item(design,settings,"Village tree",design.center,0,bed);
 const blob=singlePieceKit(design,["tree"],ini,{jobs:{tree:tree.job},extraFiles:{"tree/registered-tree.gingerbread.json":writePlate([tree])}});
 const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer),decode=new TextDecoder();
 let at=0;const members={};
 while(view.getUint32(at,true)===0x04034b50){
   const n=view.getUint16(at+26,true),extra=view.getUint16(at+28,true),len=view.getUint32(at+18,true);
   const name=decode.decode(bytes.slice(at+30,at+30+n)),start=at+30+n+extra;
   members[name]=bytes.slice(start,start+len);at=start+len;
 }
 assert(decode.decode(members["tree/design.svg"]).includes('height="'+height+'mm"'));
 const box=meshBounds(members["tree/artwork-meshes/00-dough-base.stl"]);
 near(box[1][1]-box[0][1],height);
 const settingsFile=JSON.parse(decode.decode(members["tree/registered-tree.gingerbread.json"]));
 assert.equal(settingsFile.objects[0].settings.height,height);
 assert(Object.keys(members).some(k=>k.startsWith("tree/food/")&&k.endsWith(".gcode")));
}
console.log("Native village tree ZIP confirms actual 100 mm and original 43 mm STL, SVG and editable settings.");
