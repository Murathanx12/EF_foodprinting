"use strict";
let translate=s=>s, chinese=false;
window.setBenchCopy=(lookup,lang)=>{translate=lookup;chinese=lang!=="en";refresh();};
const elem=id=>document.getElementById(id);
const F=FoodPaths, unit={cell:" mm",density:"%",angle:"°",first:" mm",hop:" mm",threshold:""};
if(location.protocol==="file:"){
  const link=document.querySelector(".bench-heading a");
  link.hidden=true;
}
let source=F.builtIn(),maskImage=null,job=null,loading=false,ticket=0;
function pathData(points){return points.map(([x,y],i)=>(i?"L":"M")+x.toFixed(3)+","+(-y).toFixed(3)).join(" ");}
function draw(){
  const el=elem("preview"),ns="http://www.w3.org/2000/svg";el.replaceChildren();
  function stroke(d,color,width,dashed=false){
    const path=document.createElementNS(ns,"path");path.setAttribute("d",d);
    for(const [n,v] of Object.entries({fill:"none",stroke:color,"stroke-width":width,"stroke-linecap":"round","stroke-linejoin":"round"}))path.setAttribute(n,v);
    if(dashed)path.setAttribute("stroke-dasharray","1.2 1.1");el.appendChild(path);
  }
  let prev=null;
  for(const p of job.paths){stroke(pathData(p.points),p.role==="wall"?"#8a452b":"#b66a41",F.bead);}
  if(elem("showTravel").checked)for(const p of job.paths){
    if(prev)stroke(pathData([prev,p.points[0]]),"#26705a",.5,true);
    prev=p.points.at(-1);
  }
  elem("patternTitle").textContent=translate(F.kinds[job.cfg.pattern]);
  const peak=job.cfg.first+(job.cfg.layers-1)*2.3+job.cfg.hop;
  elem("dimensions").textContent=job.width.toFixed(1)+" × "+job.height.toFixed(0)+" mm · "+job.paths.length+(chinese?" 條路徑／層 · 最高 Z ":" paths/layer · peak Z ")+peak.toFixed(1)+" mm";
}
function refresh(){
  const cfg={...F.defaults,pattern:elem("pattern").value};
  for(const k of ["cell","density","angle","height","layers","first","hop"])cfg[k]=elem(k).valueAsNumber??Number(elem(k).value);
  for(const [key,suffix] of Object.entries(unit))elem(key+"Value").textContent=elem(key).value+suffix;
  elem("cellField").hidden=cfg.pattern!=="honey";elem("densityField").hidden=["honey","outline"].includes(cfg.pattern);elem("angleField").hidden=cfg.pattern==="outline";
  elem("cellHint").textContent=chinese?"對邊距離按壁線中心計算。內部淨闊約 "+(cfg.cell-F.bead).toFixed(1)+" 毫米。":"Across flats, measured between wall centers. Approx. clear opening "+(cfg.cell-F.bead).toFixed(1)+" mm.";
  try{
    if(loading)throw Error("Reading the picture…");
    if(!source)throw Error("Choose a clearer image or restore the original figure.");
    job=F.plan(cfg,source);draw();elem("status").textContent="";
  }catch(e){job=null;elem("preview").replaceChildren();elem("dimensions").textContent="";elem("status").textContent=chinese&&e.message.startsWith("Invalid ")?"設定無效，請檢查輸入值。":translate(e.message);}
  for(const id of ["exportPrint","exportDry","exportPng"])elem(id).disabled=!job;
}
function trace(){
  const {data,width,height}=maskImage,t=elem("threshold").valueAsNumber;
  const mask=new Uint8Array(width*height);
  for(let i=0;i<mask.length;i++)mask[i]=(.2126*data[4*i]+.7152*data[4*i+1]+.0722*data[4*i+2])<t;
  try{source=F.traceMask(mask,width,height);refresh();}
  catch(e){source=null;refresh();elem("status").textContent=chinese&&e.message.startsWith("Invalid ")?"設定無效，請檢查輸入值。":translate(e.message);}
}
elem("upload").onchange=async()=>{
  const f=elem("upload").files[0];if(!f)return;
  const id=++ticket;loading=true;source=null;maskImage=null;elem("thresholdField").hidden=false;elem("uploadLabel").textContent=f.name;refresh();
  let url;
  try{
    if(f.size>5e6||!["image/png","image/jpeg","image/webp"].includes(f.type))throw Error("Choose a PNG, JPEG or WebP below 5 MB.");
    url=URL.createObjectURL(f);const img=new Image();img.src=url;await img.decode();if(id!==ticket)return;
    const scale=Math.min(1,200/Math.max(img.width,img.height));const c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
    const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
    maskImage=ctx.getImageData(0,0,c.width,c.height);loading=false;trace();
  }catch(e){if(id===ticket){loading=false;source=null;refresh();elem("status").textContent=chinese&&e.message.startsWith("Invalid ")?"設定無效，請檢查輸入值。":translate(e.message);}}
  finally{if(url)URL.revokeObjectURL(url);}
};
elem("restore").onclick=()=>{ticket++;loading=false;maskImage=null;source=F.builtIn();elem("upload").value="";elem("uploadLabel").textContent=translate("Choose a picture");elem("thresholdField").hidden=true;refresh();};
elem("threshold").oninput=()=>{if(maskImage)trace();};
for(const id of ["cell","density","angle","height","layers","first","hop","pattern","showTravel"])elem(id).addEventListener("input",refresh);
elem("shuffle").onclick=()=>{
  let s=elem("seed").valueAsNumber;if(!Number.isInteger(s)||s<0||s>4294967295){elem("status").textContent=translate("Use a whole seed from 0 to 4294967295.");return;}
  const r=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};
  elem("pattern").value=["honey","lines","knit","waves"][Math.floor(4*r())];elem("cell").value=8+Math.floor(17*r());
  elem("density").value=18+Math.floor(36*r());elem("angle").value=5*Math.floor(36*r());refresh();
};
function save(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function name(){return "EF_"+job.cfg.pattern+(job.cfg.pattern==="honey"?"_"+job.cfg.cell+"mm":"")+"_"+job.cfg.layers+"L";}
for(const [id,dry] of [["exportPrint",false],["exportDry",true]])elem(id).onclick=()=>{if(job)save(new Blob([F.gcode(job,dry)],{type:"text/plain"}),name()+(dry?"_air":"_trial")+".gcode");};
elem("exportPng").onclick=()=>{
  if(!job)return;const c=document.createElement("canvas");c.width=1050;c.height=1100;const ctx=c.getContext("2d");
  ctx.fillStyle="#f8f5eb";ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle="#264638";ctx.font="bold 23px sans-serif";ctx.fillText("elevatefoods  /  "+translate("Gingerbread Studio"),54,63);
  ctx.font="52px Georgia";ctx.fillText(translate(F.kinds[job.cfg.pattern]),52,132);
  ctx.save();ctx.translate(525,575);ctx.scale(8.2,-8.2);ctx.lineJoin=ctx.lineCap="round";ctx.lineWidth=F.bead;
  for(const p of job.paths){ctx.beginPath();ctx.strokeStyle=p.role==="wall"?"#8a452b":"#b66a41";p.points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();}ctx.restore();
  ctx.font="25px sans-serif";ctx.fillText(elem("dimensions").textContent,52,1015);
  ctx.font="21px sans-serif";ctx.fillText((job.cfg.pattern==="honey"?job.cfg.cell+(chinese?" 毫米蜂巢 · ":" mm honeycomb · "):"")+(chinese?"3 毫米噴嘴 · 首層路徑預覽":"3 mm nozzle · First-layer path preview"),52,1055);
  const filename=name()+".png";c.toBlob(b=>{if(b)save(b,filename);},"image/png");
};
refresh();
