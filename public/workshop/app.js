import {newDesign,geometry,materials,stampPaths,placed,stroke,distance,ring,normalizeOutline,cookieTemplates,cookieFills,setCookieTemplate} from "./model.js";
import {plan} from "./planner.js";
import {flat,pathData,artwork} from "./render.js";
import {readPhoto} from "./photo.js";
import {traceDesign,drawnBoundary,smoothPath} from "./shape.js";
import {t,localize,language,setLanguage} from "./language.js";

const $=id=>document.getElementById(id),canvas=$("canvas");
const fresh=()=>setCookieTemplate(newDesign(),"classic");
let state=fresh(),tool="draw",stamp="smile",draft=null,boundary=null,gesture=null,job;
let source="template",uploading=false,retry=null,timer,imageRequest=0;
const undo=[],redo=[];
const current=()=>state.parts.man;
const pressed=(el,on)=>el.setAttribute("aria-pressed",String(on));
function notice(value){$("notice").textContent=t(value);clearTimeout(timer);timer=setTimeout(()=>$("notice").textContent="",5000);}
function edit(fn){
  undo.push(JSON.stringify(state));if(undo.length>35)undo.shift();redo.length=0;
  fn();$("upload-status").textContent="";render();
}
function history(from,to){
  if(!from.length)return;to.push(JSON.stringify(state));state=JSON.parse(from.pop());
  source=state.shapeSource||"template";$("upload-status").textContent="";render();
}

