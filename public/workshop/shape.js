import {normalizeOutline,curve} from "./model.js";
import {tracePhoto,simplify} from "./photo.js";

export function smoothPath(points, tolerance=.45) {
  const anchors=simplify(points,tolerance);
  return anchors.length<3?anchors:simplify(curve(anchors,4),.09);
}

function smoothLoop(points) {
  const loop=simplify([...points,points[0]],.65).slice(0,-1);
  if(loop.length<3)throw Error("Draw a larger closed shape.");
  const rounded=[];
  for(let i=0;i<loop.length;i++) {
    const a=loop[i],b=loop[(i+1)%loop.length];
    // Round pixel corners while retaining long straight edges.
    const t=Math.min(.2,1/Math.max(1,Math.hypot(b[0]-a[0],b[1]-a[1])));
    rounded.push(a.map((v,j)=>v+(b[j]-v)*t),b.map((v,j)=>v+(a[j]-v)*t));
  }
  return rounded;
}

function exterior(mask,w,h) {
  return smoothLoop(globalThis.FoodPaths.traceMask(mask,w,h).map(([x,y])=>[x,-y]));
}

export function drawToOutline(strokes) {
  const canvas=document.createElement("canvas"),scale=2;
  canvas.width=320;canvas.height=280;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.scale(scale,scale);ctx.lineWidth=3.8;ctx.lineJoin="round";ctx.lineCap="round";
  for(const p of strokes) {
    ctx.beginPath();ctx.moveTo(...p[0]);for(const q of p.slice(1))ctx.lineTo(...q);
    ctx.stroke();
  }
  const rgba=ctx.getImageData(0,0,320,280).data;
  const mask=Uint8Array.from({length:320*280},(_,i)=>Number(rgba[4*i+3]>100));
  return normalizeOutline(exterior(mask,320,280));
}

// Estimate the thickness of the traced rim from the neighboring paper. This
// keeps an interior stripe even if the artist joined its ends to the outline.
function erodeRim(mask,component,w,h,poly) {
  const C=globalThis.ClipperLib.Clipper;
  if(component.length>Math.abs(C.Area(poly))*.0045)return [];
  const distance=new Int16Array(w*h).fill(-1),queue=[0];distance[0]=0;
  for(let i=0;i<queue.length;i++){
    const n=queue[i],x=n%w;
    const neighbors=[n-w,n+w];if(x)neighbors.push(n-1);if(x<w-1)neighbors.push(n+1);
    for(const other of neighbors)if(other>=0&&other<w*h&&distance[other]<0&&!mask[other]){
      distance[other]=0;queue.push(other);
    }
  }
  // Distance from the actual raster edge avoids quantization errors introduced
  // when the smooth exterior polygon is simplified for the mesh.
  for(let i=0;i<queue.length;i++){
    const n=queue[i],x=n%w,y=Math.floor(n/w);
    for(const dy of [-1,0,1])for(const dx of [-1,0,1]){
      const xx=x+dx,yy=y+dy,j=yy*w+xx;
      if(xx>=0&&xx<w&&yy>=0&&yy<h&&distance[j]<0){distance[j]=distance[n]+1;queue.push(j);}
    }
  }
  const paper=new Set();
  for(const pos of component)for(const n of [pos-w,pos+w,pos-1,pos+1]){
    if(n>=0&&n<w*h&&!mask[n]&&distance[n]>0)paper.add(n);
  }
  if(paper.size<8)return [];
  const widths=[...paper].map(n=>distance[n]).sort((a,b)=>a-b);
  const width=Math.max(2,1.45*widths[Math.floor(widths.length*.4)]+1);
  return component.filter(n=>distance[n]>width);
}
function components(mask,w,h){
  const seen=new Uint8Array(w*h),groups=[];
  for(let i=0;i<mask.length;i++){
    if(!mask[i]||seen[i])continue;
    const group=[i];seen[i]=1;
    for(let k=0;k<group.length;k++){
      const x=group[k]%w,y=Math.floor(group[k]/w);
      for(const dy of [-1,0,1])for(const dx of [-1,0,1]){
        const xx=x+dx,yy=y+dy,at=yy*w+xx;
        if(xx>=0&&yy>=0&&xx<w&&yy<h&&mask[at]&&!seen[at]){seen[at]=1;group.push(at);}
      }
    }
    if(group.length>=3)groups.push(group);
  }
  return groups;
}

export function traceDesign(photo,level) {
  const {gray,w,h}=photo;
  const mask=Uint8Array.from(gray,v=>Number(v<=level)),border=exterior(mask,w,h);
  const outline=normalizeOutline(border);
  const xs=border.map(p=>p[0]),ys=border.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys);
  const x1=Math.max(...xs),y1=Math.max(...ys),scale=Math.min(150/(x1-x0),128/(y1-y0));
  const poly=border.map(([x,y])=>({X:Math.round(x*10),Y:Math.round(y*10)}));
  const details=[],interior=[];
  let skipped=false,pathCount=0;
  for(const group of components(mask,w,h)){
    const rim=group.some(n=>n%w<=x0+1||Math.floor(n/w)<=y0+1||n%w>=x1-1||Math.floor(n/w)>=y1-1);
    if(rim){
      const trimmed=new Uint8Array(mask.length);
      for(const n of erodeRim(mask,group,w,h,poly))trimmed[n]=1;
      interior.push(...components(trimmed,w,h).filter(g=>g.length>=5));
    }else{
      const n=group[0];
      if(globalThis.ClipperLib.Clipper.PointInPolygon({X:10*(n%w)+5,Y:10*Math.floor(n/w)+5},poly)===1)interior.push(group);
    }
  }
  for(const component of interior){
    const xx=component.map(n=>n%w),yy=component.map(n=>Math.floor(n/w));
    const minX=Math.min(...xx),maxX=Math.max(...xx),minY=Math.min(...yy),maxY=Math.max(...yy);
    const cw=maxX-minX+5,ch=maxY-minY+5,patch=new Uint8Array(cw*ch).fill(255);
    for(const cell of component)patch[(Math.floor(cell/w)-minY+2)*cw+cell%w-minX+2]=0;
    try {
      const paths=tracePhoto({gray:patch,w:cw,h:ch},128).map(p=>smoothPath(p).map(([x,y])=>[(x+minX-2+.5-x0)*scale,(y+minY-2+.5-y0)*scale]));
      if(pathCount+paths.length<=450){details.push(paths);pathCount+=paths.length;}else skipped=true;
    }catch{skipped=true;}
  }
  return {outline,details,skipped};
}
