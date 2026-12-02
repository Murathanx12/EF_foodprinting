// Regression checks for tracing a figure with concave shoulders and two feet.
const assert=require("node:assert/strict");
const F=require("../public/paths.js");
const w=90,h=110;
function maskFor(test){return Uint8Array.from({length:w*h},(_,i)=>Number(test(i%w,Math.floor(i/w))));}
const figure=maskFor((x,y)=>{
  const head=(x-45)**2+(y-17)**2<14**2;
  const body=Math.abs(x-45)<13 && y>26 && y<76;
  const arms=Math.abs(y-(53-.55*Math.abs(x-45)))<5 && Math.abs(x-45)<35;
  const legs=Math.abs(Math.abs(x-45)-.5*(y-65))<6 && y>60 && y<100;
  return head||body||arms||legs;
});
const outline=F.traceMask(figure,w,h);
assert(outline.length>10);
for(const source of [outline,F.builtIn()]){
  const small=F.plan({cell:10},source),large=F.plan({cell:18},source);
  assert(small.paths.length>large.paths.length);
  const air=F.gcode(small,true).split("\n").filter(s=>s.startsWith("G1"));
  assert(air.some(s=>s==="G1 Z6.000 F180")&&air.some(s=>s==="G1 Z5.000 F180"));
  assert(air.every(s=>!s.includes(" E")));
  const food=F.gcode(large).split("\n").filter(s=>s.startsWith("G1"));
  food.forEach((s,i)=>{if(s.endsWith(" F2100")){
    assert.equal(food[i-1],"G1 Z3.500 F180");assert.equal(food[i+1],"G1 Z2.500 F180");
  }});
}
assert.throws(()=>F.traceMask(maskFor((x,y)=>y>20&&y<65&&((x>4&&x<30)||(x>45&&x<70))),w,h),/separate|connected/);
console.log("Upload tracing, metric cells, air trace and absolute lift checks passed.");
