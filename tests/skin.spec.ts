import { expect, test } from '@playwright/test';
import { analyzeSkin, skinRegions } from '../src/skin';

function photo(tone: number[], scene: 'even' | 'red' | 'shadow') {
  const width = 200;
  const height = 165;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const shade = scene === 'shadow' && x < 75 ? .56 : 1;
      const extraRed = scene === 'red' && x >= 145 && y >= 95 ? tone[0] * .16 : 0;
      const texture = (x + y * 3) % 17 - 8;
      const i = (y * width + x) * 4;
      data.set([
        (tone[0] + texture) * shade + extraRed,
        (tone[1] + texture) * shade,
        (tone[2] + texture) * shade, 255,
      ], i);
    }
  }
  const points = Array.from({ length: 468 }, () => ({ x: 100, y: 80 }));
  points[234] = { x: 30, y: 76 };
  points[454] = { x: 170, y: 76 };
  points[10] = { x: 100, y: 15 };
  points[168] = { x: 100, y: 65 };
  points[50] = points[101] = { x: 52, y: 98 };
  points[280] = points[330] = { x: 148, y: 98 };
  return skinRegions({ data, width, height, colorSpace: 'srgb' }, { points });
}

for (const [label, tone] of [['deeper', [83, 61, 48]], ['lighter', [183, 142, 113]]] as const) {
  test(`relative skin chroma · ${label}`, () => {
    expect(analyzeSkin(photo([...tone], 'even'), false)).toMatchObject({
      status: 'success', title: '未见明显局部差异',
    });
    expect(analyzeSkin(photo([...tone], 'red'), false)).toMatchObject({
      status: 'success', details: expect.arrayContaining([expect.stringContaining('局部偏红')]),
    });
  });
}

test('skin abstains in strong side light or a declared filter', () => {
  expect(analyzeSkin(photo([170, 127, 110], 'shadow'), false)).toMatchObject({ status: 'uncertain' });
  expect(analyzeSkin(photo([170, 127, 110], 'even'), true)).toMatchObject({ status: 'uncertain' });
});
