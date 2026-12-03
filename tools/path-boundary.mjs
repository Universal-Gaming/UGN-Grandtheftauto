import { resolve, relative, isAbsolute, sep } from 'node:path';
// path.relative follows the host filesystem's drive/case conventions on Windows.
export function withinDirectory(parent,target,allowSelf=false) {
  const path=relative(resolve(parent),resolve(target));
  return (allowSelf||path!=='')&&path!=='..'&&!path.startsWith(`..${sep}`)&&!isAbsolute(path);
}
export function samePath(a,b) { return relative(resolve(a),resolve(b))===''; }
