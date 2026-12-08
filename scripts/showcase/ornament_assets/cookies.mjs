import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url)),dir=path.resolve(process.argv[2]);
const require=createRequire(path.join(root,'package.json'));
globalThis.ClipperLib=require('./public/vendor/clipper.js');
globalThis.FoodPaths=require('./public/paths.js');
const mod=async p=>import(pathToFileURL(path.join(root,'public','workshop',p+'.js')));
const {newDesign,setCookieTemplate,thickness}=await mod('model');
const {panelSTL}=await mod('files');
const {beadContours}=await mod('planner');
const {printJob,initialSettings}=await mod('plate');
for(const id of ['full','honey','stripes','waves']){
    const d=setCookieTemplate(newDesign(),'classic');
    d.parts.man.cookieFill=id;
    const config=initialSettings(d);
    config.height=100;
    const job=printJob(d,config,{width:450,height:200});
    fs.writeFileSync(path.join(dir,'cookie-'+id+'.stl'),new Uint8Array(panelSTL(job)));
    if(id==='full'){
        const paths=job.surface.flatMap(layer=>layer.paths);
        fs.writeFileSync(path.join(dir,'cookie-icing.stl'),new Uint8Array(panelSTL({...job,region:beadContours(paths)},6,thickness(3))));
    }
    console.log(id,job.part.w,job.part.h,job.region.length,job.bases.length,job.icingCount);
}
