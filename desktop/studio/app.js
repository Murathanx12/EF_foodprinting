"use strict";
const $ = id => document.getElementById(id);
const pick = $("example"), statusLine = $("status");
const live = location.protocol === "http:" || location.protocol === "https:";
if(live){$("poster-link").href="/Gingerbread_Toolpaths.png";$("kit-link").hidden=false;}
const controls = ["pattern","density","height","angle","first","count","threshold"];
let selected, sliced, imageData = "", dirty = false, revision = 0, busy = false;
let reading = false, uploadRevision = 0;
const labels = {outline:"Outline",ribbon:"Candy stripes",honey:"Honeycomb",waves:"Winter waves",knit:"Sweater stars"};
const custom = new Option("Custom design",""); custom.disabled=true; pick.add(custom);
for (const item of window.TRIALS) {
  pick.add(new Option(item.id.replaceAll("_"," "),item.id));
}

function message(text, error=false) {
  statusLine.textContent = text;
  statusLine.classList.toggle("error",error);
}
function updateButtons() {
  $("slice").disabled = busy || reading || !live;
  $("save").disabled = $("air").disabled = dirty || busy || reading;
  $("density").disabled = $("pattern").value === "outline";
}
function markDirty() {
  dirty = true; revision++; pick.value="";
  updateButtons();
  message(live ? "Settings changed. Slice again to update the preview and exports." :
    "Open Start_Studio.cmd to slice custom settings. The saved bench examples work offline.");
}
function selectEntry() {
  const item = window.TRIALS.find(x => x.id === pick.value);
  selected = item; sliced = item; dirty = false; revision++; uploadRevision++; reading = false; imageData = "";
  $("file").value = ""; $("threshold-wrap").hidden = $("reset-shape").hidden = true;
  $("file-info").textContent = "Built-in gingerbread outline. For a custom shape, use a dark figure on a light background.";
  for (const key of ["density","angle","first","count","pattern"]) $(key).value = item[key];
  $("height").value = 82;
  message(live ? "Bench example ready. Change any setting to make another design." :
    "Offline examples ready. Open Start_Studio.cmd for image uploads and custom slicing.");
  showSlices(item.title);
  updateButtons();
}
function showSlices(title) {
  $("view-title").textContent = title;
  const layerSelect = $("layer");
  layerSelect.replaceChildren();
  sliced.layers.forEach((_,i) => layerSelect.add(new Option(String(i+1),String(i))));
  render();
}
function render() {
  const index = Number($("layer").value), layer = sliced.layers[index];
  const svg = $("drawing"), ns = "http://www.w3.org/2000/svg";
  svg.replaceChildren();
  function line(points,color,width,dashes) {
    const part = document.createElementNS(ns,"polyline");
    part.setAttribute("points",points.map(([x,y]) => x+","+(240-y)).join(" "));
    for (const [attr,value] of Object.entries({fill:"none",stroke:color,"stroke-width":width,
        "stroke-linejoin":"round","stroke-linecap":"round"})) part.setAttribute(attr,value);
    if (dashes) part.setAttribute("stroke-dasharray","1.4 1.2");
    svg.appendChild(part);
  }
  for (const path of layer.paths) line(path.points,path.role === "wall" ? "#964c2e" : "#c07750",3.3,false);
  if ($("travels").checked) {
    let prev=index>0 ? sliced.layers[index-1].paths.at(-1).points.at(-1) : null;
    for (const path of layer.paths) {
      if (prev) line([prev,path.points[0]],"#246553",.48,true);
      prev=path.points.at(-1);
    }
  }
  $("metrics").textContent = "Z "+layer.z.toFixed(1)+" mm  ·  "+layer.paths.length+
    (layer.paths.length===1?" deposition path":" deposition paths")+"  ·  3.3 mm nominal bead";
}
pick.addEventListener("change",selectEntry);
$("travels").addEventListener("change",render);
$("layer").addEventListener("change",render);
for (const key of controls) $(key).addEventListener("input",markDirty);
$("reset-shape").onclick=()=>{
  imageData=""; $("file").value=""; uploadRevision++; reading=false;
  $("threshold-wrap").hidden=$("reset-shape").hidden=true;
  $("file-info").textContent="Using the built-in gingerbread outline.";
  markDirty();
};
$("file").onchange=async()=>{
  const f=$("file").files[0]; if (!f) return;
  const ticket=++uploadRevision; imageData=""; reading=true; markDirty();
  $("reset-shape").hidden=false;
  try {
    if (f.size>5_000_000) throw Error("Choose an image smaller than 5 MB.");
    const reader=new FileReader();
    const data=await new Promise((resolve,reject)=>{
      reader.onload=()=>resolve(reader.result); reader.onerror=()=>reject(Error("Image read failed.")); reader.readAsDataURL(f);
    });
    if(ticket!==uploadRevision) return;
    imageData=data.split(",")[1]; $("threshold-wrap").hidden=false;
    $("file-info").textContent=f.name+" · The outer silhouette is used. Interior artwork is filled before slicing.";
    reading=false; updateButtons();
  } catch(e) { if(ticket===uploadRevision){reading=true; updateButtons(); message(e.message+" Choose a new image or restore the outline.",true);} }
};
$("shuffle").onclick=()=>{
  const seed=$("seed").valueAsNumber;
  if (!Number.isInteger(seed) || seed<0 || seed>4294967295) return message("Enter a whole seed from 0 to 4294967295.",true);
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0; return state/4294967296;};
  $("pattern").value=["ribbon","honey","waves","knit"][Math.floor(random()*4)];
  $("density").value=18+Math.floor(random()*25);
  $("angle").value=15*Math.floor(random()*12);
  markDirty();
};
$("slice").onclick=async()=>{
  const payload={image:imageData}; const started=revision;
  for(const key of controls){
    if(key==="density" && $("pattern").value==="outline"){payload.density=0; continue;}
    if(!$(key).reportValidity()) return;
    payload[key]=key==="pattern" ? $(key).value : Number($(key).value);
  }
  busy=true; updateButtons(); message("Slicing the silhouette in PrusaSlicer…");
  try{
    const response=await fetch("/slice",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const result=await response.json();
    if(started!==revision) return;
    if(!response.ok) throw Error(result.error || "The design could not be sliced.");
    sliced=result; selected=null; dirty=false;
    showSlices(labels[payload.pattern]); message("Slice ready. Both downloads use the paths shown.");
  }catch(e){if(started===revision){dirty=true; message(e.message,true);}}
  finally{busy=false; updateButtons();}
};
function download(text,name) {
  const url=URL.createObjectURL(new Blob([text],{type:"text/plain"}));
  const a=document.createElement("a"); a.href=url; a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$("save").onclick=()=>{
  if (dirty) return;
  if(!selected) return download(sliced.code,"custom_"+$("pattern").value+".gcode");
  const a=document.createElement("a"); a.href=(live?"/tests/":"../tests/")+selected.id+".gcode"; a.download=selected.id+".gcode"; a.click();
};
$("air").onclick=()=>{
  if(dirty) return;
  if(sliced.dry) return download(sliced.dry,"custom_air_trace.gcode");
  const lines=["; Motion only. Disable dispensing, home and establish tray Z0 first.","G21","G90"];
  let lift;
  for(const layer of sliced.layers){
    const z=layer.z+2.5; lift=(z+1).toFixed(3);
    for(const path of layer.paths){
      lines.push("G1 Z"+lift+" F180","G1 X"+path.points[0][0]+" Y"+path.points[0][1]+" F2100","G1 Z"+z.toFixed(3)+" F180");
      for(const [x,y] of path.points.slice(1)) lines.push("G1 X"+x+" Y"+y+" F1080");
    }
  }
  download(lines.concat("G1 Z"+lift+" F180","").join("\n"),selected.id+"_air.gcode");
};
pick.value="03_candy_stripes"; selectEntry();
