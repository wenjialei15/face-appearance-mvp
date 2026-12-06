import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const portrait = `data:image/png;base64,${readFileSync(new URL('./astronaut.png', import.meta.url)).toString('base64')}`;

async function simulatedCamera(page: Page, initial: string) {
  await page.addInitScript(({ portrait, initial }) => {
    const testWindow = window as Window & {
      simulatedFrame: string;
      simulatedTrack?: MediaStreamTrack;
      simulatedDevice?: string;
    };
    testWindow.simulatedFrame = initial;
    const media = navigator.mediaDevices;
    if (initial === 'devices') {
      media.enumerateDevices = async () => ['front', 'back'].map((deviceId, index) => ({
        kind: 'videoinput', deviceId, groupId: 'test', label: index ? '后置测试镜头' : '前置测试镜头',
        toJSON() { return { deviceId, kind: 'videoinput' }; },
      }));
    }
    media.getUserMedia = async constraints => {
      if (['NotAllowedError', 'NotFoundError', 'NotReadableError'].includes(initial)) {
        throw new DOMException('Simulated browser error', initial);
      }
      const source = new Image();
      source.src = portrait;
      await source.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d')!;
      const render = () => {
        const scene = testWindow.simulatedFrame;
        ctx.fillStyle = scene === 'dark' ? '#141414' : '#a9ada9';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.filter = scene === 'dark' ? 'brightness(0.13)' : scene === 'blur' ? 'blur(6px)' : 'none';
        if (scene !== 'empty') {
          if (scene === 'multi') {
            ctx.drawImage(source, 131, 35, 185, 190, 24, 67, 270, 280);
            ctx.drawImage(source, 131, 35, 185, 190, 346, 67, 270, 280);
          } else {
            ctx.save();
            ctx.translate(320, 216);
            if (scene === 'tilt') ctx.rotate(.43);
            ctx.drawImage(source, 131, 35, 185, 190, -182, -187, 364, 375);
            ctx.restore();
          }
        }
        ctx.filter = 'none';
      };
      render();
      const stream = canvas.captureStream(12);
      const track = stream.getVideoTracks()[0];
      testWindow.simulatedTrack = track;
      const device = constraints?.video && typeof constraints.video === 'object' ? constraints.video.deviceId : undefined;
      const selected = device && typeof device === 'object' && 'exact' in device ? device.exact : undefined;
      testWindow.simulatedDevice = typeof selected === 'string' ? selected : 'front';
      if (initial === 'devices') track.getSettings = () => ({ deviceId: testWindow.simulatedDevice });
      const timer = window.setInterval(render, 75);
      const stop = track.stop.bind(track);
      track.stop = () => { window.clearInterval(timer); stop(); };
      return stream;
    };
  }, { portrait, initial });
}

const card = (page: Page, name: string) => page.getByRole('article', { name, exact: true });

async function open(page: Page, initial = 'normal') {
  await simulatedCamera(page, initial);
  await page.goto('/');
  await page.getByRole('button', { name: '开启摄像头' }).click();
}

async function shoot(page: Page, age = true) {
  if (age) await page.getByRole('checkbox', { name: /18–75/ }).check();
  const shutter = page.getByRole('button', { name: '拍照分析' });
  await expect(shutter).toBeEnabled();
  await shutter.click();
}

test('start button is inside the viewfinder and visible on the first screen', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await page.goto('/');
  const start = page.locator('.viewfinder').getByRole('button', { name: '开启摄像头' });
  await expect(start).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 640 });
  await expect(start).toBeInViewport({ ratio: 1 });
});

test('age is enabled by default and stays disabled for a capture after switching it off', async ({ page }) => {
  const age = card(page, '外观年龄估计');
  const option = age.getByRole('checkbox', { name: /18–75/ });
  const ageRequests: string[] = [];
  page.on('request', request => {
    if (request.url().endsWith('.onnx')) ageRequests.push(request.url());
  });
  await open(page);
  await expect(option).toBeChecked();
  await option.uncheck();
  await shoot(page, false);
  await expect(card(page, '脸型')).toHaveAttribute('data-status', 'success');
  await expect(age).toContainText('未启用');
  await expect(option).toBeDisabled();
  expect(ageRequests).toEqual([]);
  await page.getByRole('button', { name: '重拍' }).click();
  await expect(option).toBeEnabled();
});

