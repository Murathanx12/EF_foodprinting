import {readWorksheet} from "./worksheet.js";
/* High contrast → one-pixel centerlines → connected, simplified polylines. */
function thresholdFor(gray){
  const hist=new Uint32Array(256);for(const v of gray)hist[v]++;
  let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
  let n=0,below=0,best=0,first=128,last=128;
  for(let i=0;i<255;i++){
    n+=hist[i];below+=i*hist[i];if(!n||n===gray.length)continue;
    const score=n*(gray.length-n)*(below/n-(sum-below)/(gray.length-n))**2;
    if(score>best){best=score;first=last=i}else if(score===best)last=i;
  }return Math.round((first+last)/2);
}
// Estimate the local paper tone with a grayscale closing. A window wider
// than a pen stroke bridges the ink while following gradual shadows on paper.
function paperFilter(src,w,h,radius,maximum){
  const tmp=new Uint8Array(src.length),out=new Uint8Array(src.length);
  const pick=maximum?Math.max:Math.min;
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    let v=src[y*w+x];
    for(let j=Math.max(2,x-radius);j<=Math.min(w-3,x+radius);j++)v=pick(v,src[y*w+j]);
    tmp[y*w+x]=v;
  }
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    let v=tmp[y*w+x];
    for(let j=Math.max(2,y-radius);j<=Math.min(h-3,y+radius);j++)v=pick(v,tmp[j*w+x]);
    out[y*w+x]=v;
  }
  return out;
}
function autoContrast(gray,w,h){
  const values=[],border=[];
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    const v=gray[y*w+x];values.push(v);
    if(x===2||x===w-3||y===2||y===h-3)border.push(v);
  }
  values.sort((a,b)=>a-b);border.sort((a,b)=>a-b);
  const low=values[0],high=values.at(-1);
  if(high-low<3)throw Error("Try a picture with a visible drawing.");
  const invert=border[Math.floor(border.length/2)]<(low+high)/2;
  const tones=invert?Uint8Array.from(gray,v=>255-v):gray;
  // Solid silhouettes can be wider than the window. Paper along the margin
  // supplies a lower bound for the estimated background inside those shapes.
  const edgeTone=invert?255-border[Math.floor(border.length*.95)]:border[Math.floor(border.length*.05)];
  const radius=Math.max(3,Math.round(Math.min(w,h)*.05));
  const paper=paperFilter(paperFilter(tones,w,h,radius,true),w,h,radius,false);
  const normalized=new Uint8Array(w*h).fill(255);
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    const i=y*w+x,background=Math.max(1,edgeTone,paper[i]);
    normalized[i]=Math.min(255,Math.round(255*tones[i]/background));
  }
  return inkOnPaper(normalized,w,h);
}
function inkOnPaper(tones,w,h){
  const strong=Math.min(246,thresholdFor(tones));
  // Keep faint pencil where it continues a definite mark. Background texture
  // alone must not become an outline when the paper is unevenly lit.
  const weak=Math.min(249,Math.round(strong+.60*(255-strong)));
  const seen=new Uint8Array(tones.length),queue=new Int32Array(tones.length);
  const gray=new Uint8Array(tones.length).fill(255);
  for(let i=0;i<tones.length;i++){
    if(seen[i]||tones[i]>weak)continue;
    let tail=1,touchesFrame=false,dark=0;
    queue[0]=i;seen[i]=1;
    for(let head=0;head<tail;head++){
      const pos=queue[head],x=pos%w,y=Math.floor(pos/w);
      if(x===2||x===w-3||y===2||y===h-3)touchesFrame=true;
      if(tones[pos]<=strong)dark++;
      // The source has a two-pixel white guard band.
      for(const delta of [-w-1,-w,-w+1,-1,1,w-1,w,w+1]){
        const next=pos+delta;
        if(!seen[next]&&tones[next]<=weak){seen[next]=1;queue[tail++]=next;}
      }
    }
    if(touchesFrame||dark<2||tail<5)continue;
    for(let k=0;k<tail;k++)gray[queue[k]]=0;
  }
  return {gray,w,h,threshold:128};
}
export async function readPhoto(file){
  if(!file||file.size>12*1024*1024)throw Error("Choose an image smaller than 12 MB.");
  const url=URL.createObjectURL(file),img=new Image();
  try{
    img.src=url;await img.decode();
    const bigScale=Math.min(1,760/Math.max(img.naturalWidth,img.naturalHeight));
    const a=document.createElement("canvas");a.width=Math.max(1,Math.round(img.naturalWidth*bigScale));a.height=Math.max(1,Math.round(img.naturalHeight*bigScale));
    const c=a.getContext("2d");c.fillStyle="white";c.fillRect(0,0,a.width,a.height);c.drawImage(img,0,0,a.width,a.height);
    const pix=c.getImageData(0,0,a.width,a.height).data,mono=new Uint8Array(a.width*a.height);
    for(let i=0;i<mono.length;i++)mono[i]=Math.round(.299*pix[i*4]+.587*pix[i*4+1]+.114*pix[i*4+2]);
    const sheet=readWorksheet(mono,a.width,a.height);
    if(sheet)return {...autoContrast(sheet.gray,sheet.w,sheet.h),worksheet:true,cookieFill:sheet.cookieFill};
    const scale=Math.min(1,384/Math.max(img.naturalWidth,img.naturalHeight)),w=Math.max(5,Math.round(img.naturalWidth*scale)+4),h=Math.max(5,Math.round(img.naturalHeight*scale)+4);
    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);ctx.imageSmoothingQuality="high";ctx.drawImage(a,2,2,w-4,h-4);
    const rgba=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
    for(let i=0;i<gray.length;i++)gray[i]=Math.round(.299*rgba[i*4]+.587*rgba[i*4+1]+.114*rgba[i*4+2]);
    return autoContrast(gray,w,h);
  }catch(error){if(error.message==="Try a picture with a visible drawing.")throw error;throw Error("Choose a readable JPG, PNG, WebP or SVG image.")}finally{URL.revokeObjectURL(url)}
}
export function simplify(points,tolerance){
  if(points.length<=2)return points;
  const keep=new Set([0,points.length-1]),stack=[[0,points.length-1]];
  while(stack.length){
    const [a,b]=stack.pop(),p=points[a],q=points[b],dx=q[0]-p[0],dy=q[1]-p[1],len=dx*dx+dy*dy;
    let index=-1,best=tolerance*tolerance;
    for(let i=a+1;i<b;i++){
      const [x,y]=points[i],t=len?Math.max(0,Math.min(1,((x-p[0])*dx+(y-p[1])*dy)/len)):0;
      const err=(x-p[0]-t*dx)**2+(y-p[1]-t*dy)**2;
      if(err>best){best=err;index=i}
    }if(index!==-1){keep.add(index);stack.push([a,index],[index,b])}
  }return [...keep].sort((a,b)=>a-b).map(i=>points[i]);
}
export function tracePhoto({gray,w,h},threshold){
  const mask=Uint8Array.from(gray,v=>Number(v<=threshold)),ink=mask.reduce((a,b)=>a+b,0);
  if(ink<4||ink>.88*w*h)throw Error("Try a picture with a visible drawing.");
  const dirs=[-w,-w+1,1,w+1,w,w-1,-1,-w-1],del=[];
  for(let k=0;k<96;k++){
    let changed=false;
    for(let phase=0;phase<2;phase++){
      del.length=0;
      for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
        const i=y*w+x;if(!mask[i])continue;const a=dirs.map(d=>mask[i+d]),n=a.reduce((v,b)=>v+b,0);
        if(n<2||n>6||a.reduce((s,v,j)=>s+(!v&&a[(j+1)%8]?1:0),0)!==1)continue;
        if(phase?(a[0]*a[2]*a[6]||a[0]*a[4]*a[6]):(a[0]*a[2]*a[4]||a[2]*a[4]*a[6]))continue;
        del.push(i);
      }
      if(del.length)changed=true;for(const i of del)mask[i]=0;
    }if(!changed)break;
  }
  const nodes=new Map(),used=new Set();
  for(let i=0;i<mask.length;i++)if(mask[i]){
    const adj=[];dirs.forEach((d,j)=>{
      if(mask[i+d]&&(!(j%2)||!(mask[i+dirs[(j+7)%8]]||mask[i+dirs[(j+1)%8]])))adj.push(i+d);
    });nodes.set(i,adj);
  }
  const edge=(a,b)=>Math.min(a,b)*w*h+Math.max(a,b),paths=[];
  function walk(start,next){
    const path=[start];let prev=start,cur=next;
    for(;;){
      used.add(edge(prev,cur));path.push(cur);const choices=nodes.get(cur);
      if(choices.length!==2)break;
      const other=choices.find(n=>!used.has(edge(n,cur)));if(other===undefined)break;
      prev=cur;cur=other;
    }
    if(path.length>=3)paths.push(simplify(path.map(i=>[i%w,Math.floor(i/w)]),.85));
  }
  for(const endsOnly of [true,false])for(const [i,adj] of nodes){
    if(endsOnly&&adj.length===2)continue;
    if(endsOnly&&!adj.length)paths.push([[i%w-.65,Math.floor(i/w)],[i%w+.65,Math.floor(i/w)]]);
    for(const j of adj)if(!used.has(edge(i,j)))walk(i,j);
  }
  if(!paths.length)throw Error("No lines found. Adjust the contrast or try a clearer image.");
  if(paths.length>220)throw Error("This image has too many small marks. Crop closer or use a simpler drawing.");
  return paths;
}
