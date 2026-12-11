// The printable A4 sheet carries four 5 mm squares. Their centers register
// the drawing and the choice row even when a tablet photographs it at an angle.
const markX=[.2,.4,.6,.8],fillNames=["full","honey","waves","stripes"];
function candidates(gray,w,h){
  const n=w*h,dark=new Uint8Array(n),hits=[],hist=new Uint32Array(256);
  for(const v of gray)hist[v]++;
  let sum=0,lo=0,hi=255;
  while(lo<254 && (sum+=hist[lo])<n*.015)lo++;
  sum=0;while(hi>1 && (sum+=hist[hi])<n*.2)hi--;
  const threshold=Math.max(32,Math.min(150,lo+.30*(hi-lo)));
  for(let i=0;i<n;i++)dark[i]=gray[i]<threshold;
  const queue=new Int32Array(n);
  for(let i=0;i<n;i++)if(dark[i]){
    let head=0,tail=1,x0=w,x1=0,y0=h,y1=0,sx=0,sy=0;queue[0]=i;dark[i]=0;
    while(head<tail){
      const at=queue[head++],x=at%w,y=Math.floor(at/w);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);sx+=x;sy+=y;
      for(const pos of [x>0?at-1:-1,x+1<w?at+1:-1,at-w,at+w])if(pos>=0&&pos<n&&dark[pos]){dark[pos]=0;queue[tail++]=pos;}
    }
    const bw=x1-x0+1,bh=y1-y0+1;
    if(tail>=15 && tail<n*.003 && bw>=4 && bh>=4 && bw/bh>.53 && bw/bh<1.9 && tail/(bw*bh)>.63)hits.push({x:sx/tail,y:sy/tail,area:tail});
  }
  return hits;
}
const length=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
function frame(hits,w,h){
  const corners=[[0,0],[w,0],[w,h],[0,h]];
  const near=corners.map(([x,y])=>hits.filter(p=>Math.abs(p.x-x)<w*.52 && Math.abs(p.y-y)<h*.52).sort((a,b)=>Math.hypot((a.x-x)/w,(a.y-y)/h)-Math.hypot((b.x-x)/w,(b.y-y)/h)).slice(0,9));
  let best=1.65,selected=null;
  for(const a of near[0])for(const b of near[1])for(const c of near[2])for(const d of near[3]){
    const ab=length(a,b),bc=length(b,c),cd=length(c,d),da=length(d,a);
    if(Math.min(ab,cd)<w*.32||Math.min(bc,da)<h*.32)continue;
    const side=(ab+cd)/2,tall=(bc+da)/2,expected=side*tall*25/(.86*.86*210*297);
    const errors=[a,b,c,d].map(p=>Math.abs(Math.log(p.area/expected)));
    const ratio=Math.max(side,tall)/Math.min(side,tall);
    const score=errors.reduce((s,x)=>s+x,0)/4+Math.max(...errors)*.5+Math.abs(Math.log(ratio/(297/210)))+.45*(Math.abs(Math.log(ab/cd))+Math.abs(Math.log(bc/da)));
    if(score<best){best=score;selected=[a,b,c,d];}
  }return selected;
}
function project(corners){
  const [a,b,c,d]=corners;
  const dx1=b.x-c.x,dx2=d.x-c.x,dy1=b.y-c.y,dy2=d.y-c.y;
  const dx3=a.x-b.x+c.x-d.x,dy3=a.y-b.y+c.y-d.y;
  const den=dx1*dy2-dx2*dy1,g=(dx3*dy2-dx2*dy3)/den,k=(dx1*dy3-dx3*dy1)/den;
  return (u,v)=>{
    const x=(u-.07)/.86,y=(v-.07)/.86,z=g*x+k*y+1;
    return [((b.x-a.x+g*b.x)*x+(d.x-a.x+k*d.x)*y+a.x)/z,((b.y-a.y+g*b.y)*x+(d.y-a.y+k*d.y)*y+a.y)/z];
  };
}
export function readWorksheet(gray,w,h){
  const corners=frame(candidates(gray,w,h),w,h);
  if(!corners)return null;
  const lum=(x,y)=>gray[Math.min(h-1,Math.max(0,Math.round(y)))*w+Math.min(w-1,Math.max(0,Math.round(x)))];
  // Measure ink against the paper immediately outside each printed circle.
  // A fixed brightness cutoff counts the whole sheet as ink in a shadow.
  const inkLevel=(map,x)=>{
    const paper=Array.from({length:32},(_,i)=>{
      const a=i*Math.PI/16;
      return lum(...map(x+6.5*Math.cos(a)/210,.79+6.5*Math.sin(a)/297));
    }).sort((a,b)=>a-b)[22];
    return paper-Math.max(20,paper*.18);
  };
  let mapper,coverage=0;
  for(let turn=0;turn<4;turn++){
    const map=project(corners.map((_,i)=>corners[(i+turn)%4]));
    let rings=0,support=0;
    for(const x of markX){
      const level=inkLevel(map,x);
      let rays=0;
      for(let i=0;i<24;i++){
        const angle=i*Math.PI/12;
        if([3.25,3.6,4,4.4,4.75].some(r=>lum(...map(x+r*Math.cos(angle)/210,.79+r*Math.sin(angle)/297))<level))rays++;
      }
      if(rays>=10){rings++;support+=rays;}
    }
    const evidence=rings+support/100;
    if(evidence>coverage){mapper=map;coverage=evidence;}
  }
  if(coverage<3)return null;
  const scores=markX.map(x=>{
    const level=inkLevel(mapper,x);
    let count=0,total=0;
    for(let dx=-2.8;dx<=2.81;dx+=.45)for(let dy=-2.8;dy<=2.81;dy+=.45)if(dx*dx+dy*dy<7.84){
      total++;if(lum(...mapper(x+dx/210,.79+dy/297))<level)count++;
    }
    return count/total;
  });
  const ranked=scores.map((score,i)=>({score,i})).sort((a,b)=>b.score-a.score);
  const cookieFill=ranked[0].score>.15&&ranked[0].score-ranked[1].score>.12?fillNames[ranked[0].i]:null;
  const [left,top]=mapper(.13,.45),[right,bottom]=mapper(.87,.45);
  const dw=Math.max(80,Math.min(384,Math.round(Math.hypot(right-left,bottom-top))));
  const dh=Math.round(dw*.465*297/(.74*210)),out=new Uint8Array((dw+4)*(dh+4)).fill(255);
  for(let y=0;y<dh;y++)for(let x=0;x<dw;x++)out[(y+2)*(dw+4)+x+2]=lum(...mapper(.13+.74*(x+.5)/dw,.225+.465*(y+.5)/dh));
  return {gray:out,w:dw+4,h:dh+4,cookieFill};
}
