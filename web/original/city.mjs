export const buildings = Array.from({length:36},(_,i)=>({x:(i%6-3)*40+20,z:(Math.floor(i/6)-3)*40+20,w:24,d:24,h:12+(i*17%43)}));
export function blocked(x,z,r=0.6){return Math.abs(x)>118-r||Math.abs(z)>118-r||buildings.some(b=>Math.abs(x-b.x)<b.w/2+r&&Math.abs(z-b.z)<b.d/2+r)}
export function move(p,dx,dz,r){if(!blocked(p.x+dx,p.z,r))p.x+=dx;if(!blocked(p.x,p.z+dz,r))p.z+=dz;return p}
export function toggle(s){if(s.driving){for(const d of [-3,3]){const x=s.car.x+d,z=s.car.z;if(!blocked(x,z)){s.player={x,z};s.driving=false;s.speed=0;break}}}else if(Math.hypot(s.player.x-s.car.x,s.player.z-s.car.z)<4){s.driving=true}return s}
