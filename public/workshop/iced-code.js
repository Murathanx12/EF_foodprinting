import {transform} from "./mixed-plate.js";
import {distance} from "./model.js";
import {patternTours} from "./pattern-tour.js";

const f=n=>Number(n.toFixed(3));
const ev=n=>Number(n.toFixed(5));
const interpolate=(a,b,t)=>a.map((v,i)=>f(v+(b[i]-v)*t));

function overlap(path,from=0){
  const extra=[];
  let remaining=4.5;
  for(let j=0;j<path.length-1&&remaining>.001;j++){
    const i=(from+j)%(path.length-1),a=path[i],b=path[i+1],len=distance(a,b);
    if(len<.001)continue;
    extra.push({point:interpolate(a,b,Math.min(1,remaining/len)),edge:i});
    remaining-=len;
  }
  return extra;
}

// Follow the same geometry at a lower feed near turns and at the seam.
function* easedPath(path,rates){
  const patterned=Boolean(rates);
  const extra=patterned?overlap(path):[];
  const points=path.concat(extra.map(p=>p.point));
  const lengths=points.slice(1).map((p,i)=>distance(points[i],p));
  const seam=lengths.slice(0,path.length-1).reduce((sum,n)=>sum+n,0);
  const total=lengths.reduce((sum,n)=>sum+n,0);
  // Coast over the already-printed dough overlap. On small icing details,
  // scale the release distance down so the mark still receives material.
  const coast=Math.min(.6,total*.12),release=patterned?coast:Math.min(1.4,total*.25);
  const corner=i=>{
    if(i<=0||i>=points.length-1)return false;
    const a=points[i-1],b=points[i],c=points[i+1];
    const dot=(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]);
    return dot<Math.cos(25*Math.PI/180)*lengths[i-1]*lengths[i];
  };
  let along=0;
  for(const [i,len] of lengths.entries()){
    if(len<.001)continue;
    const startTurn=corner(i),endTurn=corner(i+1),cuts=[0,len];
    const breaks=[startTurn?1.1:0,endTurn?len-1.1:0,total-release-along,total-coast-along];
    if(patterned)breaks.push(7-along,seam-2-along);
    for(const cut of breaks){
      if(cut>.001&&cut<len-.001)cuts.push(cut);
    }
    cuts.sort((a,b)=>a-b);
    const repeated=i>=path.length-1;
    const rate=repeated ? .65*rates[extra[i-(path.length-1)].edge] : (rates?.[i]??1);
    for(let j=1;j<cuts.length;j++){
      const mid=(cuts[j-1]+cuts[j])/2;
      const left=total-along-mid;
      const slow=(patterned&&(along+mid<7||along+mid>=seam-2))||left<release||(startTurn&&mid<1.1)||(endTurn&&len-mid<1.1);
      const dose=left<coast ? 0 : left<release ? .5 : 1;
      const feed=patterned?(slow?1500:4200):(slow?540:900);
      yield {point:interpolate(points[i],points[i+1],cuts[j]/len),rate:rate*dose,feed};
    }
    along+=len;
  }
}

function bounds(points){
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return {x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)};
}