const stampNames={smile:"Smile",button:"Button",heart:"Heart",star:"Star",line:"Icing wave"};
const fillIcons={full:'<rect x="3" y="6" width="30" height="20" rx="5" fill="currentColor"/>',honey:'<path d="m7 8 6-3 6 3v7l-6 3-6-3zm12 0 6-3 6 3v7l-6 3-6-3zm-6 10 6-3 6 3v7l-6 3-6-3z"/>',waves:'<path d="M2 9q4-5 8 0t8 0 8 0 8 0M2 16q4-5 8 0t8 0 8 0 8 0M2 23q4-5 8 0t8 0 8 0 8 0"/>',stripes:'<path d="M3 19 16 6M6 26 26 6M16 26 33 9M25 26 33 18"/>'};
const sample=newDesign();
for(const [id,name] of Object.entries(cookieTemplates)){
  setCookieTemplate(sample,id);const j=plan(sample,"man"),b=document.createElement("button");b.dataset.preset=id;
  b.innerHTML='<svg viewBox="-8 -7 '+(j.part.w+16)+' '+(j.part.h+15)+'" aria-hidden="true">'+artwork(j,"preset-"+id)+'</svg><span>'+name+'</span>';
  $("presets").append(b);
}
for(const [id,name] of Object.entries(cookieFills)){
  const b=document.createElement("button");b.dataset.fill=id;
  b.innerHTML='<svg viewBox="0 0 36 32" aria-hidden="true">'+fillIcons[id]+'</svg><span>'+name+'</span>';$("fill-options").append(b);
}
for(const [id,name] of Object.entries(stampNames)){
  const b=document.createElement("button");b.dataset.stamp=id;b.title=name;b.setAttribute("aria-label",name);
  b.innerHTML='<svg viewBox="-12 -12 24 24" aria-hidden="true"><path d="'+pathData(stampPaths[id])+'"/></svg>';$("stamps").append(b);
}
function render(){
  const cfg=current(),full=cfg.cookieFill==="full";
  $("mat-label").textContent=t(draft?"Draw your shape":"Cookie canvas");
  $("drawing-actions").hidden=!draft;$("presets").hidden=source!=="template";
  for(const [id,v] of [["choose-template","template"],["upload-outline","picture"],["draw-outline","draw"]])pressed($(id),source===v);
  $("finish-outline").disabled=!draft?.length;$("undo").disabled=draft?!draft.length:!undo.length;$("redo").disabled=!!draft||!redo.length;
  $("submit-design").disabled=uploading||!!draft;$("design-controls").inert=!!draft;
  for(const b of $("presets").children)pressed(b,b.dataset.preset===cfg.preset);
  for(const b of $("fill-options").children)pressed(b,b.dataset.fill===cfg.cookieFill);
  for(const b of $("tools").children)pressed(b,b.dataset.tool===tool);
  for(const b of $("stamps").children)pressed(b,b.dataset.stamp===stamp);
  $("icing-controls").hidden=!full;$("stamps-row").hidden=tool!=="stamp";
  if(draft){
    boundary=draft.length?drawnBoundary(draft):null;canvas.setAttribute("viewBox","0 0 160 140");
    canvas.innerHTML=(boundary?'<path fill="#e8b279" d="'+pathData([boundary],true)+'"/>':'')+'<path d="'+pathData(draft)+'" fill="none" stroke="#97592e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><g id="gesture"></g>';
  }else{job=plan(state,"man");flat(canvas,job);}
  $("mat-size").textContent=draft?"":Math.round(job.part.w)+" × "+Math.round(job.part.h)+" mm";
  $("hint").textContent=t(draft?"Draw your shape. We join the ends for you.":!full?"Your pattern is ready.":tool==="stamp"?"Tap the cookie to place the selected stamp.":"Draw icing with your finger or mouse.");
}
$("language").value=language();localize();
$("language").onchange=e=>{setLanguage(e.target.value);localize();render();};
$("choose-template").onclick=()=>{imageRequest++;source="template";draft=null;render();};
$("presets").onclick=e=>{const id=e.target.closest("[data-preset]")?.dataset.preset;if(id){imageRequest++;edit(()=>{setCookieTemplate(state,id);tool="draw";});}};
$("fill-options").onclick=e=>{const id=e.target.closest("[data-fill]")?.dataset.fill;if(id&&id!==current().cookieFill)edit(()=>{current().cookieFill=id;});};
$("tools").onclick=e=>{const b=e.target.closest("[data-tool]");if(b){tool=b.dataset.tool;render();}};
$("stamps").onclick=e=>{const b=e.target.closest("[data-stamp]");if(b){stamp=b.dataset.stamp;render();}};
$("undo").onclick=()=>{if(draft){draft.pop();render();}else history(undo,redo);};$("redo").onclick=()=>history(redo,undo);
function useShape(outline,strokes,origin,fill="full"){
  edit(()=>{state.outline=outline;state.shapeSource=origin;source=origin;
    Object.assign(current(),{strokes,pattern:"plain",cookieFill:fill,spacing:15});delete current().preset;
    state.manLayers=3;draft=null;tool="draw";
  });
}
$("draw-outline").onclick=()=>{imageRequest++;draft??=[];source="draw";render();canvas.scrollIntoView({block:"nearest"});};
$("cancel-outline").onclick=()=>{draft=null;source=state.shapeSource||"template";render();};
$("finish-outline").onclick=()=>{
  if(!boundary)return;
  try{
    const outline=normalizeOutline(boundary,{largest:true});
    const xs=boundary.map(p=>p[0]),ys=boundary.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys);
    const scale=Math.min(150/(Math.max(...xs)-x0),128/(Math.max(...ys)-y0));
    // Interior pen marks stay in registration with the smoothed outside contour.
    const interior=draft.filter(path=>path.every(point=>boundary.every((a,i)=>{
      const b=boundary[(i+1)%boundary.length],dx=b[0]-a[0],dy=b[1]-a[1];
      const k=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
      return distance(point,[a[0]+k*dx,a[1]+k*dy])>3;
    }))).flatMap(path=>{const pts=path.map(([x,y])=>[(x-x0)*scale,(y-y0)*scale]);return [stroke("white",pts.length>1?pts:ring(...pts[0],.7))];});
    useShape(outline,interior,"draw");
  }catch(err){notice(err.message);}
};
function localPoint(e){const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(canvas.getScreenCTM().inverse());return [q.x,q.y];}
canvas.onpointerdown=e=>{
  if(gesture||e.button!==0||(!draft&&current().cookieFill!=="full"))return;
  gesture={id:e.pointerId,points:[localPoint(e)]};canvas.setPointerCapture(e.pointerId);e.preventDefault();
};
canvas.onpointermove=e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  const p=localPoint(e);if(distance(p,gesture.points.at(-1))<.55||gesture.points.length>=2000)return;
  gesture.points.push(p);
  $("gesture").innerHTML='<path d="'+pathData([gesture.points])+'" stroke="'+(draft?"#97592e":materials.white)+'" stroke-width="3.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
};
canvas.onpointerup=e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  const pts=gesture.points,p=localPoint(e);gesture=null;if(distance(p,pts.at(-1))>.1)pts.push(p);$("gesture").replaceChildren();
  if(draft){draft.push(smoothPath(pts));render();return;}
  const paths=tool==="stamp"?placed(stampPaths[stamp],...p):pts.length<2?[ring(...p,.7)]:[smoothPath(pts)];
  const old=current().strokes;
  if(old.length+paths.length>500){notice("This piece is full. Undo a mark before adding another.");return;}
  const strokes=old.concat(paths.map(path=>stroke("white",path)));
  const probe=plan(state,"man",{settings:{...current(),strokes}});
  if(JSON.stringify(probe.surface)===JSON.stringify(job.surface)){notice("Place the icing inside the cookie.");return;}
  edit(()=>{current().strokes=strokes;delete current().preset;});
};
canvas.onpointercancel=()=>{gesture=null;$("gesture")?.replaceChildren();};
$("upload-outline").onclick=$("picture-shortcut").onclick=()=>$("image-file").click();
$("image-file").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;const req=++imageRequest;
  try{
    const image=await readPhoto(file);if(req!==imageRequest)return;
    const result=traceDesign(image,image.threshold),details=result.details.flat().map(points=>stroke("white",points));
    useShape(result.outline,details,"picture",image.cookieFill||"full");
    notice(image.worksheet&&!image.cookieFill?"Choose one filling below.":image.cookieFill&&image.cookieFill!=="full"?"Your pattern is ready.":"Your cookie is ready. Draw or stamp some icing!");
  }catch(err){notice(err.message);}
};
$("cancel-name").onclick=()=>$("name-dialog").close();
$("submit-design").onclick=()=>{if(!uploading&&!draft){$("name-dialog").showModal();$("visitor-name").focus();}};
$("name-form").onsubmit=async e=>{
  e.preventDefault();if(uploading||draft)return;
  const name=$("visitor-name").value.trim();if(!name){$("visitor-name").focus();return;}
  const design=structuredClone(state);design.view={tab:"man",partId:"man",overview:false};
  if(design.parts.man.cookieFill!=="full")design.parts.man.strokes=[];
  const key=JSON.stringify([name,design]);if(retry?.key!==key)retry={key,id:crypto.randomUUID()};
  $("name-dialog").close();uploading=true;render();$("upload-status").textContent=t("Uploading…");
  try{
    const response=await fetch("/api/designs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,design,submissionId:retry.id})});
    if(!response.ok||!(await response.json()).id)throw Error();
    $("upload-status").textContent=t("Your cookie is on the print bench!")+" "+name;
  }catch{$("upload-status").textContent=t("Could not send your cookie. Please try again.");}
  finally{uploading=false;render();}
};
render();