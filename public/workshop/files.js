import earcut from "../vendor/earcut.js";
import {panelNames,thickness,materials} from "./model.js";
import {plan,gcode,beadContours} from "./planner.js";
import {pathData} from "./render.js";
const enc=new TextEncoder();
const crcTable=Array.from({length:256},(_,i)=>{let v=i;for(let k=0;k<8;k++)v=(v>>>1)^((v&1)?0xedb88320:0);return v>>>0});
function crc(bytes){let v=0xffffffff;for(const b of bytes)v=crcTable[(v^b)&255]^(v>>>8);return (v^0xffffffff)>>>0}
function record(size,fields){
  const bytes=new Uint8Array(size),view=new DataView(bytes.buffer);
  for(const [at,len,v] of fields)if(len===2)view.setUint16(at,v,true);else view.setUint32(at,v,true);
  return bytes;
}
export function zip(files){
  const entries=[],directory=[];let pos=0,dirLen=0;
  for(const [name,data] of Object.entries(files)){
    const n=enc.encode(name),b=typeof data==="string"?enc.encode(data):data,c=crc(b);
    const common=[[8,2,0],[10,2,0],[12,2,33],[14,4,c],[18,4,b.length],[22,4,b.length],[26,2,n.length]];
    const local=record(30,[[0,4,0x04034b50],[4,2,20],...common]);
    const central=record(46,[[0,4,0x02014b50],[4,2,20],[6,2,20],...common.map(([a,l,v])=>[a+2,l,v]),[42,4,pos]]);
    entries.push(local,n,b);directory.push(central,n);dirLen+=46+n.length;pos+=30+n.length+b.length;
  }
  const count=directory.length/2,end=record(22,[[0,4,0x06054b50],[8,2,count],[10,2,count],[12,4,dirLen],[16,4,pos]]);
  return new Blob([...entries,...directory,end],{type:"application/zip"});
}
export function download(name,data,type="text/plain"){
  const a=document.createElement("a"),url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);
}
export function binarySTL(faces){
  const buf=new Uint8Array(84+50*faces.length),v=new DataView(buf.buffer);v.setUint32(80,faces.length,true);
  faces.forEach(([a,b,c],i)=>{
    const ab=b.map((n,j)=>n-a[j]),ac=c.map((n,j)=>n-a[j]);
    const cross=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]],len=Math.hypot(...cross)||1;
    [...cross.map(n=>n/len),...a,...b,...c].forEach((n,j)=>v.setFloat32(84+50*i+4*j,n===0?0:n,true));
  });return buf;
}
// Earcut can bridge several aligned holes along one straight edge. Split
// those unmatched cap edges at existing ring vertices to keep STL facets joined.
function capTriangles(points,rings,holesAt){
  const indices=earcut(points.flatMap(p=>[p.X,p.Y]),holesAt),edges=new Map(),boundary=new Set();
  const key=(a,b)=>a<b?a+","+b:b+","+a;
  let start=0;
  for(const r of rings){for(let i=0;i<r.length;i++)boundary.add(key(start+i,start+(i+1)%r.length));start+=r.length;}
  for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
    const k=key(indices[i+j],indices[i+(j+1)%3]);edges.set(k,(edges.get(k)||0)+1);
  }
  const cuts=new Map();
  for(const [edge,count] of edges){
    if(count!==1||boundary.has(edge))continue;
    const [a,b]=edge.split(",").map(Number),p=points[a],q=points[b],dx=q.X-p.X,dy=q.Y-p.Y,len=dx*dx+dy*dy;
    const on=[];
    for(let i=0;i<points.length;i++){
      const x=points[i].X-p.X,y=points[i].Y-p.Y,t=x*dx+y*dy;
      if(t>0&&t<len&&x*dy===y*dx)on.push([t,i]);
    }
    if(on.length)cuts.set(edge,on.sort((x,y)=>x[0]-y[0]).map(x=>x[1]));
  }
  const faces=[];
  for(let i=0;i<indices.length;i+=3){
    const tri=indices.slice(i,i+3),ring=[];
    for(let j=0;j<3;j++){
      const a=tri[j],b=tri[(j+1)%3],extra=cuts.get(key(a,b))||[];
      ring.push(points[a],...(a<b?extra:extra.slice().reverse()).map(n=>points[n]));
    }
    if(ring.length===3){faces.push(ring);continue;}
    const mid={X:tri.reduce((n,j)=>n+points[j].X,0)/3,Y:tri.reduce((n,j)=>n+points[j].Y,0)/3};
    for(let j=0;j<ring.length;j++)faces.push([mid,ring[j],ring[(j+1)%ring.length]]);
  }
  return faces;
}
// Triangulate each shell with its own holes. Islands inside openings form separate shells.
export function panelSTL(job,layers=job.baseLayers,bottom=0,top=thickness(layers),icing=[],icingTop=top){
  const C=globalThis.ClipperLib,faces=[];
  const integers=region=>region.map(r=>r.map(([x,y])=>({X:Math.round(x*1000),Y:Math.round(y*1000)})));
  const vertex=(p,height)=>[p.X/1000,job.part.h-p.Y/1000,height];
  function clip(subject,mask=[],op=C.ClipType.ctUnion){
    const engine=new C.Clipper(),tree=new C.PolyTree();
    engine.AddPaths(subject,C.PolyType.ptSubject,true);
    if(mask.length)engine.AddPaths(mask,C.PolyType.ptClip,true);
    engine.Execute(op,tree,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
    return tree;
  }
  function shell(node,low,high,{base,lid,sides}){
    const holes=node.Childs(),rings=[node,...holes].map(n=>hasIcing?n.Contour():C.Clipper.CleanPolygon(n.Contour(),.5)).filter(r=>r.length>=3);
    if(rings.length){
      const points=[],holesAt=[];
      for(const r of rings){
        if(points.length)holesAt.push(points.length);
        points.push(...r);
        if(sides)r.forEach((a,i)=>{const b=r[(i+1)%r.length];faces.push([vertex(a,low),vertex(b,high),vertex(b,low)],[vertex(a,low),vertex(a,high),vertex(b,high)])});
      }
      for(const [a,b,c] of capTriangles(points,rings,holesAt)){
        if(lid)faces.push([vertex(c,high),vertex(b,high),vertex(a,high)]);
        if(base)faces.push([vertex(a,low),vertex(b,low),vertex(c,low)]);
      }
    }
    holes.forEach(h=>h.Childs().forEach(n=>shell(n,low,high,{base,lid,sides})));
  }
  const base=clip(integers(job.region));
  const hasIcing=icing.length>0&&icingTop>top;
  base.Childs().forEach(n=>shell(n,bottom,top,{base:true,lid:!hasIcing,sides:true}));
  if(hasIcing){
    const outlines=C.Clipper.ClosedPathsFromPolyTree(base);
    // The planner clips icing centerlines to the piece. At its exact edge a
    // 0.01 mm shoulder prevents point-contact seams on the exported surface.
    const inset=[],offset=new C.ClipperOffset();
    offset.AddPaths(outlines,C.JoinType.jtMiter,C.EndType.etClosedPolygon);
    offset.Execute(inset,-10);
    const raised=clip(integers(icing),inset,C.ClipType.ctIntersection);
    const exposed=clip(outlines,C.Clipper.ClosedPathsFromPolyTree(raised),C.ClipType.ctDifference);
    exposed.Childs().forEach(n=>shell(n,top,top,{lid:true}));
    raised.Childs().forEach(n=>shell(n,top,icingTop,{lid:true,sides:true}));
  }
  return binarySTL(faces);
}
export function ballHalf(){
  const faces=[],steps=72,bands=28;
  const v=(r,j,i)=>{const a=j/bands*Math.PI/2,b=i*2*Math.PI/steps;return [r*Math.cos(a)*Math.cos(b),r*Math.cos(a)*Math.sin(b),r*Math.sin(a)]};
  for(let i=0;i<steps;i++){
    for(const r of [20,19])for(let j=0;j<bands;j++){
      const a=v(r,j,i),b=v(r,j,i+1),c=v(r,j+1,i+1),d=v(r,j+1,i);
      const tris=j===bands-1?[[a,b,d]]:[[a,b,d],[b,c,d]];
      faces.push(...tris.map(t=>r===20?t:t.reverse()));
    }
    const a=v(20,0,i),b=v(20,0,i+1),c=v(19,0,i+1),d=v(19,0,i);
    faces.push([a,c,b],[a,d,c]);
  }return binarySTL(faces);
}
export function guide(state){
  return [
    "ELEVATE FOODS / GINGERBREAD STUDIO","Workshop print order","",
    "Each folder is one flat piece. Print its numbered food files in order, on the same plate without moving it. Remove that piece before starting another folder. Each file is one tool, material and Z level. Matching air files contain no extrusion or tool selection. Select and raise the intended tip at the panel before its air check.",
    "The saved JSON reopens this design and settings. Flat SVGs show artwork at actual size. For Jessica's simple route, import the top-level STL in the part folder and load its PrusaSlicer INI (File > Import > Import Config). Use the layer heights in the preset and select the nozzle for your material. Set two bottom solid layers and zero top solid layers for a three-layer figure; this exposes sparse infill on layer three. The preset uses the selected base count. Preview all layers and place the part at the registered center before exporting. Native slicer wave and honeycomb spacing can differ from the browser preview.",
    "For the exact raised design, import the STLs under artwork-meshes together as one object with multiple parts, keep their shared origin, assign each material, and inspect the sliced result. The basic full-height STL is an alternative and must not be added to this assembly. The direct G-code kit uses the displayed paths.","",
    "PROFILE / December Revision 06 T1 trial. 3 mm tip, 3.3 mm nominal bead, 2.84 mm target base row pitch, 2.5 mm first layer, 2.3 mm steps, 4 mm travel lift, 4200 mm/min deposition, 7800 mm/min travel, 180 mm/min Z, 1.004 E/mm. Confirm paste flow with the current recipe.",
    "Logical center X"+state.center[0]+" Y"+state.center[1]+". Source four-nozzle bed profile 450 x 200 mm. The center and tool numbers are machine coordinates. Tool mapping assumes the controller or operator has registered every selected tip to that same physical center. The exporter adds no carriage offset. Confirm physical reach and idle-head clearance using every head you plan to use. No heaters or homing in these files.",
    "Default is T1 for every material, with manual reloads. If using separate heads, assign them in Print setup after registration. Close the paste valve and lift inactive nozzles at the panel. A main Z lift alone does not shut paste off. Never start a pass with unverified tool offsets or a loose plate.","",
    "FIRST BAKE / Use the team's protein-bar cookie recipe and recorded bake settings. Print one wall and its mating gable; label the batch, base layer count and measured thickness. Measure width, height, window and thickness before and after baking, then fit two cooled pieces together. Increase the base layer count and repeat if the roof or wall bends. Use the same batch for matching pieces.",
    "VILLAGE / Preprint and bake mini houses and flat tree decorations. Assemble cooled walls on the floor, add roofs with edible icing, and offer edible ink for on-site decorating. Apply artwork to the outside faces. Print one large kit for the display after the joint trial.",
    "FIGURE / Try the two-solid-layer figure with a patterned top, leaving room for chocolate eyes and buttons if desired. For the paper-plate trial, secure the plate, establish Z0 on its flat center and check the entire figure stays inside the flat region with room for the heads. Use a suitable baking tray for the bake.",
    "RECORD / Batch, nozzle, plate, layer count, actual bead width, bake time and temperature used, dimensions before/after, adhesion, seam blobs, roof sag and fit."
  ].join("\n");
}
export function labelFor(state,j){
  const cfg=state.parts[j.part.id],inks=[...new Set(j.surface.map(l=>l.ink))].join("-")||"dough";
  return [j.part.id,cfg.pattern,cfg.pattern==="plain"?"":(cfg.patternInk||"dough")+"-pattern",inks,j.baseLayers+"base"].filter(Boolean).join("_");
}
export function slicerCount(j){return j.baseLayers+(j.surface.length?1:0)}
export function slicerProfile(ini,state,j){
  const p=state.parts[j.part.id],base=state.tools.dough+1,top=state.tools[p.patternInk||"dough"]+1;
  const settings={bottom_solid_layers:j.baseLayers,top_solid_layers:0,bottom_fill_pattern:"monotonic",fill_density:p.pattern==="plain"?"0%":Math.round(330/p.spacing)+"%",fill_pattern:({waves:"gyroid",stripes:"alignedrectilinear",honey:"honeycomb",plain:"rectilinear"})[p.pattern],infill_extruder:top,solid_infill_extruder:base,perimeter_extruder:base,first_layer_height:2.5,layer_height:2.3};
  return ini.replace(/^([a-z_]+) = [^\r\n]*/gm,(line,k)=>Object.hasOwn(settings,k)?k+" = "+settings[k]:line);
}
function kitFiles(state,ids,ini,options={}){
  const files={"studio.gingerbread.json":JSON.stringify(state,null,2),"START-HERE.txt":guide(state),...options.extraFiles};
  for(const id of ids){
    const j=options.jobs?.[id]||plan(state,id),dir=id+"/";
    const label=labelFor(state,j);
    files[dir+label+"_"+slicerCount(j)+"layers.stl"]=panelSTL(j,slicerCount(j));
    const profileState=j.physicalSpacing?{...state,parts:{...state.parts,[id]:{...state.parts[id],spacing:j.physicalSpacing}}}:state;
    files[dir+label+"_PrusaSlicer.ini"]=slicerProfile(ini,profileState,j);
    files[dir+"artwork-meshes/00-dough-base.stl"]=panelSTL(j);
    for(const layer of j.surface){
      const region=beadContours(layer.paths);
      if(region.length)files[dir+"artwork-meshes/01-"+layer.ink+"-"+state.parts[id].pattern+".stl"]=panelSTL({...j,region},j.baseLayers+1,thickness(j.baseLayers));
    }
    files[dir+"design.svg"]='<svg xmlns="http://www.w3.org/2000/svg" width="'+j.part.w+'mm" height="'+j.part.h+'mm" viewBox="0 0 '+j.part.w+' '+j.part.h+'"><path d="'+pathData(j.region,true)+'" fill="'+materials.dough+'" fill-rule="evenodd"/>'+j.surface.map(l=>'<path d="'+pathData(l.paths)+'" fill="none" stroke="'+materials[l.ink]+'" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round"/>').join("")+'</svg>';
    j.layers.forEach((l,i)=>{
      const name=String(i+1).padStart(2,"0")+"-"+l.ink+"-T"+state.tools[l.ink]+"-"+state.parts[id].pattern;
      files[dir+"food/"+name+".gcode"]=gcode(j,l,state);files[dir+"air/"+name+".gcode"]=gcode(j,l,state,true);
    });
  }return files;
}
export const kit=(state,ids,ini,options)=>zip(kitFiles(state,ids,ini,options));
export function layerTrial(state,ini){
  const files={"COMPARE.txt":"Use the same figure, top pattern, material batch, loaded syringe, plate stock, registration, speed and recipe for A and B. The trials use one dough nozzle and omit colored icing. A has one solid base and B has two. Note interruptions during extrusion and photograph both before and after baking. Compare gaps, handling and breakage. A stronger second base can cover a gap without fixing its cause."};
  for(const n of [1,2]){
    const man={...state.parts.man,strokes:[],patternInk:"dough"};
    const trial={...state,manLayers:n,parts:{...state.parts,man}};
    for(const [name,data] of Object.entries(kitFiles(trial,["man"],ini)))files[(n===1?"A-one-base/":"B-two-bases/")+name]=data;
  }
  return zip(files);
}

