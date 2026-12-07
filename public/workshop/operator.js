import {newDesign,facePreset,geometry,materials,panelNames} from "./model.js";
import {artwork,defs} from "./render.js";
import {download,kit} from "./files.js";
import {arrange,checkedPlate,initialSettings,inks,layoutError,loadLayout,meshFor,passCode,passName,pieces,plateKit,printJob,readBed,saveLayout} from "./plate.js";

const $ = id => document.getElementById(id);
const option = (text,value) => new Option(text,value);
const exports = ["kit","base-stl","icing-stl","food","air","save"];
let design, settings, job, positions, bed, machineIni, selected = 0, drag, artworkHtml, geometryError = "";
let inboxRequest = 0;
const inkLabels = {dough:"Dough",white:"White",green:"Green",red:"Red"};
function message(id,text="",error=false) {
  $(id).textContent = text;
  $(id).classList.toggle("error",error);
}
function showTemplate(kind) {
  const state = newDesign(kind === "mini" ? "mini" : "display");
  const isHouse = ["house","mini"].includes(kind);
  if (!isHouse) {
    state.parts.man.strokes = facePreset(kind,geometry(state,"man"));
    state.parts.man.pattern = "plain";
  }
  state.view = {tab:isHouse ? "house" : "man",partId:isHouse ? "front" : "man"};
  install(loadLayout(state,bed));
  $("template").value = kind;
  message("design-status");
}
function install(loaded) {
  ({design,settings,positions,job} = loaded);
  selected = 0;
  geometryError = "";
  $("piece").value = settings.id;
  $("base").value = settings.base;
  $("icing").value = settings.icing;
  const size = settings.height;
  $("size").value = size === null ? "original" : [100,128,150].includes(size) ? String(size) : "custom";
  $("custom-label").hidden = $("size").value !== "custom";
  $("height").value = size ?? Number(job.part.h.toFixed(1));
  for (const ink of inks) $("tool-"+ink).value = settings.tools[ink];
  redrawJob();
  message("export-status");
  message("native-status");
  $("native-description").textContent = "Each piece prints separately at the work file’s original size and center (X"+design.center[0]+" Y"+design.center[1]+"). Uses the original layer counts and the current nozzle assignments. Includes per-piece PrusaSlicer presets and ordered food and air passes.";
}
function redrawJob() {
  artworkHtml = defs+'<defs><g id="piece-art">'+artwork(job,"bench",{edge:false})+'</g><pattern id="plate-grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#729798" stroke-width=".48"/></pattern></defs>';
  const pass = $("pass").selectedIndex;
  $("pass").replaceChildren(...job.layers.map((layer,i) => option(passName(layer,i,settings.tools),String(i))));
  $("pass").selectedIndex = Math.min(Math.max(0,pass),job.layers.length-1);
  $("summary").textContent = pieces[settings.id]+" · "+job.part.w.toFixed(1)+" × "+job.part.h.toFixed(1)+" mm per piece";
  renderPositions();
}
function renderPositions() {
  const issue = geometryError || layoutError(job,positions,bed);
  const svg = $("bed");
  const copies = positions.map(([x,y],i) => {
    if (![x,y].every(Number.isFinite)) return "";
    const dx = x-job.part.w/2, dy = bed.height-y-job.part.h/2;
    const stroke = issue ? "#9b2539" : "#4a2734";
    return '<g data-index="'+i+'" transform="translate('+dx+' '+dy+')"><title>Copy '+(i+1)+'</title><use href="#piece-art"/>'+
      (i===selected?'<rect pointer-events="none" x="-.5" y="-.5" width="'+(job.part.w+1)+'" height="'+(job.part.h+1)+'" fill="none" stroke="'+stroke+'" stroke-width=".85" stroke-dasharray="3 2"/>':'')+'</g>';
  }).join("");
  svg.innerHTML = artworkHtml+'<rect width="100%" height="100%" fill="url(#plate-grid)"/>'+copies;
  $("selected").replaceChildren(...positions.map((_,i) => option("Copy "+(i+1),String(i))));
  $("selected").value = selected;
  $("copies").value = positions.length;
  for (const [axis,k] of [["x",0],["y",1]]) {
    const value = positions[selected][k];
    $("center-"+axis).value = Number.isFinite(value) ? Number(value.toFixed(2)) : "";
  }
  $("remove-copy").disabled = positions.length === 1;
  message("layout-status",issue || positions.length+" "+(positions.length===1?"copy":"copies")+" on the bed.",Boolean(issue));
  for (const id of exports) $(id).disabled = Boolean(issue);
  $("icing-stl").disabled ||= !job.surface.length;
}
function changeGeometry() {
  const v = $("size").value;
  $("custom-label").hidden = v !== "custom";
  const next = {...settings, height:v === "original" ? null : v === "custom" ? $("height").valueAsNumber : Number(v),
    base:$("base").valueAsNumber, icing:$("icing").valueAsNumber};
  try {
    const preview = printJob(design,next,bed);
    settings = next; job = preview; geometryError = "";
    redrawJob();
  } catch (e) {
    geometryError = e.message; renderPositions();
  }
}
function setCount(n,add=false) {
  try {
    if (geometryError) throw Error(geometryError);
    const next = arrange(job,n,bed);
    if (add) {
      // Keep manually positioned copies whenever a free grid location is available.
      const free = next.find(p => !layoutError(job,[...positions,p],bed));
      positions = free ? [...positions,free] : next;
    } else positions = next;
    selected = Math.max(0,Math.min(add ? n-1 : selected,n-1));
    renderPositions();
  } catch(e) {message("layout-status",e.message,true);}
}
function bedPoint(event) {
  const p = new DOMPoint(event.clientX,event.clientY).matrixTransform($("bed").getScreenCTM().inverse());
  return [p.x,bed.height-p.y];
}
async function fetchDesign(id="") {
  const key = $("key").value;
  if (!key) throw Error("Enter the operator key.");
  const response = await fetch("/api/designs"+(id?"?id="+encodeURIComponent(id):""), {
    headers:{Authorization:"Bearer "+key},cache:"no-store",credentials:"same-origin"
  });
  if (!response.ok) throw Error(response.status===401?"The operator key was not accepted.":response.status===404?"This upload is unavailable.":"Uploads are unavailable. Try again.");
  return response.json();
}
function externalSource(label) {
  if (!$("template").querySelector('option[value="external"]')) $("template").add(option(label,"external"));
  const opt = $("template").querySelector('option[value="external"]'); opt.textContent = label; opt.disabled = true;
  $("template").value = "external";
}
function wire() {
  $("piece").replaceChildren(...Object.entries(pieces).map(([id,name]) => option(name,id)));
  for (const ink of inks) {
    const label = document.createElement("label"), text = document.createElement("span"), swatch = document.createElement("i");
    swatch.className = "swatch"; swatch.style.backgroundColor = materials[ink]; text.append(swatch,inkLabels[ink]);
    const select = document.createElement("select");
    select.id = "tool-"+ink;
    for (let n=0;n<4;n++) select.add(option("T"+n,n));
    label.append(text,select); $("tools").append(label);
    select.onchange = () => { settings.tools[ink] = Number(select.value); redrawJob(); };
  }
  $("template").onchange = e => showTemplate(e.target.value);
  $("piece").onchange = e => {
    const next = initialSettings(design,e.target.value);
    next.tools = {...settings.tools};
    const preview = printJob(design,next,bed);
    install({design,settings:next,job:preview,positions:arrange(preview,1,bed)});
  };
  for (const id of ["size","base","icing","height"]) $(id).onchange = changeGeometry;
  $("selected").onchange = e => {selected = Number(e.target.value);renderPositions();};
  $("add-copy").onclick = () => setCount(positions.length+1,true);
  $("arrange").onclick = () => setCount(positions.length);
  $("apply-count").onclick = () => setCount($("copies").valueAsNumber);
  $("remove-copy").onclick = () => {
    if (positions.length>1) positions.splice(selected,1);
    selected = Math.min(selected,positions.length-1); renderPositions();
  };
  for (const id of ["center-x","center-y"]) $(id).onchange = () => {
    const x = $("center-x").valueAsNumber, y = $("center-y").valueAsNumber;
    positions[selected] = [x,y]; renderPositions();
  };
  $("bed").onpointerdown = e => {
    const hit = e.target.closest("[data-index]");
    if (!hit) return;
    selected = Number(hit.dataset.index);
    const [x,y] = bedPoint(e), center = positions[selected];
    drag = {id:e.pointerId,dx:center[0]-x,dy:center[1]-y};
    $("bed").setPointerCapture(e.pointerId); renderPositions();
  };
  $("bed").onpointermove = e => {
    if (drag?.id!==e.pointerId) return;
    const [x,y] = bedPoint(e);
    positions[selected] = [Math.round((x+drag.dx)*10)/10,Math.round((y+drag.dy)*10)/10];
    renderPositions();
  };
  $("bed").onlostpointercapture = () => {drag = null;};
  $("open-file").onclick = () => $("file").click();
  $("file").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size>4*1024*1024) throw Error("Choose a work file under 4 MB.");
      install(loadLayout(JSON.parse(await file.text()),bed)); externalSource(file.name);
      message("design-status","Loaded "+file.name);
    } catch (err) {message("design-status",err.message,true);}
    e.target.value = "";
  };
  $("key").oninput = () => {
    inboxRequest++; $("uploaded").replaceChildren(); $("uploaded-label").hidden = true; message("inbox-status");
  };
  $("signin").onsubmit = async e => {
    e.preventDefault(); const request = ++inboxRequest;
    $("uploaded-label").hidden = true; message("inbox-status","Loading uploads…");
    try {
      const {designs} = await fetchDesign(); if (request!==inboxRequest) return;
      $("uploaded").replaceChildren(option("Select a design",""),...designs.map(record =>
        option(new Date(record.createdAt).toLocaleString()+" · "+record.id,record.id)));
      $("uploaded-label").hidden = !designs.length;
      message("inbox-status",designs.length ? designs.length+" uploaded "+(designs.length===1?"design.":"designs.") : "No visitor uploads yet.");
    } catch (err) {if (request===inboxRequest) message("inbox-status",err.message,true);}
  };
  $("uploaded").onchange = async e => {
    const id = e.target.value, request = ++inboxRequest;
    if (!id) return;
    message("inbox-status","Opening upload…");
    try {
      const record = await fetchDesign(id); if (request!==inboxRequest) return;
      install(loadLayout(record.design,bed)); externalSource("Visitor upload "+id);
      message("inbox-status","Opened "+id); message("design-status");
    } catch (err) {if(request===inboxRequest) message("inbox-status",err.message,true);}
  };
  $("native-kit").onclick = () => {
    try {
      const choice = $("native-kind").value;
      const ids = choice === "piece" ? [settings.id] : Object.keys(panelNames).concat(choice === "village" ? ["tree"] : []);
      download("native-"+(choice === "piece" ? settings.id : choice)+"-kit.zip",kit({...design,tools:settings.tools},ids,machineIni));
      message("native-status","Prepared "+ids.length+" single-piece "+(ids.length===1?"kit.":"folders."));
    } catch (err) {message("native-status",err.message,true);}
  };
  for (const id of exports) $(id).onclick = () => {
    try {
      if (geometryError) throw Error(geometryError);
      const layout = checkedPlate(job,positions,bed), prefix = settings.id+"-"+positions.length+"x-";
      const index = $("pass").selectedIndex;
      if (id==="kit") download(prefix+"print-kit.zip",plateKit(design,settings,job,positions,bed,machineIni));
      else if (id==="save") download(prefix+"plate.gingerbread.json",saveLayout(design,settings,positions),"application/json");
      else if (id==="base-stl" || id==="icing-stl") {
        const kind = id.split("-")[0]; download(prefix+kind+".stl",meshFor(job,layout,kind),"model/stl");
      } else download(prefix+passName(layout.layers[index],index,settings.tools)+"-"+id+".gcode",passCode(layout,index,settings.tools,id==="air"));
      message("export-status","Download prepared.");
    } catch (err) {message("export-status",err.message,true);}
  };
}
try {
  const response = await fetch("/workshop/machine.ini");
  if (!response.ok) throw Error("Could not load the machine profile.");
  machineIni = await response.text();
  bed = readBed(machineIni); $("bed").setAttribute("viewBox","0 0 "+bed.width+" "+bed.height);
  $("bed-size").textContent = bed.width+" × "+bed.height+" mm";
  wire(); showTemplate("classic"); $("signin").querySelector("button").disabled=false;
} catch (e) {message("layout-status",e.message,true);for (const id of exports) $(id).disabled=true;}
