import {bead, colors, geometry, panelNames, showcaseTools, thickness, validateDesign} from "./model.js";
import {beadContours, gcode, plan} from "./planner.js";
import {panelSTL, zip} from "./files.js";
import {isCad,cadJob,cadSettings} from "./cad-part.js";

export const inks = ["dough", ...colors];
export const pieces = {man:"Gingerbread", ...panelNames, tree:"Village tree"};
const epsilon = 0.001;

export function readBed(ini) {
  const line = ini.match(/^bed_shape\s*=\s*([^\r\n]+)/m);
  const corners = line?.[1].trim().split(",").map(token => token.split("x").map(Number));
  if (corners?.length !== 4 || corners.some(p => p.length !== 2 || !p.every(Number.isFinite))) {
    throw Error("The machine profile has an invalid bed shape.");
  }
  const [[x0,y0],[width,y1],[x2,height],[x3,y3]] = corners;
  if (x0 || y0 || y1 || x3 || width !== x2 || height !== y3 || width <= 0 || height <= 0) {
    throw Error("This bench requires a rectangular bed with its origin at zero.");
  }
  return {width,height};
}

export function initialSettings(design, id = "man") {
  if(isCad(design))return cadSettings(design);
  let icing = 1;
  const cookie = design.parts.man;
  if (id === "man" && cookie.cookieFill) {
    const hasDecoration = cookie.strokes.length > 0 || cookie.pattern !== "plain";
    if(cookie.cookieFill==="full" && hasDecoration){
      return {id, height:Math.min(120,geometry(design,id).h), base:2, icing:1, profile:"iced-cookie", tools:{...showcaseTools}};
    }
    return {id, height:null, base:3, icing:0, tools:{...showcaseTools}};
  }
  return {id, height:null, base:id === "man" ? design.manLayers : id === "tree" ? 1 : design.houseLayers,
    icing, tools:{...design.tools}};
}

export function printJob(design, settings, bed) {
  const {id,base,icing,height,tools} = settings;
  if(isCad(design)){
    if(!inks.every(k=>Number.isInteger(tools?.[k])&&tools[k]>=0&&tools[k]<=3))throw Error("Choose a nozzle between T0 and T3.");
    return cadJob(design,settings,bed);
  }
  if (!Object.hasOwn(pieces,id)) throw Error("Choose a printable piece.");
  if (!Number.isInteger(base) || base < 1 || base > 8 || !Number.isInteger(icing) || icing < 0 || icing > 8) {
    throw Error("Use 1–8 base layers and 0–8 icing layers.");
  }
  if(design.parts[id]?.cookieFill && design.parts[id].cookieFill!=="full" && base<3)throw Error("Workshop cookies need at least three base layers.");
  if (!inks.every(k => Number.isInteger(tools?.[k]) && tools[k] >= 0 && tools[k] <= 3)) {
    throw Error("Choose a nozzle between T0 and T3 for every material.");
  }
  const original = geometry(design,id);
  const native = geometry({...design,houseLayers:base},id);
  const maxDimension = Math.hypot(bed.width,bed.height);
  if (height !== null && (!Number.isFinite(height) || height < 8 || height > maxDimension)) {
    throw Error("Enter a print height between 8 and "+Math.floor(maxDimension)+" mm.");
  }
  const scale = (height ?? native.h) / native.h;
  const w = native.w * scale, h = native.h * scale;
  if (w <= bead || h <= bead || w > maxDimension + epsilon || h > maxDimension + epsilon) {
    throw Error("This size does not fit on the food printer bed.");
  }
  const part = {...native,w,h,poly:native.poly.map(([x,y]) => [x*scale,y*scale])};
  const cfg = design.parts[id];
  // Scale artwork together with its silhouette, while a deposited bead retains its real width.
  const strokes = cfg.strokes.map(s => ({...s,points:s.points.map(([x,y]) => [x*w/original.w,y*h/original.h])}));
  const iced=settings.profile==="iced-cookie" && id==="man" && cfg.cookieFill==="full";
  const job = plan(design,id,{part,baseLayers:base,icedCookie:iced,settings:{...cfg,strokes,spacing:cfg.spacing*scale}});
  if (!job.bases.every(layer => layer.paths.length)) throw Error("The selected piece is too narrow for a 3.3 mm bead.");
  const finish = Array.from({length:icing},(_,i) =>
    job.surface.map(layer => ({...layer,z:iced?thickness(base)+i+1:thickness(base+i+1),...(iced?{flowScale:((2.6-1+Math.PI/4)/(Math.PI*1.5**2))/1.004}:{})}))).flat();
  return {...job, icingWidth:iced?2.6:bead, surface:icing ? job.surface : [], layers:[...job.bases,...finish], icingCount:icing,physicalSpacing:cfg.spacing*scale};
}

export function bedPath(points, job, center, bed) {
  return points.map(([x,y]) => [center[0] - job.part.w/2 + x,bed.height - center[1] - job.part.h/2 + y]);
}

export function layoutError(job, positions, bed) {
  if (!Array.isArray(positions) || !positions.length || positions.length > 48) return "Place 1–48 copies on the bed.";
  if (positions.some(center=>!Array.isArray(center) || center.length!==2 || !center.every(Number.isFinite))) return "Enter both center coordinates.";
  return footprintError(positions.map(center=>job.region.map(r=>bedPath(r,job,center,bed))),bed);
}

