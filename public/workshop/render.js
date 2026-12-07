import {materials,panelNames,houseDimensions,geometry} from "./model.js";
import {plan} from "./planner.js";
const f=v=>Math.round(v*100)/100;
export const pathData=(paths,close=false)=>paths.map(p=>p.length?"M"+p.map(q=>f(q[0])+","+f(q[1])).join("L")+(close?"Z":""):"").join("");
export const defs='<defs><linearGradient id="bake" x2=".78" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#f1b466"/><stop offset=".48" stop-color="#d8954e"/><stop offset="1" stop-color="#bd783c"/></linearGradient><pattern id="crumbs" width="12.1" height="13.7" patternUnits="userSpaceOnUse"><g fill="#854c28" opacity=".45"><ellipse cx="1.1" cy="2" rx=".22" ry=".13"/><circle cx="7.8" cy="6.2" r=".27"/><ellipse cx="3.4" cy="11.2" rx=".4" ry=".18"/><circle cx="10" cy="12" r=".17"/></g><g fill="#fff1b7" opacity=".48"><ellipse cx="6.2" cy="1.5" rx=".42" ry=".19"/><circle cx="1.8" cy="8" r=".23"/><ellipse cx="9.9" cy="9.2" rx=".31" ry=".18"/></g></pattern></defs>';
export function icing(group){
  const d=pathData(group.paths),color=materials[group.ink];
  if(!d)return "";
  const shadow=group.ink==="dough"?"#945124":"#865739";
  return '<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'" transform="translate(.18 .46)" stroke="'+shadow+'" opacity=".65" stroke-width="3.55"/><path d="'+d+'" stroke="'+(group.ink==="dough"?"#d28d48":color)+'" stroke-width="3.3"/><path d="'+d+'" transform="translate(-.24 -.48)" stroke="#fff6dc" opacity="'+(group.ink==="white"?".8":".26")+'" stroke-width=".74"/></g>';
}
export function artwork(job,key,options={}){
  const d=pathData(job.region,true), edge=options.edge===false?0:1.3;
  return '<g><defs><clipPath id="clip-'+key+'"><path fill-rule="evenodd" clip-rule="evenodd" d="'+d+'"/></clipPath></defs>'+
    (edge?'<path d="'+d+'" fill-rule="evenodd" fill="#975b30" transform="translate(0 '+edge+')"/>':'')+
    '<path d="'+d+'" fill-rule="evenodd" fill="url(#bake)"/><g clip-path="url(#clip-'+key+')"><path d="'+d+'" fill="url(#crumbs)" fill-rule="evenodd" stroke="#a96431" stroke-width="1.5"/><path d="'+d+'" fill="none" stroke="#ffdc91" opacity=".72" stroke-width=".6"/>'+
    job.surface.map(icing).join("")+'</g></g>';
}
export function flat(svg,job){
  const {w,h}=job.part,pad=Math.max(w,h)*.105;
  svg.setAttribute("viewBox",[-pad,-pad,w+2*pad,h+2*pad].map(f).join(" "));
  svg.innerHTML=defs+'<g class="cookie-shadow">'+artwork(job,"flat")+'</g><g id="gesture" pointer-events="none"></g>';
}
export function scene(svg,state,jobs,yaw=-.62,pitch=.40){
  const {w,d,wall,rise,t,lip,slope}=houseDimensions(state.size,state.houseLayers),eave=wall+t;
  const px=[Math.cos(yaw),0,-Math.sin(yaw)],py=[Math.sin(yaw)*Math.sin(pitch),-Math.cos(pitch),Math.cos(yaw)*Math.sin(pitch)];
  const eye=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)];
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  function face(id,toWorld,norm){
    const part=jobs[id].part, origin=toWorld(0,0),dx=toWorld(1,0).map((v,i)=>v-origin[i]),dy=toWorld(0,1).map((v,i)=>v-origin[i]);
    const mid=toWorld(part.w/2,part.h/2);
    return {id,depth:dot(mid,eye),visible:dot(norm,eye)>.0001,matrix:[dot(dx,px),dot(dx,py),dot(dy,px),dot(dy,py),dot(origin,px),dot(origin,py)],toWorld};
  }
  const faces=[
    face("front",(u,v)=>[u-w/2,eave+rise-v,d/2],[0,0,1]),
    face("back",(u,v)=>[w/2-u,eave+rise-v,-d/2],[0,0,-1]),
    face("left",(u,v)=>[-w/2,eave-v,u-d/2+t],[-1,0,0]),
    face("right",(u,v)=>[w/2,eave-v,d/2-t-u],[1,0,0]),
    face("roofL",(u,v)=>[-v*w/2/slope,eave+rise+t-v*rise/slope,u-d/2-lip],[-rise/slope,w/2/slope,0]),
    face("roofR",(u,v)=>[v*w/2/slope,eave+rise+t-v*rise/slope,d/2+lip-u],[rise/slope,w/2/slope,0]),
    face("floor",(u,v)=>[u-w/2-lip,t,d/2+lip-v],[0,1,0])
  ];
  const vertices=faces.flatMap(face=>jobs[face.id].part.poly.map(([u,v])=>face.toWorld(u,v)));
  const x=vertices.map(p=>dot(p,px)),y=vertices.map(p=>dot(p,py)),pad=w*.12;
  const minX=Math.min(...x)-pad,minY=Math.min(...y)-pad,sw=Math.max(...x)-minX+pad,sh=Math.max(...y)-minY+pad;
  svg.setAttribute("viewBox",[minX,minY,sw,sh].map(f).join(" "));
  const vis=faces.filter(f=>f.visible&&f.id!=="floor").sort((a,b)=>a.depth-b.depth);
  const floor=faces.at(-1);vis.unshift(floor);
  function faceHtml(face){
    const m=face.matrix.map(v=>Math.round(v*10000)/10000),d=pathData(jobs[face.id].region,true);
    return '<g data-face="'+face.id+'" aria-label="Edit '+panelNames[face.id]+'" transform="matrix('+m.join(" ")+')">'+artwork(jobs[face.id],"view-"+face.id)+'<path d="'+d+'" fill="transparent" fill-rule="evenodd" stroke="transparent" stroke-width=".8"/></g>';
  }
  const interiors=faces.filter(f=>!f.visible&&f.id!=="floor").sort((a,b)=>a.depth-b.depth).map(f=>'<path transform="matrix('+f.matrix.join(" ")+')" d="'+pathData(jobs[f.id].region,true)+'" fill="#996337" fill-rule="evenodd"/>').join("");
  svg.innerHTML=defs+'<g class="cookie-shadow">'+faceHtml(vis[0])+interiors+vis.slice(1).map(faceHtml).join("")+'</g>';
}
export function modelJobs(state){return Object.fromEntries(Object.keys(panelNames).map(id=>[id,plan(state,id)]))}
export function thumbnail(id,state){
  const p=geometry(state,id),d=pathData([p.poly],true);
  return '<svg viewBox="-4 -4 '+(p.w+8)+' '+(p.h+8)+'" aria-hidden="true"><path d="'+d+'" fill="currentColor"/></svg>';
}

