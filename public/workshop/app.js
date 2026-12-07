import {newDesign,validateDesign,geometry,panelNames,patterns,materials,colors,stampPaths,placed,stroke,facePreset,distance,ring} from "./model.js";
import {plan} from "./planner.js";
import {flat,scene,modelJobs,thumbnail,pathData,artwork} from "./render.js";
import {readPhoto,tracePhoto} from "./photo.js";
import {traceDesign,drawToOutline,smoothPath} from "./shape.js";
import {download,labelFor} from "./files.js";
import {t,localize,language,setLanguage} from "./language.js";

const $=id=>document.getElementById(id),canvas=$("canvas"),storage="ef-gingerbread-workshop-v1";
let state=newDesign(),tab="man",partId="man",overview=false,ink="white",tool="design",stamp="heart",yaw=-.62,pitch=.4,job,houseJobs;
let photo,traced,gesture=null,draft=null,timer,selectedDetail=0;
const undo=[],redo=[];
Object.assign(state.parts.man,{pattern:"plain",preset:"classic"});
try{const saved=localStorage.getItem(storage);if(saved)state=validateDesign(JSON.parse(saved));}catch{}
const current=()=>state.parts[partId];
function notice(msg){$("notice").textContent=t(msg);clearTimeout(timer);timer=setTimeout(()=>$("notice").textContent="",4200);}
const snapshot=()=>JSON.stringify(state);
function remember(){try{localStorage.setItem(storage,snapshot());}catch{}}
function edits(before){undo.push(before);if(undo.length>35)undo.shift();redo.length=0;remember();houseJobs=null;$("upload-status").textContent="";render();}
function mutate(fn){const before=snapshot();fn();edits(before);}
function history(from,to){if(!from.length)return;to.push(snapshot());state=JSON.parse(from.pop());houseJobs=null;draft=null;remember();$("upload-status").textContent="";render();}
function pressed(el,on){el.setAttribute("aria-pressed",String(on));}
function setTab(next){tab=next;overview=next==="house";partId=overview?"front":"man";draft=null;gesture=null;tool=overview?"draw":"design";render();}
function focusPart(id){partId=id;overview=false;draft=null;gesture=null;tool="draw";render();}
function drawScene(){if(!houseJobs)houseJobs=modelJobs(state);scene(canvas,state,houseJobs,yaw,pitch);}
function draftCanvas(){
  canvas.setAttribute("viewBox","0 0 160 140");
  canvas.innerHTML='<g fill="none" stroke="#a76739" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+pathData(draft)+'"/></g><g id="gesture"></g>';
}
const presetNames={classic:"Classic baker",heart:"Sweetheart",blank:"Blank cookie"};
const stampNames={heart:"Heart",star:"Star",line:"Icing wave",smile:"Smile",button:"Button"};
const colorNames={white:"White",green:"Green",red:"Red"};
const sample=newDesign();sample.parts.man.pattern="plain";
const presets=Object.entries(presetNames).map(([id,name])=>{
  sample.parts.man.strokes=facePreset(id,geometry(sample,"man"));
  const j=plan(sample,"man");
  return '<button data-preset="'+id+'"><svg viewBox="-8 -7 '+(j.part.w+16)+' 145" aria-hidden="true">'+artwork(j,"preset-"+id)+'</svg><span>'+name+'</span></button>';
}).join("");
$("presets").innerHTML=presets;
$("stamps").innerHTML=Object.entries(stampNames).map(([id,name])=>'<button data-stamp="'+id+'" title="'+name+'" aria-label="'+name+'"><svg viewBox="-12 -12 24 24" aria-hidden="true"><path d="'+pathData(stampPaths[id])+'"/></svg></button>').join("");
$("pattern").innerHTML=Object.entries(patterns).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join("");
$("palette").innerHTML=colors.map(c=>'<button data-ink="'+c+'"><span class="swatch" style="background:'+materials[c]+'"></span>'+colorNames[c]+'</button>').join("");

