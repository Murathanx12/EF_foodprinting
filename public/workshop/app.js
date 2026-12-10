import {setupCamera} from "./camera.js";
import {downloadCookiePNG,exportStem} from "./exports.js";
import {newDesign,cookieTemplates,distance,ring,placed,stampPaths,stroke,materials,normalizeOutline,cookieFills,setCookieTemplate} from "./model.js";
import {plan,icingOutline} from "./planner.js";
import {flat,artwork,pathData} from "./render.js";
import {readPhoto} from "./photo.js";
import {drawnBoundary,smoothPath,traceDesign} from "./shape.js";
import {t,localize,language,setLanguage,updateLanguageURL,messageKey} from "./language.js";

const $=id=>document.getElementById(id);
const canvas=$("canvas");
const styles=cookieTemplates;
const fillIcons={full:'<rect x="3" y="6" width="30" height="20" rx="5" fill="currentColor"/>',honey:'<path d="m7 8 6-3 6 3v7l-6 3-6-3zm12 0 6-3 6 3v7l-6 3-6-3zm-6 10 6-3 6 3v7l-6 3-6-3z"/>',waves:'<path d="M2 9q4-5 8 0t8 0 8 0 8 0M2 16q4-5 8 0t8 0 8 0 8 0M2 23q4-5 8 0t8 0 8 0 8 0"/>',stripes:'<path d="M3 19 16 6M6 26 26 6M16 26 33 9M25 26 33 18"/>'};
let design=null,selectedFill=null,imageRequest=0,reading=false,uploading=false,retry=null;
let photoMessage="",uploadMessage="",receiptName="";
let receiptId="";

