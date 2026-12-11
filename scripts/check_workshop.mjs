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
const {drawToOutline,traceDesign}=await import("../public/workshop/shape.js");
const heart=Array.from({length:81},(_,i)=>{
  const t=i*Math.PI/40;
  return [78+2.8*16*Math.sin(t)**3,62-2.8*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))];
});
const splitHeart=[heart.slice(0,29),heart.slice(30,58).reverse(),heart.slice(59)];
for(const strokes of [splitHeart,[[[24,16]]],[[[18,20],[95,20]]],[heart,[[138,70],[143,81]]]]){
  const state=newDesign();state.outline=drawToOutline(strokes);
  validateDesign(state);meshCheck(panelSTL(plan(state,"man")),thickness(2));
}
const tracedHeart=drawToOutline(splitHeart);
const heartPoly=tracedHeart.map(([x,y])=>({X:Math.round(x*100),Y:Math.round(y*100)}));
for(const [x,y,inside] of [[.5,.04,false],[.25,.13,true],[.75,.13,true],[.5,.45,true]]){
  const w=Math.max(...tracedHeart.map(p=>p[0])),h=Math.max(...tracedHeart.map(p=>p[1]));
  assert.equal(ClipperLib.Clipper.PointInPolygon({X:x*w*100,Y:y*h*100},heartPoly)===1,inside,"Preserve the heart cleft and both lobes");
}
const picture=new Uint8Array(96*88).fill(255);
for(let y=17;y<79;y++)for(let x=16;x<83;x++){
  if(x<19||x>=80||y<20||y>=76||(y===37&&x>35&&x<47))picture[96*y+x]=0;
}
for(const x of [45,46])for(let y=17;y<20;y++)picture[96*y+x]=255;
for(let i=0;i<8;i++)picture[96*4+3+i]=0;
const traced=traceDesign({gray:picture,w:96,h:88},128);
const photoArea=Math.abs(ClipperLib.Clipper.Area(traced.outline.map(([X,Y])=>({X,Y}))));
assert(photoArea>12000,"Close a small pencil gap and fill the interior");
assert(traced.details.length>0,"Keep separate icing marks from a photo");
const silhouette=traceDesign({gray:picture,w:96,h:88},128,{outlineOnly:true});
assert.deepEqual(silhouette.outline,traced.outline,"Paper marks leave the outside cookie shape intact");
assert.deepEqual(silhouette.details,[],"The visitor photo imports just the outline");
// The higher-resolution photo importer must enclose small pen lifts before
// computing the silhouette. A stroke-shaped ribbon cannot carry a filling.
const interrupted=new Uint8Array(300*300).fill(255);
for(let y=40;y<250;y++)for(let x=40;x<245;x++){
  const border=y<45||y>=245||x<45||x>=240;
  if(border&&!(x>=110&&x<118&&y<50))interrupted[y*300+x]=0;
}
const repaired=traceDesign({gray:interrupted,w:300,h:300},128,{outlineOnly:true}).outline;
const repairedPoly=repaired.map(([X,Y])=>({X,Y}));
const repairedBox=Math.max(...repaired.map(p=>p[0]))*Math.max(...repaired.map(p=>p[1]));
assert(Math.abs(ClipperLib.Clipper.Area(repairedPoly))>.9*repairedBox,"Fill the enclosed paper across a broken outline");
for(let y=40;y<45;y++)interrupted.fill(255,y*300+102,y*300+130);
const paper=traceDesign({gray:interrupted,w:300,h:300,worksheet:true},128,{outlineOnly:true});
assert(Math.abs(ClipperLib.Clipper.Area(paper.outline.map(([X,Y])=>({X,Y}))))>.9*repairedBox,
  "Close the same physical pen gap on the higher-resolution registered worksheet");
const photoDesign=newDesign();photoDesign.outline=traced.outline;validateDesign(photoDesign);meshCheck(panelSTL(plan(photoDesign,"man")),thickness(2));
const s=newDesign();s.parts.man.patternInk="green";assert(plan(s,"man").surface.some(l=>l.ink==="green"));
s.center=[0,0];const j=plan(s,"man");assert.throws(()=>gcode(j,j.bases[0],s),/plate center/);
s.center=[200,120];assert((await kit(s,["man"],profile).arrayBuffer()).byteLength>10000);
console.log("Workshop checks passed for 18 shape/size combinations, closed slicer meshes, single-tool passes, Z clearance, color mapping, image tracing and work kits.");

