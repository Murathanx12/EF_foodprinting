import {beadContours,gcode} from "./planner.js";
import {panelSTL,zip} from "./files.js";
import {thickness,validateDesign} from "./model.js";
import {footprintError,inks,loadLayout,pieces,printJob,passName} from "./plate.js";
import {isCad,cadPart,cadSettings,cadMesh} from "./cad-part.js";

export const maxObjects=48;
export const partName=o=>isCad(o.design)?o.design.name:pieces[o.settings.id];
export function item(design,settings,name,center,angle,bed,designId) {
  if (!Array.isArray(center)||center.length!==2||!center.every(Number.isFinite)) throw Error("Enter both center coordinates.");
  if (!Number.isFinite(angle)) throw Error("Enter a rotation in degrees.");
  const id=/^[a-f0-9]{24,32}$/.test(designId || "")?designId:crypto.randomUUID().replaceAll("-","");
  return {design,designId:id,settings:structuredClone(settings),name:String(name||pieces[settings.id]).slice(0,120),
    center:[...center],angle:angle%360,job:printJob(design,settings,bed)};
}
// Counterclockwise rotation is measured in machine XY. The source design has Y down.
export function transform(points,object,bed) {
  const {part}=object.job, a=object.angle*Math.PI/180, c=Math.cos(a),s=Math.sin(a);
  return points.map(([x,y])=>{
    const u=x-part.w/2,v=y-part.h/2;
    return [object.center[0]+c*u+s*v,bed.height-object.center[1]-s*u+c*v];
  });
}
export function objectError(objects,bed) {
  if (!objects.length) return "Add a design to start a plate.";
  if (objects.length>maxObjects) return "A plate can contain up to "+maxObjects+" pieces.";
  return footprintError(objects.map(o=>o.job.region.map(r=>transform(r,o,bed))),bed);
}
function bounds(o,bed) {
  const points=o.job.region.flatMap(r=>transform(r,o,bed));
  const x=points.map(p=>p[0]),y=points.map(p=>bed.height-p[1]);
  return {left:Math.min(...x),right:Math.max(...x),bottom:Math.min(...y),top:Math.max(...y)};
}
export function placeNew(existing,o,bed,allowed=()=>true) {
  if (!existing.length) return [bed.width/2,bed.height/2];
  const local=bounds({...o,center:[0,0]},bed),others=existing.map(x=>bounds(x,bed));
  const gap=4;
  const xs=[bed.width/2,-local.left,bed.width-local.right];
  const ys=[bed.height/2,-local.bottom,bed.height-local.top];
  for (const b of others) {
    xs.push(b.right+gap-local.left,b.left-gap-local.right);
    ys.push(b.top+gap-local.bottom,b.bottom-gap-local.top);
  }
  const near=(a,b)=>Math.hypot(a[0]-bed.width/2,a[1]-bed.height/2)-Math.hypot(b[0]-bed.width/2,b[1]-bed.height/2);
  const candidates=[...new Set(xs)].flatMap(x=>[...new Set(ys)].map(y=>[x,y])).sort(near);
  for (const [x,y] of candidates) {
    const l=local.left+x,r=local.right+x,b=local.bottom+y,t=local.top+y;
    if (l<-.0001||r>bed.width+.0001||b<-.0001||t>bed.height+.0001) continue;
    if (allowed([x,y]) && others.every(o=>r<=o.left-gap+.0001||l>=o.right+gap-.0001||t<=o.bottom-gap+.0001||b>=o.top+gap-.0001)) return [x,y];
  }
  throw Error("No free position at this size. Resize or move an existing piece.");
}
export function arrangeObjects(objects,bed) {
  const rows=objects.map((o,i)=>{const b=bounds({...o,center:[0,0]},bed);return {i,b,w:b.right-b.left,h:b.top-b.bottom};});
  rows.sort((a,b)=>b.h-a.h || b.w-a.w);
  const shelves=[];const result=[];
  for (const {i,b,w,h} of rows) {
    if (w>bed.width+.001 || h>bed.height+.001) throw Error("Rotate or resize piece "+(i+1)+" to fit on the bed.");
    let shelf=shelves.find(s=>s.x+w<=bed.width+.001 && h<=s.h+.001);
    if (!shelf) {
      const bottom=shelves.length ? shelves.at(-1).y+shelves.at(-1).h+4 : 0;
      if(bottom+h>bed.height+.001) throw Error("These pieces do not fit in rows. Try rotating, resizing or placing them manually.");
      shelf={y:bottom,h,x:0};shelves.push(shelf);
    }
    result[i]=[shelf.x-b.left,shelf.y-b.bottom];shelf.x+=w+4;
  }
  const usedW=Math.max(...shelves.map(s=>s.x-4)),usedH=shelves.at(-1)?.y+shelves.at(-1)?.h;
  return result.map(([x,y])=>[x+(bed.width-usedW)/2,y+(bed.height-usedH)/2]);
}
export function allPasses(objects) {
  const groups=new Map();
  for(const o of objects) for(const l of o.job.layers) {
    const tool=o.settings.tools[l.ink],key=l.z.toFixed(4)+":"+l.ink+":"+tool;
    if(!groups.has(key))groups.set(key,{z:l.z,ink:l.ink,tool,sections:[]});
    groups.get(key).sections.push({o,paths:l.paths,flowScale:l.flowScale??1});
  }
  return [...groups.values()].sort((a,b)=>a.z-b.z || inks.indexOf(a.ink)-inks.indexOf(b.ink) || a.tool-b.tool);
}
export const groupName=(pass,i)=>passName(pass,i,{[pass.ink]:pass.tool});
export function groupCode(group,bed,air=false) {
  const paths=group.sections.flatMap(({o,paths})=>paths.map(path=>transform(path,o,bed)));
  const flowScales=group.sections.some(s=>s.flowScale!==1)?group.sections.flatMap(s=>s.paths.map(()=>s.flowScale)):undefined;
  return gcode({part:{id:"food-plate",w:bed.width,h:bed.height}},{...group,paths,flowScales},
    {center:[bed.width/2,bed.height/2],tools:{[group.ink]:group.tool}},air);
}
function joinSTLs(meshes) {
  if(!meshes.length) throw Error("There is no decoration for this selection.");
  const bytes=meshes.reduce((n,m)=>n+m.length-84,84),out=new Uint8Array(bytes);
  new DataView(out.buffer).setUint32(80,(bytes-84)/50,true);
  let offset=84;
  for(const m of meshes) {out.set(m.subarray(84),offset);offset+=m.length-84;}
  return out;
}
export function mixedMesh(objects,bed,kind,tool=null) {
  const meshes=[];
  for(const o of objects){
    const {job,settings}=o,base=kind==="base"||kind==="complete";
    if(base && isCad(o.design) && o.design.mesh){meshes.push(cadMesh(o.design,job,o.center,o.angle));continue;}
    const lines=base ? [] : job.surface.filter(l=>(kind==="icing" || kind===l.ink) && (tool===null || settings.tools[l.ink]===tool)).flatMap(l=>l.paths);
    if(!base && !lines.length)continue;
    const region=(base?job.region:beadContours(lines,job.icingWidth)).map(r=>transform(r,o,bed));
    const baseTop=job.bases.at(-1).z;
    const raised=kind==="complete"&&job.surface.length?beadContours(job.surface.flatMap(l=>l.paths),job.icingWidth).map(r=>transform(r,o,bed)):[];
    meshes.push(panelSTL({part:{h:bed.height},region,baseLayers:job.baseLayers},
      job.baseLayers,base?0:baseTop,base?baseTop:job.layers.at(-1).z,raised,job.layers.at(-1).z));
  }
  return joinSTLs(meshes);
}
export function writePlate(objects,nozzleSetup) {
  const designs=[],ids=new Map();
  const records=objects.map(({design,designId,settings,name,center,angle})=>{
    const key=JSON.stringify(design);
    if(!ids.has(key)){ids.set(key,designs.length);designs.push(design);}
    return {design:ids.get(key),designId,settings,name,center,angle};
  });
  return JSON.stringify({format:"elevate-food-plate-v2",designs,objects:records,nozzleSetup});
}
export function readPlate(data,bed,name) {
  if(isCad(data)){
    const design=cadPart(data);
    return [item(design,cadSettings(design),name||design.name,[bed.width/2,bed.height/2],0,bed)];
  }
  if(data?.format==="elevate-food-plate-v2"){
    if(!Array.isArray(data.objects)||!data.objects.length||data.objects.length>maxObjects||
      !Array.isArray(data.designs)||data.designs.length>maxObjects)throw Error("Choose a valid saved plate.");
    const designs=data.designs.map(d=>isCad(d)?cadPart(d):validateDesign(d));
    const objects=data.objects.map(o=>{
      if(!Number.isInteger(o?.design)||!designs[o.design]||!o.settings)throw Error("An object has an invalid design reference.");
      return item(designs[o.design],o.settings,o.name,o.center,o.angle,bed,o.designId);
    });
    const error=objectError(objects,bed);if(error)throw Error(error);
    return objects;
  }
  const legacy=loadLayout(data,bed);
  return legacy.positions.map(p=>item(legacy.design,legacy.settings,name,p,0,bed));
}
export function mixedKit(objects,bed,ini) {
  const issue=objectError(objects,bed);if(issue)throw Error(issue);
  const passes=allPasses(objects),files={"plate.gingerbread.json":writePlate(objects),"base.stl":mixedMesh(objects,bed,"base"),"food-printer-reference.ini":ini};
  for(const ink of inks){
    const tools=new Set(objects.filter(o=>o.job.surface.some(l=>l.ink===ink)).map(o=>o.settings.tools[ink]));
    for(const t of tools)files["icing/"+ink+(tools.size>1?"-T"+t:"")+".stl"]=mixedMesh(objects,bed,ink,t);
  }
  const order=[];
  passes.forEach((p,i)=>{
    const name=groupName(p,i)+".gcode";order.push(name);
    files["food/"+name]=groupCode(p,bed);files["air/"+name]=groupCode(p,bed,true);
  });
  files["PRINT-ORDER.txt"]=[
    "Elevate Foods · mixed food-printing plate",
    "Machine profile "+bed.width+" × "+bed.height+" mm · nozzle 3 mm · nominal bead 3.3 mm.",
    "Register each active nozzle to the same physical origin. Confirm the valve, bed zero and idle head clearance with the numbered dispensing-off air traces.",
    "Keep the plate registered for all food passes. Print the numbered files in order. Each file deposits one material from one tool at one physical Z height. Reload the paste when a nozzle is assigned to multiple colors.",
    ...(objects.some(o=>isCad(o.design)&&o.job.bases.some(b=>b.flowScale!==undefined))?["Additional CAD passes divide the original commanded extrusion by layer thickness. Check actual paste flow with the current recipe and pressure."]:[]),
    "Import the STL files as parts of one object, preserving their shared XY and Z registration. The INI is the original machine reference; the supplied food passes implement the saved layout.",
    "",...objects.map((o,i)=>(i+1)+". "+o.name+" · "+partName(o)+" · "+o.job.part.w.toFixed(1)+" × "+o.job.part.h.toFixed(1)+" mm · center "+o.center.map(n=>n.toFixed(1)).join(", ")+" · "+o.angle.toFixed(1)+"° · "+o.job.baseLayers+" base / "+o.job.icingCount+" icing layers · finished Z "+o.job.layers.at(-1).z.toFixed(3)+" mm"),
    "",...order
  ].join("\n");
  return zip(files);
}
