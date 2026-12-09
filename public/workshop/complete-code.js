import {allPasses,objectError,transform} from "./mixed-plate.js";
import {icedCode} from "./iced-code.js";

export function toolOffsets(ini){
  const value=ini.match(/^extruder_offset\s*=\s*([^\r\n]+)/m)?.[1];
  const offsets=value?.trim().split(",").map(pair=>pair.split("x").map(Number));
  if(offsets?.length!==4||offsets.some(p=>p.length!==2||!p.every(Number.isFinite)))throw Error("Invalid nozzle offsets.");
  return offsets;
}
export function reachableError(objects,bed,offsets){
  for(const [i,o] of objects.entries()){
    const tools=new Set(o.job.layers.map(l=>o.settings.tools[l.ink]));
    // Both the deposited envelope and the carriage position must fit.
    for(const tool of tools){
      const [dx,dy]=offsets[tool];
      for(const loop of o.job.region)for(const [x,y] of transform(loop,o,bed)){
        if(x-dx<-.001||x-dx>bed.width+.001||bed.height-y-dy<-.001||bed.height-y-dy>bed.height+.001)return "Move piece "+(i+1)+" within reach of nozzle T"+tool+".";
      }
    }
  }return "";
}
export function registerCenters(objects,centers,bed,offsets){
  let left=-Infinity,right=Infinity,bottom=-Infinity,top=Infinity;
  objects.forEach((o,i)=>{
    const tools=new Set(o.job.layers.map(l=>o.settings.tools[l.ink]));
    const points=o.job.region.flatMap(r=>transform(r,{...o,center:centers[i]},bed));
    const reachable=[[0,0],...Array.from(tools,t=>offsets[t])];
    for(const [x,v] of points){
      const y=bed.height-v;
      for(const [dx,dy] of reachable){
        left=Math.max(left,dx-x);right=Math.min(right,bed.width+dx-x);
        bottom=Math.max(bottom,dy-y);top=Math.min(top,bed.height+dy-y);
      }
    }
  });
  if(left>right+.001||bottom>top+.001)throw Error("The nozzles cannot reach all pieces. Rotate or resize the pieces.");
  const x=Math.max(left,Math.min(right,0)),y=Math.max(bottom,Math.min(top,0));
  return centers.map(([cx,cy])=>[cx+x,cy+y]);
}
export function usesHeadLift(objects){
  return objects.some(o=>o.settings.profile==="iced-cookie" || (o.settings.id==="man" && o.design.parts?.man?.cookieFill));
}
export function completeCode(objects,bed,offsets,spare=3){
  const issue=objectError(objects,bed)||reachableError(objects,bed,offsets);if(issue)throw Error(issue);
  const passes=allPasses(objects),first=passes[0];
  if(usesHeadLift(objects))return icedCode(passes,bed,offsets,spare);
  const out=["; ElevateFoods event food printer | complete plate | temperatures set at touchscreen",
    "G28","G1 Z5 F5000","G21","G90","M82","G92 E0","T"+first.tool,"G92 E0","M107"];
  const f=n=>Number(n.toFixed(3)),ev=n=>Number(n.toFixed(5));
  let active=first.tool,e=0,top=0,retracted=false;
  const retract=()=>{if(!retracted){out.push("G1 E"+ev(e-5)+" F2400","G92 E0");e=0;retracted=true;}};
  for(const pass of passes){
    out.push("; Z "+f(pass.z)+" | "+pass.ink+" | T"+pass.tool);
    if(pass.tool!==active){
      retract();out.push("G1 Z"+f(Math.max(top+.8,pass.z+.8))+" F7800","T"+pass.tool,"G92 E0");
      active=pass.tool;e=0;retracted=false;
    }
    const [dx,dy]=offsets[active];top=Math.max(top,pass.z);
    for(const section of pass.sections)for(const raw of section.paths){
      const mapped=transform(raw,section.o,bed).map(([x,y])=>[f(x-dx),f(bed.height-y-dy)]);
      const p=[mapped[0]];
      for(let i=1;i<mapped.length;i++)if(Math.hypot(mapped[i][0]-p.at(-1)[0],mapped[i][1]-p.at(-1)[1])>.035)p.push(mapped[i]);
      if(p.length<2)continue;
      retract();out.push("G1 Z"+f(top+.8)+" F7800","G1 X"+p[0][0]+" Y"+p[0][1],"G1 Z"+f(pass.z),"G1 E5 F2400","G1 F4200");e=5;retracted=false;
      for(let i=1;i<p.length;i++){
        e+=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1])*1.004*section.flowScale;
        out.push("G1 X"+p[i][0]+" Y"+p[i][1]+" E"+ev(e));
      }
    }
  }
  retract();out.push("G1 Z"+f(Math.max(6,top+1.2))+" F7800","G28 X0","M84","");
  return out.join("\n");
}
