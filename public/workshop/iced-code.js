import {transform} from "./mixed-plate.js";
import {distance} from "./model.js";
import {patternTours} from "./pattern-tour.js";

const f=n=>Number(n.toFixed(3));
const ev=n=>Number(n.toFixed(5));

// A T command switches independent heads. Main Z moves the bed.
export function icedCode(passes,bed,offsets,spare=3){
  if(!Number.isInteger(spare)||spare<0||spare>3||passes.some(pass=>pass.tool===spare))
    throw Error("Choose an empty travel nozzle that is unused by every piece on the plate.");
  const assignments=[...new Set(passes.map(p=>"T"+p.tool+" "+p.ink))];
  const out=["; ElevateFoods | independent heads | "+assignments.join(", ")+", T"+spare+" EMPTY",
    "; Preselect T"+spare+" before homing. Prime the loaded syringes and set heat at the panel.",
    "G28","G1 Z5 F5000","G21","G90","M82","G92 E0","T"+spare,"G92 E0","M107"];
  let tool=spare,e=0,last=null,z=5;
  const debt=new Set(),deposited=[];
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
  for(const pass of [...passes].sort((a,b)=>a.z-b.z||a.tool-b.tool)){
    out.push("; Z "+f(pass.z)+" | "+pass.ink+" | T"+pass.tool);
    const [dx,dy]=offsets[pass.tool];
    for(const section of pass.sections){
      const paths=section.paths.map(raw=>transform(raw,section.o,bed).map(([x,y])=>[f(x-dx),f(bed.height-y-dy)]));
      const fill=section.o.settings.id==="man"&&section.o.design.parts?.man?.cookieFill;
      const tours=fill&&fill!=="full"&&pass.ink==="dough"?patternTours(paths,spareFits):paths.map(path=>({path}));
      for(let {path,rates} of tours){
        if(path.length<2)continue;
        if(distance(path[0],path.at(-1))<.002 && !spareFits(path[0])){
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
        for(let i=1;i<path.length;i++){
          const point=path[i];
          const mm=distance(previous,point);if(mm<.001)continue;
          e+=mm*1.004*section.flowScale*(rates?.[i-1]??1);
          out.push("G1 X"+point[0]+" Y"+point[1]+" E"+ev(e));previous=point;
          const x=point[0]+dx,y=point[1]+dy;
          bound.x0=Math.min(bound.x0,x);bound.x1=Math.max(bound.x1,x);
          bound.y0=Math.min(bound.y0,y);bound.y1=Math.max(bound.y1,y);
        }
        deposited.push(bound);last=previous;
      }
    }
  }
  const parkTool=passes.find(p=>p.ink==="red")?.tool??passes[0].sections[0].o.settings.tools.red??tool;
  const park=[bed.width,bed.height].map((limit,i)=>Math.max(0,1.5-offsets[spare][i],
    Math.min(limit,limit-1.5-offsets[spare][i],limit/2-offsets[parkTool][i])));
  if(!spareFits(park))throw Error("The empty head cannot reach the park position.");
  transfer(park);out.push("; End with T"+spare+" selected.","");
  return out.join("\n");
}
