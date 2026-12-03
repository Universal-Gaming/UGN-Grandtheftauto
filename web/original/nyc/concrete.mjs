import * as T from 'three';

// Original, deterministic material: one repeat spans four real metres in the
// road-ribbon UVs. Expansion joints are 15.6 mm wide and about 2 mm deep.
export function createConcreteTextures() {
  if (typeof document === 'undefined') return null;
  const size = 512, count = size * size, height = new Float32Array(count), maps = [];
  const canvases = Array.from({ length: 3 }, () => { const canvas = document.createElement('canvas'); canvas.width = canvas.height = size; return canvas; });
  const contexts = canvases.map(canvas => canvas.getContext('2d')), pixels = contexts.map(ctx => ctx.createImageData(size, size));
  const noise = (x, y) => { let n = Math.imul(x + 9176, 374761393) ^ Math.imul(y + 193, 668265263); n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = y * size + x, p = index * 4, seam = x < 2 || y < 2, fine = noise(x, y), coarse = noise(Math.floor(x / 8), Math.floor(y / 8));
    height[index] = seam ? -.002 : (fine - .5) * .0007;
    const aggregate = fine > .96 ? 14 : fine < .08 ? -9 : (fine - .5) * 9, value = seam ? 76 + fine * 8 : 139 + aggregate + (coarse - .5) * 7;
    pixels[0].data.set([value + 2, value + 1, value - 4, 255], p);
    const roughness = seam ? 242 : 222 + fine * 19; pixels[2].data.set([roughness, roughness, roughness, 255], p);
  }
  const metresPerPixel = 4 / size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]) / (2 * metresPerPixel), dy = (height[(y + 1) % size * size + x] - height[(y + size - 1) % size * size + x]) / (2 * metresPerPixel), norm = Math.hypot(dx, dy, 1);
    pixels[1].data.set([128 - dx / norm * 127, 128 + dy / norm * 127, 128 + 1 / norm * 127, 255], (y * size + x) * 4);
  }
  for (let i = 0; i < 3; i++) {
    contexts[i].putImageData(pixels[i], 0, 0);
    const texture = new T.CanvasTexture(canvases[i]); texture.wrapS = texture.wrapT = T.RepeatWrapping; texture.colorSpace = i ? T.NoColorSpace : T.SRGBColorSpace; texture.anisotropy = 4; maps.push(texture);
  }
  return { color: maps[0], normal: maps[1], roughness: maps[2], dispose() { maps.forEach(texture => texture.dispose()); } };
}
