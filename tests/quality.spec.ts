import { expect, test } from '@playwright/test';
import { checkQuality } from '../src/quality';

function flatPhoto(level: number): ImageData {
  return { width: 16, height: 16, colorSpace: 'srgb', data: new Uint8ClampedArray(16 * 16 * 4).fill(level) };
}

test('quality returns stable codes for missing faces, underexposure and multiple faces', () => {
  expect(checkQuality(flatPhoto(110), [])).toMatchObject({ ready: false, code: 'no-face' });
  expect(checkQuality(flatPhoto(16), [])).toMatchObject({ ready: false, code: 'dark' });
  expect(checkQuality(flatPhoto(110), [{ points: [] }, { points: [] }])).toMatchObject({ ready: false, code: 'multiple' });
});