let draft=null,gesture=null,boundary=null,job,tool="draw",stamp="smile",ink="red",icingUndo=[];
const stampNames={smile:"Smile",button:"Button",heart:"Heart",star:"Star",line:"Icing wave"};
for(const [id,name] of Object.entries(stampNames)){
  const b=document.createElement("button");b.dataset.stamp=id;b.title=name;b.setAttribute("aria-label",name);
  b.innerHTML='<svg viewBox="-12 -12 24 24" aria-hidden="true"><path d="'+pathData(stampPaths[id])+'"/></svg>';$("stamps").append(b);
}
for(const [id,name] of Object.entries(styles)){
  const sample=setCookieTemplate(newDesign(),id);
  const job=plan(sample,"man"),button=document.createElement("button");
  button.dataset.preset=id;
  button.innerHTML='<svg viewBox="-8 -7 '+(job.part.w+16)+' '+(job.part.h+15)+'" aria-hidden="true">'+artwork(job,"preset-"+id)+'</svg><span>'+name+'</span>';
  $("presets").append(button);
}
for(const [id,name] of Object.entries(cookieFills)){
  const button=document.createElement("button");button.dataset.fill=id;
  button.innerHTML='<svg viewBox="0 0 36 32" aria-hidden="true">'+fillIcons[id]+'</svg><span>'+(id==="full"?"Full with icing":id==="stripes"?"Lines":name)+'</span>';
  $("fill-options").append(button);
}
function showStyles(open){
  $("presets").hidden=!open;
  $("choose-template").setAttribute("aria-expanded",String(open));
}
function render(){
  const ready=Boolean(design)&&!draft;
  $("next-visitor").hidden=!receiptName||uploading||reading||Boolean(draft);
  $("visitor-png").hidden=$("next-visitor").hidden;
  const icing=ready&&selectedFill==="full";
  $("drawing-actions").hidden=!draft;$("tray-actions").hidden=Boolean(draft);
  $("finish-outline").disabled=!draft?.length;$("undo-outline").disabled=!draft?.length;
  $("decorate").hidden=!icing;
  $("undo-icing").disabled=!icingUndo.length;
  $("stamps-row").hidden=tool!=="stamp";
  for(const b of $("tools").children)b.setAttribute("aria-pressed",String(b.dataset.tool===tool));
  for(const b of $("stamps").children)b.setAttribute("aria-pressed",String(b.dataset.stamp===stamp));
  for(const b of $("icing-colors").children)b.setAttribute("aria-pressed",String(b.dataset.ink===ink));
  canvas.classList.toggle("editable",Boolean(draft)||(icing&&$("decorate").open));
  $("mat").classList.toggle("has-cookie",ready);
  $("empty-tray").hidden=ready;canvas.toggleAttribute("hidden",!ready&&!draft);
  $("photo-label").textContent=t(ready?"Change photo":"Add photo");
  $("photo-status").textContent=t(photoMessage);
  $("design-controls").hidden=!ready;$("submit-step").hidden=!ready;
  $("submit-design").disabled=!selectedFill||uploading||reading;
  $("mat-size").textContent="";
  for(const b of $("presets").children)b.setAttribute("aria-pressed",String(b.dataset.preset===design?.parts.man.preset));
  for(const b of $("fill-options").children){
    b.setAttribute("aria-pressed",String(b.dataset.fill===selectedFill));
    b.disabled=reading;
  }
  if(draft){
    boundary=null;
    if(draft.length){try{boundary=drawnBoundary(draft);}catch{} }
    $("finish-outline").disabled=!boundary;canvas.setAttribute("viewBox","0 0 160 140");
    canvas.innerHTML=(boundary?'<path fill="#e8b279" d="'+pathData([boundary],true)+'"/>':'')+'<path d="'+pathData(draft)+'" fill="none" stroke="#97592e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><g id="gesture"></g>';
  }else if(ready){
    job=plan(design,"man");flat(canvas,job);
    const scale=selectedFill==="full"&&design.parts.man.strokes.length?Math.min(1,120/job.part.h):1;
    $("mat-size").textContent=Math.round(job.part.w*scale)+" × "+Math.round(job.part.h*scale)+" mm";
  }else canvas.replaceChildren();
  $("upload-status").textContent=t(uploadMessage)+(receiptName?" "+receiptName+" · "+receiptId.slice(0,8):"");
}
function resetEditor(){
  draft=null;gesture=null;boundary=null;icingUndo=[];tool="draw";ink="red";$("decorate").open=false;
}
function photoStatus(message,state){
  photoMessage=message;$("photo-status").dataset.state=state;render();
}
function clearReceipt(){uploadMessage="";receiptName="";receiptId="";}
function localizeVisitor(){
  $("language").value=language();localize();
  document.title=t("Gingerbread Studio")+" | elevatefoods";
  $("studio-guide").href="/help/?lang="+language();
  document.querySelector(".brand").href="/?lang="+language();
  document.querySelector(".worksheet-link").href=language()==="en"?"/downloads/worksheet.en.pdf":"/downloads/worksheet.pdf";
  render();
}
$("language").onchange=e=>{setLanguage(e.target.value);updateLanguageURL();localizeVisitor();};
$("choose-template").onclick=()=>showStyles($("presets").hidden);
$("presets").onclick=e=>{
  const id=e.target.closest("[data-preset]")?.dataset.preset;
  if(!id)return;
  imageRequest++;reading=false;resetEditor();
  design=setCookieTemplate(newDesign(),id);selectedFill=null;
  photoMessage="Your shape is ready. Choose a filling.";
  $("photo-status").dataset.state="success";
  showStyles(false);clearReceipt();render();
};
$("fill-options").onclick=e=>{
  const id=e.target.closest("[data-fill]")?.dataset.fill;
  if(!design||reading||!id||selectedFill===id)return;
  selectedFill=id;design.parts.man.cookieFill=id;
  if(id==="full"&&!design.parts.man.strokes.length)design.parts.man.strokes=icingOutline(design);
  photoMessage="Filling selected.";$("photo-status").dataset.state="success";
  clearReceipt();render();
};
$("draw-outline").onclick=()=>{
  imageRequest++;reading=false;gesture=null;draft??=[];photoMessage="";showStyles(false);render();
  canvas.scrollIntoView({block:"nearest"});
};
$("cancel-outline").onclick=()=>{draft=null;gesture=null;render();};
$("undo-outline").onclick=()=>{draft.pop();render();};
$("finish-outline").onclick=()=>{
  if(!boundary)return;
  try{
    const next=setCookieTemplate(newDesign(),"blank");
    next.outline=normalizeOutline(boundary,{largest:true});next.shapeSource="draw";delete next.parts.man.preset;
    resetEditor();design=next;selectedFill=null;clearReceipt();photoStatus("Your shape is ready. Choose a filling.","success");
  }catch(err){photoStatus(messageKey(err.message,"Draw one clear outline without crossing its edges."),"error");}
};
$("decorate").ontoggle=render;
$("icing-colors").onclick=e=>{const b=e.target.closest("[data-ink]");if(b){ink=b.dataset.ink;render();}};
$("tools").onclick=e=>{const b=e.target.closest("[data-tool]");if(b){tool=b.dataset.tool;render();}};
$("stamps").onclick=e=>{const b=e.target.closest("[data-stamp]");if(b){stamp=b.dataset.stamp;render();}};
$("undo-icing").onclick=()=>{
  if(!icingUndo.length)return;
  design.parts.man.strokes.splice(icingUndo.pop());clearReceipt();render();
};
function localPoint(e){const q=new DOMPoint(e.clientX,e.clientY).matrixTransform(canvas.getScreenCTM().inverse());return [q.x,q.y];}
canvas.onpointerdown=e=>{
  if(gesture||e.button!==0||(!draft&&(selectedFill!=="full"||!$("decorate").open||reading)))return;
  gesture={id:e.pointerId,points:[localPoint(e)]};canvas.setPointerCapture(e.pointerId);e.preventDefault();
};
canvas.onpointermove=e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  const p=localPoint(e);if(distance(p,gesture.points.at(-1))<.55||gesture.points.length>=2000)return;
  gesture.points.push(p);
  $("gesture").innerHTML='<path d="'+pathData([gesture.points])+'" stroke="'+(draft?"#97592e":materials[ink])+'" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
};
canvas.onpointerup=e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  const pts=gesture.points,p=localPoint(e);gesture=null;if(distance(p,pts.at(-1))>.1)pts.push(p);$("gesture").replaceChildren();
  if(draft){if(pts.length>1&&draft.length<150)draft.push(smoothPath(pts));render();return;}
  // A finger can drift slightly during a tap. Give each eye the same printable
  // filled dot as the button stamp even when the device reports that movement.
  const paths=tool==="stamp"?placed(stampPaths[stamp],...p)
    :pts.every(point=>distance(point,pts[0])<1.3)?[ring(...pts[0],1.5)]:[smoothPath(pts)];
  const cfg=design.parts.man,old=cfg.strokes;
  if(old.length+paths.length>500){photoStatus("This piece is full. Undo a mark before adding another.","error");return;}
  const strokes=old.concat(paths.map(path=>stroke(ink,path)));
  const probe=plan(design,"man",{settings:{...cfg,strokes}});
  if(JSON.stringify(probe.surface)===JSON.stringify(job.surface)){photoStatus("Place the icing inside the cookie.","error");return;}
  icingUndo.push(old.length);cfg.strokes=strokes;clearReceipt();photoStatus("","success");
};
canvas.onpointercancel=()=>{gesture=null;$("gesture")?.replaceChildren();};
async function importPhoto(file){
  const request=++imageRequest;
  reading=true;photoMessage="Reading your photo…";$("photo-status").dataset.state="loading";render();
  try{
    const image=await readPhoto(file);
    if(request!==imageRequest)return;
    const {outline}=traceDesign(image,image.threshold,{outlineOnly:true});
    const next=setCookieTemplate(newDesign(),"blank");
    next.outline=outline;next.shapeSource="picture";delete next.parts.man.preset;
    selectedFill=image.cookieFill||null;next.parts.man.cookieFill=selectedFill||"full";
    if(selectedFill==="full")next.parts.man.strokes=icingOutline(next);
    resetEditor();design=next;showStyles(false);clearReceipt();
    photoMessage=selectedFill?"Photo added! Your filling is selected.":"Photo added! Choose a filling.";
    $("photo-status").dataset.state="success";
  }catch(err){
    if(request!==imageRequest)return;
    photoMessage=messageKey(err.message,"Try a picture with a visible drawing.");$("photo-status").dataset.state="error";
  }finally{if(request===imageRequest){reading=false;render();}}
}
$("image-file").onchange=e=>{
  const file=e.target.files[0];e.target.value="";if(file)importPhoto(file);
};
setupCamera(importPhoto);
$("cancel-name").onclick=()=>$("name-dialog").close();
$("visitor-png").onclick=async()=>{
  if(!receiptId||!job)return;
  try{await downloadCookiePNG(job,exportStem(receiptName,design,"man",job,receiptId));}
  catch{uploadMessage="Could not download the picture. Try again.";render();}
};
$("submit-design").onclick=()=>{
  if(!selectedFill||reading||uploading)return;
  $("name-dialog").showModal();$("visitor-name").focus();
};
$("name-form").onsubmit=async e=>{
  e.preventDefault();
  if(!design||!selectedFill||reading||uploading)return;
  const name=$("visitor-name").value.trim();if(!name){$("visitor-name").focus();return;}
  const submitted=JSON.stringify(design);
  const payload=structuredClone(design);payload.view={tab:"man",partId:"man",overview:false};
  const key=JSON.stringify([name,payload]);if(retry?.key!==key)retry={key,id:crypto.randomUUID()};
  $("name-dialog").close();uploading=true;uploadMessage="Uploading…";receiptName="";render();
  try{
    const response=await fetch("/api/designs",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,design:payload,submissionId:retry.id})});
    if(!response.ok)throw Error();
    const {id}=await response.json();
    if(!/^[a-f0-9]{24}$/.test(id))throw Error();
    if(submitted===JSON.stringify(design)){
      uploadMessage="Your cookie is on the print bench!";receiptName=name;receiptId=id;
    }else uploadMessage="Earlier design uploaded. Upload your latest changes.";
  }catch{uploadMessage="Could not send your cookie. Please try again.";}
  finally{uploading=false;render();}
};
localizeVisitor();