export function footprintError(regions,bed) {
  const C = globalThis.ClipperLib;
  const contours = [];
  for (const [i,paths] of regions.entries()) {
    if (paths.some(r => r.some(([x,y]) => x < -epsilon || x > bed.width+epsilon || y < -epsilon || y > bed.height+epsilon))) {
      return "Piece "+(i+1)+" extends beyond the bed.";
    }
    const polygons = paths.map(r => r.map(([x,y]) => ({X:Math.round(x*1000),Y:Math.round(y*1000)})));
    const offset = new C.ClipperOffset(2,5), padded = [];
    offset.AddPaths(polygons,C.JoinType.jtRound,C.EndType.etClosedPolygon);
    offset.Execute(padded,5); // Include edge contact within 0.01 mm.
    for (const [j,other] of contours.entries()) {
      const clip = new C.Clipper(), overlap = [];
      clip.AddPaths(padded,C.PolyType.ptSubject,true);
      clip.AddPaths(other,C.PolyType.ptClip,true);
      clip.Execute(C.ClipType.ctIntersection,overlap,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
      if (overlap.length) return "Pieces "+(j+1)+" and "+(i+1)+" overlap or touch.";
    }
    contours.push(padded);
  }
  return "";
}

export function arrange(job, count, bed) {
  if (!Number.isInteger(count) || count < 1 || count > 48) throw Error("Choose 1–48 copies.");
  const gap = 4, {w,h} = job.part;
  const columns = Math.min(count,Math.floor((bed.width+gap+epsilon)/(w+gap)));
  const rows = Math.ceil(count/columns);
  if (!columns || rows*h+(rows-1)*gap > bed.height+epsilon) throw Error("This many copies will not fit in a regular grid at the selected size.");
  const left = (bed.width-columns*w-(columns-1)*gap+w)/2;
  const bottom = (bed.height-rows*h-(rows-1)*gap+h)/2;
  return Array.from({length:count},(_,i) => [left+(i%columns)*(w+gap),bottom+Math.floor(i/columns)*(h+gap)]);
}

export function checkedPlate(job, positions, bed) {
  const issue = layoutError(job,positions,bed);
  if (issue) throw Error(issue);
  const transform = paths => positions.flatMap(center => paths.map(p => bedPath(p,job,center,bed)));
  const plate = {part:{id:job.part.id,w:bed.width,h:bed.height},region:transform(job.region),baseLayers:job.baseLayers};
  const layers = job.layers.map(layer => ({...layer,paths:transform(layer.paths)}));
  return {plate,layers,center:[bed.width/2,bed.height/2],transform};
}

export function meshFor(job,layout,kind) {
  if (kind === "base") return panelSTL(layout.plate);
  const paths = job.surface.filter(layer => kind === "icing" || layer.ink === kind).flatMap(layer => layer.paths);
  if (!paths.length) throw Error("This design has no "+(kind === "icing" ? "icing" : kind+" decoration")+" to export.");
  const region = layout.transform(beadContours(paths,job.icingWidth));
  return panelSTL({...layout.plate,region},job.baseLayers+job.icingCount,thickness(job.baseLayers),job.layers.at(-1).z);
}

export function passCode(layout, index, tools, air=false) {
  const layer = layout.layers[index];
  if (!layer) throw Error("Choose a print pass.");
  return gcode(layout.plate,layer,{tools,center:layout.center},air);
}

export function passName(layer,index,tools) {
  return String(index+1).padStart(2,"0")+"-"+layer.ink+"-T"+tools[layer.ink]+"-Z"+layer.z.toFixed(1);
}

export function saveLayout(design,settings,positions) {
  return JSON.stringify({format:"elevate-food-plate-v1",design,settings,positions},null,2);
}

export function loadLayout(data,bed) {
  const saved = data?.format === "elevate-food-plate-v1";
  const design = validateDesign(saved || data?.design ? data.design : data);
  const viewId = design.view?.tab === "house" && Object.hasOwn(panelNames,design.view.partId) ? design.view.partId : "man";
  const settings = saved ? data.settings : initialSettings(design,viewId);
  const job = printJob(design,settings,bed);
  const positions = saved ? data.positions : arrange(job,1,bed);
  const issue = layoutError(job,positions,bed);
  if (issue) throw Error(issue);
  return {design,settings,positions,job};
}

export function plateKit(design,settings,job,positions,bed,machineIni) {
  const layout = checkedPlate(job,positions,bed);
  const files = {"plate.gingerbread.json":saveLayout(design,settings,positions),"base.stl":meshFor(job,layout,"base")};
  if (machineIni) files["food-printer-reference.ini"] = machineIni;
  if (job.surface.length) {
    for (const layer of job.surface) files["icing/"+layer.ink+".stl"] = meshFor(job,layout,layer.ink);
  }
  layout.layers.forEach((layer,i) => {
    const name = passName(layer,i,settings.tools)+".gcode";
    files["food/"+name] = passCode(layout,i,settings.tools);
    files["air/"+name] = passCode(layout,i,settings.tools,true);
  });
  files["PRINT-ORDER.txt"] = [
    "Elevate Foods · "+pieces[settings.id],
    positions.length+" copies · "+job.part.w.toFixed(1)+" × "+job.part.h.toFixed(1)+" mm each",
    "Food printer bed "+bed.width+" × "+bed.height+" mm. Nozzle 3 mm, nominal bead 3.3 mm.",
    "Set bed zero and register all selected tips to the same physical point. Verify the paste valve and inactive nozzle clearance before dispensing.",
    "Run the numbered air traces to check travel, then the numbered food passes in order on the same registered plate. Each food file uses a single nozzle and prints that material across all copies. If several colors share a tool, change the material manually between passes.",
    "The base and icing STLs share absolute machine coordinates and height. Import them as parts of one object to preserve registration.",
    "The machine INI is the reference profile for the four-head food printer. The numbered direct passes carry this plate’s exact centers, tool assignments and layer counts. For an individual native-size part with a matched PrusaSlicer preset, use the registered single-piece kit.",
    ...layout.layers.map((l,i) => passName(l,i,settings.tools))
  ].join("\n");
  return zip(files);
}
