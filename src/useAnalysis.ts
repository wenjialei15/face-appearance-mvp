import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { createAgeAnalyzer } from './age';
import { capture, type Face } from './frame';
import { createLandmarker, detectFaces } from './landmarks';
import { checkQuality, rejectQuality } from './quality';
import { failed, uncertain, type Result } from './result';
import { analyzeShape } from './shape';
import { analyzeSkin, foreheadObstructed, skinRegions } from './skin';

type Results = { source: 'camera' | 'file'; photo: HTMLCanvasElement; shape: Result; skin: Result; age?: Result };
type Options = { age: boolean; filtered: boolean };
const idle = rejectQuality('idle', '请正对镜头，让光从正前方照过来。');
const loading = rejectQuality('loading', '正在加载人脸关键点模型…');
const safe = (name: string, run: () => Result) => {
  try { return run(); }
  catch { return failed(`${name}分析失败`, '请用另一张清晰的正脸照重试。'); }
};
const modelError = (error: unknown) => error instanceof Error && error.name === 'MissingLandmarkModel'
  ? error.message : '关键点模型加载失败。请检查模型与 WASM 文件，然后重试。';

export function useAnalysis(
  live: boolean, video: RefObject<HTMLVideoElement | null>, registerStop: RefObject<() => void>,
) {
  const [results, setResults] = useState<Results | null>(null);
  const [quality, setQuality] = useState(idle);
  const [fileStatus, setFileStatus] = useState<{ busy: boolean; message: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [ageModel] = useState(createAgeAnalyzer);
  const model = useRef<{ controller: AbortController; promise: ReturnType<typeof createLandmarker> } | null>(null);
  const active = useRef<{ controller: AbortController; canvas: HTMLCanvasElement } | null>(null);

  const loadDetector = useCallback(() => {
    if (!model.current) {
      const controller = new AbortController();
      const promise = createLandmarker(controller.signal).catch(error => {
        if (model.current?.controller === controller) model.current = null;
        throw error;
      });
      model.current = { controller, promise };
    }
    return model.current.promise;
  }, []);

  const clear = useCallback(() => {
    if (active.current) {
      active.current.controller.abort();
      active.current.canvas.width = active.current.canvas.height = 0;
      active.current = null;
    }
    setResults(null);
    setFileStatus(null);
  }, []);

  const stop = useCallback(() => {
    clear();
    ageModel.dispose();
    const previous = model.current;
    model.current = null;
    previous?.controller.abort();
    void previous?.promise.then(detector => detector.close(), () => {});
    setQuality(idle);
  }, [ageModel, clear]);

  useEffect(() => {
    registerStop.current = stop;
    return stop;
  }, [registerStop, stop]);

  useEffect(() => {
    const source = video.current;
    if (!live || !source) return;
    const preview = document.createElement('canvas');
    let alive = true;
    let frameId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastCheck = -Infinity;
    const cancel = () => {
      if (frameId !== undefined) source.cancelVideoFrameCallback(frameId);
      clearTimeout(timer);
      frameId = undefined;
      timer = undefined;
    };

    const visibilityEvents = new AbortController();
    setQuality(loading);
    void loadDetector().then(detector => {
      if (!alive) return;
      function schedule() {
        if (!alive || document.hidden || frameId !== undefined || timer !== undefined) return;
        if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
          frameId = source!.requestVideoFrameCallback(tick);
        } else {
          timer = setTimeout(() => tick(performance.now()), 420);
        }
      }
      function tick(now: number) {
        frameId = undefined;
        timer = undefined;
        if (!alive || document.hidden) return;
        if (now - lastCheck >= 420 && source!.readyState >= 2 && source!.videoWidth && !active.current) {
          lastCheck = now;
          try {
            const frame = capture(source!, preview, 320);
            const next = checkQuality(frame, detectFaces(detector, preview), .5);
            setQuality(previous => previous.ready === next.ready &&
              (previous.ready || (!next.ready && previous.code === next.code && previous.message === next.message)) ? previous : next);
          } catch {
            setQuality(rejectQuality('detection-error', '关键点检测失败。请重新加载检测。'));
            return;
          }
        }
        schedule();
      }
      function visibility() {
        if (document.hidden) cancel();
        else schedule();
      }
      document.addEventListener('visibilitychange', visibility, { signal: visibilityEvents.signal });
      schedule();
    }).catch(error => {
      if (alive) setQuality(rejectQuality('model-error', modelError(error)));
    });
    return () => {
      alive = false;
      visibilityEvents.abort();
      cancel();
      preview.width = preview.height = 0;
    };
  }, [live, retry, video, loadDetector]);

  function begin() {
    const operation = { controller: new AbortController(), canvas: document.createElement('canvas') };
    active.current = operation;
    return operation;
  }

  function report(source: Results['source'], image: ImageData, face: Face, { age, filtered }: Options) {
    const operation = active.current!;
    const { canvas, controller } = operation;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', source === 'file' ? '选中的本地照片' : '刚拍摄的照片');
    const shape = safe('脸型', () => analyzeShape(face, foreheadObstructed(skinRegions(image, face))));
    const skin = safe('皮肤外观', () => analyzeSkin(skinRegions(image, face), filtered));
    setResults({ source, photo: canvas, shape, skin, age: age ? { status: 'pending' } : undefined });
    setFileStatus(null);
    if (!age) return;
    void (filtered
      ? Promise.resolve(uncertain('请关闭虚拟摄像头或美颜滤镜，改用原始画面。'))
      : ageModel.analyze(canvas, face, controller.signal))
      .catch(() => failed('年龄分析失败', '请重试并检查模型文件。'))
      .then(next => {
        if (!controller.signal.aborted) setResults(current => current && { ...current, age: next });
      });
  }

  async function takePhoto(options: Options) {
    const source = video.current;
    if (!live || !quality.ready || !source?.videoWidth || active.current) return;
    const { canvas, controller } = begin();
    try {
      const detector = await loadDetector();
      controller.signal.throwIfAborted();
      const image = capture(source, canvas);
      const faces = detectFaces(detector, canvas);
      const checked = checkQuality(image, faces);
      if (checked.ready) report('camera', image, faces[0], options);
      else {
        clear();
        setQuality(checked);
      }
    } catch {
      if (controller.signal.aborted) return;
      clear();
      setQuality(rejectQuality('read-error', '无法读取这帧画面。请重新取景后重试。'));
    }
  }

  async function analyzeFile(file: File, options: Options) {
    clear();
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      setFileStatus({ busy: false, message: '请选择不超过 20 MB 的 JPEG、PNG 或 WebP 照片。' });
      return;
    }
    const { canvas, controller } = begin();
    setFileStatus({ busy: true, message: '正在读取照片并检查拍摄条件…' });
    let bitmap: ImageBitmap | undefined;
    let stage: 'decode' | 'model' | 'detect' = 'decode';
    try {
      bitmap = await createImageBitmap(file);
      controller.signal.throwIfAborted();
      const image = capture(bitmap, canvas);
      bitmap.close();
      bitmap = undefined;
      stage = 'model';
      const detector = await loadDetector();
      stage = 'detect';
      controller.signal.throwIfAborted();
      const faces = detectFaces(detector, canvas);
      const checked = checkQuality(image, faces);
      if (checked.ready) report('file', image, faces[0], options);
      else {
        clear();
        setFileStatus({ busy: false, message: `请换一张照片。${checked.message}` });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = stage === 'decode' ? '无法打开这张照片。请换一张 JPEG、PNG 或 WebP 图片。'
        : stage === 'detect' ? '检测失败。请换一张清晰的正脸照片。' : modelError(error);
      clear();
      setFileStatus({ busy: false, message });
    } finally {
      bitmap?.close();
    }
  }

  return { results, quality, fileStatus, clear, takePhoto, analyzeFile, reload: () => {
    stop();
    setRetry(value => value + 1);
  } };
}
