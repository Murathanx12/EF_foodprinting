import {bead} from "./model.js";
import {planBaseLayers,contours} from "./planner.js";
import {binarySTL} from "./files.js";

export const cadCatalog="/downloads/slot-house-v2/parts.json";
const format="elevate-flat-cad-part-v1";
export const isCad=design=>design?.format===format;
export const cadLayers=t=>Math.max(1,Math.ceil(t/2.5-0.00001));
const sharedGeometry=new WeakMap();

function checkLoops(loops){
  let count=0;
  return Array.isArray(loops)&&loops.length>0&&loops.length<=500&&loops.every(ring=>
    Array.isArray(ring)&&ring.length>=3&&(count+=ring.length)<=100000&&ring.every(p=>
      Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<100000)));
}
export function cadPart(raw){
  if(!raw || typeof raw.name!=="string" || !raw.name.trim() || raw.name.length>160 ||
     !Number.isFinite(raw.thickness) || raw.thickness<=0 || raw.thickness>100 || !checkLoops(raw.loops))throw Error("Invalid CAD part dimensions or contours.");
  const mesh=raw.mesh;
  if(mesh){
    if(!Array.isArray(mesh.vertices)||!mesh.vertices.length||mesh.vertices.length>250000||
       !mesh.vertices.every(v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<100000)&&v[2]>=-.012&&v[2]<=raw.thickness+.012)||
       !Array.isArray(mesh.faces)||!mesh.faces.length||mesh.faces.length>500000||
       !mesh.faces.every(f=>Array.isArray(f)&&f.length===3&&f.every(i=>Number.isInteger(i)&&i>=0&&i<mesh.vertices.length)))throw Error("Invalid native CAD mesh.");
  }
  let last=0;
  const layers=raw.print_layers;
  if(layers){
    if(!Array.isArray(layers)||!layers.length||layers.length>64)throw Error("Invalid CAD print layers.");
    for(const l of layers){
      if(![l.z_from,l.z_to,l.sample_z].every(Number.isFinite)||Math.abs(last-l.z_from)>.012||l.z_to<=l.z_from||
        l.sample_z<l.z_from||l.sample_z>l.z_to||!checkLoops(l.loops))throw Error("Invalid CAD slice heights or contours.");
      last=l.z_to;
    }
    if(Math.abs(last-raw.thickness)>.012)throw Error("CAD print layer heights disagree with the native solid.");
  }
  if(raw.constant_section===false&&(!mesh||!layers))throw Error("The tapered CAD part needs its native mesh and layer sections.");
  return {format,name:raw.name,loops:raw.loops,thickness:raw.thickness,
    ...(mesh?{mesh}:{}),...(layers?{print_layers:layers}:{}),...(typeof raw.constant_section==="boolean"?{constant_section:raw.constant_section}:{}),
    ...(Number.isFinite(raw.area_mm2)?{area_mm2:raw.area_mm2}:{}),source:typeof raw.source==="string"?raw.source.slice(0,200):"Revised interlocking house"};
}
export function cadBounds(design){
  const seen=sharedGeometry.get(design);if(seen)return seen;
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  const arrays=design.mesh?[design.mesh.vertices]:design.loops;
  for(const ring of arrays)for(const [x,y] of ring){x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);}
  const result={x0,y1,w:x1-x0,h:y1-y0};sharedGeometry.set(design,result);return result;
}
export function cadSettings(design){
  return {id:"cad",height:null,base:design.print_layers?.length??cadLayers(design.thickness),icing:0,tools:{dough:1,red:1,white:1,green:1}};
}
function union(paths,allFaces=false,signed=false){
  const C=globalThis.ClipperLib,clip=new C.Clipper(),region=[];
  if(allFaces)for(const p of paths)if(!C.Clipper.Orientation(p))p.reverse();
  clip.AddPaths(paths,C.PolyType.ptSubject,true);
  const rule=allFaces||signed?C.PolyFillType.pftNonZero:C.PolyFillType.pftEvenOdd;
  clip.Execute(C.ClipType.ctUnion,region,rule,rule);
  return region;
}
export function cadSection(mesh,z){
  const nodes=new Map();
  // The same indexed mesh edge belongs to both adjacent facets. Join their crossings
  // by that edge ID before rounding to the slicer's coordinate grid.
  function crossing(i,j){
    const a=mesh.vertices[i],b=mesh.vertices[j];
    const key=a[2]===z?"v"+i:b[2]===z?"v"+j:Math.min(i,j)+"/"+Math.max(i,j);
    if(!nodes.has(key)){
      const f=(z-a[2])/(b[2]-a[2]);
      nodes.set(key,{point:[a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])],adjacent:new Set()});
    }
    return key;
  }
  for(const face of mesh.faces){
    const hits=[];
    for(let i=0;i<3;i++){
      const a=face[i],b=face[(i+1)%3];
      if((mesh.vertices[a][2]>z)!==(mesh.vertices[b][2]>z))hits.push(crossing(a,b));
    }
    if(hits.length===2&&hits[0]!==hits[1]){
      nodes.get(hits[0]).adjacent.add(hits[1]);
      nodes.get(hits[1]).adjacent.add(hits[0]);
    }
  }
  const visited=new Set(),rings=[];
  for(const [start,first] of nodes){
    if(visited.has(start)||!first.adjacent.size)continue;
    const ring=[];let previous=null,current=start;
    do{
      const node=nodes.get(current);
      if(node.adjacent.size!==2||visited.has(current))throw Error("The CAD mesh section does not form closed contours.");
      visited.add(current);ring.push(node.point);
      const [a,b]=node.adjacent;
      const next=a===previous?b:a;previous=current;current=next;
    }while(current!==start);
    if(ring.length>=3)rings.push(ring);
  }
  return rings;
}
export function cadJob(design,settings,bed){
  const nativeCount=cadSettings(design).base;
  if(settings.id!=="cad"||!Number.isInteger(settings.base)||settings.base<nativeCount||settings.base>Math.max(8,nativeCount)||settings.icing!==0)throw Error("Choose "+nativeCount+"–"+Math.max(8,nativeCount)+" CAD base passes.");
  const {w,h,x0,y1}=cadBounds(design),requested=settings.height??h,scale=requested/h;
  const max=Math.hypot(bed.width,bed.height);
  if(!Number.isFinite(requested)||requested>max||w*scale>max||Math.min(w*scale,requested)<=bead)throw Error("The selected CAD dimensions are outside this printer’s usable range.");
  const int=([x,y])=>({X:Math.round((x-x0)*scale*1000),Y:Math.round((y1-y)*scale*1000)});
  const part={id:"cad",w:w*scale,h:requested,poly:[]};
  const t=design.print_layers?.at(-1).z_to??design.thickness;
  const nativeLayers=design.print_layers??Array.from({length:nativeCount},(_,i)=>({
    loops:design.loops,z_to:i===nativeCount-1?t:Math.min(t,(i+1)*2.5)
  }));
  const layers=settings.base===nativeCount?nativeLayers:Array.from({length:settings.base},(_,i)=>({
    z_to:t*(i+1)/settings.base,sample_z:t*(i+.5)/settings.base,
    loops:design.mesh&&design.constant_section!==true?null:design.loops
  }));
  const bases=layers.map((l,i)=>{
    const loops=l.loops??cadSection(design.mesh,l.sample_z);
    const region=union(loops.map(loop=>loop.map(int)));
    const candidate=planBaseLayers(part,region,[i])[0];
    if(!candidate.paths.length)throw Error("The CAD part is too narrow for the 3.3 mm food bead.");
    if(settings.base===nativeCount)return {...candidate,z:l.z_to};
    const low=i?layers[i-1].z_to:0,high=l.z_to;
    // Each original pass delivers 1.004 E/mm. Allocate its dose by overlapping thickness.
    const flowScale=nativeLayers.reduce((sum,n,index)=>{
      const start=index?nativeLayers[index-1].z_to:0;
      return sum+Math.max(0,Math.min(high,n.z_to)-Math.max(low,start))/(n.z_to-start);
    },0);
    return {...candidate,z:high,flowScale};
  });
  let footprint;
  if(design.mesh && design.constant_section!==true){
    const points=design.mesh.vertices.map(int);
    footprint=union(design.mesh.faces.map(f=>f.map(i=>points[i])),true);
  }else footprint=union(design.loops.map(loop=>loop.map(int)));
  return {part,region:contours(footprint),bases,baseLayers:settings.base,layers:bases,surface:[],icingCount:0,nativeThickness:t};
}
export function cadMesh(design,job,center,angle){
  const {w,h,x0,y1}=cadBounds(design),scale=job.part.h/h,c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
  const points=design.mesh.vertices.map(([x,y,z])=>{
    const u=(x-x0-w/2)*scale,v=(y-y1+h/2)*scale;
    return [center[0]+u*c-v*s,center[1]+u*s+v*c,z];
  });
  return binarySTL(design.mesh.faces.map(f=>f.map(i=>points[i])));
}