test('filter limits the skin and age cards while face shape remains available', async ({ page }) => {
  await open(page);
  const skin = card(page, '皮肤外观');
  await skin.getByRole('checkbox', { name: /美颜或滤镜/ }).check();
  await expect(skin).toContainText('勾选后将跳过皮肤外观和年龄估计');
  await expect(skin).toContainText('检测条件受限');
  await shoot(page);
  await expect(skin).toHaveAttribute('data-status', 'uncertain');
  await expect(skin).toContainText('请关闭美颜或滤镜，使用原始画面重拍');
  await expect(card(page, '外观年龄估计')).toHaveAttribute('data-status', 'uncertain');
  await expect(card(page, '脸型')).toHaveAttribute('data-status', 'success');
});

test('real model results, retake, clear and camera resource release', async ({ page, baseURL }) => {
  const remote: string[] = [];
  const uploads: string[] = [];
  const ageRequests: string[] = [];
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== baseURL) remote.push(request.url());
    if (request.method() !== 'GET' && request.method() !== 'HEAD') uploads.push(request.url());
    if (request.url().endsWith('.onnx')) ageRequests.push(request.url());
  });
  await open(page);
  await shoot(page);
  await expect(card(page, '脸型')).toHaveAttribute('data-status', 'success');
  await expect(card(page, '皮肤外观')).toHaveAttribute('data-status', 'success');
  await expect(card(page, '外观年龄估计')).toHaveAttribute('data-status', 'success');
  await expect(card(page, '外观年龄估计')).toContainText(/(18–29|30–44|45–59|60–75) 岁/);
  await page.getByRole('button', { name: '重拍' }).click();
  await expect(page.locator('.viewfinder canvas')).toHaveCount(0);
  await shoot(page);
  await expect(card(page, '外观年龄估计')).toHaveAttribute('data-status', 'success');
  expect(ageRequests).toHaveLength(1);
  await page.getByRole('button', { name: '关闭摄像头' }).click();
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  await expect(page.locator('.viewfinder canvas')).toHaveCount(0);
  await expect(card(page, '外观年龄估计')).toHaveAttribute('data-status', 'empty');
  expect(await page.evaluate(() => (window as unknown as { simulatedTrack: MediaStreamTrack }).simulatedTrack.readyState)).toBe('ended');
  expect(remote).toEqual([]);
  expect(uploads).toEqual([]);
});

for (const [error, copy] of [
  ['NotAllowedError', '摄像头授权被拒绝'],
  ['NotFoundError', '未找到摄像头'],
  ['NotReadableError', '可能被其他应用占用'],
]) {
  test(`camera recovery · ${error}`, async ({ page }) => {
    await open(page, error);
    await expect(page.getByRole('status')).toContainText(copy);
    await expect(page.getByRole('button', { name: '开启摄像头' })).toBeEnabled();
  });
}

for (const [scene, copy] of [
  ['multi', '检测到多人'], ['dark', '过暗'], ['empty', '未检测到人脸'],
  ['blur', '画面明显模糊'], ['tilt', '头部角度偏大'],
]) {
  test(`live quality gate · ${scene}`, async ({ page }) => {
    await open(page, scene);
    await expect(page.getByRole('status')).toContainText(copy);
    await expect(page.getByRole('button', { name: '拍照分析' })).toBeDisabled();
  });
}

test('invalid age model bytes are reported as an initialization failure', async ({ page }) => {
  await page.route('**/age-gender-recognition-retail-0013.onnx',
    route => route.fulfill({ contentType: 'application/octet-stream', body: 'invalid model bytes' }));
  await open(page);
  await shoot(page);
  await expect(card(page, '外观年龄估计')).toContainText('年龄模型初始化失败');
  await expect(card(page, '脸型')).toHaveAttribute('data-status', 'success');
  await expect(card(page, '皮肤外观')).toHaveAttribute('data-status', 'success');
});

