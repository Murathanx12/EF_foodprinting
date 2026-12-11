import {bead,geometry,windowHole,distance,thickness,cookieThickness,colors} from "./model.js";
import {classicDough} from "./classic-dough.js";
const C=globalThis.ClipperLib, S=1000;
const int=p=>({X:Math.round(p[0]*S),Y:Math.round(p[1]*S)});
const vec=p=>[p.X/S,p.Y/S];
const normal=p=>{const a=p.map(int);return C.Clipper.Orientation(a)?a:a.reverse()};
function combine(a,b,operation){
  const clip=new C.Clipper(),out=[];
  clip.AddPaths(a,C.PolyType.ptSubject,true);clip.AddPaths(b,C.PolyType.ptClip,true);
  clip.Execute(operation,out,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);return out;
}
function offset(paths,delta,open=false){
  const engine=new C.ClipperOffset(2,60),out=[];
  engine.AddPaths(paths,C.JoinType.jtRound,open?C.EndType.etOpenRound:C.EndType.etClosedPolygon);engine.Execute(out,delta*S);return out;
}
function crop(lines,region){
  if(!lines.length||!region.length)return [];
  const engine=new C.Clipper(),tree=new C.PolyTree();
  engine.AddPaths(lines,C.PolyType.ptSubject,false);engine.AddPaths(region,C.PolyType.ptClip,true);
  engine.Execute(C.ClipType.ctIntersection,tree,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
  return C.Clipper.OpenPathsFromPolyTree(tree).map(p=>p.map(vec)).filter(p=>p.length>=2);
}
export function solidRegion(part,opening){
  const hole=windowHole(part,opening);
  return (hole.length?combine([normal(part.poly)],[normal(hole)],C.ClipType.ctDifference):[normal(part.poly)]);
}
export const contours=region=>region.map(p=>p.map(vec));
export function beadContours(paths,width=bead){
  return contours(offset(paths.map(p=>p.map(int)),width/2,true));
}
const closed=p=>p.concat([p[0]]);
export function icingOutline(design){
  const part=geometry(design,"man");
  return contours(offset(solidRegion(part,"none"),-bead)).map(p=>({ink:"red",points:closed(p)}));
}
function canJoin(a,b,region){
  if(distance(a,b)<.02)return true;
  const pieces=crop([[int(a),int(b)]],region);
  return pieces.length===1&&Math.abs(distance(pieces[0][0],pieces[0].at(-1))-distance(a,b))<.025;
}
// Thread each inset loop into its enclosing loop. Returning along the short
// connecting segment keeps the dough valve open across a fork in the shape.
function concentricDough(region,inside){
  function tour(ring){
    const parent=ring.map(vec),branches=new Map();
    for(const child of offset([ring],-2.8)){
      const nested=tour(child);
      let near=Infinity,from=0,to=0;
      for(let i=0;i<parent.length;i++)for(let j=0;j<nested.length;j++){
        const d=distance(parent[i],nested[j]);
        if(d<near && canJoin(parent[i],nested[j],region)){near=d;from=i;to=j;}
      }
      if(!Number.isFinite(near))throw Error("This cookie is too narrow to connect the dough paths.");
      const path=[...nested.slice(to),...nested.slice(0,to+1),parent[from]];
      branches.set(from,(branches.get(from)||[]).concat(path));
    }
    return parent.flatMap((p,i)=>[p,...(branches.get(i)||[])]);
  }
  return inside.map(ring=>closed(tour(ring)));
}
function solidRows(part,region,clearance,flip){
  // Alternate row direction and merge only when the full transfer lies inside the cookie.
  const rows=[],span=flip?part.w:part.h,count=Math.max(1,Math.ceil((span-bead)/2.84)),pitch=(span-bead)/count;
  for(let i=1;i<count;i++){
    const v=bead/2+i*pitch;
    const a=flip?[v,-1]:[-1,v], b=flip?[v,part.h+1]:[part.w+1,v];
    const axis=flip?1:0;
    const bits=crop([[int(a),int(b)]],region).map(p=>p[0][axis]<p.at(-1)[axis]?p:p.reverse()).sort((a,b)=>a[0][axis]-b[0][axis]);
    if(i%2){bits.reverse();bits.forEach(p=>p.reverse())}
    for(const bit of bits){
      const prev=rows.at(-1);
      if(prev&&distance(prev.at(-1),bit[0])<bead*1.8&&canJoin(prev.at(-1),bit[0],clearance))prev.push(...bit);
      else rows.push(bit);
    }
  }return rows;
}
function decorativeFill({w,h},pattern,gap){
  const lines=[];
  if(pattern==="honey"){
    const r=gap/Math.sqrt(3),seen=new Set();
    for(let j=-1;j<h/(1.5*r)+2;j++)for(let i=-1;i<w/gap+2;i++){
      const x=(i+(Math.abs(j)%2)*.5)*gap,y=j*1.5*r;
      const pts=Array.from({length:6},(_,k)=>{const a=(30+60*k)*Math.PI/180;return int([x+r*Math.cos(a),y+r*Math.sin(a)])});
      pts.forEach((p,k)=>{const q=pts[(k+1)%6],key=[p.X+","+p.Y,q.X+","+q.Y].sort().join("/");if(!seen.has(key)){seen.add(key);lines.push([p,q])}});
    }
  }
  if(pattern==="stripes")for(let y=-w;y<h+gap;y+=gap*1.4142)lines.push([int([-2,y-2]),int([w+2,y+w+2])]);
  if(pattern==="waves")for(let y=0;y<h+gap;y+=gap){
    const p=[];for(let x=-2;x<=w+3;x+=1.5)p.push(int([x,y+2*Math.sin(x*Math.PI/13)]));lines.push(p);
  }
  return lines;
}
const pathLength=p=>p.slice(1).reduce((sum,v,i)=>sum+distance(p[i],v),0);
function orderAndJoin(paths){
  const result=[], left=paths.slice();let last=[0,0];
  while(left.length){
    let best=Infinity,at=0,reverse=false;
    for(let i=0;i<left.length;i++)for(const flip of [false,true]){
      const d=distance(last,flip?left[i].at(-1):left[i][0]);if(d<best){best=d;at=i;reverse=flip}
    }
    const p=left.splice(at,1)[0];if(reverse)p.reverse();
    if(result.length&&best<.005)result.at(-1).push(...p.slice(1));else result.push(p);
    last=p.at(-1);
  }return result;
}
export function plan(state,id,print={}){
  const part=print.part??geometry(state,id), cfg=print.settings??state.parts[id], region=print.region??solidRegion(part,cfg.opening);
  const baseLayers=print.baseLayers??(id==="man"?state.manLayers:id==="tree"?1:state.houseLayers);
  const layerTop=id==="man"&&cfg.cookieFill?cookieThickness:thickness;
  const inside=offset(region,-bead/2);
  if(id==="man" && cfg.cookieFill && cfg.cookieFill!=="full"){
    const boundary=contours(inside).map(closed);
    const lattice=orderAndJoin(crop(decorativeFill(part,cfg.cookieFill,cfg.spacing),inside).filter(p=>pathLength(p)>.8));
    const paths=[...boundary,...lattice];
    const footprint=beadContours(paths);
    const bases=Array.from({length:baseLayers},(_,i)=>({ink:"dough",z:layerTop(i+1),paths}));
    return {part,region:footprint,baseLayers,bases,surface:[],layers:bases};
  }
  let bases;
  if(print.icedCookie){
    const paths=!state.outline && Math.abs(part.h-120)<.001
      ? [classicDough.map(([x,y])=>[x+part.w/2,y+part.h/2])]
      : concentricDough(region,inside);
    bases=Array.from({length:baseLayers},(_,i)=>({ink:"dough",z:layerTop(i+1),paths}));
  }else bases=planBaseLayers(part,region,Array.from({length:baseLayers},(_,i)=>i),inside,layerTop);
  // A newer color owns its full bead width. A matching color can meet and
  // overlap at the joint, while retracing an existing centerline adds no pass.
  const available=Object.fromEntries(["dough",...colors].map(ink=>[ink,inside])),top={};
  for(const s of cfg.strokes.slice().reverse()){
    const paths=crop([s.points.map(int)],available[s.ink]).filter(p=>pathLength(p)>.65);
    if(!paths.length)continue;
    (top[s.ink]??=[]).push(...paths);
    const lines=paths.map(p=>p.map(int));
    const join=offset(lines,bead*.46,true),clear=offset(lines,bead+.12,true);
    for(const ink of Object.keys(available)){
      available[ink]=combine(available[ink],ink===s.ink?join:clear,C.ClipType.ctDifference);
    }
  }
  if(cfg.pattern!=="plain"){
    const ink=cfg.patternInk||"dough";
    (top[ink]??=[]).push(...crop(decorativeFill(part,cfg.pattern,cfg.spacing),available[ink]).filter(p=>pathLength(p)>bead));
  }
  const topZ=layerTop(baseLayers+1);
  const surface=["dough",...colors].filter(ink=>top[ink]?.length).map(ink=>({ink,z:topZ,paths:orderAndJoin(top[ink])}));
  return {part,region:contours(region),baseLayers,bases,surface,layers:[...bases,...surface]};
}
export function planBaseLayers(part,region,indices,inside=offset(region,-bead/2),layerTop=thickness){
  const wall=contours(inside).map(closed),fill=offset(region,-bead*.92);
  return indices.map(i=>({ink:"dough",z:layerTop(i+1),paths:[...wall,...solidRows(part,fill,inside,Boolean(i%2))]}));
}
export function gcode(job,layer,state,dry=false){
  const center=state.center, tool=state.tools[layer.ink], z=layer.z+(dry?6:0), lift=z+4;
  const map=([x,y])=>[center[0]+x-job.part.w/2,center[1]+job.part.h/2-y];
  const f=n=>n.toFixed(3), xy=p=>{const [x,y]=map(p);if(x<0||x>450||y<0||y>200)throw Error("This part extends beyond the 450 × 200 mm profile. Move the plate center.");return "X"+f(x)+" Y"+f(y)};
  const out=["; Elevate Foods | "+job.part.id+" | "+layer.ink+" | "+(dry?"air trace, dispensing disabled":"supervised bench pass"),
    "; Keep the part registered between files. Verify bed zero, tip registration and idle head clearance.",
    "; Select/seat the nozzle and set pressure at the panel. Z lift does not close the nozzle.",
    "G21","G90","G1 Z"+f(lift)+" F180",...(dry?[]:["T"+tool,"M82","G92 E0"])];
  let e=0;
  for(const [pathIndex,p] of layer.paths.entries()){
    out.push("G1 Z"+f(lift)+" F180","G1 "+xy(p[0])+" F7800","G1 Z"+f(z)+" F180");
    for(let i=1;i<p.length;i++){
      const d=distance(p[i-1],p[i]);if(d<.001)continue;
      e+=d*1.004*(layer.flowScales?.[pathIndex]??layer.flowScale??1);out.push("G1 "+xy(p[i])+(dry?"":" E"+e.toFixed(5))+" F4200");
    }
  }
  out.push("G1 Z"+f(lift)+" F180");if(!dry)out.push("G1 E"+(e-1).toFixed(5)+" F2400","G92 E0");
  out.push("; Close/lift the dispensing tip at the panel before running another file.","");return out.join("\n");
}
