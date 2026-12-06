import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicModels = join(root, 'public', 'models');
const modelSource = join(root, '.model-source');
const mode = process.argv[2] ?? '--landmarks';

async function download(url, target, algorithm, checksum) {
  const valid = data => !checksum || createHash(algorithm).update(data).digest('hex') === checksum;
  const existing = await readFile(target).catch(() => undefined);
  if (existing && valid(existing)) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} · ${url}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (!valid(data)) throw new Error(`校验失败 · ${url}`);
  await writeFile(`${target}.partial`, data);
  await rename(`${target}.partial`, target);
  console.log(target);
}

await mkdir(publicModels, { recursive: true });

if (mode === '--landmarks') {
  await cp(join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm'),
    join(publicModels, 'vision-wasm'), { recursive: true });
  await download(
    'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    join(publicModels, 'face_landmarker.task'), 'sha256',
    '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  );
  await download('https://raw.githubusercontent.com/google-ai-edge/mediapipe/master/LICENSE',
    join(publicModels, 'LICENSE-MediaPipe.txt'));
} else if (mode === '--age-source') {
  await mkdir(modelSource, { recursive: true });
  const ageName = 'age-gender-recognition-retail-0013';
  const upstream = `https://storage.openvinotoolkit.org/repositories/open_model_zoo/2023.0/models_bin/1/${ageName}/FP32`;
  const ortTarget = join(publicModels, 'ort-wasm');
  await mkdir(ortTarget, { recursive: true });
  for (const ext of ['mjs', 'wasm']) {
    const name = `ort-wasm-simd-threaded.${ext}`;
    await cp(join(root, 'node_modules', 'onnxruntime-web', 'dist', name), join(ortTarget, name));
  }
  await Promise.all([
    download('https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.23.2/LICENSE', join(ortTarget, 'LICENSE.txt')),
    download('https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.23.2/ThirdPartyNotices.txt',
      join(ortTarget, 'ThirdPartyNotices.txt')),
    download(`${upstream}/${ageName}.xml`, join(modelSource, `${ageName}.xml`), 'sha384',
      'ab3efa2de0566ceba6e1b3c55774ad9e93e71f9be81506df90d4e7a8055aa98673211af6ef91d848d78849c0cdcb72bc'),
    download(`${upstream}/${ageName}.bin`, join(modelSource, `${ageName}.bin`), 'sha384',
      'a84d760d1d287b7105879c5e93cf5ebd6cbbd34fa809068b118c6adefc62448fefd8d06322dd2266f5ed98b8dd3901fc'),
    download('https://raw.githubusercontent.com/openvinotoolkit/open_model_zoo/master/LICENSE',
      join(publicModels, 'LICENSE-OpenModelZoo.txt')),
  ]);
} else if (mode === '--test-fixture') {
  await mkdir(join(root, 'tests'), { recursive: true });
  await download('https://raw.githubusercontent.com/scikit-image/scikit-image/v0.24.0/skimage/data/astronaut.png',
    join(root, 'tests', 'astronaut.png'));
} else {
  throw new Error('用法 npm run models -- [--landmarks | --age-source | --test-fixture]');
}