for (const [code, copy] of [[404, '未安装年龄模型'], [503, '年龄模型加载失败']] as const) {
  test(`age request failure · HTTP ${code}`, async ({ page }) => {
    await page.route('**/age-gender-recognition-retail-0013.onnx', route => route.fulfill({ status: code }));
    await open(page);
    await shoot(page);
    await expect(card(page, '外观年龄估计')).toContainText(copy);
    await expect(card(page, '脸型')).toHaveAttribute('data-status', 'success');
    await expect(card(page, '皮肤外观')).toHaveAttribute('data-status', 'success');
  });
}

test('landmark load failure and retry', async ({ page }) => {
  const route = '**/face_landmarker.task';
  await page.route(route, request => request.fulfill({ status: 404 }));
  await open(page);
  await expect(page.getByRole('status')).toContainText('缺少关键点模型');
  await expect(page.getByRole('button', { name: '拍照分析' })).toBeDisabled();
  await page.unroute(route);
  await page.getByRole('button', { name: '重新加载检测' }).click();
  await expect(page.getByRole('button', { name: '拍照分析' })).toBeEnabled();
});

test('pagehide stops tracks and resets preview', async ({ page }) => {
  await open(page);
  await expect(page.locator('.viewfinder').getByRole('status')).toHaveText('可以拍照');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  expect(await page.evaluate(() => (window as unknown as { simulatedTrack: MediaStreamTrack }).simulatedTrack.readyState)).toBe('ended');
});

async function localPhoto(page: Page, showFace: boolean) {
  const encoded = await page.evaluate(async ({ portrait, showFace }) => {
    const image = new Image();
    image.src = portrait;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 480;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#a9ada9';
    context.fillRect(0, 0, 640, 480);
    if (showFace) context.drawImage(image, 131, 35, 185, 190, 138, 29, 364, 375);
    return canvas.toDataURL('image/png').split(',')[1];
  }, { portrait, showFace });
  await page.locator('input[type=file]').setInputFiles({
    name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(encoded, 'base64'),
  });
}

test('local selection works without camera permission and rejects a photo without a face', async ({ page }) => {
  await open(page, 'NotAllowedError');
  await expect(page.getByRole('status')).toContainText('授权被拒绝');
  await expect(page.getByRole('button', { name: '选择本地照片' })).toBeVisible();
  await localPhoto(page, false);
  await expect(page.getByRole('status')).toContainText('请换一张照片。未检测到人脸');
  await localPhoto(page, true);
  await expect(page.getByRole('img', { name: '选中的本地照片' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '分析结果' })).toBeFocused();
  await expect(card(page, '脸型')).toHaveAttribute('data-status', 'success');
  await expect(card(page, '外观年龄估计')).toHaveAttribute('data-status', 'success');
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  await page.getByRole('button', { name: '清除照片' }).click();
  await expect(page.getByRole('img', { name: '选中的本地照片' })).toHaveCount(0);
});

test('mobile shutter is on the first screen and the countdown can be used from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await open(page);
  const shutter = page.getByRole('button', { name: '拍照分析' });
  await expect(shutter).toBeEnabled();
  await expect(shutter).toBeInViewport({ ratio: 1 });
  await page.getByRole('checkbox', { name: '3 秒倒计时' }).check();
  await page.locator('body').evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press('Space');
  await expect(page.getByRole('status')).toContainText('3 秒后拍照');
  await expect(page.getByRole('img', { name: '刚拍摄的照片' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
});

test('camera selection switches devices and stops the previous track', async ({ page }) => {
  await open(page, 'devices');
  const firstTrack = await page.evaluateHandle(() => (window as unknown as { simulatedTrack: MediaStreamTrack }).simulatedTrack);
  const camera = page.getByRole('combobox', { name: '摄像头' });
  await expect(camera).toHaveValue('front');
  await camera.selectOption('back');
  await expect(camera).toHaveValue('back');
  expect(await firstTrack.evaluate(track => track.readyState)).toBe('ended');
  await firstTrack.dispose();
});
