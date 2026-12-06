import { distance, quantile, sample, type Face, type Point } from './frame';
import { uncertain, type Result } from './result';

const between = (a: Point, b: Point, ratio: number) => ({
  x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio,
});

export function skinRegions(image: ImageData, { points }: Face) {
  const width = distance(points[234], points[454]);
  const regions = [
    { name: '额头', center: between(points[10], points[168], .43), width: .30, height: .17 },
    { name: '画面右侧脸颊', center: between(points[50], points[101], .35), width: .18, height: .15 },
    { name: '画面左侧脸颊', center: between(points[280], points[330], .35), width: .18, height: .15 },
  ];
  return regions.map(region => {
    const w = region.width * width;
    const h = region.height * width;
    const pixels = sample(image, { x: region.center.x - w / 2, y: region.center.y - h / 2, width: w, height: h }, 2, true);
    const luma = pixels.map(pixel => pixel.luma);
    const median = quantile(luma, .5);
    return {
      name: region.name, pixels, median,
      spread: quantile(luma, .9) - quantile(luma, .1),
      red: quantile(pixels.map(pixel => pixel.red), .5),
      saturation: quantile(pixels.map(pixel => pixel.saturation), .5),
      blue: quantile(pixels.map(pixel => Math.log((pixel.b + 8) / (pixel.g + 8))), .5),
    };
  });
}

export function foreheadObstructed(regions: ReturnType<typeof skinRegions>) {
  const [forehead, left, right] = regions;
  const cheekLuma = Math.min(left.median, right.median);
  return forehead.median < cheekLuma * .76 && (
    forehead.spread > Math.max(12, forehead.median * .20) ||
    Math.abs(forehead.red - (left.red + right.red) / 2) > .10
  );
}

export const skinFilterGuidance = '请关闭美颜或滤镜，使用原始画面重拍。';

export function analyzeSkin(regions: ReturnType<typeof skinRegions>, filtered: boolean): Result {
  if (filtered) return {
    status: 'uncertain', title: '检测条件受限',
    details: [skinFilterGuidance, '如果正在使用虚拟摄像头，请切换到实体摄像头。'],
  };
  if (regions.some(region => region.pixels.length < 45)) return uncertain('可用皮肤区域太小，请靠近一点再拍。');
  if (foreheadObstructed(regions)) return uncertain('额头可能被刘海或阴影遮挡。请露出额头，用正面柔光重拍。');
  const [, left, right] = regions;
  const brightness = regions.map(region => region.median);
  const clipped = regions.some(region => region.pixels.filter(pixel =>
    Math.max(pixel.r, pixel.g, pixel.b) > 250).length / region.pixels.length > .12);
  const unevenLight = Math.max(...brightness) / Math.max(1, Math.min(...brightness)) > 1.48;
  const cast = Math.abs(left.blue - right.blue) > .14 || regions.some(region => region.blue > .24 || region.red < -.18);
  if (clipped || unevenLight || cast || Math.min(...brightness) < 38) {
    return uncertain('曝光、阴影或偏色影响了照片。请关闭滤镜，用正前方的中性柔光重拍。');
  }
  if (regions.every(region => region.spread < Math.max(4, region.median * .04))) {
    return uncertain('皮肤区域的细节很少。请关闭磨皮，检查对焦后重拍。');
  }
  const observations: string[] = [];
  for (const region of regions) {
    const highlights = region.pixels.filter(pixel =>
      pixel.luma > region.median + Math.max(18, region.median * .16) &&
      pixel.saturation < region.saturation - .04).length / region.pixels.length;
    if (highlights > .025) observations.push(`这张照片里${region.name}局部反光较明显。`);
    const matched = region.pixels.filter(pixel => Math.abs(pixel.luma - region.median) < region.median * .16);
    const reds = matched.map(pixel => pixel.red);
    const redDelta = quantile(reds, .92) - quantile(reds, .5);
    const otherRegions = regions.filter(other => other !== region);
    const peerRed = quantile(otherRegions.map(other => other.red), .5);
    if (reds.length > 45 && redDelta > .085 && quantile(reds, .92) - peerRed > .085) {
      observations.push(`这张照片里${region.name}有局部偏红的区域。`);
    }
    // Compare chromatic variation only among similarly lit pixels in the same region.
    const blues = matched.map(pixel => Math.log((pixel.b + 8) / (pixel.g + 8)));
    if (matched.length > 45 && quantile(blues, .9) - quantile(blues, .1) > .13) {
      observations.push(`这张照片里${region.name}局部色调有差异。`);
    }
  }
  return {
    status: 'success',
    title: observations.length ? '照片中的可见特征' : '未见明显局部差异',
    details: observations.length ? observations : ['这张照片的采样区域未见明显反光、偏红或局部色调差异。'],
  };
}
