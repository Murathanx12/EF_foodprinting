/* Geometry in millimetres. The browser, preview cards and bench export share this planner. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory(require("./vendor/clipper.js"));
  else root.FoodPaths = factory(root.ClipperLib);
})(globalThis, function (C) {
  "use strict";
  const S = 1000, bead = 3.3, center = [280, 120], root3 = Math.sqrt(3);
  const kinds = {honey:"Honeycomb", lines:"Candy stripes", waves:"Winter waves", knit:"Sweater chevrons", outline:"Outline only"};
  const defaults = {pattern:"honey", cell:12, density:28, angle:0, height:82, layers:1, first:2.5, hop:1, seed:1212};
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const integer = ([x,y]) => ({X:Math.round(x*S),Y:Math.round(y*S)});
  const decimal = p => [p.X/S,p.Y/S];
  const key = p => p.X+","+p.Y;
  const close = path => path.concat([path[0]]);
  function builtIn(){
    const curves=[
      [[8,42],[14,36],[14,28]],[[14,22],[11,18],[7.4,16]],
      [[8.8,14.5],[13.4,15.5],[17.5,17.5]],[[21.7,19.4],[25,22],[28.7,21.2]],
      [[34,20.5],[36.2,14.9],[32.7,10.9]],[[30,7.7],[22.6,2.2],[16.6,-.4]],
      [[13,-2],[12.8,-4.1],[13.4,-7.4]],[[14.5,-13],[18.8,-22.5],[21.3,-29.7]],
      [[23.4,-35.5],[20.1,-40],[15.8,-40.7]],[[11.2,-42],[8.4,-39.2],[6.3,-34.5]],
      [[4.3,-30.4],[2.6,-25.5],[0,-25.5]]];
    const pts=[[0,42]];
    for(const [a,b,c] of curves){
      const p=pts.at(-1);
      for(let i=1;i<=10;i++){const t=i/10,u=1-t; pts.push([0,1].map(j=>u**3*p[j]+3*u*u*t*a[j]+3*u*t*t*b[j]+t**3*c[j]));}
    }
    return pts.concat(pts.slice(1,-1).reverse().map(([x,y])=>[-x,y]));
  }
  function traceMask(mask,w,h,options={}){
    // Follow exposed pixel edges. This avoids seams when many neighboring scanline
    // rectangles share horizontal boundaries at concave shoulders or between legs.
    const edges=new Map(), stride=w+1;
    const starts=new Map();
    function add(x,y,dir){
      const id=4*(y*stride+x)+dir;
      edges.set(id,true);
      const v=y*stride+x;
      if(!starts.has(v))starts.set(v,[]);
      starts.get(v).push(id);
    }
    const occupied=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&mask[y*w+x];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(occupied(x,y)){
      if(!occupied(x,y-1))add(x,y,0);
      if(!occupied(x+1,y))add(x+1,y,1);
      if(!occupied(x,y+1))add(x+1,y+1,2);
      if(!occupied(x-1,y))add(x,y+1,3);
    }
    if(!edges.size)throw Error("No dark shape found. Adjust the threshold or choose a clearer image.");
    const shells=[],delta=[1,stride,-1,-stride];
    while(edges.size){
      const start=edges.keys().next().value, first=start>>2;
      let id=start;
      const loop=[];
      for(;;){
        const v=id>>2, dir=id%4;edges.delete(id);
        loop.push(integer([v%stride,-Math.floor(v/stride)]));
        const next=v+delta[dir];if(next===first)break;
        const choices=(starts.get(next)||[]).filter(i=>edges.has(i));
        id=[1,0,3,2].map(turn=>choices.find(i=>i%4===(dir+turn)%4)).find(i=>i!==undefined);
        if(id===undefined)throw Error("The image boundary could not be traced.");
      }
      if(C.Clipper.Area(loop)<0)shells.push(loop);
    }
    const shapes=shells.sort((a,b)=>Math.abs(C.Clipper.Area(b))-Math.abs(C.Clipper.Area(a)));
    if(!shapes.length)throw Error("The image has no closed silhouette.");
    const area=Math.abs(C.Clipper.Area(shapes[0]))/(S*S);
    if(area<30||area>.97*w*h)throw Error("Use one dark figure with a light margin on all sides.");
    if(!options.largest && shapes.slice(1).some(p=>Math.abs(C.Clipper.Area(p))>.03*area*S*S&&C.Clipper.PointInPolygon(p[0],shapes[0])===0))
      throw Error("Crop the image to one connected figure.");
    const simplified=C.Clipper.CleanPolygon(shapes[0],(options.largest ? .18 : .85)*S);
    if(simplified.length<3) throw Error("The silhouette is too small to trace.");
    return simplified.map(decimal);
  }
  function bounds(poly){
    const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]);
    return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  }
  function inset(poly,n){
    const offset=new C.ClipperOffset(2,.08*S), result=[];
    offset.AddPath(poly,C.JoinType.jtRound,C.EndType.etClosedPolygon);
    offset.Execute(result,-n*S);
    return result;
  }
  function clipped(path,region){
    const clip=new C.Clipper(),tree=new C.PolyTree();
    clip.AddPaths(region,C.PolyType.ptClip,true);
    clip.AddPath(path,C.PolyType.ptSubject,false);
    clip.Execute(C.ClipType.ctIntersection,tree,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
    return C.Clipper.OpenPathsFromPolyTree(tree).filter(p=>p.length>=2);
  }
  function hexPaths(region,pitch,angle){
    const radius=pitch/root3, edgeMap=new Map();
    const rad=angle*Math.PI/180, co=Math.cos(rad), si=Math.sin(rad);
    function vertex(x,y){return integer([x*co-y*si,x*si+y*co]);}
    const count=Math.ceil(80/(1.5*radius))+2;
    for(let row=-count;row<=count;row++){
      const shift=(Math.abs(row)%2)*pitch/2;
      for(let col=-Math.ceil(80/pitch)-1;col<=Math.ceil(80/pitch)+1;col++){
        const x=col*pitch+shift,y=row*1.5*radius;
        const corners=Array.from({length:6},(_,k)=>{
          const a=(30+k*60)*Math.PI/180;
          return vertex(x+radius*Math.cos(a),y+radius*Math.sin(a));
        });
        for(let k=0;k<6;k++){
          const a=corners[k],b=corners[(k+1)%6],id=[key(a),key(b)].sort().join("/");
          if(!edgeMap.has(id)) edgeMap.set(id,[a,b]);
        }
      }
    }
    const edges=[];
    for(const edge of edgeMap.values()) for(const span of clipped(edge,region)) edges.push(span);
    return joinEdges(edges);
  }
  // Depose each shared hex wall once. Continue along unused adjacent edges whenever possible.
  function joinEdges(edges){
    const neighbors=new Map(), used=new Set(), trails=[];
    const ids=edges.map((edge,i)=>{
      const ends=[key(edge[0]),key(edge.at(-1))];
      for(const v of ends){if(!neighbors.has(v)) neighbors.set(v,[]);neighbors.get(v).push(i);}
      return ends;
    });
    while(used.size<edges.length){
      let current;
      for(const [v,e] of neighbors){const n=e.filter(i=>!used.has(i)).length;if(n>0 && current===undefined)current=v;if(n%2){current=v;break;}}
      const trail=[];
      for(;;){
        const i=neighbors.get(current).find(i=>!used.has(i)); if(i===undefined)break;
        used.add(i);
        const forward=ids[i][0]===current, points=forward?edges[i]:edges[i].slice().reverse();
        trail.push(...(trail.length?points.slice(1):points)); current=ids[i][forward?1:0];
      }
      trails.push(trail);
    }
    return trails;
  }
  function lanePaths(region,cfg){
    const gap=bead*100/cfg.density, waves=cfg.pattern==="waves", knit=cfg.pattern==="knit";
    const a=cfg.angle*Math.PI/180,co=Math.cos(a),si=Math.sin(a),out=[];
    for(let row=-Math.ceil(75/gap);row<=Math.ceil(75/gap);row++){
      const path=[];
      // Chevron corners land on explicit grid points.
      const step=knit?8:waves?1:160;
      for(let x=-80;x<=80;x+=step){
        let y=row*gap;
        if(waves)y+=3.4*Math.sin(2*Math.PI*x/26);
        if(knit)y+=Math.abs(Math.round(x/8)%2)*5-2.5;
        path.push(integer([x*co-y*si,x*si+y*co]));
      }
      out.push(...clipped(path,region));
    }
    return out;
  }
  function shortTransfers(paths,previous){
    const todo=paths.slice(), result=[];
    while(todo.length){
      let best=Infinity, at=0, reverse=false;
      for(let i=0;i<todo.length;i++){
        for(const flip of [false,true]){
          const d=distance(previous,flip?todo[i].at(-1):todo[i][0]);
          if(d<best){best=d;at=i;reverse=flip;}
        }
      }
      const path=todo.splice(at,1)[0]; if(reverse)path.reverse();result.push(path);previous=path.at(-1);
    }
    return result;
  }
  function plan(config={},source=builtIn()){
    const cfg={...defaults,...config};
    for(const [name,lo,hi] of [["cell",8,24],["density",15,60],["height",45,90],["layers",1,3],["first",1.5,2.5],["angle",0,180],["hop",.5,1.5]]){
      if(!Number.isFinite(cfg[name])||cfg[name]<lo||cfg[name]>hi)throw Error("Invalid "+name+" setting.");
    }
    if(!kinds[cfg.pattern]||!Number.isInteger(cfg.layers))throw Error("Invalid pattern or layer count.");
    const [x0,y0,x1,y1]=bounds(source), scale=cfg.height/(y1-y0);
    if((x1-x0)*scale>74)throw Error("Reduce the figure height so its width fits the 74 mm trial window.");
    const poly=source.map(([x,y])=>integer([(x-(x0+x1)/2)*scale,(y-(y0+y1)/2)*scale]));
    if(!C.Clipper.Orientation(poly))poly.reverse();
    const perimeter=inset(poly,bead/2);
    if(perimeter.length!==1)throw Error("The nozzle cannot trace this silhouette as one outline. Widen narrow features.");
    const wall=close(perimeter[0].map(decimal)),region=inset(poly,3.7);
    let fill=[];
    if(cfg.pattern!=="outline" && region.length){
      const result=cfg.pattern==="honey"?hexPaths(region,cfg.cell,cfg.angle):lanePaths(region,cfg);
      fill=shortTransfers(result.map(path=>path.map(decimal)).filter(p=>p.slice(1).reduce((sum,q,i)=>sum+distance(p[i],q),0)>.75),wall.at(-1));
    }
    const paths=[{role:"wall",points:wall},...fill.map(points=>({role:"fill",points}))];
    return {cfg,paths,width:(x1-x0)*scale,height:cfg.height};
  }
  function gcode(job,dry=false){
    const {cfg,paths}=job;
    const out=["; Elevate Foods | "+kinds[cfg.pattern]+" | supervised single-head trial",
      "; Confirm active tip, full carriage sweep, tray zero and known Z before starting.",
      "; Plate cross X280 Y120. No auto-home or heater commands. Dry runs require dispensing disabled.",
      "; E calibration must match the reference slicer or site converter. No duplication enabled.","G21","G90"];
    if(!dry)out.push("M82","G92 E0");
    let totalE=0, lastZ=0;
    const xy=p=>"X"+(p[0]+center[0]).toFixed(3)+" Y"+(p[1]+center[1]).toFixed(3);
    for(let layer=0;layer<cfg.layers;layer++){
      const thickness=layer===0?cfg.first:2.3;
      const z=cfg.first+2.3*layer+(dry?2.5:0); lastZ=z;
      const ratio=thickness*(bead-thickness*(1-Math.PI/4))/(Math.PI*1.5**2);
      for(const p of paths){
        out.push("; "+p.role+" | layer "+(layer+1),"G1 Z"+(z+cfg.hop).toFixed(3)+" F180",
          "G1 "+xy(p.points[0])+" F2100","G1 Z"+z.toFixed(3)+" F180");
        let first=true;
        for(let i=1;i<p.points.length;i++){
          const d=distance(p.points[i-1],p.points[i]);if(d<.0005)continue;
          totalE+=d*ratio;
          out.push("G1 "+xy(p.points[i])+(dry?"":" E"+totalE.toFixed(5))+(first?" F1080":""));first=false;
        }
      }
    }
    out.push("G1 Z"+(lastZ+cfg.hop).toFixed(3)+" F180","; End at clearance.","");return out.join("\n");
  }
  return {builtIn,traceMask,plan,gcode,defaults,kinds,center,bead};
});
