import { distance, type Face } from './frame';
import { uncertain, type Result } from './result';

const profiles = [
  { name: '椭圆脸', center: [1.40, .79, .89, .61], reason: '脸略长，下颌收窄较平缓' },
  { name: '圆脸', center: [1.22, .82, .88, .63], reason: '脸长与脸宽接近，下颌轮廓较圆' },
  { name: '方脸', center: [1.25, .92, .92, .75], reason: '下颌较宽，下段轮廓收窄较少' },
  { name: '长脸', center: [1.62, .83, .91, .65], reason: '脸长相对颧宽更大' },
  { name: '心形脸', center: [1.39, .74, .96, .51], reason: '太阳穴附近较宽，下巴线条收窄明显' },
  { name: '菱形脸', center: [1.40, .74, .81, .53], reason: '颧骨宽于太阳穴与下颌，下巴较窄' },
];
const scale = [.18, .08, .08, .10];

export function analyzeShape({ points }: Face, obstructed: boolean): Result {
  if (obstructed) return uncertain('额头轮廓可能受刘海或阴影影响。请拨开刘海，用正面柔光重拍。');
  const required = [10, 152, 234, 454, 172, 397, 127, 356, 150, 379];
  if (required.some(index => !points[index])) return uncertain('轮廓关键点不足。请露出整张脸后重拍。');
  const width = distance(points[234], points[454]);
  const jaw = distance(points[172], points[397]);
  const features = [
    distance(points[10], points[152]) / width,
    jaw / width,
    distance(points[127], points[356]) / width,
    distance(points[150], points[379]) / jaw,
  ];
  if (features.some(value => !Number.isFinite(value))) return uncertain('无法测出稳定的脸部比例。');
  const ranked = profiles.map(profile => ({
    ...profile,
    score: Math.hypot(...features.map((value, i) => (value - profile.center[i]) / scale[i])),
  })).sort((a, b) => a.score - b.score);
  const [first, second] = ranked;
  if (first.score > 3.2) return uncertain('关键点比例偏离分型参考范围，请正对镜头重拍。');
  const close = second.score - first.score < .42;
  return {
    status: 'success',
    title: close ? `接近${first.name}，也可能是${second.name}` : first.name,
    details: [
      close ? `${first.name}的依据是${first.reason}。${second.name}的依据是${second.reason}。` : `${first.reason}。`,
      `这张照片的脸长 ÷ 颧宽为 ${features[0].toFixed(2)}，颧宽 ÷ 下颌宽为 ${(1 / features[1]).toFixed(2)}。`,
      `太阳穴宽 ÷ 颧宽为 ${features[2].toFixed(2)}，下颌下段宽 ÷ 下颌宽为 ${features[3].toFixed(2)}。`,
    ],
  };
}
