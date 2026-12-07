import {newDesign,validateDesign,geometry,panelNames,patterns,materials,colors,stampPaths,placed,stroke,facePreset,distance,ring,thickness} from "./model.js";
import {plan} from "./planner.js";
import {flat,scene,modelJobs,thumbnail,pathData} from "./render.js";
import {readPhoto,tracePhoto,simplify} from "./photo.js";
import {download,kit,layerTrial,panelSTL,ballHalf,labelFor,slicerCount,zip,slicerProfile} from "./files.js";
const $=id=>document.getElementById(id),canvas=$("canvas"), storage="ef-gingerbread-workshop-v1";
let state=newDesign(),tab="man",partId="man",overview=false,ink="white",tool="draw",yaw=-.62,pitch=.40,job,houseJobs;
let photo,photoLines,photoMode="icing",photoError="",gesture=null,outlineMode=false,timer;
const undo=[],redo=[];
try{const saved=localStorage.getItem(storage);if(saved)state=validateDesign(JSON.parse(saved))}catch{}
function remember(){try{localStorage.setItem(storage,JSON.stringify(state))}catch{}}
function notice(msg){$("notice").textContent=msg;clearTimeout(timer);timer=setTimeout(()=>$("notice").textContent="",3600)}
function snapshot(){return JSON.stringify(state)}
function edits(before){undo.push(before);if(undo.length>35)undo.shift();redo.length=0;remember();houseJobs=null;render()}
function mutate(fn){const before=snapshot();fn();edits(before)}
function history(from,to){if(!from.length)return;to.push(snapshot());state=JSON.parse(from.pop());houseJobs=null;outlineMode=false;remember();render()}
function pressed(button,yes){button.setAttribute("aria-pressed",String(yes))}
const titleCase=str=>str[0].toUpperCase()+str.slice(1);
function current(){return state.parts[partId]}
function setTab(next){
  tab=next;overview=next==="house";partId=overview?"front":"man";outlineMode=false;gesture=null;render();
}
function focusPart(id){partId=id;overview=false;outlineMode=false;gesture=null;render();canvas.classList.remove("focused");void canvas.getBoundingClientRect();canvas.classList.add("focused")}
function drawScene(){if(!houseJobs)houseJobs=modelJobs(state);scene(canvas,state,houseJobs,yaw,pitch)}
function render(){
  const house=tab==="house";
  pressed($("tab-man"),!house);pressed($("tab-house"),house);$("house-choices").hidden=!house;$("design-controls").hidden=overview;
  $("mat").classList.toggle("scene",overview);$("assembled").hidden=!house||overview;$("mat-scale").hidden=house&&!overview;
  $("mat-scale").textContent=overview?"Drag to rotate":"Top view";
  $("undo").disabled=!undo.length;$("redo").disabled=!redo.length;
  $("mesh").textContent=overview?"Download house STLs":"Download STL";
  $("mat-label").textContent=overview?"Assembled house":house?panelNames[partId]:"Cookie canvas";
  $("controls-title").textContent=house?panelNames[partId]:"Decorate your cookie";
  if(house){
    $("sizes").innerHTML=["display","mini"].map(v=>'<button data-size="'+v+'" aria-pressed="'+(state.size===v)+'">'+(v==="display"?"Display house":"Mini village")+'</button>').join("");
    $("pieces").innerHTML=Object.entries(panelNames).map(([id,name])=>'<button data-piece="'+id+'" aria-pressed="'+(!overview&&partId===id)+'">'+thumbnail(id,state)+name+'</button>').join("");
  }
  if(overview){
    drawScene();$("mat-size").textContent=state.size==="display"?"Display kit · 7 pieces":"Village kit · 7 pieces";
    $("hint").textContent="Tap a face to decorate it. Drag the house to see the other side.";return;
  }
  job=plan(state,partId);const cfg=current();
  flat(canvas,job);
  $("mat-size").textContent=Math.round(job.part.w)+" × "+Math.round(job.part.h)+" mm";
  $("hint").textContent=outlineMode?"Draw one closed outline on the mat.":tool==="draw"?"Draw on the cookie with your finger or mouse.":tool==="stamp"?"Tap the cookie to place a "+$("stamp").selectedOptions[0].text.toLowerCase()+".":"Choose a picture or take a photo of your drawing.";
  $("outline-options").hidden=house;$("starter-row").hidden=house;$("opening-label").hidden=!["front","back","left","right"].includes(partId);
  $("opening").value=cfg.opening;$("pattern").value=cfg.pattern;$("pitch").value=cfg.spacing;$("pitch-label").textContent=cfg.spacing+" mm";
  $("pitch-row").hidden=cfg.pattern==="plain";$("pattern-color-row").hidden=cfg.pattern==="plain";$("pattern-color").value=cfg.patternInk||"dough";
  $("starter").value="";$("stamps-row").hidden=tool!=="stamp";$("photo-actions").hidden=tool!=="photo";
  for(const b of $("tools").children)pressed(b,b.dataset.tool===tool&&!outlineMode);
  for(const b of $("palette").children)pressed(b,b.dataset.ink===ink);
}
$("pattern").innerHTML=Object.entries(patterns).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join("");
$("palette").innerHTML=colors.map(c=>'<button data-ink="'+c+'"><span class="swatch" style="background:'+materials[c]+'"></span>'+titleCase(c)+'</button>').join("");
$("tab-man").onclick=()=>setTab("man");$("tab-house").onclick=()=>setTab("house");
$("assembled").onclick=()=>setTab("house");
$("pieces").onclick=e=>{const b=e.target.closest("[data-piece]");if(b)focusPart(b.dataset.piece)};
function resizeParts(fn){
  const ids=Object.keys(panelNames),old=Object.fromEntries(ids.map(id=>[id,geometry(state,id)]));fn();
  for(const id of ids){
    const p=geometry(state,id),oldPart=old[id];state.parts[id].strokes.forEach(s=>{s.points=s.points.map(([x,y])=>[x*p.w/oldPart.w,y*p.h/oldPart.h])});
  }
}
$("sizes").onclick=e=>{const v=e.target.closest("[data-size]")?.dataset.size;if(v&&v!==state.size)mutate(()=>resizeParts(()=>state.size=v))};
$("tools").onclick=e=>{const b=e.target.closest("[data-tool]");if(b){tool=b.dataset.tool;outlineMode=false;render();if(tool==="photo"){photoMode="icing";$("image-file").click()}}};
$("palette").onclick=e=>{const b=e.target.closest("[data-ink]");if(b){ink=b.dataset.ink;render()}};
$("pattern").onchange=e=>mutate(()=>current().pattern=e.target.value);
$("pattern-color").onchange=e=>mutate(()=>current().patternInk=e.target.value);
$("opening").onchange=e=>mutate(()=>current().opening=e.target.value);
$("pitch").oninput=e=>$("pitch-label").textContent=e.target.value+" mm";$("pitch").onchange=e=>mutate(()=>current().spacing=Number(e.target.value));
$("starter").onchange=e=>{if(e.target.value)mutate(()=>current().strokes=facePreset(e.target.value,job.part))};
$("stamp").onchange=render;$("undo").onclick=()=>history(undo,redo);$("redo").onclick=()=>history(redo,undo);
function localPoint(e,svg=canvas){const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());return [q.x,q.y]}
function insertStrokes(paths){
  if(current().strokes.length+paths.length>500){notice("This piece is full. Undo a mark before adding another.");return false}
  const before=snapshot();current().strokes.push(...paths.map(p=>stroke(ink,p)));
  const after=plan(state,partId);if(JSON.stringify(after.surface)===JSON.stringify(job.surface)){state=JSON.parse(before);notice("Place the icing inside the cookie, away from the edge or window.");return false}
  edits(before);return true;
}
function normalized(points){
  if(points.length<3)throw Error("Draw a larger closed shape.");
  const c=globalThis.ClipperLib,raw=points.map(([x,y])=>({X:Math.round(x*100),Y:Math.round(y*100)})),simple=c.Clipper.SimplifyPolygon(raw);
  if(simple.length!==1||Math.abs(c.Clipper.Area(simple[0]))<10000)throw Error("Draw one clear outline without crossing its edges.");
  const p=simple[0].map(q=>[q.X/100,q.Y/100]),xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const scale=Math.min(128/h,150/w);if(Math.min(w,h)*scale<8)throw Error("Make the outline wider so the nozzle can follow it.");
  return p.map(q=>[(q[0]-x)*scale,(q[1]-y)*scale]);
}
function useOutline(p){mutate(()=>{state.outline=p;state.parts.man.strokes=[];outlineMode=false;tool="draw"});notice("Custom outline applied. Add your icing or pick a top pattern.")}
$("draw-outline").onclick=()=>{outlineMode=true;tool="draw";render();canvas.scrollIntoView({block:"center",behavior:"instant"});notice("Draw one closed shape on the mat.")};
$("default-outline").onclick=()=>mutate(()=>{delete state.outline;state.parts.man.strokes=facePreset("classic",geometry(state,"man"));outlineMode=false});
canvas.addEventListener("pointerdown",e=>{
  if(gesture||e.button!==0)return;
  if(overview){gesture={view:true,id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,face:e.target.closest("[data-face]")?.dataset.face,moved:false};}
  else if(tool==="photo"&&!outlineMode)return;
  else gesture={id:e.pointerId,points:[localPoint(e)],outline:outlineMode};
  canvas.setPointerCapture(e.pointerId);e.preventDefault();
});
canvas.addEventListener("pointermove",e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  if(gesture.view){const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(Math.abs(dx)+Math.abs(dy)>4)gesture.moved=true;
    if(gesture.moved){yaw=gesture.yaw+dx*.014;pitch=Math.max(.09,Math.min(1.15,gesture.pitch+dy*.008));drawScene()}return;}
  const p=localPoint(e);if(distance(p,gesture.points.at(-1))<.5||gesture.points.length>=3000)return;gesture.points.push(p);
  const d=pathData([gesture.points]);$("gesture").innerHTML='<path d="'+d+'" stroke="'+(gesture.outline?"#244f59":materials[ink])+'" stroke-width="'+(gesture.outline?1.3:3.3)+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
});
canvas.addEventListener("pointerup",e=>{
  if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;
  if(g.view){if(!g.moved&&g.face)focusPart(g.face);return;}
  const p=localPoint(e);$("gesture").innerHTML="";
  try{
    if(g.outline){useOutline(normalized(simplify(g.points,.65)));return}
    const paths=tool==="stamp"?placed(stampPaths[$("stamp").value],...p):g.points.length<3?[ring(...p,.7)]:[simplify(g.points,.35)];
    insertStrokes(paths);
  }catch(err){notice(err.message)}
});
canvas.addEventListener("pointercancel",()=>{gesture=null;if($("gesture"))$("gesture").innerHTML=""});
function photoInput(mode,input){photoMode=mode;$(input).click()}
$("upload-outline").onclick=()=>photoInput("outline","image-file");$("upload-photo").onclick=()=>photoInput("icing","image-file");$("capture-photo").onclick=()=>photoInput("icing","camera-file");
function placePhoto(){
  const all=photoLines.flat(),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(1,Math.max(...xs)-x),h=Math.max(1,Math.max(...ys)-y);
  const j=job.part,scale=Math.min(j.w/w,j.h/h)*Number($("import-size").value)/100,cx=j.w*Number($("import-x").value)/100,cy=j.h*Number($("import-y").value)/100;
  return photoLines.map(p=>p.map(([u,v])=>[cx+(u-x-w/2)*scale,cy+(v-y-h/2)*scale]));
}
function photoPreview(retrace){
  const svg=$("photo-preview"),outline=photoMode==="outline",level=Number($("contrast").value);
  $("contrast-label").textContent=level;$("import-size-label").textContent=$("import-size").value+"%";
  try{
    if(retrace){
      if(outline){const mask=Uint8Array.from(photo.gray,v=>Number(v<=level));photoLines=[normalized(globalThis.FoodPaths.traceMask(mask,photo.w,photo.h).map(([x,y])=>[x,-y]))];}
      else photoLines=tracePhoto(photo,level);photoError="";
    }
    if(photoError)throw Error(photoError);
    const paths=outline?photoLines:placePhoto(),p=job.part;
    svg.setAttribute("viewBox",outline?"-7 -7 164 142":[-4,-4,p.w+8,p.h+8].join(" "));
    svg.innerHTML=outline?'<path fill="#262126" d="'+pathData(paths,true)+'"/>':'<path fill="#fffaf4" d="'+pathData(job.region,true)+'" fill-rule="evenodd"/><defs><clipPath id="photo-mask"><path clip-rule="evenodd" d="'+pathData(job.region,true)+'"/></clipPath></defs><path clip-path="url(#photo-mask)" stroke="#282227" stroke-width="3.3" fill="none" d="'+pathData(paths)+'"/>';
    $("trace-status").textContent=outline?"The dark shape becomes the cookie.":"Only lines inside the cookie will print.";$("apply-photo").disabled=false;
  }catch(err){photoError=err.message;svg.innerHTML="";$("trace-status").textContent=photoError;$("apply-photo").disabled=true}
}
async function loadPhoto(e){
  const file=e.target.files[0];e.target.value="";if(!file)return;
  try{
    photo=await readPhoto(file);$("contrast").value=Math.min(254,photo.threshold);
    for(const [id,val] of [["import-size",48],["import-x",50],["import-y",50]]){$(id).value=val;$(id).parentElement.hidden=photoMode==="outline"}
    $("apply-photo").textContent=photoMode==="outline"?"Use this outline":"Add icing";
    photoPreview(true);$("photo-dialog").showModal();
  }catch(err){notice(err.message)}
}
$("image-file").onchange=loadPhoto;$("camera-file").onchange=loadPhoto;
$("contrast").oninput=()=>photoPreview(true);for(const id of ["import-size","import-x","import-y"])$(id).oninput=()=>photoPreview(false);
$("apply-photo").onclick=()=>{if(photoMode==="outline")useOutline(photoLines[0]);else if(!insertStrokes(placePhoto())){$("trace-status").textContent="Move the drawing onto a solid part of the cookie.";return}$("photo-dialog").close()};
for(const b of document.querySelectorAll("[data-close]"))b.onclick=()=>b.closest("dialog").close();
function workName(){return overview?"house-"+state.size:labelFor(state,job)}
$("save").onclick=()=>{download(workName()+".gingerbread.json",JSON.stringify({...state,view:{tab,partId,overview}},null,2),"application/json");notice("Design saved. Open it on the print station to continue.")};
$("open-file").onclick=()=>$("work-file").click();$("work-file").onchange=async e=>{
  const f=e.target.files[0];e.target.value="";if(!f)return;
  try{
    if(f.size>8*1024*1024)throw Error("Choose a work file smaller than 8 MB.");
    const data=validateDesign(JSON.parse(await f.text())),before=snapshot();
    const sel=data.view;tab=sel?.tab==="house"?"house":"man";partId=tab==="man"?"man":Object.hasOwn(panelNames,sel?.partId)?sel.partId:"front";overview=tab==="house"&&Boolean(sel?.overview);
    state=data;outlineMode=false;edits(before);notice("Saved design opened.");
  }catch(err){notice(err instanceof SyntaxError?"Choose a Gingerbread Studio JSON file.":err.message)}
};
const profileReady=fetch(new URL("machine.ini",import.meta.url)).then(r=>{if(!r.ok)throw Error("Printer profile could not load. Refresh and try again.");return r.text()}).catch(()=>null);
$("mesh").onclick=async()=>{
  try{
    if(overview){const files={};const ini=await profileReady;if(!ini)throw Error("Printer profile could not load. Refresh and try again.");
      for(const [id,j] of Object.entries(houseJobs)){const label=labelFor(state,j);files[label+"_"+slicerCount(j)+"layers.stl"]=panelSTL(j,slicerCount(j));files[id+".ini"]=slicerProfile(ini,state,j)}
      download("house-"+state.size+"-meshes.zip",zip(files));
    }else download(labelFor(state,job)+"_"+slicerCount(job)+"layers.stl",panelSTL(job,slicerCount(job)),"model/stl");
    notice("STL saved in millimetres. The print kit includes the PrusaSlicer preset.");
  }catch(err){notice(err.message)}
};
function exportIds(){const type=$("export-kind").value;return type==="house"?Object.keys(panelNames):type==="village"?[...Object.keys(panelNames),"tree"]:type==="part"?[tab==="house"?partId:"front"]:[type]}
function setupSummary(){
  const ids=exportIds(),type=$("export-kind").value,base=type==="man"?state.manLayers:type==="tree"?1:state.houseLayers;
  $("job-summary").textContent=ids.length+(ids.length===1?" part":" parts")+" · "+base+" solid base "+(base===1?"layer":"layers")+(type==="village"?" (tree uses 1)":"")+" · 3 mm nozzle";
}
function openSetup(){
  $("man-layers").value=state.manLayers;$("house-layers").value=state.houseLayers;$("center-x").value=state.center[0];$("center-y").value=state.center[1];
  $("mapping").innerHTML=["dough",...colors].map(c=>'<label>'+c+'<select data-map="'+c+'">'+[0,1,2,3].map(t=>'<option '+(state.tools[c]===t?'selected':'')+' value="'+t+'">T'+t+'</option>').join("")+'</select></label>').join("");
  $("export-kind").value=tab==="man"?"man":overview?"house":"part";$("setup-status").textContent="";setupSummary();$("setup").showModal();
}
$("operator").onclick=openSetup;$("export-kind").onchange=setupSummary;
for(const [id,key] of [["man-layers","manLayers"],["house-layers","houseLayers"]])$(id).onchange=e=>{const n=Number(e.target.value);mutate(()=>{if(key==="houseLayers")resizeParts(()=>state[key]=n);else state[key]=n});setupSummary()};
for(const [i,id] of ["center-x","center-y"].entries())$(id).onchange=e=>{if(e.target.value!==""&&e.target.validity.valid)mutate(()=>state.center[i]=Number(e.target.value))};
$("mapping").onchange=e=>{if(e.target.dataset.map)mutate(()=>state.tools[e.target.dataset.map]=Number(e.target.value))};
$("export-kit").onclick=async()=>{
  const b=$("export-kit");b.disabled=true;$("setup-status").textContent="Preparing print files…";
  try{
    if(["center-x","center-y"].some(id=>!$(id).value||!$(id).validity.valid))throw Error("Enter a valid plate center.");
    await new Promise(r=>setTimeout(r,20));const ini=await profileReady;if(!ini)throw Error("Printer profile could not load. Refresh and try again.");
    const ids=exportIds(),type=$("export-kind").value,name=ids.length===1?labelFor(state,plan(state,ids[0])):type+"-"+state.size;
    download(name+"-print-kit.zip",kit(state,ids,ini));$("setup-status").textContent="Print kit saved. Start with the matching air trace.";
  }catch(err){$("setup-status").textContent=err.message}finally{b.disabled=false}
};
$("ball").onclick=()=>download("christmas-gradient-ball_40mm_print-two-halves.stl",ballHalf(),"model/stl");
$("layer-trial").onclick=async()=>{
  try{
    const ini=await profileReady;if(!ini)throw Error("Printer profile could not load. Refresh and try again.");
    download("gingerbread-one-vs-two-base-layers.zip",layerTrial(state,ini));$("setup-status").textContent="Matched one- and two-base-layer figure tests saved.";
  }catch(err){$("setup-status").textContent=err.message}
};
const query=new URLSearchParams(location.search);
setTab(query.get("design")==="house"?"house":"man");
if(query.get("setup")==="trial"){openSetup();$("layer-trial").closest("details").open=true;}

