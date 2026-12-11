import {newDesign,setCookieTemplate,geometry,materials} from "./model.js";
import {plan} from "./planner.js";
import {completeCode,reachableError,registerCenters,toolOffsets,usesHeadLift} from "./complete-code.js";
import {artwork,defs,pathData} from "./render.js";
import {isCad,cadPart,cadBounds,cadSettings,cadCatalog} from "./cad-part.js";
import {download} from "./files.js";
import {downloadCookiePNG,exportFilename,exportStem} from "./exports.js";
import {initialSettings,inks,pieces,printJob,readBed} from "./plate.js";
import {arrangeObjects,item,maxObjects,mixedMesh,objectError,partName,placeNew,readPlate,transform,writePlate} from "./mixed-plate.js";

import {language, t as translate} from "./language.js";
import {benchMessage, setupPageLanguage} from "./bench-language.js";

const $=id=>document.getElementById(id);
const option=(label,value)=>new Option(translate(label),value);
const exportIds=["stl","food","save","operator-png"];
const templates={classic:"Classic baker",sweet:"Sweetheart",blank:"Blank cookie",round:"Round cake",star:"Star",cookieTree:"Christmas tree cookie",tree:"Village tree",house:"Legacy display house",mini:"Legacy mini house","slot-house":"Legacy interlocking house"};
const inkLabels={dough:"Cookie base",white:"White icing (earlier designs)",green:"Green icing",red:"Red icing"};
let objects=[],selected=-1,bed,ini,drag=null,draftError="",pickRequest=0;
const active=()=>objects[selected];
let cadParts=[],catalogLoad,offsets,spare=3;
const originalOptions=()=>Object.entries(pieces).map(([id,name])=>option(name,id));
const cadOptions=()=>cadParts.map((part,i)=>option(part.name,String(i)));
function catalog(){
  if(cadParts.length)return Promise.resolve(cadParts);
  if(!catalogLoad)catalogLoad=fetch(cadCatalog).then(async response=>{
    if(!response.ok)throw Error("Could not load the legacy house parts.");
    const data=await response.json();
    if(!Array.isArray(data)||!data.length)throw Error("The legacy house catalog is empty.");
    cadParts=data.map(cadPart);return cadParts;
  }).finally(()=>{catalogLoad=undefined;});
  return catalogLoad;
}
const housePieceNames={"正面":"Front gable","背面":"Back gable","左牆":"Left wall","右牆":"Right wall","左邊屋頂":"Left roof","右邊屋頂":"Right roof"};
function benchName(o){
  if(!isCad(o.design)||!Object.hasOwn(housePieceNames,o.design.name))return o.name;
  if(o.name===o.design.name)return housePieceNames[o.design.name];
  const [copy,piece]=o.name.split(" · ");
  return /^\d+$/.test(copy)&&piece===o.design.name?copy+" · "+housePieceNames[piece]:o.name;
}
function makeCad(design){
  const {w,h}=cadBounds(design),angle=h>bed.height&&w<=bed.height&&h<=bed.width?90:0;
  return item(design,cadSettings(design),design.name,[bed.width/2,bed.height/2],angle,bed);
}
const round=n=>Number(n.toFixed(2));
const statuses=new Map();
function msg(id,text="",error=false){
  statuses.set(id,{text,error});
  $(id).textContent=benchMessage(text,error);
  $(id).classList.toggle("error",error);
}
function selectedLabel(v,i){
  const raw=benchName(v),known=!records.has(v.designId)&&(Object.values(templates).includes(raw)||isCad(v.design));
  return (i+1)+". "+(known?translate(raw):raw)+(isCad(v.design)?"":" · "+translate(partName(v)));
}
function updateSizeLabel(){
  const o=active(),entry=$("size").querySelector('option[value="original"]');
  if(!o){entry.textContent=translate("Original size");return;}
  const height=isCad(o.design)?cadBounds(o.design).h:geometry({...o.design,houseLayers:o.settings.base},o.settings.id).h;
  entry.textContent=translate("Original size")+" · "+round(height)+" mm";
}
function localizeBench(){
  if(!bed)return;
  for(const id of ["new-template","template"])for(const entry of $(id).options){
    if(templates[entry.value])entry.text=translate(templates[entry.value]);
  }
  for(const id of ["new-piece","piece"])for(const entry of $(id).options){
    if(pieces[entry.value])entry.text=translate(pieces[entry.value]);
  }
  for(const [i,entry] of Array.from($("selected").options).entries())if(objects[i])entry.text=selectedLabel(objects[i],i);
  for(const el of document.querySelectorAll("[data-ink-label]"))el.textContent=translate(inkLabels[el.dataset.inkLabel]);
  updateSizeLabel();
  for(const [id,{text,error}] of statuses)msg(id,text,error);
  showCadPreview();
  render();
}
function defaultSettings(design,id){
  const settings=initialSettings(design,id);
  if(id==="tree")settings.height=100;
  return settings;
}
function newTemplate(kind,id){
  if(kind==="slot-house"){
    const part=cadParts[Number(id??0)];if(!part)throw Error("Choose a legacy house part.");
    return makeCad(part);
  }
  const design=newDesign(kind==="mini"?"mini":"display");
  if(["classic","sweet","blank","round","star","cookieTree"].includes(kind))setCookieTemplate(design,kind==="sweet"?"heart":kind==="cookieTree"?"tree":kind);
  id??=kind==="house"||kind==="mini"?"front":kind==="tree"?"tree":"man";
  return item(design,defaultSettings(design,id),templates[kind],[bed.width/2,bed.height/2],0,bed);
}
function replaceSelected(o){
  if(active()){o.center=[...active().center];o.angle=active().angle;objects[selected]=o;}
  else {objects.push(o);selected=0;}
  syncSelected();
}
function select(i){selected=i;syncSelected();}

