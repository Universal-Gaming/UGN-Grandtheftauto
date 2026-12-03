import { finitePoint } from '../adapters/renderer-adapter.mjs';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function findRoute(graph,start,end,mode='pedestrian') {
  if(!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || graph.nodes.length>100000 || graph.edges.length>500000 || !finitePoint(start) || !finitePoint(end)) return {ok:false,code:'invalid',message:'Invalid road graph or endpoints.'};
  const nodes=new Map();
  for(const n of graph.nodes){if(typeof n.id!=='string'||!finitePoint(n)||nodes.has(n.id))return {ok:false,code:'invalid',message:'Invalid road node.'};nodes.set(n.id,n);}
  const nearest=p=>[...nodes.values()].reduce((a,b)=>!a||distance(p,b)<distance(p,a)?b:a,null),from=nearest(start),to=nearest(end);
  if(!from||!to||distance(start,from)>40||distance(end,to)>40)return {ok:false,code:'off-network',message:'Destination is outside the road network.'};
  const adjacency=new Map([...nodes.keys()].map(id=>[id,[]]));
  for(const e of graph.edges){if(!nodes.has(e.from)||!nodes.has(e.to)||e.modes&&!Array.isArray(e.modes))return {ok:false,code:'invalid',message:'Invalid road edge.'};if(e.closed||e.modes&&!e.modes.includes(mode))continue;const cost=distance(nodes.get(e.from),nodes.get(e.to));adjacency.get(e.from).push({id:e.to,cost});if(e.oneWay===false)adjacency.get(e.to).push({id:e.from,cost});}
  const open=new Set([from.id]),g=new Map([[from.id,0]]),parent=new Map();
  while(open.size){let current;for(const id of open)if(current===undefined||(g.get(id)+distance(nodes.get(id),to))<(g.get(current)+distance(nodes.get(current),to)))current=id;
    if(current===to.id){const path=[to];while(parent.has(current)){current=parent.get(current);path.unshift(nodes.get(current));}return {ok:true,value:{points:path.map(n=>({x:n.x,y:n.y??0,z:n.z})),distance:g.get(to.id),startOffset:distance(start,from),endOffset:distance(end,to)}};}
    open.delete(current);for(const edge of adjacency.get(current)){const cost=g.get(current)+edge.cost;if(cost<(g.get(edge.id)??Infinity)){g.set(edge.id,cost);parent.set(edge.id,current);open.add(edge.id);}}
  }
  return {ok:false,code:'no-route',message:'No compatible route through the open roads.'};
}
export function createNavigation(adapter){
  const state={waypoint:null,route:[],status:'No destination',distance:null,travelDistance:null};let origin=null,lastMode=null;
  function update(position,mode='pedestrian'){
    if(!state.waypoint||!finitePoint(position))return state;
    state.distance=distance(position,state.waypoint);
    if(state.distance<4){state.status='Arrived';state.route=[];state.travelDistance=0;return state;}
    const world=adapter.world();if(!world.ok||!world.value.graph){state.route=[];state.travelDistance=null;state.status='Road graph unavailable · GPS disabled';return state;}
    if(!origin||distance(position,origin)>5||mode!==lastMode){const result=findRoute(world.value.graph,position,state.waypoint,mode);origin={...position};lastMode=mode;state.route=result.ok?result.value.points:[];state.travelDistance=result.ok?result.value.distance:null;state.status=result.ok?'Road route':result.message;}
    return state;
  }
  return {state,setWaypoint(p){if(!finitePoint(p))return {ok:false,message:'Invalid waypoint.'};state.waypoint={x:p.x,y:p.y??0,z:p.z};origin=null;state.status='Destination selected';return {ok:true};},update,clear(){state.waypoint=null;state.route=[];state.distance=null;state.travelDistance=null;state.status='No destination';origin=null;}};
}
