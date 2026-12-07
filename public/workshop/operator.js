import {newDesign,facePreset,geometry,materials,panelNames} from "./model.js";
import {artwork,defs} from "./render.js";
import {download,kit} from "./files.js";
import {initialSettings,inks,pieces,printJob,readBed} from "./plate.js";
import {allPasses,arrangeObjects,groupCode,groupName,item,maxObjects,mixedKit,mixedMesh,objectError,placeNew,readPlate,transform,writePlate} from "./mixed-plate.js";

const $=id=>document.getElementById(id);
const option=(label,value)=>new Option(label,value);
const exportIds=["kit","base-stl","icing-stl","food","air","save"];
const templates={classic:"Classic baker",sweet:"Sweet heart",blank:"Blank cookie",tree:"Village tree",house:"Display house",mini:"Mini house"};
const inkLabels={dough:"Dough",white:"White",green:"Green",red:"Red"};
let objects=[],selected=-1,bed,ini,drag=null,draftError="",savedUploads=[],listRequest=0,pickRequest=0;
const active=()=>objects[selected];
const round=n=>Number(n.toFixed(2));
function msg(id,text="",error=false){$(id).textContent=text;$(id).classList.toggle("error",error);}
function defaultSettings(design,id){
  const settings=initialSettings(design,id);
  if(id==="tree")settings.height=100;
  return settings;
}
function newTemplate(kind,id){
  const design=newDesign(kind==="mini"?"mini":"display");
  if(["classic","sweet","blank"].includes(kind)){
    design.parts.man.strokes=facePreset(kind,geometry(design,"man"));
    design.parts.man.pattern="plain";
  }
  id??=kind==="house"||kind==="mini"?"front":kind==="tree"?"tree":"man";
  return item(design,defaultSettings(design,id),templates[kind],[bed.width/2,bed.height/2],0,bed);
}
function replaceSelected(o){
  if(active()){o.center=[...active().center];o.angle=active().angle;objects[selected]=o;}
  else {objects.push(o);selected=0;}
  syncSelected();
}
function select(i){selected=i;syncSelected();}
function treeOptions(){
  $("native-tree-label").hidden=!(active()&&($("native-kind").value==="village"||($("native-kind").value==="piece"&&active().settings.id==="tree")));
}
function syncSelected(){
  draftError="";const o=active();
  for(const id of ["selected","piece","center-x","center-y","rotation","height","size","base","icing","arrange","copies","apply-count","add-copy","remove-copy","native-kit",...inks.map(k=>"tool-"+k)])$(id).disabled=!o;
  $("selected").replaceChildren(...objects.map((v,i)=>option((i+1)+". "+v.name+" · "+pieces[v.settings.id],String(i))));
  $("selected").value=String(selected);
  if(o){
    const s=o.settings;
    const selectedTemplate=Object.keys(templates).find(key=>templates[key]===o.name);
    const external=$("template").querySelector('option[value="external"]');
    external?.remove();
    if(!selectedTemplate){const entry=option(o.name,"external");entry.disabled=true;$("template").add(entry);}
    $("template").value=selectedTemplate||"external";$("piece").value=s.id;
    $("size").value=s.height===null?"original":[100,128,150].includes(s.height)?String(s.height):"custom";
    $("size").querySelector('option[value="original"]').textContent="Original design · "+round(geometry({...o.design,houseLayers:s.base},s.id).h)+" mm";
    $("custom-label").hidden=$("size").value!=="custom";$("height").value=round(o.job.part.h);
    $("base").value=s.base;$("icing").value=s.icing;
    for(const ink of inks)$("tool-"+ink).value=s.tools[ink];
    $("native-description").textContent="Each piece prints separately at the work file’s original center (X"+o.design.center[0]+" Y"+o.design.center[1]+"). Uses the work file’s dimensions and layer counts, the selected design’s nozzle assignments and the chosen village tree height.";
  }else{$("summary").textContent="Empty plate";$("template").selectedIndex=-1;}
  treeOptions();msg("export-status");msg("design-status");msg("native-status");render();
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
  const issue=draftError||objectError(objects,bed);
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
    $("summary").textContent=objects.length+" "+(objects.length===1?"piece":"pieces")+" · selected "+round(w)+" × "+round(h)+" mm";
    $("center-x").value=round(o.center[0]);$("center-y").value=round(o.center[1]);$("rotation").value=round(o.angle);
  }else{for(const id of ["center-x","center-y","rotation"])$(id).value="";}
  const passes=allPasses(objects),prev=$("pass").selectedIndex;
  $("pass").replaceChildren(...passes.map((l,i)=>option(groupName(l,i),i)));
  $("pass").selectedIndex=Math.min(Math.max(0,prev),passes.length-1);
  msg("layout-status",sizing?"Release to apply size.":issue||"Pieces fit on the bed.",Boolean(issue)&&Boolean(objects.length));
  for(const id of exportIds)$(id).disabled=Boolean(issue)||Boolean(drag);
  $("icing-stl").disabled ||= !objects.some(v=>v.job.surface.length);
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
  if(objects.length+newItems.length>maxObjects)throw Error("A plate can hold up to "+maxObjects+" pieces.");
  const next=objects.slice(),wasEmpty=!next.length;
  for(const o of newItems){
    const newObject={...o,settings:structuredClone(o.settings),center:[...o.center]};
    if(!wasEmpty||newItems.length===1){
      try{newObject.center=placeNew(next,newObject,bed);}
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
    if(!Number.isInteger(count)||count<1||count>maxObjects)throw Error("Choose 1–48 copies.");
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
async function fetchDesign(key,id=""){
  if(!key)throw Error("Enter the operator key.");
  const response=await fetch("/api/designs"+(id?"?id="+encodeURIComponent(id):""),{headers:{Authorization:"Bearer "+key},cache:"no-store",credentials:"same-origin"});
  if(!response.ok)throw Error(response.status===401?"The operator key was not accepted.":response.status===404?"This upload is unavailable.":"Uploads are unavailable. Try again.");
  return response.json();
}
function listOptions(select,records){
  select.replaceChildren(option("Select a design",""),...records.map(r=>option(new Date(r.createdAt).toLocaleString()+" · "+r.id,r.id)));
}
async function fileData(file){
  if(!file)throw Error("Choose a studio or plate file.");
  if(file.size>32*1024*1024)throw Error("Choose a work file under 32 MB.");
  const data=JSON.parse(await file.text());return {data,items:readPlate(data,bed,file.name)};
}
function pickerSource(){
  const src=$("add-source").value;
  for(const value of ["template","upload","file"])$("pick-"+value).hidden=value!==src;
  msg("picker-status");
}
function openPicker(){
  $("new-key").value=$("key").value;listOptions($("new-upload"),savedUploads);
  $("new-file").value="";$("add-source").value="template";pickerSource();$("picker").showModal();
}
async function addPicked(){
  const req=++pickRequest;$("add-confirm").disabled=true;
  try{
    let next;const src=$("add-source").value;
    if(src==="file")next=(await fileData($("new-file").files[0])).items;
    else if(src==="upload"){
      const id=$("new-upload").value;if(!id)throw Error("Choose a visitor upload.");
      const record=await fetchDesign($("new-key").value,id);next=readPlate(record.design,bed,"Visitor "+id);
    }else next=[newTemplate($("new-template").value,$("new-piece").value)];
    if(req!==pickRequest||!$("picker").open)return;
    append(next);$("picker").close();$("bed").focus({preventScroll:true});
  }catch(e){if(req===pickRequest)msg("picker-status",e.message,true);}
  finally{if(req===pickRequest)$("add-confirm").disabled=false;}
}
function wire(){
  const options=()=>Object.entries(pieces).map(([id,name])=>option(name,id));
  $("piece").replaceChildren(...options());$("new-piece").replaceChildren(...options());
  $("new-template").replaceChildren(...Object.entries(templates).map(([k,v])=>option(v,k)));
  $("new-template").onchange=()=>{const k=$("new-template").value;$("new-piece").value=k==="house"||k==="mini"?"front":k==="tree"?"tree":"man";};
  for(const ink of inks){
    const l=document.createElement("label"),t=document.createElement("span"),sw=document.createElement("i"),sel=document.createElement("select");
    sw.className="swatch";sw.style.backgroundColor=materials[ink];t.append(sw,inkLabels[ink]);sel.id="tool-"+ink;
    for(let n=0;n<4;n++)sel.add(option("T"+n,n));
    l.append(t,sel);$("tools").append(l);sel.onchange=()=>{active().settings.tools[ink]=Number(sel.value);render();};
  }
  $("template").onchange=e=>replaceSelected(newTemplate(e.target.value));
  $("piece").onchange=e=>{
    const old=active(),s=defaultSettings(old.design,e.target.value);s.tools={...old.settings.tools};
    replaceSelected(item(old.design,s,old.name,old.center,old.angle,bed));
  };
  for(const id of ["size","base","icing","height"])$(id).onchange=updateGeometry;
  $("selected").onchange=e=>select(Number(e.target.value));
  for(const id of ["center-x","center-y","rotation"])$(id).onchange=()=>{
    const v=$(id).valueAsNumber;
    if(!Number.isFinite(v)){draftError="Enter a number for the selected position or rotation.";msg("layout-status",draftError,true);for(const x of exportIds)$(x).disabled=true;return;}
    if(id==="rotation")active().angle=v%360;else active().center[id==="center-x"?0:1]=v;
    updateGeometry();
  };
  $("add-new").onclick=openPicker;$("close-picker").onclick=()=>$("picker").close();
  $("picker").onclose=()=>{pickRequest++;$("add-confirm").disabled=false;};
  $("add-source").onchange=pickerSource;$("add-confirm").onclick=addPicked;
  $("new-load").onclick=async()=>{
    const req=++pickRequest;
    try{const {designs}=await fetchDesign($("new-key").value);if(req!==pickRequest)return;listOptions($("new-upload"),designs);msg("picker-status",designs.length?"Choose an upload.":"No visitor uploads yet.");}
    catch(e){if(req===pickRequest)msg("picker-status",e.message,true);}
  };
  $("new-key").oninput=()=>{pickRequest++;listOptions($("new-upload"),[]);};
  $("arrange").onclick=()=>{try{const xy=arrangeObjects(objects,bed);objects.forEach((o,i)=>o.center=xy[i]);syncSelected();}catch(e){msg("layout-status",e.message,true);}};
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
      if(data.format==="elevate-food-plate-v1"||data.format==="elevate-food-plate-v2"){objects=items;select(0);}else replaceSelected(items[0]);
      msg("design-status","Loaded "+file.name);
    }catch(err){msg("design-status",err.message,true);}finally{e.target.value="";}
  };
  $("key").oninput=()=>{listRequest++;savedUploads=[];listOptions($("uploaded"),[]);$("uploaded-label").hidden=true;msg("inbox-status");};
  $("signin").onsubmit=async e=>{
    e.preventDefault();const req=++listRequest;$("uploaded-label").hidden=true;msg("inbox-status","Loading uploads…");
    try{const {designs}=await fetchDesign($("key").value);if(req!==listRequest)return;savedUploads=designs;listOptions($("uploaded"),designs);$("uploaded-label").hidden=!designs.length;msg("inbox-status",designs.length?designs.length+" uploaded "+(designs.length===1?"design.":"designs."):"No visitor uploads yet.");}
    catch(err){if(req===listRequest)msg("inbox-status",err.message,true);}
  };
  $("uploaded").onchange=async e=>{
    const id=e.target.value,req=++listRequest;if(!id)return;
    try{const record=await fetchDesign($("key").value,id);if(req!==listRequest)return;replaceSelected(readPlate(record.design,bed,"Visitor "+id)[0]);msg("inbox-status","Opened "+id);}
    catch(err){if(req===listRequest)msg("inbox-status",err.message,true);}
  };
  $("native-kind").onchange=treeOptions;
  $("native-kit").onclick=()=>{
    try{const o=active(),v=$("native-kind").value,ids=v==="piece"?[o.settings.id]:Object.keys(panelNames).concat(v==="village"?["tree"]:[]);
      const source={...o.design,tools:o.settings.tools}, options={};
      if(ids.includes("tree")){
        const height=Number($("native-tree").value),s={...initialSettings(source,"tree"),height};
        const tree=item(source,s,"Village tree",source.center,0,bed);
        const error=objectError([tree],bed);if(error)throw Error(error);
        options.jobs={tree:tree.job};
        options.extraFiles={"tree/registered-tree.gingerbread.json":writePlate([tree])};
      }
      download("native-"+(v==="piece"?o.settings.id:v)+"-kit.zip",kit(source,ids,ini,options));
      msg("native-status","Prepared "+ids.length+" single-piece "+(ids.length===1?"kit.":"folders."));
    }catch(e){msg("native-status",e.message,true);}
  };
  for(const id of exportIds)$(id).onclick=()=>{
    try{
      const issue=draftError||objectError(objects,bed);if(issue)throw Error(issue);
      const passes=allPasses(objects),i=$("pass").selectedIndex,p=passes[i],prefix=objects.length+"-piece-";
      if(id==="save")download(prefix+"plate.gingerbread.json",writePlate(objects),"application/json");
      else if(id==="kit")download(prefix+"print-kit.zip",mixedKit(objects,bed,ini));
      else if(id.endsWith("-stl")){const kind=id.split("-")[0];download(prefix+kind+".stl",mixedMesh(objects,bed,kind),"model/stl");}
      else download(prefix+groupName(p,i)+"-"+id+".gcode",groupCode(p,bed,id==="air"));
      msg("export-status","Download prepared.");
    }catch(e){msg("export-status",e.message,true);}
  };
}
try{
  const response=await fetch("/workshop/machine.ini");if(!response.ok)throw Error("Could not load the machine profile.");
  ini=await response.text();bed=readBed(ini);$("bed").setAttribute("viewBox","0 0 "+bed.width+" "+bed.height);
  $("bed-size").textContent=bed.width+" × "+bed.height+" mm";$("height").max=Math.floor(Math.hypot(bed.width,bed.height));
  wire();append([newTemplate("classic")]);$("signin").querySelector("button").disabled=false;
}catch(e){msg("layout-status",e.message,true);for(const id of exportIds)$(id).disabled=true;}
