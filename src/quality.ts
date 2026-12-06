import { bounds, distance, oval, quantile, sample, type Face } from './frame';

type QualityCode = 'idle' | 'loading' | 'model-error' | 'detection-error' | 'read-error' |
  'multiple' | 'dark' | 'no-face' | 'landmarks' | 'too-small' | 'cropped' | 'overexposed' | 'pose' | 'blur';
export type Quality = { ready: true } | { ready: false; code: QualityCode; message: string };
export const rejectQuality = (code: QualityCode, message: string): Quality => ({ ready: false, code, message });

export function checkQuality(image: ImageData, faces: Face[], sizeScale = 1): Quality {
  if (faces.length > 1) return rejectQuality('multiple', '检测到多人。请使用只有一人的画面。');
  if (!faces.length) {
    const scene = sample(image, { x: 0, y: 0, width: image.width, height: image.height }, 8);
    return quantile(scene.map(pixel => pixel.luma), .8) < 48
      ? rejectQuality('dark', '画面过暗。请把柔和的灯光移到正前方。')
      : rejectQuality('no-face', '未检测到人脸。请使用清晰的正脸画面。');
  }
  const { points, rotation } = faces[0];
  if (oval.some(index => !Number.isFinite(points[index]?.x) || !Number.isFinite(points[index]?.y))) {
    return rejectQuality('landmarks', '关键点不足。请露出五官并重新对准镜头。');
  }
  const box = bounds(oval.map(index => points[index]));
  if (box.width < Math.max(88 * sizeScale, image.width * .15) || box.height < 116 * sizeScale) {
    return rejectQuality('too-small', '脸在画面中太小。请靠近一些。');
  }
  if (box.x < 5 || box.y < 5 || box.x + box.width > image.width - 5 || box.y + box.height > image.height - 5) {
    return rejectQuality('cropped', '脸部超出画面。请让整张脸进入画面。');
  }
  const area = { x: box.x + box.width * .15, y: box.y + box.height * .14, width: box.width * .7, height: box.height * .74 };
  const facePixels = sample(image, area, 3, true);
  const luma = facePixels.map(pixel => pixel.luma);
  if (quantile(luma, .75) < 60) return rejectQuality('dark', '脸部过暗。请面向镜头，把灯光移到正前方。');
  if (facePixels.filter(pixel => Math.min(pixel.r, pixel.g, pixel.b) > 243).length / facePixels.length > .16) {
    return rejectQuality('overexposed', '脸部过曝。请降低灯光强度或让光线更柔和。');
  }
  const leftEye = points[33];
  const rightEye = points[263];
  const nose = points[1];
  if (!leftEye || !rightEye || !nose) return rejectQuality('landmarks', '关键点不足。请露出五官并重新对准镜头。');
  const roll = Math.abs(Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x));
  const yaw = Math.abs(distance(nose, leftEye) - distance(nose, rightEye)) / distance(leftEye, rightEye);
  const frontal = rotation?.length === 16 ? rotation[10] / Math.hypot(rotation[8], rotation[9], rotation[10]) : 1;
  if (roll > .26 || yaw > .24 || frontal < .90) {
    return rejectQuality('pose', '头部角度偏大。请坐直，眼睛平视镜头。');
  }
  // Measure detail after normalizing face size, so camera resolution does not set the threshold.
  const size = 96;
  const gray = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = Math.floor(area.x + x / size * area.width);
      const py = Math.floor(area.y + y / size * area.height);
      const index = (py * image.width + px) * 4;
      gray[y * size + x] = .213 * image.data[index] + .715 * image.data[index + 1] + .072 * image.data[index + 2];
    }
  }
  let energy = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      energy += (4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - size] - gray[i + size]) ** 2;
    }
  }
  if (energy / (size - 2) ** 2 < 33) return rejectQuality('blur', '画面明显模糊。请保持静止，等摄像头对焦。');
  return { ready: true };
}