function render(){
  const house=tab==="house";
  pressed($("tab-man"),!house);pressed($("tab-house"),house);
  $("house-choices").hidden=!house;$("create-step").hidden=house;$("design-controls").hidden=overview;
  $("picture-shortcut").hidden=overview;$("assembled").hidden=!house||overview;
  $("mat").classList.toggle("scene",overview);$("drawing-actions").hidden=!draft;
  $("finish-outline").disabled=!draft?.length;$("undo").disabled=draft?!draft.length:!undo.length;$("redo").disabled=Boolean(draft)||!redo.length;
  $("submit-design").disabled=uploading||Boolean(draft);
  $("mat-label").textContent=t(overview?"Assembled house":house?panelNames[partId]:draft?"Draw your shape":"Cookie canvas");
  pressed($("draw-outline"),!!draft);pressed($("default-outline"),!draft&&!state.outline);pressed($("upload-outline"),!draft&&!!state.outline&&state.shapeSource==="picture");
  $("controls-title").textContent=t(house?"Decorate this piece":"Decorate your cookie");
  if(house){
    $("sizes").innerHTML=["display","mini"].map(v=>'<button data-size="'+v+'" aria-pressed="'+(state.size===v)+'">'+t(v==="display"?"Display house":"Mini village")+'</button>').join("");
    $("pieces").innerHTML=Object.entries(panelNames).map(([id,name])=>'<button data-piece="'+id+'" aria-pressed="'+(!overview&&partId===id)+'">'+thumbnail(id,state)+t(name)+'</button>').join("");
  }
  if(overview){
    drawScene();$("mat-size").textContent=t("7 pieces");$("hint").textContent=t("Tap a face to decorate it. Drag to rotate the house.");return;
  }
  job=plan(state,partId);const cfg=current();
  if(draft)draftCanvas();else flat(canvas,job);
  $("mat-size").textContent=draft?"":Math.round(job.part.w)+" × "+Math.round(job.part.h)+" mm";
  $("hint").textContent=t(draft?"Draw a closed shape. Touching strokes join together.":tool==="draw"?"Draw icing with your finger or mouse.":tool==="stamp"?"Tap the cookie to place the selected stamp.":"Choose a starting design or draw your own icing.");
  $("starter-row").hidden=house||tool!=="design";$("stamps-row").hidden=tool!=="stamp";document.querySelector('[data-tool="design"]').hidden=house;
  $("opening-label").hidden=!["front","back","left","right"].includes(partId);
  $("opening").value=cfg.opening;$("pattern").value=cfg.pattern;$("pitch").value=cfg.spacing;$("pitch-label").textContent=cfg.spacing+" mm";
  $("pitch-row").hidden=cfg.pattern==="plain";$("pattern-color-row").hidden=cfg.pattern==="plain";$("pattern-color").value=cfg.patternInk||"dough";
  for(const b of $("tools").children)pressed(b,b.dataset.tool===tool&&!draft);
  for(const b of $("palette").children)pressed(b,b.dataset.ink===ink);
  for(const b of $("stamps").children)pressed(b,b.dataset.stamp===stamp);
  for(const b of $("presets").children)pressed(b,cfg.preset===b.dataset.preset);
  const groups=[...new Set(cfg.strokes.map(s=>s.sourceDetail).filter(n=>Number.isInteger(n)&&n>0&&n<=500))];
  $("imported-row").hidden=!groups.length;
  if(groups.length){
    if(!groups.includes(selectedDetail))selectedDetail=groups[0];
    $("imported-marks").innerHTML=groups.map(n=>'<option value="'+n+'" '+(n===selectedDetail?'selected':'')+'>'+t("Detail")+" "+n+" · "+t(colorNames[cfg.strokes.find(s=>s.sourceDetail===n).ink])+'</option>').join("");
    if(!draft){
      const d=pathData(cfg.strokes.filter(s=>s.sourceDetail===selectedDetail).map(s=>s.points));
      const marker=document.createElementNS("http://www.w3.org/2000/svg","path");marker.id="selected-detail";marker.setAttribute("d",d);canvas.append(marker);
    }
  }
}
$("language").value=language();localize();
$("language").onchange=e=>{setLanguage(e.target.value);localize();render();if($("photo-dialog").open)photoPreview();};
$("tab-man").onclick=()=>setTab("man");$("tab-house").onclick=()=>setTab("house");$("assembled").onclick=()=>setTab("house");
$("pieces").onclick=e=>{const b=e.target.closest("[data-piece]");if(b)focusPart(b.dataset.piece);};
$("sizes").onclick=e=>{const v=e.target.closest("[data-size]")?.dataset.size;if(v&&v!==state.size)mutate(()=>{
  const ids=Object.keys(panelNames),old=Object.fromEntries(ids.map(id=>[id,geometry(state,id)]));state.size=v;
  for(const id of ids){const p=geometry(state,id);for(const s of state.parts[id].strokes)s.points=s.points.map(([x,y])=>[x*p.w/old[id].w,y*p.h/old[id].h]);}
});};
$("tools").onclick=e=>{const b=e.target.closest("[data-tool]");if(b){if(draft){notice("Finish or cancel your shape first.");return;}tool=b.dataset.tool;render();}};
$("palette").onclick=e=>{const b=e.target.closest("[data-ink]");if(b){ink=b.dataset.ink;render();}};
$("stamps").onclick=e=>{const b=e.target.closest("[data-stamp]");if(b){stamp=b.dataset.stamp;render();}};
$("presets").onclick=e=>{const id=e.target.closest("[data-preset]")?.dataset.preset;if(id)mutate(()=>{current().strokes=facePreset(id,job.part);current().pattern="plain";current().preset=id;});};
$("pattern").onchange=e=>mutate(()=>current().pattern=e.target.value);$("pattern-color").onchange=e=>mutate(()=>current().patternInk=e.target.value);
$("opening").onchange=e=>mutate(()=>current().opening=e.target.value);
$("pitch").oninput=e=>$("pitch-label").textContent=e.target.value+" mm";$("pitch").onchange=e=>mutate(()=>current().spacing=Number(e.target.value));
$("imported-marks").onchange=e=>{selectedDetail=Number(e.target.value);render();$("imported-marks").focus();};
$("recolor-mark").onclick=()=>mutate(()=>current().strokes.filter(s=>s.sourceDetail===selectedDetail).forEach(s=>s.ink=ink));
$("remove-mark").onclick=()=>mutate(()=>current().strokes=current().strokes.filter(s=>s.sourceDetail!==selectedDetail));
$("undo").onclick=()=>{if(draft){draft.pop();render();}else history(undo,redo);};$("redo").onclick=()=>history(redo,undo);
function localPoint(e){const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(canvas.getScreenCTM().inverse());return [q.x,q.y];}
function insertStrokes(paths){
  if(current().strokes.length+paths.length>500){notice("This piece is full. Undo a mark before adding another.");return;}
  const before=snapshot();current().strokes.push(...paths.map(p=>stroke(ink,p)));delete current().preset;
  if(JSON.stringify(plan(state,partId).surface)===JSON.stringify(job.surface)){state=JSON.parse(before);notice("Place the icing inside the cookie.");return;}
  edits(before);return true;
}
function useShape(outline,strokes,source){mutate(()=>{state.outline=outline;state.shapeSource=source;Object.assign(state.parts.man,{strokes,pattern:"plain"});delete state.parts.man.preset;draft=null;tool="draw";});}
$("draw-outline").onclick=()=>{draft??=[];render();};
$("cancel-outline").onclick=()=>{draft=null;render();};
$("finish-outline").onclick=()=>{try{useShape(drawToOutline(draft),[],"draw");}catch(err){notice(err.message);}};
$("default-outline").onclick=()=>mutate(()=>{delete state.outline;delete state.shapeSource;Object.assign(state.parts.man,{strokes:[],pattern:"plain",preset:"blank"});draft=null;tool="design";});
canvas.addEventListener("pointerdown",e=>{
  if(gesture||e.button!==0)return;
  if(overview)gesture={view:true,id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,face:e.target.closest("[data-face]")?.dataset.face,moved:false};
  else if(!draft&&tool==="design")return;
  else gesture={id:e.pointerId,points:[localPoint(e)]};
  canvas.setPointerCapture(e.pointerId);e.preventDefault();
});
canvas.addEventListener("pointermove",e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  if(gesture.view){const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;if(Math.abs(dx)+Math.abs(dy)>4)gesture.moved=true;
    if(gesture.moved){yaw=gesture.yaw+dx*.014;pitch=Math.max(.09,Math.min(1.15,gesture.pitch+dy*.008));drawScene();}return;}
  const p=localPoint(e);if(distance(p,gesture.points.at(-1))<.55||gesture.points.length>=2400)return;gesture.points.push(p);
  $("gesture").innerHTML='<path d="'+pathData([gesture.points])+'" stroke="'+(draft?"#a76739":materials[ink])+'" stroke-width="'+(draft?3.8:3.3)+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
});
canvas.addEventListener("pointerup",e=>{
  if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;
  if(g.view){if(!g.moved&&g.face)focusPart(g.face);return;}
  const p=localPoint(e);if(distance(p,g.points.at(-1))>.1)g.points.push(p);$("gesture").replaceChildren();
  if(draft){if(g.points.length>=2)draft.push(smoothPath(g.points));render();return;}
  insertStrokes(tool==="stamp"?placed(stampPaths[stamp],...p):g.points.length<2?[ring(...p,.7)]:[smoothPath(g.points)]);
});
canvas.addEventListener("pointercancel",()=>{gesture=null;$("gesture")?.replaceChildren();});
$("upload-outline").onclick=$("picture-shortcut").onclick=()=>$("image-file").click();
function placePanelArt(lines) {
  const points=lines.flat(),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs),top=Math.min(...ys),w=Math.max(1,Math.max(...xs)-left),h=Math.max(1,Math.max(...ys)-top);
  const part=job.part,scale=Math.min(part.w/w,part.h/h)*Number($("import-size").value)/100;
  const cx=part.w*Number($("import-x").value)/100,cy=part.h*Number($("import-y").value)/100;
  return lines.map(path=>path.map(([x,y])=>[cx+(x-left-w/2)*scale,cy+(y-top-h/2)*scale]));
}
let panelLines, panelThreshold;
function photoPreview(){
  const level=Number($("contrast").value);$("contrast-label").textContent=level;
  try{
    if(tab==="house"){
      if(panelThreshold!==level || !panelLines){panelLines=tracePhoto(photo,level);panelThreshold=level;}
      traced=placePanelArt(panelLines);const svg=$("photo-preview"),{w,h}=job.part;
      svg.setAttribute("viewBox",[-4,-4,w+8,h+8].join(" "));
      const shape=pathData(job.region,true);
      svg.innerHTML='<defs><clipPath id="panel-mask"><path d="'+shape+'" clip-rule="evenodd"/></clipPath></defs><path d="'+shape+'" fill="#cf8b48" fill-rule="evenodd"/><path d="'+pathData(traced)+'" clip-path="url(#panel-mask)" fill="none" stroke="'+materials[ink]+'" stroke-width="3.3"/>';
      $("trace-status").textContent=t("Fit the icing inside the selected piece.");$("apply-photo").disabled=false;return;
    }
    traced=traceDesign(photo,level);const svg=$("photo-preview"),p=traced.outline,w=Math.max(...p.map(q=>q[0])),h=Math.max(...p.map(q=>q[1]));
    svg.setAttribute("viewBox",[-6,-6,w+12,h+12].join(" "));
    svg.innerHTML='<path fill="#cf8b48" d="'+pathData([p],true)+'"/>'+($("keep-details").checked?'<path fill="none" stroke="'+materials[ink]+'" stroke-width="3.3" d="'+pathData(traced.details.flat())+'"/>':'');
    $("trace-status").textContent=traced.details.length?t("Interior details")+": "+traced.details.length+(traced.skipped?" · "+t("Add missing details with the icing pen."):""):t("Outline only. Add details with the icing pen.");
    $("apply-photo").disabled=false;
  }catch(err){traced=null;$("photo-preview").replaceChildren();$("trace-status").textContent=t(err.message);$("apply-photo").disabled=true;}
}
$("image-file").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;try{photo=await readPhoto(f);panelLines=null;panelThreshold=null;
    const house=tab==="house";$("place-art").hidden=!house;$("keep-details").closest("label").hidden=house;$("outline-instructions").hidden=house;
    $("import-size").value=48;$("import-x").value=50;$("import-y").value=50;$("contrast").value=Math.min(254,photo.threshold);$("keep-details").checked=true;photoPreview();$("photo-dialog").showModal();}catch(err){notice(err.message);}};
