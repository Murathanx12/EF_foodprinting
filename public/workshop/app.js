import {newDesign,cookieFills,setCookieTemplate} from "./model.js";
import {plan} from "./planner.js";
import {flat,artwork} from "./render.js";
import {readPhoto} from "./photo.js";
import {traceDesign} from "./shape.js";
import {t,localize,language,setLanguage} from "./language.js";

const $=id=>document.getElementById(id);
const canvas=$("canvas");
const styles={blank:"Gingerbread person",round:"Round cookie",tree:"Christmas tree",star:"Star cookie"};
const fillIcons={full:'<rect x="3" y="6" width="30" height="20" rx="5" fill="currentColor"/>',honey:'<path d="m7 8 6-3 6 3v7l-6 3-6-3zm12 0 6-3 6 3v7l-6 3-6-3zm-6 10 6-3 6 3v7l-6 3-6-3z"/>',waves:'<path d="M2 9q4-5 8 0t8 0 8 0 8 0M2 16q4-5 8 0t8 0 8 0 8 0M2 23q4-5 8 0t8 0 8 0 8 0"/>',stripes:'<path d="M3 19 16 6M6 26 26 6M16 26 33 9M25 26 33 18"/>'};
let design=null,selectedFill=null,imageRequest=0,reading=false,uploading=false,retry=null;
let photoMessage="",uploadMessage="",receiptName="";

for(const [id,name] of Object.entries(styles)){
  const sample=setCookieTemplate(newDesign(),id);
  const job=plan(sample,"man"),button=document.createElement("button");
  button.dataset.preset=id;
  button.innerHTML='<svg viewBox="-8 -7 '+(job.part.w+16)+' '+(job.part.h+15)+'" aria-hidden="true">'+artwork(job,"preset-"+id)+'</svg><span>'+name+'</span>';
  $("presets").append(button);
}
for(const [id,name] of Object.entries(cookieFills)){
  const button=document.createElement("button");button.dataset.fill=id;
  button.innerHTML='<svg viewBox="0 0 36 32" aria-hidden="true">'+fillIcons[id]+'</svg><span>'+(id==="stripes"?"Lines":name)+'</span>';
  $("fill-options").append(button);
}
function showStyles(open){
  $("presets").hidden=!open;
  $("choose-template").setAttribute("aria-expanded",String(open));
}
function render(){
  const ready=Boolean(design);
  $("mat").classList.toggle("has-cookie",ready);
  $("empty-tray").hidden=ready;canvas.toggleAttribute("hidden",!ready);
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
  if(ready){
    const job=plan(design,"man");flat(canvas,job);
    $("mat-size").textContent=Math.round(job.part.w)+" × "+Math.round(job.part.h)+" mm";
  }else canvas.replaceChildren();
  $("upload-status").textContent=t(uploadMessage)+(receiptName?" "+receiptName:"");
}
function clearReceipt(){uploadMessage="";receiptName="";}
function localizeVisitor(){
  $("language").value=language();localize();
  $("studio-guide").href=language()==="en"?"/help/?lang=en":"/help/?lang=yue";
  document.querySelector(".worksheet-link").href=language()==="en"?"/downloads/worksheet.en.pdf":"/downloads/worksheet.pdf";
  render();
}
$("language").onchange=e=>{setLanguage(e.target.value);localizeVisitor();};
$("choose-template").onclick=()=>showStyles($("presets").hidden);
$("presets").onclick=e=>{
  const id=e.target.closest("[data-preset]")?.dataset.preset;
  if(!id)return;
  imageRequest++;reading=false;
  design=setCookieTemplate(newDesign(),id);selectedFill=null;
  photoMessage="Your shape is ready. Choose a filling.";
  $("photo-status").dataset.state="success";
  showStyles(false);clearReceipt();render();
};
$("fill-options").onclick=e=>{
  const id=e.target.closest("[data-fill]")?.dataset.fill;
  if(!design||reading||!id||selectedFill===id)return;
  selectedFill=id;design.parts.man.cookieFill=id;
  photoMessage="Filling selected.";$("photo-status").dataset.state="success";
  clearReceipt();render();
};
$("upload-outline").onclick=()=>$("image-file").click();
$("image-file").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";
  if(!file)return;
  const request=++imageRequest;
  reading=true;photoMessage="Reading your photo…";$("photo-status").dataset.state="loading";render();
  try{
    const image=await readPhoto(file);
    if(request!==imageRequest)return;
    const {outline}=traceDesign(image,image.threshold,{outlineOnly:true});
    const next=setCookieTemplate(newDesign(),"blank");
    next.outline=outline;next.shapeSource="picture";delete next.parts.man.preset;
    selectedFill=image.cookieFill||null;next.parts.man.cookieFill=selectedFill||"full";
    design=next;showStyles(false);clearReceipt();
    photoMessage=selectedFill?"Photo added! Your filling is selected.":"Photo added! Choose a filling.";
    $("photo-status").dataset.state="success";
  }catch(err){
    if(request!==imageRequest)return;
    photoMessage=err.message;$("photo-status").dataset.state="error";
  }finally{if(request===imageRequest){reading=false;render();}}
};
$("cancel-name").onclick=()=>$("name-dialog").close();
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
    if(!response.ok||!(await response.json()).id)throw Error();
    if(submitted===JSON.stringify(design)){
      uploadMessage="Your cookie is on the print bench!";receiptName=name;
    }else uploadMessage="Earlier design uploaded. Upload your latest changes.";
  }catch{uploadMessage="Could not send your cookie. Please try again.";}
  finally{uploading=false;render();}
};
localizeVisitor();
