import {normalizeOutline, distance} from "./model.js";
import {tracePhoto,simplify} from "./photo.js";

// Interpolate the simplified pen samples. Short tangents at abrupt turns preserve
// the notch in a heart and the tips of a star without ringing past the pen line.
function spline(points,closed) {
  if(points.length<3)return points;
  const count=points.length, out=[];
  const at=i=>points[closed?(i+count)%count:Math.max(0,Math.min(count-1,i))];
  const tangent=(i,length)=>{
    const a=at(i-1),b=at(i),c=at(i+1),before=distance(a,b),after=distance(b,c);
    if(before<.001||after<.001)return [0,0];
    const u=b.map((v,d)=>(v-a[d])/before),v=c.map((n,d)=>(n-b[d])/after);
    const weight=Math.min(length,before,after)*Math.max(0,(1+u[0]*v[0]+u[1]*v[1])/2)*.5;
    return u.map((n,d)=>(n+v[d])*weight);
  };
  for(let i=0;i<(closed?count:count-1);i++){
    const a=at(i),b=at(i+1),length=distance(a,b),m=tangent(i,length),n=tangent(i+1,length);
    const steps=Math.max(2,Math.min(32,Math.ceil(length/1.5)));
    for(let k=0;k<steps;k++){
      const t=k/steps,t2=t*t,t3=t*t2;
      out.push(a.map((v,d)=>(2*t3-3*t2+1)*v+(t3-2*t2+t)*m[d]+(3*t2-2*t3)*b[d]+(t3-t2)*n[d]));
    }
  }
  if(!closed)out.push(points.at(-1));
  return out;
}
export function smoothPath(points,tolerance=.32) {
  return simplify(spline(simplify(points,tolerance),false),.06);
}
function smoothLoop(points,tolerance=.7) {
  const anchors=simplify([...points,points[0]],tolerance).slice(0,-1);
  if(anchors.length<3)throw Error("Draw a bigger shape.");
  const loop=spline(anchors,true);
  return simplify([...loop,loop[0]],.11).slice(0,-1);
}
// Raster edges contain one-pixel stairs. Sample by arc length so a long
// straight edge and a run of short steps get the same small smoothing radius.
function photoLoop(points){
  const samples=[];
  let next=0;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],len=distance(a,b);
    for(;next<len;next++)samples.push(a.map((v,d)=>v+(b[d]-v)*next/len));
    next-=len;
  }
  if(samples.length<7)return smoothLoop(points);
  const filtered=samples.map((p,i)=>p.map((_,d)=>{
    let sum=0;
    for(let j=-3;j<=3;j++)sum+=(4-Math.abs(j))*samples[(i+j+samples.length)%samples.length][d];
    return sum/16;
  }));
  return smoothLoop(filtered,.8);
}
function exterior(mask,w,h,worksheet) {
  // Seal small pencil gaps in the silhouette while keeping original pixels for icing.
  const expanded=new Uint8Array(mask.length),sealed=new Uint8Array(mask.length);
  const neighbors=[];
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)
    if(dx*dx+dy*dy<=4)neighbors.push([dx,dy]);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x])
    for(const [dx,dy] of neighbors){
      const xx=x+dx,yy=y+dy;
      if(xx>=0&&xx<w&&yy>=0&&yy<h)expanded[yy*w+xx]=1;
    }
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++)
    sealed[y*w+x]=Number(neighbors.every(([dx,dy])=>expanded[(y+dy)*w+x+dx]));
  const trace=(bits,width,height)=>globalThis.FoodPaths.traceMask(bits,width,height,{largest:true}).map(([x,y])=>[x,-y]);
  const outer=trace(sealed,w,h);
  const C=globalThis.ClipperLib;
  const area=points=>Math.abs(C.Clipper.Area(points.map(([X,Y])=>({X,Y}))));
  const originalArea=area(outer);
  let ink=0,minX=w,minY=h,maxX=0,maxY=0;
  for(let i=0;i<mask.length;i++)if(mask[i]){
    const x=i%w,y=Math.floor(i/w);
    ink++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  if(originalArea>ink*1.8||originalArea>.6*(maxX-minX+1)*(maxY-minY+1))return photoLoop(outer);

  // A gap can leave only the ink ribbon inside the traced polygon. Expand
  // the ink until the gap seals, trace the enclosed paper as well, then
  // subtract the expansion. Start small to retain finger and leg openings.
  // A worksheet crop represents a fixed 155 mm of paper regardless of the
  // camera resolution. Keep the gap repair at the same size on that paper.
  const maxRadius=worksheet?Math.ceil(w*.05):Math.min(12,Math.ceil(Math.min(w,h)*.04));
  for(let r=3;r<=maxRadius;r+=2){
    const pw=w+2*r,ph=h+2*r,padded=new Uint8Array(pw*ph);
    const brush=[];
    for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++)if(dx*dx+dy*dy<=r*r)brush.push(dy*pw+dx);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(mask[y*w+x]){
      const center=(y+r)*pw+x+r;
      for(const step of brush)padded[center+step]=1;
    }
    const expanded=trace(padded,pw,ph).map(([x,y])=>({X:(x-r)*100,Y:(y-r)*100}));
    const shrink=new C.ClipperOffset(2,12),loops=[];
    if(!C.Clipper.Orientation(expanded))expanded.reverse();
    shrink.AddPath(expanded,C.JoinType.jtRound,C.EndType.etClosedPolygon);
    shrink.Execute(loops,-r*100);
    loops.sort((a,b)=>Math.abs(C.Clipper.Area(b))-Math.abs(C.Clipper.Area(a)));
    const filled=loops[0]?.map(p=>[p.X/100,p.Y/100]);
    if(filled && area(filled)>Math.max(originalArea*1.6,ink*1.8))return photoLoop(filled);
  }
  return photoLoop(outer);
}
function joinPenLines(strokes) {
  const closed=[],loose=[];
  for(const points of strokes){
    if(!points.length)continue;
    const p=simplify(points,.35);
    (p.length>=3&&distance(p[0],p.at(-1))<5?closed:loose).push(p);
  }
  // Pair the nearest free ends first, regardless of the order or direction
  // in which a child drew the sides. Already closed loops keep their contour.
  while(loose.length){
    let line=loose.shift();
    while(loose.length && (line.length<3||distance(line[0],line.at(-1))>=5)){
      let best=null,limit=Math.min(22,line.length<3?22:distance(line[0],line.at(-1)));
      for(let i=0;i<loose.length;i++)for(const flip of [false,true])for(const front of [false,true]){
        const next=loose[i],gap=distance(front?line[0]:line.at(-1),next[flip?next.length-1:0]);
        if(gap<=limit && (!best||gap<best.gap))best={i,flip,front,gap};
      }
      if(!best)break;
      let next=loose.splice(best.i,1)[0];if(best.flip)next=next.slice().reverse();
      line=best.front?[...line.slice().reverse(),...next]:[...line,...next];
    }
    closed.push(line);
  }
  return closed;
}
const metric=p=>({X:Math.round(p[0]*100),Y:Math.round(p[1]*100)});
const fromMetric=p=>[p.X/100,p.Y/100];
function capsule(path,radius){
  const C=globalThis.ClipperLib,engine=new C.ClipperOffset(2,5),out=[];
  engine.AddPath(path,C.JoinType.jtRound,C.EndType.etOpenRound);engine.Execute(out,radius*100);
  return out;
}
function outerLoops(paths){
  const C=globalThis.ClipperLib,engine=new C.Clipper(),tree=new C.PolyTree();
  engine.AddPaths(paths,C.PolyType.ptSubject,true);engine.Execute(C.ClipType.ctUnion,tree,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
  return tree.Childs().map(node=>node.Contour()).sort((a,b)=>Math.abs(C.Clipper.Area(b))-Math.abs(C.Clipper.Area(a)));
}
export function drawnBoundary(strokes) {
  const C=globalThis.ClipperLib,paths=[];
  for(const line of joinPenLines(strokes)){
    const raw=line.map(metric);
    if(line.length>=3)for(const ring of C.Clipper.SimplifyPolygon(raw,C.PolyFillType.pftNonZero)){
      if(!C.Clipper.Orientation(ring))ring.reverse();paths.push(ring);
    }
    // Give straight lines and dots a printable body too.
    const extent=Math.max(...line.map(p=>p[0]))-Math.min(...line.map(p=>p[0]));
    const height=Math.max(...line.map(p=>p[1]))-Math.min(...line.map(p=>p[1]));
    const narrow=Math.abs(C.Clipper.Area(raw))<extent*height*500;
    paths.push(...capsule(raw,narrow||Math.min(extent,height)<2?Math.max(2,Math.max(extent,height)*.044):1.9));
  }
  let rings=outerLoops(paths);
  if(!rings.length)throw Error("Draw a bigger shape.");
  let main=rings[0];
  for(const island of rings.slice(1)){
    let gap=Infinity,nearest;
    for(const a of main)for(const b of island){
      const d=(a.X-b.X)**2+(a.Y-b.Y)**2;
      if(d<gap){gap=d;nearest=[a,b];}
    }
    main=outerLoops([main,island,...capsule(nearest,3.4)])[0];
  }
  return smoothLoop(main.map(fromMetric));
}
export const drawToOutline=strokes=>normalizeOutline(drawnBoundary(strokes),{largest:true});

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

export function traceDesign(photo,level,{outlineOnly=false}={}) {
  const {gray,w,h}=photo;
  const mask=Uint8Array.from(gray,v=>Number(v<=level)),border=exterior(mask,w,h,photo.worksheet);
  const outline=normalizeOutline(border,{largest:true});
  if(outlineOnly)return {outline,details:[],skipped:false};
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
