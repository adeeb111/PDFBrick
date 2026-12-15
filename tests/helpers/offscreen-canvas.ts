/* A small OffscreenCanvas for Node tests (round 5, reviewer a): an RGBA buffer with putImageData/getImageData, polygon
   fill and fillRect; convertToBlob gives a fixed tiny real JPEG, so page-to-picture runs. */
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
class Ctx {
  data: Uint8ClampedArray; fillStyle = '#000'; strokeStyle = '#000'; lineWidth = 1; lineJoin = 'miter'; pts: { x: number; y: number }[] = [];
  constructor(public w: number, public h: number) { this.data = new Uint8ClampedArray(w * h * 4); }
  putImageData(img: { data: Uint8ClampedArray; width: number; height: number }, x: number, y: number) {
    for (let r = 0; r < img.height; r++) this.data.set(img.data.subarray(r * img.width * 4, (r + 1) * img.width * 4), ((y + r) * this.w + x) * 4);
  }
  getImageData(x: number, y: number, w: number, h: number) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let r = 0; r < h; r++) out.set(this.data.subarray(((y + r) * this.w + x) * 4, ((y + r) * this.w + x + w) * 4), r * w * 4);
    return { data: out, width: w, height: h };
  }
  beginPath() { this.pts = []; } moveTo(x: number, y: number) { this.pts.push({ x, y }); } lineTo(x: number, y: number) { this.pts.push({ x, y }); } closePath() {}
  fill() { const xs = this.pts.map(p => p.x), ys = this.pts.map(p => p.y); this.fillRect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); }
  stroke() {}
  fillRect(x: number, y: number, w: number, h: number) {
    for (let r = Math.max(0, Math.floor(y)); r < Math.min(this.h, Math.ceil(y + h)); r++) for (let c = Math.max(0, Math.floor(x)); c < Math.min(this.w, Math.ceil(x + w)); c++) { const i = (r * this.w + c) * 4; this.data[i] = 0; this.data[i + 1] = 0; this.data[i + 2] = 0; this.data[i + 3] = 255; }
  }
  drawImage() {}
}
export function installCanvas() {
  (globalThis as any).ImageData = class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} };
  (globalThis as any).OffscreenCanvas = class { ctx: Ctx; constructor(public width: number, public height: number) { this.ctx = new Ctx(width, height); } getContext() { return this.ctx; } async convertToBlob() { return new Blob([JPG]); } };
}
