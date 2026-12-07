import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
const require=createRequire(import.meta.url);
globalThis.ClipperLib=require("../public/vendor/clipper.js");
globalThis.FoodPaths=require("../public/paths.js");
const {newDesign,panelNames,validateDesign,normalizeOutline,thickness}=await import("../public/workshop/model.js");
const {plan,gcode,beadContours}=await import("../public/workshop/planner.js");
const {panelSTL,slicerCount,slicerProfile,kit}=await import("../public/workshop/files.js");
const {tracePhoto}=await import("../public/workshop/photo.js");
const profile=readFileSync(new URL("../public/workshop/machine.ini",import.meta.url),"utf8");
function meshCheck(bytes,z){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=v.getUint32(80,true),edges=new Map();
  assert.equal(bytes.length,84+n*50);let max=0;
  for(let i=0;i<n;i++){
    const pts=Array.from({length:3},(_,p)=>Array.from({length:3},(_,d)=>v.getFloat32(84+i*50+12+12*p+4*d,true)));
    for(const p of pts)max=Math.max(max,p[2]);
    const keys=pts.map(p=>p.map(x=>Math.round(x*10000)).join(","));
    keys.forEach((a,k)=>{const b=keys[(k+1)%3],key=[a,b].sort().join("|");edges.set(key,(edges.get(key)||0)+1)});
  }
  assert(Math.abs(max-z)<.0001);assert([...edges.values()].every(count=>count===2),"Mesh must be closed at every edge");
}
for(const size of ["mini","display"]){
  const state=validateDesign(newDesign(size));
  for(const id of ["man",...Object.keys(panelNames),"tree"]){
    const j=plan(state,id),cfg=state.parts[id];
    assert.equal(j.bases.length,id==="man"?2:1);assert(j.bases.every(l=>l.paths.length>0));
    meshCheck(panelSTL(j,slicerCount(j)),thickness(slicerCount(j)));
    for(const l of j.surface)meshCheck(panelSTL({...j,region:beadContours(l.paths)},j.baseLayers+1,thickness(j.baseLayers)),thickness(j.baseLayers+1));
    for(const l of j.layers){
      const food=gcode(j,l,state),air=gcode(j,l,state,true);
      assert.equal(food.match(/^T\d$/gm).length,1);assert(!/^T|\bE[-.\d]/m.test(air));
      let z=null,firstTravel=false;
      for(const line of food.split("\n")){
        const m=line.match(/^G1 Z([\d.]+)/);if(m)z=Number(m[1]);
        if(/^G1 X/.test(line)){const extrusion=line.includes(" E");assert.equal(z,extrusion?l.z:l.z+4);firstTravel=true}
      }assert(firstTravel);
    }
    const ini=slicerProfile(profile,state,j);
    assert(ini.includes("bottom_solid_layers = "+j.baseLayers));assert(ini.includes("top_solid_layers = 0"));
    assert(ini.includes("perimeter_extruder = 2"));assert(Object.hasOwn(cfg,"opening"));
  }
  assert.notEqual(state.parts.left,state.parts.right);
  state.parts.left.opening="none";assert.equal(state.parts.right.opening,"square");
}
const w=32,h=32,gray=new Uint8Array(w*h).fill(255);
for(let x=4;x<27;x++)gray[10*w+x]=0;
for(let x=7;x<24;x++)gray[22*w+x]=0;
assert.equal(tracePhoto({gray,w,h},128).length,2);
const drawn=normalizeOutline([[2,1],[12,4],[18,18],[5,12]]);
assert.equal(Math.min(...drawn.map(p=>p[0])),0);
const mask=Uint8Array.from({length:w*h},(_,i)=>{const x=i%w,y=Math.floor(i/w);return y>5&&y<27&&Math.abs(x-16)<.6*(y-4)});
const outline=normalizeOutline(globalThis.FoodPaths.traceMask(mask,w,h).map(([x,y])=>[x,-y]));
const custom=newDesign();custom.outline=outline;validateDesign(custom);meshCheck(panelSTL(plan(custom,"man")),thickness(2));
const s=newDesign();s.parts.man.patternInk="green";assert(plan(s,"man").surface.some(l=>l.ink==="green"));
s.center=[0,0];const j=plan(s,"man");assert.throws(()=>gcode(j,j.bases[0],s),/plate center/);
s.center=[200,120];assert((await kit(s,["man"],profile).arrayBuffer()).byteLength>10000);
console.log("Workshop checks passed for 18 shape/size combinations, closed slicer meshes, single-tool passes, Z clearance, color mapping, image tracing and work kits.");

