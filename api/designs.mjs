import {get, list, put} from "@vercel/blob";
import {handle} from "../lib/submissions.mjs";
const prefix="showcase-2026-12/designs/";
const path=id=>prefix+id+".json";
async function read(id){
  const blob=await get(path(id),{access:"private"});
  return blob?.statusCode===200 ? await new Response(blob.stream).json() : null;
}
const store={
  read,
  async save(entry){
    try{await put(path(entry.id),JSON.stringify(entry),{access:"private",addRandomSuffix:false,allowOverwrite:false,contentType:"application/json"});}
    catch(err){if(!await read(entry.id))throw err;}
  },
  async list(){
    const rows=[]; let cursor;
    do {
      const page=await list({prefix,cursor,limit:1000});cursor=page.hasMore?page.cursor:undefined;
      for(const item of page.blobs)rows.push({id:item.pathname.slice(prefix.length,-5),createdAt:item.uploadedAt});
    }while(cursor);
    return rows.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  }
};
export default function handler(req,res){return handle(req,res,store);}