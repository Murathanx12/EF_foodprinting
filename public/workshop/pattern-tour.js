// Join the clipped lattice to its rim and walk each connected component as
// a closed tour. Repeated segments share the dose of a single bead.
export function patternTours(paths,canSwitch){
  const nodes=[],bins=new Map(),byPoint=new Map(),segments=[];
  const bin=v=>Math.floor(v/5);
  function node(point){
    const key=point.join(",");
    if(byPoint.has(key))return byPoint.get(key);
    const id=nodes.length;nodes.push({point,links:[]});byPoint.set(key,id);
    const cell=bin(point[0])+","+bin(point[1]);
    if(!bins.has(cell))bins.set(cell,[]);
    bins.get(cell).push(id);return id;
  }
  for(const path of paths){
    const ids=path.map(node);
    for(let i=1;i<ids.length;i++)if(ids[i-1]!==ids[i])segments.push([ids[i-1],ids[i]]);
  }
  const seen=new Set();
  function link(a,b){
    if(a===b)return;
    const key=a<b?a+","+b:b+","+a;
    if(seen.has(key))return;
    seen.add(key);
    const edge={a,b,visits:1,left:1};
    nodes[a].links.push(edge);nodes[b].links.push(edge);
  }
  // Clipping can end a line in the middle of a perimeter segment.
  const epsilon=.004;
  for(const [a,b] of segments){
    const [x,y]=nodes[a].point,[u,v]=nodes[b].point,dx=u-x,dy=v-y,len=dx*dx+dy*dy;
    const splits=[[0,a],[1,b]];
    for(let i=bin(Math.min(x,u)-epsilon);i<=bin(Math.max(x,u)+epsilon);i++){
      for(let j=bin(Math.min(y,v)-epsilon);j<=bin(Math.max(y,v)+epsilon);j++){
        for(const id of bins.get(i+","+j)||[]){
          if(id===a||id===b)continue;
          const [px,py]=nodes[id].point,t=((px-x)*dx+(py-y)*dy)/len;
          if(t>0&&t<1&&Math.hypot(px-x-t*dx,py-y-t*dy)<epsilon)splits.push([t,id]);
        }
      }
    }
    splits.sort((m,n)=>m[0]-n[0]);for(let i=1;i<splits.length;i++)link(splits[i-1][1],splits[i][1]);
  }
  const visited=new Set(),tours=[];
  for(let root=0;root<nodes.length;root++){
    if(visited.has(root)||!nodes[root].links.length)continue;
    const order=[root],parents=new Map(),odd=new Set();
    visited.add(root);
    for(let i=0;i<order.length;i++){
      const id=order[i],links=nodes[id].links;
      if(links.length%2)odd.add(id);
      for(const edge of links){
        const next=edge.a===id?edge.b:edge.a;
        if(!visited.has(next)){visited.add(next);parents.set(next,edge);order.push(next);}
      }
    }
    // Duplicate only the tree edges needed to make every degree even.
    for(let i=order.length-1;i>0;i--){
      const id=order[i];if(!odd.has(id))continue;
      const edge=parents.get(id),parent=edge.a===id?edge.b:edge.a;
      edge.visits=edge.left=2;
      if(odd.has(parent))odd.delete(parent);else odd.add(parent);
    }
    const start=order.find(id=>canSwitch(nodes[id].point))??root;
    const stack=[{id:start}],circuit=[];
    while(stack.length){
      const {id}=stack.at(-1),edge=nodes[id].links.find(e=>e.left>0);
      if(!edge){circuit.push(stack.pop());continue;}
      edge.left--;stack.push({id:edge.a===id?edge.b:edge.a,edge});
    }
    circuit.reverse();
    const used=new Set(),rates=circuit.slice(1).map(({edge})=>{
      if(edge.visits===1)return 1;
      const rate=used.has(edge)?.2:.8;used.add(edge);return rate;
    });
    tours.push({path:circuit.map(n=>nodes[n.id].point),rates});
  }
  return tours;
}