$("contrast").oninput=$("keep-details").onchange=photoPreview;
for(const id of ["import-x","import-y","import-size"])$(id).oninput=photoPreview;
$("apply-photo").onclick=()=>{if(!traced)return;if(tab==="house"){if(insertStrokes(traced))$("photo-dialog").close();return;}const strokes=$("keep-details").checked?traced.details.flatMap((paths,i)=>paths.map(points=>({...stroke(ink,points),sourceDetail:i+1}))):[];useShape(traced.outline,strokes,"picture");$("photo-dialog").close();};
document.querySelector("[data-close]").onclick=()=>$("photo-dialog").close();
const designData=()=>({...state,view:{tab,partId,overview}});
$("save").onclick=()=>{const name=overview?"house-"+state.size:labelFor(state,job);download(name+".gingerbread.json",JSON.stringify(designData(),null,2),"application/json");};
$("open-file").onclick=()=>$("work-file").click();
$("work-file").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;try{
  if(f.size>8*1024*1024)throw Error("Choose a smaller work file.");
  const data=validateDesign(JSON.parse(await f.text())),before=snapshot(),sel=data.view;
  tab=sel?.tab==="house"?"house":"man";partId=tab==="man"?"man":Object.hasOwn(panelNames,sel?.partId)?sel.partId:"front";overview=tab==="house"&&Boolean(sel?.overview);
  state=data;draft=null;edits(before);notice("Saved design opened.");
}catch(err){notice(err instanceof SyntaxError?"Choose a Gingerbread Studio work file.":err.message);}};
let uploading=false,lastSubmission=null;
try{lastSubmission=JSON.parse(sessionStorage.getItem("ef-submit-retry"));}catch{}
function requestId(){const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,n=>n.toString(16).padStart(2,"0")).join("");return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");}
$("submit-design").onclick=async()=>{
  if(uploading||draft)return;const design=designData(),serialized=JSON.stringify(design);
  if(lastSubmission?.serialized!==serialized){lastSubmission={serialized,id:requestId()};try{sessionStorage.setItem("ef-submit-retry",JSON.stringify(lastSubmission));}catch{}}
  uploading=true;$("submit-design").disabled=true;$("upload-status").textContent=t("Uploading…");
  try{
    const res=await fetch("/api/designs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({design,submissionId:lastSubmission.id})});
    if(!res.ok)throw Error();const result=await res.json();if(typeof result.id!=="string"||!result.id)throw Error();
    if(serialized===JSON.stringify(designData()))$("upload-status").textContent=t("Uploaded. Design reference")+" "+result.id;
    else $("upload-status").textContent=t("Earlier design uploaded. Upload your latest changes.")+" "+result.id;
  }catch{$("upload-status").textContent=t("Upload failed. Your design is still here. Try again or save a copy.");}
  finally{uploading=false;$("submit-design").disabled=Boolean(draft);}
};
setTab(new URLSearchParams(location.search).get("design")==="house"?"house":"man");