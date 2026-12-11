/* Panel coordinates are millimetres, with the decoration facing the viewer and Y down. */
export const materials = {dough:"#b66e33", white:"#fff9e9", green:"#317556", red:"#c73e50"};
export const colors = ["white", "green", "red"];
export const panelNames = {front:"Front gable", back:"Back gable", left:"Left wall", right:"Right wall", roofL:"Left roof", roofR:"Right roof", floor:"Floor"};
export const patterns = {plain:"Plain", waves:"Waves", stripes:"Stripes", honey:"Honeycomb"};
export const bead = 3.3;
export const thickness = layers => 2.5 + (layers - 1) * 2.3;
export const cookieThickness = layers => Number((2.3*layers).toFixed(2));
export const rectangle = (w,h) => [[0,0],[w,0],[w,h],[0,h]];
export const ring = (x,y,rx,ry=rx) => Array.from({length:37},(_,i)=>[x+rx*Math.cos(i*Math.PI/18),y+ry*Math.sin(i*Math.PI/18)]);
export function curve(points, steps=6) {
  const out=[points[0]];
  for(let i=1;i<points.length-1;i++) {
    const a=out.at(-1), b=points[i], c=points[i+1].map((v,j)=>(v+b[j])/2);
    for(let k=1;k<=steps;k++){const t=k/steps,u=1-t;out.push(a.map((v,j)=>u*u*v+2*u*t*b[j]+t*t*c[j]));}
  }
  out.push(points.at(-1)); return out;
}
export const stampPaths={
  heart:[curve([[0,3],[-8,-2],[-5,-6],[-2,-6],[0,-3],[3,-6],[6,-6],[7,-2],[0,3]])],
  star:[Array.from({length:11},(_,i)=>{const r=i%2?3.3:7;return [r*Math.sin(i*Math.PI/5),-r*Math.cos(i*Math.PI/5)]})],
  line:[curve([[-9,0],[-6,-3],[-3,0],[0,3],[3,0],[6,-3],[9,0]])],
  smile:[curve([[-5,-1],[-3,3],[0,4],[3,3],[5,-1]])],
  button:[ring(0,0,1.5)]
};
export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const stroke=(ink,points)=>({ink,points});
export const placed=(paths,x,y,scale=1)=>paths.map(path=>path.map(([u,v])=>[x+u*scale,y+v*scale]));
export function facePreset(style,part,showcase=false) {
  const {w,h}=part, at=(x,y)=>[w*x,h*y], out=[];
  const add=(ink,paths,x,y,scale=1)=>out.push(...placed(paths,...at(x,y),scale).map(p=>stroke(ink,p)));
  if(style==="blank")return out;
  if(part.id==="man"){
    for(const x of [.44,.56])add(showcase?"red":"white",stampPaths.button,x,.14,.85);
    add(showcase?"red":"white",stampPaths.smile,.5,.185,1.2);
    if(style==="classic"){
      add(showcase?"green":"red",[curve([[-8,-4],[-10,0],[-8,5],[0,1],[8,5],[10,0],[8,-4],[0,-1],[-8,-4]])],.5,.34);
      for(const y of [.435,.515,.595])add(showcase?"red":"white",stampPaths.button,.5,y,1);
    }else{add("red",stampPaths.heart,.5,.44,1.55);add("green",stampPaths.line,.5,.56,1.2);}
    for(const side of [-1,1]){
      const cuff=(x,y,tilt,scale)=>{const p=stampPaths.line[0].map(([u,v])=>[u*scale*Math.cos(tilt)-v*scale*Math.sin(tilt),u*scale*Math.sin(tilt)+v*scale*Math.cos(tilt)]);add(showcase?"green":"white",[p],x,y);};
      cuff(.5+side*.38,.326,side*1.05,.94);cuff(.5+side*.23,.858,-side*.42,1.02);
    }
  }else if(part.id==="tree"){
    add("red",stampPaths.line,.5,.64,.65);add("white",stampPaths.line,.5,.45,.42);
  }else if(part.id.startsWith("roof")){
    for(const y of [.22,.48,.74]){
      const p=Array.from({length:51},(_,i)=>[w*(.08+.84*i/50),h*y+Math.sin(i*Math.PI*6/50)*Math.min(3,h*.05)]);
      out.push(stroke("white",p));
    }
  }else if(["front","back","right","left"].includes(part.id)){
    if(part.id==="front"||part.id==="back"){
      out.push(stroke("white",[at(.08,.36),at(.5,.085),at(.92,.36)]));
    }else out.push(stroke("white",[at(.08,.14),at(.92,.14)]));
    if(w>55)for(const x of [.13,.87]) add("red",stampPaths.button,x,.76,1);
  }
  return out;
}
export const showcaseTools={dough:0,red:1,green:2,white:1};
export const cookieFills={full:"Full",honey:"Honeycomb",waves:"Waves",stripes:"Stripes"};
export const cookieTemplates={classic:"Classic baker",heart:"Sweetheart",blank:"Blank cookie",round:"Round cookie",tree:"Christmas tree",star:"Star cookie"};
export function setCookieTemplate(state,id){
  if(!Object.hasOwn(cookieTemplates,id))throw Error("Choose a cookie template.");
  delete state.outline;delete state.shapeSource;
  if(id==="round")state.outline=normalizeOutline(ring(50,50,50).slice(0,-1));
  if(id==="tree")state.outline=normalizeOutline(geometry(state,"tree").poly);
  if(id==="star")state.outline=normalizeOutline(stampPaths.star[0].slice(0,-1));
  const decorated=["classic","heart"].includes(id);
  const strokes=decorated?facePreset(id,geometry(state,"man"),true):[];
  Object.assign(state.parts.man,{strokes,pattern:"plain",cookieFill:"full",spacing:15,preset:id});
  state.manLayers=2;state.tools={...showcaseTools};
  return state;
}
export function houseDimensions(size,layers){
  const mini=size==="mini", w=mini?36:160, d=mini?38:138, wall=mini?22:88, rise=mini?12:48;
  const t=thickness(layers), lip=mini?2:6, slope=Math.hypot(w/2,rise);
  return {w,d,wall,rise,t,lip,slope};
}
function shape(id,w,h,poly=rectangle(w,h)){return {id,w,h,poly};}
export function geometry(state,id) {
  if(id==="man"){
    if(state.outline){const w=Math.max(...state.outline.map(p=>p[0])),h=Math.max(...state.outline.map(p=>p[1]));return shape(id,w,h,state.outline)}
    const source=globalThis.FoodPaths.builtIn(), xs=source.map(p=>p[0]), ys=source.map(p=>p[1]);
    const left=Math.min(...xs), high=Math.max(...ys), scale=128/(high-Math.min(...ys));
    return shape(id,(Math.max(...xs)-left)*scale,128,source.map(([x,y])=>[(x-left)*scale,(high-y)*scale]));
  }
  if(id==="tree")return shape(id,29,43,[[14.5,0],[22,12],[19,12],[25,23],[22,23],[29,34],[18,34],[18,43],[11,43],[11,34],[0,34],[7,23],[4,23],[10,12],[7,12]]);
  const {w,d,wall,rise,t,lip,slope}=houseDimensions(state.size,state.houseLayers);
  if(id==="front"||id==="back")return shape(id,w,wall+rise,[[0,rise],[w/2,0],[w,rise],[w,wall+rise],[0,wall+rise]]);
  if(id==="left"||id==="right")return shape(id,d-2*t,wall);
  if(id==="roofL"||id==="roofR")return shape(id,d+2*lip,slope+lip);
  return shape("floor",w+2*lip,d+2*lip);
}
export function windowHole(part,type){
  if(type==="none")return [];
  const {w,h,id}=part, gable=id==="front"||id==="back", cx=w/2,cy=h*(gable?.655:.54);
  const rx=w*(gable?.135:.19),ry=Math.min(rx,h*.22);
  if(type==="round")return ring(cx,cy,Math.min(rx,ry)).slice(0,-1);
  if(type==="door")return [[cx-rx,h+1],[cx-rx,h*.54],[cx+rx,h*.54],[cx+rx,h+1]];
  return [[cx-rx,cy-ry],[cx+rx,cy-ry],[cx+rx,cy+ry],[cx-rx,cy+ry]];
}
export function newDesign(size="display"){
  const state={version:1,size,manLayers:2,houseLayers:1,parts:{},tools:{dough:1,white:1,green:1,red:1},center:[200,120]};
  for(const id of ["man",...Object.keys(panelNames),"tree"]){
    const p=geometry(state,id),opening=id==="front"?"door":id==="back"?"round":id==="left"||id==="right"?"square":"none";
    state.parts[id]={opening,pattern:id==="man"?"waves":"plain",spacing:id==="man"?13:10,strokes:facePreset("classic",p)};
  }
  return state;
}
export function normalizeOutline(points,{largest=false}={}){
  if(points.length<3)throw Error("Draw a larger closed shape.");
  const c=globalThis.ClipperLib,raw=points.map(([x,y])=>({X:Math.round(x*100),Y:Math.round(y*100)})),simple=c.Clipper.SimplifyPolygon(raw,c.PolyFillType.pftEvenOdd);
  if(largest)simple.sort((a,b)=>Math.abs(c.Clipper.Area(b))-Math.abs(c.Clipper.Area(a)));
  if(!simple.length||(!largest&&simple.length!==1)||Math.abs(c.Clipper.Area(simple[0]))<10000)throw Error("Draw one clear outline without crossing its edges.");
  const p=simple[0].map(q=>[q.X/100,q.Y/100]),xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const scale=Math.min(128/h,150/w);if(Math.min(w,h)*scale<8)throw Error("Make the outline wider so the nozzle can follow it.");
  return p.map(q=>[(q[0]-x)*scale,(q[1]-y)*scale]);
}
export function validateDesign(s){
  if(!s||s.version!==1||!["display","mini"].includes(s.size))throw Error("Choose a Gingerbread Studio work file.");
  for(const n of [s.manLayers,s.houseLayers])if(!Number.isInteger(n)||n<1||n>3)throw Error("Base layers must be 1 to 3.");
  if(!Array.isArray(s.center)||s.center.length!==2||!s.center.every(Number.isFinite))throw Error("Invalid plate center.");
  if(s.outline){
    if(!Array.isArray(s.outline)||s.outline.length<3||s.outline.length>1200||!s.outline.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[0]<=160.01&&p[1]>=0&&p[1]<=128.01))throw Error("Invalid custom outline.");
    const ys=s.outline.map(p=>p[1]), xs=s.outline.map(p=>p[0]);
    if(Math.max(...ys)<8||Math.max(...xs)<8||Math.min(...ys)>.02||Math.min(...xs)>.02)throw Error("Invalid outline dimensions.");
  }
  for(const ink of ["dough",...colors])if(!Number.isInteger(s.tools?.[ink])||s.tools[ink]<0||s.tools[ink]>3)throw Error("Invalid nozzle assignment.");
  for(const id of ["man",...Object.keys(panelNames),"tree"]){
    const p=s.parts?.[id];if(!p||!Object.hasOwn(patterns,p.pattern)||!["none","square","round","door"].includes(p.opening)||!Array.isArray(p.strokes)||p.strokes.length>500||!Number.isFinite(p.spacing)||p.spacing<8||p.spacing>24)throw Error("Invalid part settings.");
    if(p.cookieFill!==undefined && (id!=="man" || !Object.hasOwn(cookieFills,p.cookieFill)))throw Error("Invalid cookie filling.");
    if(p.patternInk!==undefined&&!Object.hasOwn(materials,p.patternInk))throw Error("Invalid pattern color.");
    for(const l of p.strokes)if(!colors.includes(l.ink)||!Array.isArray(l.points)||l.points.length<2||l.points.length>4000||!l.points.every(a=>Array.isArray(a)&&a.length===2&&a.every(v=>Number.isFinite(v)&&Math.abs(v)<1000)))throw Error("Invalid icing path.");
  }
  return s;
}
