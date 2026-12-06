import { asset, type Face } from './frame';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';

export async function createLandmarker(signal: AbortSignal) {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
  const response = await fetch(asset('models/face_landmarker.task'), { signal });
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    const error = new Error('缺少关键点模型。请运行 npm run models，再重新尝试。');
    error.name = 'MissingLandmarkModel';
    throw error;
  }
  const modelAssetBuffer = new Uint8Array(await response.arrayBuffer());
  const files = await FilesetResolver.forVisionTasks(asset('models/vision-wasm'));
  signal.throwIfAborted();
  const detector = await FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer, delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 2,
    outputFacialTransformationMatrixes: true,
  });
  if (signal.aborted) {
    detector.close();
    signal.throwIfAborted();
  }
  return detector;
}

export function detectFaces(detector: FaceLandmarker, canvas: HTMLCanvasElement): Face[] {
  const result = detector.detect(canvas);
  return result.faceLandmarks.map((landmarks, index) => ({
    points: landmarks.map(({ x, y }) => ({ x: x * canvas.width, y: y * canvas.height })),
    rotation: result.facialTransformationMatrixes[index]?.data,
  }));
}