// A T command switches independent heads. Main Z moves the bed.
export function icedCode(passes,bed,offsets,spare=3){
  if(!Number.isInteger(spare)||spare<0||spare>3||passes.some(pass=>pass.tool===spare))
    throw Error("Choose an empty travel nozzle that is unused by every piece on the plate.");
  const assignments=[...new Set(passes.map(p=>"T"+p.tool+" "+p.ink))];
  const out=["; ElevateFoods | independent heads | "+assignments.join(", ")+", T"+spare+" EMPTY",
    "; Preselect T"+spare+" before homing. Set heat at the panel. Prime tracks need a lined tray.",
    "; Continuous patterned dough includes the December trial 0.50 extrusion multiplier.",
    "G28","G1 Z5 F5000","G21","G90","M82","G92 E0","T"+spare,"G92 E0","M107"];
  let tool=spare,e=0,last=null,z=5;
  const debt=new Set(),deposited=[],primed=new Set();
  const pieces=new Set(passes.flatMap(pass=>pass.sections.map(section=>section.o)));
  const occupied=Array.from(pieces).flatMap(o=>o.job.region.map(loop=>
    bounds(transform(loop,o,bed).map(([x,y])=>[x,bed.height-y]))));
  let park=null;
  function height(next){
    if(z!==next){out.push("G1 Z"+f(next)+" F7800");z=next;}
  }
  const select=t=>{if(tool!==t){out.push("T"+t,"G92 E0");tool=t;e=0;}};
  function retract(){
    if(tool===spare)return;
    out.push("G1 E"+ev(e-5)+" F2400","G92 E0");
    debt.add(tool);e=0;
  }
  function spareFits([x,y]){
    const [dx,dy]=offsets[spare];
    return x>=0&&x<=bed.width&&y>=0&&y<=bed.height&&
      x+dx>=1.5&&x+dx<=bed.width-1.5&&y+dy>=1.5&&y+dy<=bed.height-1.5;
  }
  // Only open bed clearance when the *lowered empty tip* would cross paste.
  // Axis-aligned bounds conservatively include the widths of both tips.
  function clearance(a,b){
    const [dx,dy]=offsets[spare],pad=3.2;
    const left=Math.min(a[0],b[0])+dx-pad,right=Math.max(a[0],b[0])+dx+pad;
    const bottom=Math.min(a[1],b[1])+dy-pad,top=Math.max(a[1],b[1])+dy+pad;
    let need=z;
    for(const bound of deposited)if(bound.x1>=left&&bound.x0<=right&&bound.y1>=bottom&&bound.y0<=top)
      need=Math.max(need,bound.z+.8);
    return need;
  }
  function transfer(dest){
    retract();
    if(last)height(clearance(last,last));
    select(spare);
    if(last)height(clearance(last,dest));
    out.push("G1 X"+f(dest[0])+" Y"+f(dest[1])+" F7800");
  }
  function prime(pass,rate){
    const [dx,dy]=offsets[pass.tool];
    // Prefer the tested rear strip. Search for a free patch when an operator
    // moves a piece, remaps a tool, or changes its alignment.
    const preferred=Math.round(bed.width/2-52+39*pass.tool);
    const rows=new Set([bed.height-16,16,bed.height-27,27]);
    for(let y=8;y<bed.height-8;y+=8)rows.add(y);
    for(const y of rows){
      for(let delta=0;delta<=bed.width;delta+=8)for(const x of new Set([preferred-delta,preferred+delta])){
        const start=[x-dx,y-dy],end=[x-dx,y+4-dy];
        if(x<5||x+8>bed.width||y<5||y+8>bed.height||!spareFits(start)||!spareFits(end)||
          start[0]<1||start[0]+5>bed.width||end[1]>bed.height)continue;
        if(occupied.some(b=>x-4<=b.x1&&x+9>=b.x0&&y-4<=b.y1&&y+8>=b.y0))continue;
        out.push("; Prime track T"+pass.tool);
        transfer(start);select(pass.tool);height(pass.ink==="dough"?2.5:1);
        for(const [px,py,len] of [[x+5,y,5],[x+5,y+4,4],[x,y+4,5]]){
          e+=len*rate;
          out.push("G1 X"+f(px-dx)+" Y"+f(py-dy)+" E"+ev(e)+" F900");
        }
        deposited.push({x0:x,x1:x+5,y0:y,y1:y+4,z});
        occupied.push(deposited.at(-1));last=end;park??=start;
        primed.add(pass.tool);return;
      }
    }
    throw Error("Leave space along the front or rear tray edge for the nozzle prime track.");
  }
  for(const pass of [...passes].sort((a,b)=>a.z-b.z||a.tool-b.tool)){
    let firstSection=true;
    const [dx,dy]=offsets[pass.tool];
    for(const section of pass.sections){
      const paths=section.paths.map(raw=>transform(raw,section.o,bed).map(([x,y])=>[f(x-dx),f(bed.height-y-dy)]));
      const fill=section.o.settings.id==="man"&&section.o.design.parts?.man?.cookieFill;
      const patterned=Boolean(fill&&fill!=="full"&&pass.ink==="dough");
      const tours=patterned?patternTours(paths,spareFits):paths.map(path=>({path}));
      const scale=1.004*section.flowScale*(patterned ? .5 : 1);
      if(!primed.has(pass.tool))prime(pass,scale);
      if(firstSection){out.push("; Z "+f(pass.z)+" | "+pass.ink+" | T"+pass.tool);firstSection=false;}
      for(let {path,rates} of tours){
        if(path.length<2)continue;
        const validSeam=(p,i)=>spareFits(p)&&(!rates||spareFits(overlap(path,i).at(-1)?.point??p));
        if(distance(path[0],path.at(-1))<.002 && !validSeam(path[0],0)){
          const loop=path.slice(0,-1),start=loop.findIndex(validSeam);
          if(start>=0){
            path=[...loop.slice(start),...loop.slice(0,start+1)];
            if(rates)rates=[...rates.slice(start),...rates.slice(0,start)];
          }
        }
        if(!validSeam(path[0],0)||!spareFits(path.at(-1)))throw Error("Move or rotate the piece so empty T"+spare+" stays over the tray during transfers.");
        if(tool!==pass.tool||!last||distance(last,path[0])>.001){
          transfer(path[0]);select(pass.tool);
        }
        height(pass.z);
        if(debt.delete(tool)){out.push("G1 E5 F2400");e=5;}
        out.push("G1 F"+(pass.ink==="dough"?4200:900));
        let previous=path[0];
        const bound={x0:previous[0]+dx,x1:previous[0]+dx,y0:previous[1]+dy,y1:previous[1]+dy,z:pass.z};
        const moves=rates||pass.ink!=="dough"?easedPath(path,rates):path.slice(1).map(point=>({point,rate:1}));
        let feed=pass.ink==="dough"?4200:900;
        for(const move of moves){
          const {point,rate}=move;
          const mm=distance(previous,point);if(mm<.001)continue;
          e+=mm*scale*rate;
          const nextFeed=move.feed??feed;
          out.push("G1 X"+point[0]+" Y"+point[1]+" E"+ev(e)+(nextFeed!==feed?" F"+nextFeed:""));
          feed=nextFeed;previous=point;
          const x=point[0]+dx,y=point[1]+dy;
          bound.x0=Math.min(bound.x0,x);bound.x1=Math.max(bound.x1,x);
          bound.y0=Math.min(bound.y0,y);bound.y1=Math.max(bound.y1,y);
        }
        deposited.push(bound);last=previous;
      }
    }
  }
  transfer(park);out.push("; End with T"+spare+" selected.","");
  return out.join("\n");
}
