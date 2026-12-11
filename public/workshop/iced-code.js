import {transform} from "./mixed-plate.js";
import {cookieThickness,distance} from "./model.js";
import {patternTours} from "./pattern-tour.js";

const f=n=>Number(n.toFixed(3));
const ev=n=>Number(n.toFixed(5));
const interpolate=(a,b,t)=>a.map((v,i)=>f(v+(b[i]-v)*t));

// Prefer a single straight bead so residual dough lands between the initial
// bead and the lifted tip, away from a junction or a twice-visited edge.
function releaseLoop(path,rates,fits){
  const count=path.length-1;
  const lengths=path.slice(1).map((p,i)=>distance(path[i],p));
  const gap=Math.min(1,lengths.reduce((sum,n)=>sum+n,0)*.12);
  function reorderedRates(ids){
    if(!rates)return;
    const visited=new Set();
    return ids.map(i=>{
      if(rates[i]===1)return 1;
      const edge=[path[i].join(","),path[i+1].join(",")].sort().join("/");
      const rate=visited.has(edge) ? .2 : .8;
      visited.add(edge);return rate;
    });
  }
  for(let i=0;i<count;i++){
    if(lengths[i]<6||(rates&&rates[i]!==1))continue;
    const start=interpolate(path[i],path[i+1],.5);
    const end=interpolate(path[i],path[i+1],.5-gap/lengths[i]);
    if(fits(start)&&fits(end))return {
      path:[start,...path.slice(i+1,-1),...path.slice(0,i+1),end],
      rates:reorderedRates(Array.from({length:count+1},(_,j)=>(i+j)%count))
    };
  }
  // Curves may consist entirely of short segments. Measure the gap along
  // the curve and retain the original extrusion share on every retained edge.
  for(let start=0;start<count;start++){
    if(!fits(path[start]))continue;
    let remaining=gap;
    for(let step=1;step<=count;step++){
      const i=(start-step+count)%count,len=lengths[i];
      if(len<=remaining){remaining-=len;continue;}
      const end=interpolate(path[i],path[i+1],1-remaining/len);
      if(fits(end)){
        const ids=Array.from({length:count-step+1},(_,j)=>(start+j)%count);
        return {path:[...ids.map(j=>path[j]),end],rates:reorderedRates(ids)};
      }
      break;
    }
  }
  throw Error("Move or rotate the piece to put the nozzle lift within reach of the tray.");
}

// Follow the same geometry at a lower feed near turns and at the seam.
function* easedPath(points,rates,dough,earlyRelease){
  const lengths=points.slice(1).map((p,i)=>distance(points[i],p));
  const total=lengths.reduce((sum,n)=>sum+n,0);
  const coast=Math.min(earlyRelease?1:.6,total*.12);
  const release=dough?coast:Math.min(1.4,total*.25);
  const corner=i=>{
    if(i<=0||i>=points.length-1)return false;
    const a=points[i-1],b=points[i],c=points[i+1];
    const dot=(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]);
    return dot<Math.cos(25*Math.PI/180)*lengths[i-1]*lengths[i];
  };
  let along=0;
  for(const [i,len] of lengths.entries()){
    if(len<.001)continue;
    const easeTurns=Boolean(rates)||!dough;
    const startTurn=easeTurns&&corner(i),endTurn=easeTurns&&corner(i+1),cuts=[0,len];
    const breaks=[startTurn?1.1:0,endTurn?len-1.1:0,total-release-along,total-coast-along];
    if(rates)breaks.push(7-along);
    if(dough)breaks.push(total-2-along);
    for(const cut of breaks){
      if(cut>.001&&cut<len-.001)cuts.push(cut);
    }
    cuts.sort((a,b)=>a-b);
    const rate=rates?.[i]??1;
    for(let j=1;j<cuts.length;j++){
      const mid=(cuts[j-1]+cuts[j])/2;
      const left=total-along-mid;
      const slow=(rates&&along+mid<7)||(dough&&left<2)||left<release||(startTurn&&mid<1.1)||(endTurn&&len-mid<1.1);
      const dose=left<coast ? 0 : left<release ? .5 : 1;
      const feed=dough?(slow?1500:4200):(slow?540:900);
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
    "; Cookie dough starts at Z2.3. Pattern loops coast before lifting short of the seam.",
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
        transfer(start);select(pass.tool);height(pass.ink==="dough"?Math.min(pass.z,cookieThickness(1)):1);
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
  const ordered=[...passes].sort((a,b)=>a.z-b.z||a.tool-b.tool);
  const lastSection=new Map(ordered.flatMap(pass=>pass.sections.map(s=>[s.o,s])));
  for(const pass of ordered){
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
      for(const tour of tours){
        let {path,rates}=tour;
        if(path.length<2)continue;
        const earlyRelease=patterned||Boolean(fill&&section===lastSection.get(section.o)&&tour===tours.at(-1));
        const closed=distance(path[0],path.at(-1))<.002;
        if(earlyRelease&&closed){
          ({path,rates}=releaseLoop(path,rates,spareFits));
        }else if(closed&&!spareFits(path[0])){
          const loop=path.slice(0,-1),start=loop.findIndex(spareFits);
          if(start>=0){
            path=[...loop.slice(start),...loop.slice(0,start+1)];
            if(rates)rates=[...rates.slice(start),...rates.slice(0,start)];
          }
        }
        if(!spareFits(path[0])||!spareFits(path.at(-1)))throw Error("Move or rotate the piece so empty T"+spare+" stays over the tray during transfers.");
        if(tool!==pass.tool||!last||distance(last,path[0])>.001){
          transfer(path[0]);select(pass.tool);
        }
        height(pass.z);
        if(debt.delete(tool)){out.push("G1 E5 F2400");e=5;}
        out.push("G1 F"+(pass.ink==="dough"?4200:900));
        let previous=path[0];
        const bound={x0:previous[0]+dx,x1:previous[0]+dx,y0:previous[1]+dy,y1:previous[1]+dy,z:pass.z};
        const moves=earlyRelease||pass.ink!=="dough"?easedPath(path,rates,pass.ink==="dough",earlyRelease):path.slice(1).map(point=>({point,rate:1}));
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
