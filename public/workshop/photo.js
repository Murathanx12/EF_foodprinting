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
// Normalize the actual photograph rather than its white padding. A shadow on
// the paper can otherwise be darker than the pencil line across the page.
function autoContrast(gray,w,h){
  const values=[];
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++)values.push(gray[y*w+x]);
  values.sort((a,b)=>a-b);
  const low=values[Math.floor(values.length*.003)],high=values[Math.floor(values.length*.97)];
  if(!Number.isFinite(low)||high<=low+2) {
    // Very thin artwork may occupy less than a percentile of the image.
    if(values.at(-1)-values[0]<3)throw Error("Try a picture with a visible drawing.");
  }
  const min=Math.min(low,values[0]+8),max=Math.max(high,min+1);
  const normalized=new Uint8Array(w*h).fill(255);
  const border=[];
  for(let x=2;x<w-2;x++){border.push(gray[2*w+x],gray[(h-3)*w+x]);}
  for(let y=2;y<h-2;y++){border.push(gray[y*w+2],gray[y*w+w-3]);}
  border.sort((a,b)=>a-b);
  const invert=border[Math.floor(border.length/2)]<(min+max)/2;
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    const i=y*w+x,v=Math.max(0,Math.min(255,Math.round(255*(gray[i]-min)/(max-min))));
    normalized[i]=invert?255-v:v;
  }
  const level=thresholdFor(normalized);
  return {gray:normalized,w,h,threshold:Math.min(250,Math.max(4,level))};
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
    const scale=180/Math.max(img.naturalWidth,img.naturalHeight),w=Math.max(5,Math.round(img.naturalWidth*scale)+4),h=Math.max(5,Math.round(img.naturalHeight*scale)+4);
    const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);ctx.drawImage(img,2,2,w-4,h-4);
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