function syncSelected(){
  draftError="";const o=active();
  for(const id of ["selected","piece","center-x","center-y","rotation","height","size","base","icing","arrange","copies","apply-count","add-copy","remove-copy",...inks.map(k=>"tool-"+k)])$(id).disabled=!o;
  $("selected").replaceChildren(...objects.map((v,i)=>new Option(selectedLabel(v,i),String(i))));
  $("selected").value=String(selected);
  if(o){
    const s=o.settings;
    const cad=isCad(o.design);
    const selectedTemplate=cad?(cadParts.some(p=>p.name===o.design.name)?"slot-house":null):Object.keys(templates).find(key=>templates[key]===o.name);
    const external=$("template").querySelector('option[value="external"]');
    external?.remove();
    if(!selectedTemplate){const entry=option(benchName(o),"external");entry.disabled=true;$("template").add(entry);}
    $("template").value=selectedTemplate||"external";$("piece").replaceChildren(...(cad?cadOptions():originalOptions()));
    if(cad){
      const index=cadParts.findIndex(p=>p.name===o.design.name);
      if(index<0)$("piece").add(option(housePieceNames[o.design.name]||o.design.name,"saved"));
      $("piece").value=index<0?"saved":String(index);
    }else $("piece").value=s.id;
    $("size").value=s.height===null?"original":[100,120,128,150].includes(s.height)?String(s.height):"custom";
    updateSizeLabel();
    $("custom-label").hidden=$("size").value!=="custom";$("height").value=round(o.job.part.h);
    $("base").min=cad?cadSettings(o.design).base:1;$("base").max=cad?Math.max(8,cadSettings(o.design).base):8;
    $("base").value=s.base;$("icing").value=s.icing;$("icing").disabled=cad;
    for(const ink of inks){$("tool-"+ink).value=s.tools[ink];$("tool-"+ink).disabled=cad&&ink!=="dough";}
    const cfg=cad?null:o.design.parts[s.id];
    $("icing").disabled=cad||Boolean(cfg?.cookieFill&&(cfg.cookieFill!=="full"||!cfg.strokes.length&&cfg.pattern==="plain"));
    $("bench-spacing").hidden=!cfg?.cookieFill||cfg.cookieFill==="full";if(cfg)$("spacing").value=cfg.spacing;
    for(const k of inks)$("tool-"+k).closest("label").hidden=!o.job.layers.some(l=>l.ink===k);
  }else{$("summary").textContent=translate("The plate is empty");$("template").selectedIndex=-1;}
  msg("export-status");msg("design-status");render();
}
const grid='<defs><pattern id="plate-grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#729798" stroke-width=".48"/></pattern></defs><rect width="100%" height="100%" fill="url(#plate-grid)"/>';
const artCache=new WeakMap();
function handles(w,h){
  const s=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([sx,sy])=>{
    const x=sx<0?0:w,y=sy<0?0:h;
    return '<g class="size-handle" data-sx="'+sx+'" data-sy="'+sy+'"><circle class="hit" cx="'+x+'" cy="'+y+'" r="5"/><rect x="'+(x-1.8)+'" y="'+(y-1.8)+'" width="3.6" height="3.6"/></g>';
  }).join("");
  const handleY=h<65?-7:-9;
  return '<g class="handles"><rect class="selection" x="0" y="0" width="'+w+'" height="'+h+'"/><path class="stem" d="M'+w/2+' 0V'+handleY+'"/><g class="turn-handle" data-turn="1"><circle class="hit" cx="'+w/2+'" cy="'+handleY+'" r="5"/><circle cx="'+w/2+'" cy="'+handleY+'" r="2.4"/></g>'+s+'</g>';
}
function render(){
  const o=active(),sizing=drag?.mode==="resize"&&drag.factor!==undefined;
  const headLift=usesHeadLift(objects);
  $("spare-label").hidden=$("iced-setup").hidden=!headLift;
  $("iced-setup").textContent=language()!=="en"?"歸零前請選取空噴嘴 T"+spare+"，並在面板設定溫度。鋪好托盤，噴嘴會先在托盤邊緣預擠。連續花紋餅底的出料量已乘以 0.50。":"Preselect empty T"+spare+" before homing and set heat at the panel. Line the tray for the prime track. Patterned dough already includes the 0.50 trial flow multiplier.";
  const conflict=headLift&&objects.some(piece=>piece.job.layers.some(layer=>piece.settings.tools[layer.ink]===spare));
  const issue=draftError||(!validOffsets(offsets)?"Enter an X and Y offset for every nozzle.":"")||
    (conflict?"T"+spare+" is assigned material. Choose a different empty travel nozzle.":"")||
    objectError(objects,bed)||reachableError(objects,bed,offsets);
  const preview=objects.map((entry,i)=>{
    const {w,h}=entry.job.part,scale=i===selected&&sizing?drag.factor:1;
    let art=artCache.get(entry.job);
    if(!art){art=artwork(entry.job,"MIXEDKEY",{edge:false});artCache.set(entry.job,art);}
    return '<g data-index="'+i+'" transform="translate('+entry.center[0]+' '+(bed.height-entry.center[1])+') rotate('+(-entry.angle)+') scale('+scale+') translate('+(-w/2)+' '+(-h/2)+')">'+art.replaceAll("MIXEDKEY","bench"+i)+(i===selected?handles(w,h):"")+'</g>';
  });
  // Keep the active handles above overlapping objects while the operator resolves a collision.
  const picked=selected>=0?preview.splice(selected,1):[];
  $("bed").innerHTML=defs+grid+preview.join("")+picked.join("");
  if(o){
    const w=o.job.part.w*(sizing?drag.factor:1),h=o.job.part.h*(sizing?drag.factor:1);
    $("summary").textContent=objects.length+(objects.length===1?" piece":" pieces")+" · Selected piece "+round(w)+" × "+round(h)+" mm"+(isCad(o.design)?" · "+round(o.design.thickness)+" mm thick":"");
    if(o.settings.profile==="iced-cookie")$("summary").textContent+=" · "+o.job.baseLayers+" dough + "+o.job.icingCount+" icing · "+round(o.job.layers.at(-1).z)+" mm thick";
    if(language()!=="en"){
      $("summary").textContent=objects.length+" 個組件 · 所選組件 "+round(w)+" × "+round(h)+" mm"+(isCad(o.design)?" · 厚 "+round(o.design.thickness)+" mm":"");
      if(o.settings.profile==="iced-cookie")$("summary").textContent+=" · 餅底 "+o.job.baseLayers+" 層 + 糖霜 "+o.job.icingCount+" 層 · 厚 "+round(o.job.layers.at(-1).z)+" mm";
    }
    $("center-x").value=round(o.center[0]);$("center-y").value=round(o.center[1]);$("rotation").value=round(o.angle);
  }else{for(const id of ["center-x","center-y","rotation"])$(id).value="";}
  msg("layout-status",sizing?"Release to apply the new size.":issue||"All pieces fit within the printable area.",Boolean(issue)&&Boolean(objects.length));
  for(const id of exportIds)$(id).disabled=Boolean(issue)||Boolean(drag);

}
function updateGeometry(){
  if(!active())return;
  const o=active(),v=$("size").value;
  $("custom-label").hidden=v!=="custom";
  const s={...o.settings,height:v==="original"?null:v==="custom"?$("height").valueAsNumber:Number(v),base:$("base").valueAsNumber,icing:$("icing").valueAsNumber};
  try{const job=printJob(o.design,s,bed);Object.assign(o,{settings:s,job});draftError="";render();}
  catch(e){draftError=e.message;render();}
}
function append(newItems){
  if(objects.length+newItems.length>maxObjects)throw Error("A plate holds up to "+maxObjects+" pieces.");
  const next=objects.slice(),wasEmpty=!next.length;
  for(const o of newItems){
    const newObject={...o,settings:structuredClone(o.settings),center:[...o.center]};
    if(!wasEmpty||newItems.length===1){
      try{newObject.center=placeNew(next,newObject,bed,center=>!reachableError([{...newObject,center}],bed,offsets));}
      catch(e){
        // Leave a single new piece selectable for shrinking even when its initial size has no free slot.
        if(newItems.length>1)throw e;
        newObject.center=[bed.width/2,bed.height/2];
      }
    }
    next.push(newObject);
  }
  objects=next;select(objects.length-1);
}
function duplicate(count){
  try{
    if(!Number.isInteger(count)||count<1||count>maxObjects)throw Error("Choose between 1 and 48 pieces.");
    append(Array.from({length:count},()=>active()));
  }catch(e){msg("layout-status",e.message,true);}
}
function remove(){
  if(!active())return;
  objects.splice(selected,1);select(Math.min(selected,objects.length-1));
}
function bedPoint(e){
  const point=new DOMPoint(e.clientX,e.clientY).matrixTransform($("bed").getScreenCTM().inverse());
  return [point.x,bed.height-point.y];
}
function startDrag(e){
  const hit=e.target.closest("[data-index]");if(!hit)return;
  e.preventDefault();$("bed").focus({preventScroll:true});select(Number(hit.dataset.index));
  const o=active(),p=bedPoint(e), orig=[...o.center], resize=e.target.closest("[data-sx]"), turn=e.target.closest("[data-turn]");
  drag={id:e.pointerId,orig,point:p,angle:o.angle,mode:"move"};
  if(resize){
    const {w,h}=o.job.part;
    const sx=Number(resize.dataset.sx),sy=Number(resize.dataset.sy);
    const ends=transform([[sx<0?0:w,sy<0?0:h],[sx<0?w:0,sy<0?h:0]],o,bed).map(([x,y])=>[x,bed.height-y]);
    drag.mode="resize";drag.anchor=ends[1];drag.diagonal=ends[0].map((n,i)=>n-ends[1][i]);drag.height=h;
  }else if(turn){drag.mode="rotate";drag.bearing=Math.atan2(p[1]-orig[1],p[0]-orig[0]);}
  $("bed").setPointerCapture(e.pointerId);
}
function moveDrag(e){
  if(drag?.id!==e.pointerId)return;
  const o=active(),p=bedPoint(e),d=drag;
  if(d.mode==="move")o.center=d.orig.map((n,i)=>round(n+p[i]-d.point[i]));
  if(d.mode==="rotate")o.angle=round((d.angle+(Math.atan2(p[1]-d.orig[1],p[0]-d.orig[0])-d.bearing)*180/Math.PI)%360);
  if(d.mode==="resize"){
    const v=d.diagonal,a=d.anchor,projection=(p[0]-d.point[0])*v[0]+(p[1]-d.point[1])*v[1];
    d.factor=Math.max(8/d.height,Math.min(Math.hypot(bed.width,bed.height)/d.height,1+projection/(v[0]*v[0]+v[1]*v[1])));
    o.center=a.map((n,i)=>n+v[i]*d.factor/2);
  }
  render();
}
function finishDrag(e){
  if(drag?.id!==e.pointerId)return;
  const d=drag,o=active();drag=null;
  if(e.type==="pointercancel"){o.center=d.orig;o.angle=d.angle;syncSelected();return;}
  if(d.mode==="resize"&&d.factor!==undefined){
    const s={...o.settings,height:round(d.height*d.factor)};
    try{const job=printJob(o.design,s,bed);Object.assign(o,{settings:s,job});syncSelected();}
    catch(err){o.center=d.orig;render();msg("layout-status",err.message,true);}
  }else render();
}
const records=new Map(),fullRecords=new Map();
let listing=[],nextPage=null,chosenUpload="",galleryRequest=0;
async function fetchDesign(query=""){
  const response=await fetch("/api/designs"+query,{cache:"no-store",credentials:"same-origin"});
  if(!response.ok)throw Error("Could not load uploaded designs. Please try again.");
  return response.json();
}
async function getRecord(id){
  if(!fullRecords.has(id))fullRecords.set(id,await fetchDesign("?id="+id));
  return fullRecords.get(id);
}
async function uploadedPiece(token){
  const full=await getRecord(token);
  const piece=readPlate(full.design,bed,full.name)[0];
  piece.designId=full.id;
  return piece;
}
async function loadGallery(more=false){
  if(more&&nextPage===null)return;
  const seq=++galleryRequest;
  try{
    const qs=new URLSearchParams();
    if(more)qs.set("before",nextPage);
    qs.set("known",listing.slice(0,48).join(","));
    const page=await fetchDesign("?"+qs);
    if(seq!==galleryRequest)return;
    for(const row of page.designs)if(row.card){
      const d=newDesign();d.outline=row.card.outline;Object.assign(d.parts.man,{cookieFill:row.card.cookieFill,pattern:"plain",spacing:row.card.spacing,strokes:row.card.strokes});
      records.set(row.id,{name:row.card.name,job:plan(d,"man")});
    }
    const ids=page.designs.map(r=>r.id).filter(id=>records.has(id));
    listing=more?[...new Set([...listing,...ids])]:ids;
    nextPage=page.next;drawGallery();msg("inbox-status",listing.length?"":"No designs have been uploaded yet.");
  }catch(err){if(seq===galleryRequest){msg("inbox-status",err.message,true);if($("picker").open)msg("picker-status",err.message,true);}}
}
function drawGallery(){
  for(const id of ["upload-grid","pick-grid"]){
    const wrap=$(id);wrap.replaceChildren();
    for(const token of listing){
      const record=records.get(token),b=document.createElement("button"),title=document.createElement("strong");
      b.type="button";title.textContent=record.name||"Gingerbread";b.append(title);b.dataset.upload=token;
      const reference=document.createElement("small");reference.textContent=token.slice(0,8);b.append(reference);
      const j=record.job,svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
      svg.setAttribute("viewBox",[-5,-5,j.part.w+10,j.part.h+10].join(" "));svg.setAttribute("aria-hidden","true");
      svg.innerHTML=artwork(j,id+token);b.append(svg);b.setAttribute("aria-pressed",String(chosenUpload===token&&id==="pick-grid"));
      b.onclick=async()=>{
        if(id==="pick-grid"){chosenUpload=token;drawGallery();}
        else{const req=++pickRequest;try{const piece=await uploadedPiece(token);if(req!==pickRequest)return;replaceSelected(piece);msg("inbox-status",piece.name+" · "+token.slice(0,8));}catch(e){msg("inbox-status",e.message,true);}}
      };
      wrap.append(b);
    }
  }
  $("more-uploads").hidden=$("pick-more").hidden=nextPage===null;
}
async function fileData(file){
  if(!file)throw Error("Choose a design or plate file.");
  if(file.size>32*1024*1024)throw Error("Choose a file smaller than 32 MB.");
  const data=JSON.parse(await file.text());return {data,items:readPlate(data,bed,file.name)};
}
function pickerSource(){
  const src=$("add-source").value;
  for(const value of ["template","upload","file"])$("pick-"+value).hidden=value!==src;
  msg("picker-status");if(src==="upload")loadGallery();
}
function showCadPreview(){
  const part=cadParts[Number($("new-piece").value)],wrap=$("cad-picker-preview");
  wrap.hidden=$("new-template").value!=="slot-house"||!part;
  if(wrap.hidden)return;
  const {w,h,x0,y1}=cadBounds(part),svg=wrap.querySelector("svg");
  svg.setAttribute("viewBox",[-5,-5,w+10,h+10].join(" "));
  const rings=part.loops.map(loop=>loop.map(([x,y])=>[x-x0,y1-y]));
  svg.innerHTML='<path d="'+pathData(rings,true)+'" fill="#ce945d" fill-rule="evenodd" stroke="#804b2b" stroke-width=".75"/>';
  $("cad-picker-size").textContent=round(w)+" × "+round(h)+" × "+round(part.thickness)+" mm · "+cadSettings(part).base+(language()==="en"?" layers":" 層");
}
async function pickerTemplate(){
  $("cad-picker-preview").hidden=true;
  const k=$("new-template").value;
  if(k!=="slot-house"){
    $("new-piece").replaceChildren(...originalOptions());
    $("new-piece").value=k==="house"||k==="mini"?"front":k==="tree"?"tree":"man";
    msg("picker-status");return;
  }
  $("new-piece").replaceChildren();msg("picker-status","Loading CAD parts…");
  try{
    await catalog();if($("new-template").value!==k)return;
    $("new-piece").replaceChildren(...cadOptions());showCadPreview();msg("picker-status");
  }catch(e){if($("new-template").value===k)msg("picker-status",e.message,true);}
}
function openPicker(house=false){
  chosenUpload="";drawGallery();
  $("new-file").value="";$("add-source").value="template";if(house===true)$("new-template").value="slot-house";
  pickerSource();pickerTemplate();$("picker").showModal();
}
async function addPicked(){
  const req=++pickRequest;$("add-confirm").disabled=true;
  try{
    let next;const src=$("add-source").value;
    if(src==="file")next=(await fileData($("new-file").files[0])).items;
    else if(src==="upload"){
      if(!chosenUpload)throw Error("Choose an uploaded design first.");
      next=[await uploadedPiece(chosenUpload)];
    }else {
      const k=$("new-template").value;if(k==="slot-house")await catalog();
      next=[newTemplate(k,$("new-piece").value)];
    }
    if(req!==pickRequest||!$("picker").open)return;
    append(next);$("picker").close();$("bed").focus({preventScroll:true});
  }catch(e){if(req===pickRequest)msg("picker-status",e.message,true);}
  finally{if(req===pickRequest)$("add-confirm").disabled=false;}
}
function validOffsets(values){
  return Array.isArray(values)&&values.length===4&&values.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));
}
function showOffsets(){
  offsets.forEach((pair,i)=>pair.forEach((v,axis)=>{$("offset-"+i+"-"+axis).value=v;}));
}
function wire(){
  $("template").replaceChildren(...Object.entries(templates).map(([k,v])=>option(v,k)));
  const options=()=>Object.entries(pieces).map(([id,name])=>option(name,id));
  $("piece").replaceChildren(...options());$("new-piece").replaceChildren(...options());
  $("new-template").replaceChildren(...Object.entries(templates).map(([k,v])=>option(v,k)));
  $("new-template").onchange=pickerTemplate;$("new-piece").onchange=showCadPreview;
  offsets.forEach((pair,i)=>{
    $("spare").add(option("T"+i,i));
    const row=document.createElement("div");row.className="pair";
    pair.forEach((_,axis)=>{
      const label=document.createElement("label"),input=document.createElement("input");
      label.textContent="T"+i+" "+(axis===0?"X":"Y");input.type="number";input.step="any";input.id="offset-"+i+"-"+axis;
      input.oninput=()=>{offsets[i][axis]=input.valueAsNumber;render();};
      label.append(input);row.append(label);
    });
    $("alignment").append(row);
  });
  showOffsets();$("spare").value=spare;
  $("spare").onchange=e=>{spare=Number(e.target.value);render();};
  $("reset-offsets").onclick=()=>{offsets=toolOffsets(ini);showOffsets();render();};
  for(const ink of inks){
    const l=document.createElement("label"),t=document.createElement("span"),sw=document.createElement("i"),sel=document.createElement("select");
    sw.className="swatch";sw.style.backgroundColor=materials[ink];const name=document.createElement("span");name.dataset.inkLabel=ink;name.textContent=translate(inkLabels[ink]);t.append(sw,name);sel.id="tool-"+ink;
    for(let n=0;n<4;n++)sel.add(option("T"+n,n));
    l.append(t,sel);$("tools").append(l);sel.onchange=()=>{active().settings.tools[ink]=Number(sel.value);render();};
  }
  $("template").onchange=async e=>{
    const k=e.target.value;
    try{if(k==="slot-house")await catalog();if($("template").value===k)replaceSelected(newTemplate(k));}
    catch(err){syncSelected();msg("design-status",err.message,true);}
  };
  $("piece").onchange=e=>{
    const old=active();
    if(isCad(old.design)){const d=cadParts[Number(e.target.value)];if(d)replaceSelected(makeCad(d));return;}
    const s=defaultSettings(old.design,e.target.value);s.tools={...old.settings.tools};
    replaceSelected(item(old.design,s,old.name,old.center,old.angle,bed,old.designId));
  };
  for(const id of ["size","height"])$(id).onchange=updateGeometry;
  for(const id of ["base","icing"])$(id).oninput=updateGeometry;
  $("selected").onchange=e=>select(Number(e.target.value));
  for(const id of ["center-x","center-y","rotation"])$(id).onchange=()=>{
    const v=$(id).valueAsNumber;
    if(!Number.isFinite(v)){draftError="Enter a number for the position or angle.";msg("layout-status",draftError,true);for(const x of exportIds)$(x).disabled=true;return;}
    if(id==="rotation")active().angle=v%360;else active().center[id==="center-x"?0:1]=v;
    updateGeometry();
  };
  $("add-new").onclick=openPicker;$("close-picker").onclick=()=>$("picker").close();
  $("picker").onclose=()=>{pickRequest++;$("add-confirm").disabled=false;};
  $("add-source").onchange=pickerSource;$("add-confirm").onclick=addPicked;
  $("more-uploads").onclick=$("pick-more").onclick=()=>loadGallery(true);$("refresh-uploads").onclick=()=>loadGallery();
  $("spacing").onchange=()=>{const v=$("spacing").valueAsNumber,o=active();if(!Number.isFinite(v)||v<8||v>24){syncSelected();return;}o.design=structuredClone(o.design);o.design.parts[o.settings.id].spacing=v;updateGeometry();};
  $("arrange").onclick=()=>{try{const xy=registerCenters(objects,arrangeObjects(objects,bed),bed,offsets);objects.forEach((o,i)=>o.center=xy[i]);syncSelected();}catch(e){msg("layout-status",e.message,true);}};
  $("apply-count").onclick=()=>duplicate($("copies").valueAsNumber);$("add-copy").onclick=()=>duplicate(1);$("remove-copy").onclick=remove;
  document.addEventListener("keydown",e=>{
    if(!["Backspace","Delete"].includes(e.key)||$("picker").open||e.target.closest("input,select,textarea,[contenteditable=true]"))return;
    if(active()){e.preventDefault();remove();$("bed").focus({preventScroll:true});}
  });
  $("bed").onpointerdown=startDrag;$("bed").onpointermove=moveDrag;$("bed").onpointerup=finishDrag;$("bed").onpointercancel=finishDrag;$("bed").onlostpointercapture=finishDrag;
  $("open-file").onclick=()=>$("file").click();
  $("file").onchange=async e=>{
    try{
      const file=e.target.files[0];if(!file)return;
      const {data,items}=await fileData(file);
      if(items.some(o=>isCad(o.design)))await catalog().catch(()=>{});
      if(data.format==="elevate-food-plate-v1"||data.format==="elevate-food-plate-v2"){
        if(data.nozzleSetup!==undefined){
          const setup=data.nozzleSetup;
          if(!validOffsets(setup?.offsets)||!Number.isInteger(setup.spare)||setup.spare<0||setup.spare>3)
            throw Error("Invalid nozzle setup in this plate file.");
          offsets=setup.offsets;spare=setup.spare;$("spare").value=spare;showOffsets();
        }
        objects=items;select(0);
      }else replaceSelected(items[0]);
      msg("design-status","Opened "+file.name);
    }catch(err){msg("design-status",err.message,true);}finally{e.target.value="";}
  };
  for(const id of exportIds)$(id).onclick=async()=>{
    try{
      const issue=draftError||objectError(objects,bed);if(issue)throw Error(issue);
      const o=active();
      const identity=exportStem(o.name,o.design,o.settings.id,o.job,o.designId);
      const hasMultipleDesigns=objects.some(piece=>piece.designId!==o.designId);
      const plate=hasMultipleDesigns?"mixed-plate_"+objects.length+"-pieces_including_"+identity:identity;
      if(id==="operator-png")await downloadCookiePNG(o.job,identity);
      else if(id==="save")download(exportFilename(plate,"plate.gingerbread.json"),writePlate(objects,{offsets,spare}),"application/json");
      else if(id==="stl")download(exportFilename(plate,"stl"),mixedMesh(objects,bed,"complete"),"model/stl");
      else download(exportFilename(plate,"gcode"),completeCode(objects,bed,offsets,spare));
      msg("export-status","Download ready.");
    }catch(e){msg("export-status",e.message,true);}
  };
}
try{
  setupPageLanguage(localizeBench,"Print bench","en");
  const response=await fetch("/workshop/machine.ini");if(!response.ok)throw Error("Could not read the printer settings.");
  ini=await response.text();bed=readBed(ini);$("bed").setAttribute("viewBox","0 0 "+bed.width+" "+bed.height);
  $("bed-size").textContent=bed.width+" × "+bed.height+" mm";$("height").max=Math.floor(Math.hypot(bed.width,bed.height));
  offsets=toolOffsets(ini);wire();loadGallery();
  $("inbox").ontoggle=()=>{if($("inbox").open)loadGallery();};
  setInterval(()=>{if(!document.hidden && $("inbox").open && !$("picker").open && listing.length<=12)loadGallery();},15000);
  const query=new URLSearchParams(location.search),batch=query.get("housePlate");
  if(query.has("showcasePlate")){
    const kind=query.get("showcasePlate");if(!["display","family"].includes(kind))throw Error("Choose a display house or family house plate.");
    const response=await fetch("/downloads/showcase-houses/"+kind+".plate.json");if(!response.ok)throw Error("Could not open the house plate.");
    objects=readPlate(await response.json(),bed);select(0);
  }else if(batch!==null){
    syncSelected();if(!/^[1-3]$/.test(batch))throw Error("Choose a plate from 1 to 3.");
    const plateResponse=await fetch("/downloads/slot-house-v2/plate-"+batch+".json");
    if(!plateResponse.ok)throw Error("Could not open this house plate.");
    objects=readPlate(await plateResponse.json(),bed);
    await catalog().catch(()=>{});select(0);
  }else if(query.get("design")==="slot-house"){syncSelected();openPicker(true);}
  else append([newTemplate("classic")]);
}catch(e){msg("layout-status",e.message,true);for(const id of exportIds)$(id).disabled=true;}
