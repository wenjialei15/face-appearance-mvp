import { expect, test } from '@playwright/test';
import { analyzeShape } from '../src/shape';

function face(length: number, jaw: number, temple: number, lowerJaw: number) {
  const points = Array.from({ length: 468 }, () => ({ x: 0, y: 0 }));
  points[10] = { x: 0, y: -50 * length };
  points[152] = { x: 0, y: 50 * length };
  for (const [left, right, width, y] of [
    [234, 454, 100, 0],
    [172, 397, 100 * jaw, 25],
    [127, 356, 100 * temple, -25],
    [150, 379, 100 * jaw * lowerJaw, 45],
  ]) {
    points[left] = { x: -width / 2, y };
    points[right] = { x: width / 2, y };
  }
  return { points };
}

for (const [name, length, jaw, temple, lowerJaw] of [
  ['椭圆脸', 1.43, .79, .88, .61],
  ['圆脸', 1.20, .81, .89, .64],
  ['方脸', 1.23, .93, .93, .77],
  ['长脸', 1.67, .85, .91, .66],
  ['心形脸', 1.40, .73, .98, .51],
  ['菱形脸', 1.40, .73, .79, .54],
] as const) {
  test(`face geometry · ${name}`, () => {
    expect(analyzeShape(face(length, jaw, temple, lowerJaw), false)).toMatchObject({
      status: 'success', title: name,
    });
  });
}

test('boundary and forehead obstruction', () => {
  const landmarks = face(1.29, .805, .885, .62);
  expect(analyzeShape(landmarks, false)).toMatchObject({
    status: 'success',
    title: /接近(椭圆脸|圆脸)，也可能是(椭圆脸|圆脸)/,
    details: expect.arrayContaining([expect.stringContaining('脸长 ÷ 颧宽为 1.29')]),
  });
  expect(analyzeShape(landmarks, true)).toMatchObject({ status: 'uncertain', title: '无法判断' });
});
