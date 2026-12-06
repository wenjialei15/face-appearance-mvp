export type Point = { x: number; y: number };
export type Face = { points: Point[]; rotation?: number[] };
export type Rect = { x: number; y: number; width: number; height: number };

export function capture(source: HTMLVideoElement | ImageBitmap, canvas: HTMLCanvasElement, limit = 960) {
  const width = 'videoWidth' in source ? source.videoWidth : source.width;
  const height = 'videoHeight' in source ? source.videoHeight : source.height;
  const scale = Math.min(1, limit / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export function bounds(points: Point[]): Rect {
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function sample(image: ImageData, rect: Rect, step = 2, ellipse = false) {
  const pixels: { luma: number; red: number; saturation: number; g: number; b: number; r: number }[] = [];
  for (let y = Math.max(0, Math.ceil(rect.y)); y < Math.min(image.height, rect.y + rect.height); y += step) {
    for (let x = Math.max(0, Math.ceil(rect.x)); x < Math.min(image.width, rect.x + rect.width); x += step) {
      if (ellipse && ((x - rect.x) / rect.width * 2 - 1) ** 2 + ((y - rect.y) / rect.height * 2 - 1) ** 2 > 1) continue;
      const index = (y * image.width + x) * 4;
      const [r, g, b] = [image.data[index], image.data[index + 1], image.data[index + 2]];
      const max = Math.max(r, g, b);
      pixels.push({
        r, g, b,
        luma: 0.213 * r + 0.715 * g + 0.072 * b,
        red: Math.log((r + 8) / (g + 8)),
        saturation: (max - Math.min(r, g, b)) / Math.max(1, max),
      });
    }
  }
  return pixels;
}

export function quantile(values: number[], fraction: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * fraction)] ?? 0;
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const oval = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

export const asset = (path: string) => new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI).href;
