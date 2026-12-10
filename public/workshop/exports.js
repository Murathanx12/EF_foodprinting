import {download} from "./files.js";
import {flat} from "./render.js";

function filenamePart(value) {
  return Array.from(String(value || "").normalize("NFC")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-").replace(/^-+|-+$/g, "")).slice(0, 32).join("");
}

export function exportStem(name, design, piece, job, id) {
  const settings=design.parts?.[piece];
  const shape=piece==="man" ? design.shapeSource || settings?.preset || (design.outline ? "custom" : "gingerbread") : piece;
  const fill=settings?.cookieFill || settings?.pattern || "solid";
  const inks=Array.from(new Set(job.surface.map(layer=>layer.ink))).filter(ink=>ink!=="dough").sort();
  return [filenamePart(name)||"Guest",filenamePart(shape)||"piece",filenamePart(fill)||"solid",
    ["dough",...inks].map(filenamePart).join("-"),id].join("_");
}

export function exportFilename(stem, extension) {
  return stem+"_"+crypto.randomUUID()+"."+extension;
}

export async function downloadCookiePNG(job, stem) {
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  flat(svg,job);
  svg.setAttribute("width","1024");
  svg.setAttribute("height","1024");
  const source=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:"image/svg+xml"}));
  try {
    const image=new Image();
    image.src=source;
    await image.decode();
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=1024;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,1024,1024);
    ctx.drawImage(image,0,0);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if (!png) throw Error("Could not download the picture. Try again.");
    download(exportFilename(stem,"png"),png);
  } finally {
    URL.revokeObjectURL(source);
  }
}
