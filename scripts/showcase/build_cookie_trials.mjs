// Build the December workshop's supervised travel-valve trials from Studio geometry.
import {createRequire} from "node:module";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {resolve} from "node:path";

const require = createRequire(import.meta.url);
globalThis.ClipperLib = require("../../public/vendor/clipper.js");
globalThis.FoodPaths = require("../../public/paths.js");
const {geometry, newDesign, setCookieTemplate} = await import("../../public/workshop/model.js");
const {initialSettings, readBed} = await import("../../public/workshop/plate.js");
const {item, mixedMesh, objectError, transform} = await import("../../public/workshop/mixed-plate.js");
const {reachableError, toolOffsets} = await import("../../public/workshop/complete-code.js");
const ini = await readFile(new URL("../../public/workshop/machine.ini", import.meta.url), "utf8");
const bed = readBed(ini);
const offsets = toolOffsets(ini);
const center = [225, 100];
const emptyTool = 2;
const height = 120;
const mm = n => Number(n.toFixed(3));
const eUnits = n => Number(n.toFixed(5));
const recipes = [
  ["01-Lines", "stripes", false],
  ["02-Waves", "waves", false],
  ["03-Honeycomb", "honey", false],
  ["04-Full", "full", false],
  ["05-Iced", "full", true],
];

function buildTrial(name, pattern, iced) {
  const design = setCookieTemplate(newDesign(), iced ? "classic" : "blank");
  design.parts.man.cookieFill = pattern;
  if (iced) {
    const {w,h} = geometry(design, "man");
    // Separate the smile from both eye beads with the 3 mm paste nozzle.
    const mouth = design.parts.man.strokes.find(({points}) =>
      points.every(([,y]) => y < .26*h) &&
      points.some(([x]) => x < w/2) && points.some(([x]) => x > w/2));
    if (!mouth) throw Error("The classic gingerbread smile is missing.");
    mouth.points = mouth.points.map(([x,y]) => [x, y+2.5*h/height]);
    // Shorten the four cuff strokes so a spreading bead can stay on the cookie.
    for (const stroke of design.parts.man.strokes) {
      const count = stroke.points.length;
      const cx = stroke.points.reduce((s,[x]) => s+x,0)/count;
      if (Math.abs(cx-w/2) < w*.2) continue;
      const cy = stroke.points.reduce((s,[,y]) => s+y,0)/count;
      const ankleInset = cy > .7*h ? 2*h/height : 0;
      stroke.points = stroke.points.map(([x,y]) => [
        cx+.60*(x-cx) + Math.sign(w/2-cx)*ankleInset,
        cy+.60*(y-cy) + ankleInset
      ]);
    }
  }
  const settings = {...initialSettings(design), height, base: 3, icing: iced ? 1 : 0,
    tools: {dough: 0, white: 1, red: 1, green: 1}};
  const cookie = item(design, settings, name, center, 0, bed);
  const issue = objectError([cookie], bed) || reachableError([cookie], bed, offsets);
  if (issue) throw Error(issue);
  const code = [
    "; ElevateFoods supervised travel-valve test | " + name + " | 120 mm tall",
    "; T0 dough, " + (iced ? "T1 white icing, " : "") + "T2 EMPTY, independent nozzle mode (sync OFF).",
    "; Before running: preselect empty T2 at the panel, observe loaded heads rise/close, leave T2 selected for homing.",
    "; Verify return to the same XY and switching clearance on the actual machine.",
    "; Prime each loaded syringe to a steady bead at the panel before starting.",
    "; Main Z moves the bed. T selection is the proposed nozzle lift. No E commands on T2.",
    "; Panel print speed 20, extrusion rate 0.2; heat is set by operator.",
    "; Bed 450 x 200; physical cookie center X225 Y100; 3 mm tip.",
    "G28", "G1 Z5 F5000", "G21", "G90", "M82", "G92 E0", "T2", "M107"
  ];
  let active = emptyTool;
  let strokes = 0;
  const retractedTools = new Set();
  const inBed = ([x,y]) => x >= 0 && x <= bed.width && y >= 0 && y <= bed.height;
  for (const layer of cookie.job.layers) {
    const tool = settings.tools[layer.ink];
    const [dx,dy] = offsets[tool];
    const clear = mm(Math.max(5, layer.z + 2));
    code.push("; Layer Z" + mm(layer.z) + " | " + layer.ink + " T" + tool);
    for (const path of layer.paths) {
      const mapped = transform(path, cookie, bed).map(([x,y]) => [mm(x-dx), mm(bed.height-y-dy)]);
      const pts = [];
      for (const p of mapped) {
        if (!pts.length || Math.hypot(p[0]-pts.at(-1)[0],p[1]-pts.at(-1)[1]) > .035) pts.push(p);
      }
      if (pts.length < 2) continue;
      if (!pts.every(inBed)) throw Error("Carriage outside tray");
      const [x,y] = pts[0];
      // The spare also has a real offset and can descend at either end of the transfer.
      for (const p of [pts[0], pts.at(-1)]) {
        if (!inBed([p[0]+offsets[emptyTool][0], p[1]+offsets[emptyTool][1]])) {
          throw Error("Empty nozzle outside tray at tool change");
        }
      }
      code.push("G1 Z" + clear + " F7800");
      if (active !== emptyTool) code.push("T" + emptyTool);
      code.push("G1 X" + x + " Y" + y + " F7800", "T" + tool, "G92 E0",
        "G1 Z" + mm(layer.z) + " F7800");
      let e = 0;
      if (retractedTools.has(tool)) {
        code.push("G1 E5 F2400");
        e = 5;
      }
      code.push("G1 F4200");
      for (let i=1; i<pts.length; i++) {
        const [px,py] = pts[i-1], [nx,ny] = pts[i];
        e += Math.hypot(nx-px, ny-py) * 1.004 * (layer.flowScale ?? 1);
        code.push("G1 X" + nx + " Y" + ny + " E" + eUnits(e));
      }
      // The feed resumes 5 units on the same syringe when it is next used.
      code.push("G92 E0", "G1 E-5 F2400", "G92 E0");
      retractedTools.add(tool);
      strokes++;
      active = tool;
    }
  }
  code.push("G1 Z" + mm(Math.max(6,cookie.job.layers.at(-1).z+2)) + " F7800",
    "T" + emptyTool, "G28 X0", "M84", "");
  return {code: code.join("\r\n"), stl: mixedMesh([cookie], bed, "complete"), strokes};
}

const directory = process.argv[2];
if (!directory) throw Error("Supply the output folder for the workshop G-codes and matching STLs.");
const files = recipes.map(([name,pattern,iced]) => ({name, ...buildTrial(name,pattern,iced)}));
await mkdir(directory, {recursive:true});
for (const {name,code,stl,strokes} of files) {
  await writeFile(resolve(directory, name + ".gcode"), code, "ascii");
  await writeFile(resolve(directory, name + ".stl"), stl);
  console.log(name, strokes, "deposition strokes");
}
