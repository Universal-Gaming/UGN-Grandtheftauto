import { worldToProjected } from './coordinates.mjs';
import { validateSurfaceLayer } from './surfaces.mjs';

export class TileStream {
  constructor(manifest, { manifestUrl, assetBaseUrl, fetcher = globalThis.fetch, onLoad = async tile => ({ tile }), onUnload = () => {}, onState = () => {}, concurrency = 3, maxResidentTiles = 25, memoryBudgetBytes = 128 * 1024 ** 2 } = {}) {
    if (manifest.tileSize !== 256 || manifest.projection !== 'EPSG:32618') throw new Error('Unsupported NYC tile coordinate system.');
    this.manifest = manifest; this.baseUrl = new URL(assetBaseUrl || '.', manifestUrl).href; this.fetcher = fetcher.bind(globalThis);
    this.onLoad = onLoad; this.onUnload = onUnload; this.onState = onState;
    this.concurrency = concurrency; this.maxResidentTiles = maxResidentTiles; this.memoryBudgetBytes = memoryBudgetBytes;
    this.tiles = new Map(); this.grid = new Map(); this.pending = []; this.inFlight = 0; this.disposed = false;
    this.residents = new Set(); this.ownerGrid = new Map(); this.lastDemandKey = null;
    this.downloadedBytes = 0; this.residentBytes = 0; this.errors = []; this.lastPosition = null; this.desired = new Set();
    for (const metadata of manifest.tiles) {
      const n = metadata.n ?? metadata.z;
      if (!metadata.id || !Number.isInteger(metadata.x) || !Number.isInteger(n) || !Array.isArray(metadata.bounds)) throw new Error('Invalid NYC tile inventory.');
      const record = { metadata, status: 'unloaded', value: null, data: null, promise: null, controller: null, bytes: 0, lastUsed: 0, error: null };
      if (this.tiles.has(metadata.id)) throw new Error(`Duplicate tile id ${metadata.id}`);
      this.tiles.set(metadata.id, record); this.grid.set(`${metadata.x}_${n}`, record);
      const b = metadata.featureBounds;
      if (b) {
        const minX = Math.floor((manifest.origin.easting + b[0]) / 256), maxX = Math.floor((manifest.origin.easting + b[2]) / 256), minN = Math.floor((manifest.origin.northing - b[3]) / 256), maxN = Math.floor((manifest.origin.northing - b[1]) / 256);
        for (let x = minX; x <= maxX; x++) for (let n = minN; n <= maxN; n++) { const key = `${x}_${n}`; if (!this.ownerGrid.has(key)) this.ownerGrid.set(key, new Set()); this.ownerGrid.get(key).add(record); }
      }
    }
  }
  tileAt(position) {
    const p = worldToProjected(position, this.manifest.origin), size = this.manifest.tileSize;
    return this.grid.get(`${Math.floor(p.easting / size)}_${Math.floor(p.northing / size)}`) ?? null;
  }
  coverageAt(position) {
    const record = this.tileAt(position);
    return record ? { id: record.metadata.id, status: record.status, available: true, ready: record.status === 'ready', error: record.error } : { id: null, status: 'unavailable', available: false, ready: false, error: 'No generated geographic tile covers this coordinate.' };
  }
  request(id, priority = 0) {
    if (this.disposed) return Promise.reject(new Error('World stream is disposed.'));
    const record = this.tiles.get(id);
    if (!record) return Promise.reject(new Error(`Tile ${id} has no generated source data.`));
    record.lastUsed = Date.now();
    if (record.status === 'ready') return Promise.resolve(record.value);
    if (record.promise) return record.promise;
    if (record.status === 'error') return Promise.reject(new Error(record.error));
    record.status = 'queued'; this.onState(record);
    record.promise = new Promise((resolve, reject) => this.pending.push({ record, priority, resolve, reject }));
    this.pending.sort((a, b) => a.priority - b.priority); this._pump();
    return record.promise;
  }
  _pump() {
    while (!this.disposed && this.inFlight < this.concurrency && this.pending.length) {
      const job = this.pending.shift(); this.inFlight++;
      this._load(job.record).then(value => { job.record.promise = null; job.resolve(value); }, error => { job.record.promise = null; job.reject(error); }).finally(() => {
        this.inFlight--; this._evict(); this._pump();
      });
    }
  }
  async _readAsset(metadata, signal) {
      const compressed = typeof DecompressionStream === 'function' && metadata.compressed?.encoding === 'gzip' ? metadata.compressed : null;
      const url = new URL(compressed?.url ?? metadata.url, this.baseUrl);
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Tile hosting must use HTTP or HTTPS.');
      const response = await this.fetcher(url.href, { signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      let buffer = await response.arrayBuffer();
      this.downloadedBytes += buffer.byteLength;
      if (compressed) {
        if (compressed.bytes && buffer.byteLength !== compressed.bytes) throw new Error('Compressed tile byte length differs from manifest.');
        if (compressed.sha256) {
          const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))].map(v => v.toString(16).padStart(2, '0')).join('');
          if (hash !== compressed.sha256) throw new Error('Compressed tile SHA-256 differs from manifest.');
        }
        buffer = await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }
      if (metadata.bytes && buffer.byteLength !== metadata.bytes) throw new Error('Tile byte length differs from its manifest.');
      if (metadata.sha256) {
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))].map(v => v.toString(16).padStart(2, '0')).join('');
        if (hash !== metadata.sha256) throw new Error('Tile SHA-256 differs from its manifest.');
      }
      return { data: JSON.parse(new TextDecoder().decode(buffer)), bytes: buffer.byteLength };
  }
  async _load(record) {
    record.status = 'loading'; record.error = null; record.controller = new AbortController(); this.onState(record);
    try {
      const signal = record.controller.signal;
      const [primary, surfaceAsset] = await Promise.all([this._readAsset(record.metadata, signal), record.metadata.surfaces ? this._readAsset(record.metadata.surfaces, signal) : null]);
      const tile = primary.data;
      if (tile.id !== record.metadata.id) throw new Error('Tile identifier differs from its manifest.');
      if (surfaceAsset) tile.surfaces = validateSurfaceLayer(surfaceAsset.data, tile.id);
      const value = await this.onLoad(tile, record.metadata);
      if (this.disposed) { this.onUnload(value, record.metadata); throw new Error('World stream was disposed.'); }
      record.value = value; record.data = tile; record.bytes = primary.bytes + (surfaceAsset?.bytes ?? 0) + (value.estimatedBytes || 0);
      record.lastResidentBytes = record.bytes;
      this.residentBytes += record.bytes; record.status = 'ready'; record.lastUsed = Date.now(); this.onState(record);
      this.residents.add(record);
      return value;
    } catch (error) {
      record.controller?.abort();
      record.status = error.name === 'AbortError' ? 'unloaded' : 'error';
      record.error = `${record.metadata.id}: ${error.message}`;
      if (record.status === 'error') this.errors.push({ id: record.metadata.id, message: record.error, at: new Date().toISOString() });
      this.onState(record); throw error;
    } finally { record.controller = null; }
  }
  desiredAt(position, distance = 384, direction = null) {
    const center = worldToProjected(position, this.manifest.origin), size = this.manifest.tileSize, radius = Math.max(1, Math.ceil(distance / size));
    const x = Math.floor(center.easting / size), n = Math.floor(center.northing / size), found = new Map();
    for (let dx = -radius; dx <= radius; dx++) for (let dn = -radius; dn <= radius; dn++) {
      const record = this.grid.get(`${x + dx}_${n + dn}`);
      if (record) found.set(record.metadata.id, record);
    }
    // Owner tiles retain complete features. A feature bounding box can extend
    // over a tile boundary, so its owner must be resident before that edge is seen.
    for (let dx = -radius; dx <= radius; dx++) for (let dn = -radius; dn <= radius; dn++) for (const record of this.ownerGrid.get(`${x + dx}_${n + dn}`) ?? []) {
      const b = record.metadata.featureBounds;
      if (position.x + distance >= b[0] && position.x - distance <= b[2] && position.z + distance >= b[1] && position.z - distance <= b[3]) found.set(record.metadata.id, record);
    }
    const sorted = [...found.values()].map(record => {
      const b = record.metadata.bounds, dx = (b[0] + b[2]) / 2 - position.x, dz = (b[1] + b[3]) / 2 - position.z;
      const forward = direction ? (dx * direction.x + dz * direction.z) / (Math.hypot(dx, dz) || 1) : 0;
      return { record, priority: Math.hypot(dx, dz) - Math.max(0, forward) * size * .75 };
    }).sort((a, b) => a.priority - b.priority);
    const current = this.tileAt(position);
    sorted.sort((a, b) => Number(b.record === current) - Number(a.record === current) || a.priority - b.priority);
    const chosen = []; let budget = 0;
    for (const item of sorted) {
      const estimated = item.record.lastResidentBytes || item.record.metadata.estimatedResidentBytes || Math.max(65536, ((item.record.metadata.bytes || 65536) + (item.record.metadata.surfaces?.bytes ?? 0)) * 12);
      if (chosen.length && budget + estimated > this.memoryBudgetBytes || chosen.length >= this.maxResidentTiles) continue;
      chosen.push(item); budget += estimated;
    }
    return chosen;
  }
  async ensure(position, distance = 384, direction = null) {
    if (!this.tileAt(position)) throw new Error('Requested location has no generated geographic coverage.');
    this.lastPosition = { ...position }; this.lastDemandKey = null;
    const desired = this.desiredAt(position, distance, direction); this.desired = new Set(desired.map(item => item.record.metadata.id));
    const current = this.tileAt(position); this.desired.add(current.metadata.id);
    const results = await Promise.allSettled(desired.map(item => this.request(item.record.metadata.id, item.record === current ? -1 : item.priority)));
    if (current.status !== 'ready') throw new Error(current.error || 'Current geographic tile did not load.');
    this._evict(); return results;
  }
  update(position, distance, direction) {
    this.lastPosition = { ...position };
    const demandKey = `${Math.floor(position.x / 32)}_${Math.floor(position.z / 32)}_${Math.ceil(distance / 32)}_${direction ? Math.round(Math.atan2(direction.x, direction.z) * 4 / Math.PI) : 0}`;
    if (demandKey === this.lastDemandKey) return;
    this.lastDemandKey = demandKey;
    const desired = this.desiredAt(position, distance, direction); this.desired = new Set(desired.map(item => item.record.metadata.id));
    const current = this.tileAt(position); if (current) this.desired.add(current.metadata.id);
    for (const item of desired) this.request(item.record.metadata.id, item.record === current ? -1 : item.priority).catch(() => {});
    this._evict();
  }
  _evict() {
    const ready = [...this.residents];
    const current = this.lastPosition && this.tileAt(this.lastPosition);
    ready.sort((a, b) => Number(this.desired.has(a.metadata.id)) - Number(this.desired.has(b.metadata.id)) || a.lastUsed - b.lastUsed);
    let count = ready.length;
    for (const record of ready) {
      if (record === current) continue;
      const unwanted = !this.desired.has(record.metadata.id);
      if (!unwanted && count <= this.maxResidentTiles && this.residentBytes <= this.memoryBudgetBytes) continue;
      this.unload(record.metadata.id); count--;
    }
  }
  unload(id) {
    const record = this.tiles.get(id); if (!record || record.status !== 'ready') return false;
    this.onUnload(record.value, record.metadata); this.residentBytes -= record.bytes;
    this.residents.delete(record);
    record.value = null; record.data = null; record.bytes = 0; record.status = 'unloaded'; this.onState(record); return true;
  }
  retry(id) { const record = this.tiles.get(id); if (record?.status === 'error') { record.status = 'unloaded'; record.error = null; } return this.request(id); }
  snapshot() {
    return { downloadedBytes: this.downloadedBytes, residentBytes: this.residentBytes, budgetBytes: this.memoryBudgetBytes, residentTiles: this.residents.size, totalAvailableTiles: this.tiles.size, queuedTiles: this.pending.length, activeRequests: this.inFlight, tiles: [...this.tiles.values()].filter(r => r.status !== 'unloaded').map(r => ({ id: r.metadata.id, status: r.status, bytes: r.bytes, error: r.error })), errors: [...this.errors] };
  }
  dispose() {
    this.disposed = true;
    for (const job of this.pending.splice(0)) { job.record.status = 'unloaded'; job.reject(new Error('World stream disposed.')); }
    for (const record of this.tiles.values()) { record.controller?.abort(); this.unload(record.metadata.id); }
  }
}
