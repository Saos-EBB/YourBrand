const fs=require('fs');
try{
const inp=JSON.parse(fs.readFileSync(process.argv[2]));
const nodes=inp.nodes||inp.fileNodes, edges=inp.edges||inp.fileLevelEdges, layers=inp.layers||[];
const ids=new Set(nodes.map(n=>n.id));
const fin={},fout={};nodes.forEach(n=>{fin[n.id]=new Set();fout[n.id]=new Set();});
const adj={};const etypes={};
for(const e of edges){if(!ids.has(e.source)||!ids.has(e.target)||e.source===e.target)continue;
 fin[e.target].add(e.source);fout[e.source].add(e.target);etypes[e.type]=(etypes[e.type]||0)+1;
 if(e.type==='imports'||e.type==='calls'){(adj[e.source]=adj[e.source]||new Set()).add(e.target);}}
const by=id=>nodes.find(n=>n.id===id);
const rank=(m,k)=>nodes.map(n=>({id:n.id,[k]:m[n.id].size,name:n.name})).sort((a,b)=>b[k]-a[k]).slice(0,25);
const fo=nodes.map(n=>fout[n.id].size).sort((a,b)=>b-a), fi=nodes.map(n=>fin[n.id].size).sort((a,b)=>a-b);
const top10=fo[Math.floor(fo.length*0.1)], low25=fi[Math.floor(fi.length*0.25)];
const EP=/^(index|main|app|server|mod|wsgi|asgi|run|__main__|manage|layout)\.(ts|js|tsx|py|rs|go)$/;
const cand=nodes.map(n=>{let s=0;const p=n.filePath||'';const d=p.split('/').length;
 if(n.type==='document'){if(p==='README.md')s+=5;else if(d===1&&p.endsWith('.md'))s+=2;}
 else if(n.type==='file'){if(EP.test(n.name))s+=3;if(d<=3)s+=1;if(fout[n.id].size>=top10&&top10>0)s+=1;if(fin[n.id].size<=low25)s+=1;}
 return {id:n.id,score:s,name:n.name,summary:n.summary};}).sort((a,b)=>b.score-a.score).slice(0,8);
function bfs(start){const order=[start],depth={[start]:0};for(let i=0;i<order.length;i++){for(const t of adj[order[i]]||[]){if(!(t in depth)){depth[t]=depth[order[i]]+1;order.push(t);}}}
 const bd={};for(const k of order)(bd[depth[k]]=bd[depth[k]]||[]).push(k);return {startNode:start,order,depthMap:depth,byDepth:bd};}
const starts=['file:backend/src/main.ts','file:frontend/app/layout.tsx'].filter(x=>ids.has(x));
const cat=t=>({document:'documentation',service:'infrastructure',pipeline:'infrastructure',resource:'infrastructure',table:'data',schema:'data',endpoint:'data',config:'config'}[t]);
const nc={documentation:[],infrastructure:[],data:[],config:[]};
nodes.forEach(n=>{const c=cat(n.type);if(c)nc[c].push({id:n.id,name:n.name,type:n.type,summary:n.summary});});
// clusters
const ek=(a,b)=>a+'|'+b;const es=new Set();edges.forEach(e=>es.add(ek(e.source,e.target)));
const clusters=[];const used=new Set();
for(const e of edges){if(e.source<e.target&&es.has(ek(e.target,e.source))&&!used.has(e.source)&&!used.has(e.target)){
 const c=[e.source,e.target];for(const n of nodes){if(c.length>=5)break;if(c.includes(n.id))continue;
  const k=c.filter(m=>es.has(ek(n.id,m))||es.has(ek(m,n.id))).length;if(k>=2)c.push(n.id);}
 c.forEach(x=>used.add(x));let ec=0;for(const a of c)for(const b of c)if(es.has(ek(a,b)))ec++;clusters.push({nodes:c,edgeCount:ec});}}
clusters.sort((a,b)=>b.edgeCount-a.edgeCount);
const idx={};nodes.forEach(n=>idx[n.id]={name:n.name,type:n.type,summary:n.summary});
fs.writeFileSync(process.argv[3],JSON.stringify({scriptCompleted:true,edgeTypes:etypes,entryPointCandidates:cand,fanInRanking:rank(fin,'fanIn'),fanOutRanking:rank(fout,'fanOut'),
 bfsTraversals:starts.map(bfs),nonCodeFiles:nc,clusters:clusters.slice(0,10),layers:{count:layers.length,list:layers},nodeSummaryIndex:idx,totalNodes:nodes.length,totalEdges:edges.length},null,1));
}catch(e){console.error(e);process.exit(1);}
