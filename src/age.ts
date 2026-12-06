import { asset, bounds, oval, type Face } from './frame';
import { failed, uncertain, type Result } from './result';

const size = 62;
const bands = [[18, 29], [30, 44], [45, 59], [60, 75]];

export async function analyzeAge(
  canvas: HTMLCanvasElement, { points }: Face, signal: AbortSignal, adult: boolean,
): Promise<Result> {
  if (!adult) return uncertain('年龄模型适用于 18–75 岁。符合此范围时，可勾选选项后重拍。');
  const box = bounds(oval.map(index => points[index]));
  if (box.width < 105 || box.height < 130) return uncertain('年龄模型需要较清晰的近景。请靠近镜头再拍。');
  let bytes: ArrayBuffer;
  try {
    const response = await fetch(asset('models/age-gender-recognition-retail-0013.onnx'), { signal });
    if (response.status === 404 || response.headers.get('content-type')?.includes('text/html')) {
      return failed('未安装年龄模型', '请按 README 安装年龄权重，再重拍。');
    }
    if (!response.ok) return failed('年龄模型加载失败', `服务器返回 HTTP ${response.status}。请检查模型文件后重拍。`);
    bytes = await response.arrayBuffer();
  } catch {
    return failed('年龄模型加载失败', '无法读取本地模型。请检查模型文件和页面连接，再重拍。');
  }

  let ort: typeof import('onnxruntime-web/wasm');
  let session: Awaited<ReturnType<typeof import('onnxruntime-web/wasm').InferenceSession.create>>;
  try {
    signal.throwIfAborted();
    ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = asset('models/ort-wasm/');
    signal.throwIfAborted();
    session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  } catch {
    return failed('年龄模型初始化失败', '请重新安装模型与 WASM 文件，然后重拍。');
  }
  const crop = document.createElement('canvas');
  let input: InstanceType<typeof ort.Tensor> | undefined;
  let output: Awaited<ReturnType<typeof session.run>> | undefined;
  try {
    signal.throwIfAborted();
    crop.width = crop.height = size;
    const context = crop.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(canvas, box.x, box.y, box.width, box.height, 0, 0, size, size);
    const pixels = context.getImageData(0, 0, size, size).data;
    const plane = size * size;
    const bgr = new Float32Array(plane * 3);
    for (let i = 0; i < plane; i++) {
      bgr[i] = pixels[i * 4 + 2];
      bgr[i + plane] = pixels[i * 4 + 1];
      bgr[i + plane * 2] = pixels[i * 4];
    }
    input = new ort.Tensor('float32', bgr, [1, 3, size, size]);
    output = await session.run({ data: input }, ['fc3_a']);
    const value = Number(output.fc3_a?.data[0]) * 100;
    if (!Number.isFinite(value)) return failed('年龄模型输出异常', '请核对安装的权重版本并重拍。');
    if (value < 18 || value > 75) return uncertain('模型输出超出 18–75 岁的适用范围。');
    const band = bands.find(([, upper]) => value < upper + 1)!;
    return { status: 'success', title: `${band[0]}–${band[1]} 岁`, details: ['按模型输出映射到宽年龄段。拍摄条件可能影响估计。'] };
  } catch {
    return failed('年龄推理失败', '请重拍。如果问题持续，请核对模型与浏览器版本。');
  } finally {
    crop.width = crop.height = 0;
    input?.dispose();
    Object.values(output ?? {}).forEach(tensor => tensor.dispose());
    await session.release();
  }
}
