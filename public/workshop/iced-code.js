import {transform} from "./mixed-plate.js";
import {distance,showcaseTools} from "./model.js";

const f=n=>Number(n.toFixed(3));
const ev=n=>Number(n.toFixed(5));

// A T command switches independent heads. Main Z moves the bed. Use empty
// T3 for every disconnected transfer and restore each syringe's own retract.
export function icedCode(passes,bed,offsets){
  const out=["; ElevateFoods | independent heads | T0 dough, T1 red, T2 green, T3 EMPTY",
    "; Preselect T3 before homing. Prime the loaded syringes and set heat at the panel.",
    "G28","G1 Z5 F5000","G21","G90","M82","G92 E0","T3","G92 E0","M107"];
  let tool=3,e=0,last=null,top=0;
  const debt=new Set();
  const select=t=>{if(tool!==t){out.push("T"+t,"G92 E0");tool=t;e=0;}};
  function retract(){
    if(tool===3)return;
    out.push("G1 E"+ev(e-5)+" F2400","G92 E0");
    debt.add(tool);e=0;
  }
  function spareFits([x,y]){
    const [dx,dy]=offsets[3];
    return x>=0&&x<=bed.width&&y>=0&&y<=bed.height&&
      x+dx>=1.5&&x+dx<=bed.width-1.5&&y+dy>=1.5&&y+dy<=bed.height-1.5;
  }
  for(const pass of [...passes].sort((a,b)=>a.z-b.z||a.tool-b.tool)){
    if(pass.tool!==showcaseTools[pass.ink])throw Error("Iced plates require T0 dough, T1 red icing and T2 green icing. Keep T3 empty.");
    out.push("; Z "+f(pass.z)+" | "+pass.ink+" | T"+pass.tool);
    const [dx,dy]=offsets[pass.tool];
    for(const section of pass.sections)for(const raw of section.paths){
      let path=transform(raw,section.o,bed).map(([x,y])=>[f(x-dx),f(bed.height-y-dy)]);
      if(path.length<2)continue;
      if(distance(path[0],path.at(-1))<.002 && !spareFits(path[0])){
        const loop=path.slice(0,-1),start=loop.findIndex(spareFits);
        if(start>=0)path=[...loop.slice(start),...loop.slice(0,start+1)];
      }
      if(!spareFits(path[0])||!spareFits(path.at(-1)))throw Error("Move or rotate the piece so empty T3 stays over the tray during transfers.");
      if(tool!==pass.tool||!last||distance(last,path[0])>.001){
        retract();
        if(last)out.push("G1 Z"+f(Math.max(top,pass.z)+1.2)+" F7800");
        select(3);out.push("G1 X"+path[0][0]+" Y"+path[0][1]+" F7800");select(pass.tool);
      }
      out.push("G1 Z"+f(pass.z)+" F7800");
      if(debt.delete(tool)){out.push("G1 E5 F2400");e=5;}
      out.push("G1 F"+(pass.ink==="dough"?4200:900));
      let previous=path[0];
      for(const point of path.slice(1)){
        const mm=distance(previous,point);if(mm<.001)continue;
        e+=mm*1.004*section.flowScale;
        out.push("G1 X"+point[0]+" Y"+point[1]+" E"+ev(e));previous=point;
      }
      last=previous;top=Math.max(top,pass.z);
    }
  }
  retract();out.push("G1 Z"+f(top+2)+" F7800");select(3);
  const park=[bed.width/2-offsets[1][0],bed.height/2-offsets[1][1]];
  if(!spareFits(park))throw Error("The empty head cannot reach the park position.");
  out.push("G1 X"+f(park[0])+" Y"+f(park[1])+" F7800","; End with T3 selected.","");
  return out.join("\n");
}
