import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { analyzeAge } from './age';
import { capture } from './frame';
import { createLandmarker, detectFaces } from './landmarks';
import { checkQuality, type Quality } from './quality';
import { failed, uncertain, type Result } from './result';
import { analyzeShape } from './shape';
import { analyzeSkin, foreheadObstructed, skinRegions } from './skin';

type Results = { shape: Result; skin: Result; age?: Result };
const idle = { ready: false, message: '开启摄像头后，检查取景与光线。' } as const;
const safe = (name: string, run: () => Result) => {
  try { return run(); }
  catch { return failed(`${name}分析失败`, '请调整取景后重新拍摄。'); }
};

export function useAnalysis(
  live: boolean, video: RefObject<HTMLVideoElement | null>,
  photo: RefObject<HTMLCanvasElement | null>, registerStop: RefObject<() => void>,
) {
  const [results, setResults] = useState<Results | null>(null);
  const [quality, setQuality] = useState<Quality>(idle);
  const [retry, setRetry] = useState(0);
  const detector = useRef<FaceLandmarker | null>(null);
  const analysis = useRef<AbortController | null>(null);
  const stopPreview = useRef<() => void>(() => {});

  const clear = useCallback(() => {
    analysis.current?.abort();
    analysis.current = null;
    if (photo.current) photo.current.width = photo.current.height = 0;
    setResults(null);
  }, [photo]);

  useEffect(() => {
    registerStop.current = () => {
      stopPreview.current();
      clear();
      setQuality(idle);
    };
  }, [registerStop, clear]);

  useEffect(() => {
    if (!live) return;
    const lifetime = new AbortController();
    const preview = document.createElement('canvas');
    let timer: ReturnType<typeof setTimeout>;
    const stop = () => {
      lifetime.abort();
      clearTimeout(timer);
      detector.current?.close();
      detector.current = null;
      preview.width = preview.height = 0;
    };
    stopPreview.current = stop;
    setQuality({ ready: false, message: '正在加载人脸关键点模型…' });
    const tick = () => {
      const source = video.current;
      if (source && source.readyState >= 2 && source.videoWidth && detector.current && !analysis.current) {
        try {
          const frame = capture(source, preview, 640);
          const next = checkQuality(frame, detectFaces(detector.current, preview));
          setQuality(previous => previous.ready === next.ready &&
            (previous.ready || (!next.ready && previous.message === next.message)) ? previous : next);
        } catch {
          setQuality({ ready: false, message: '关键点检测失败。请重新加载检测。' });
          return;
        }
      }
      timer = setTimeout(tick, 420);
    };
    void createLandmarker(lifetime.signal).then(model => {
      if (lifetime.signal.aborted) {
        model.close();
        return;
      }
      detector.current = model;
      tick();
    }).catch(error => {
      if (lifetime.signal.aborted) return;
      const message = error instanceof Error && error.message.startsWith('缺少关键点模型')
        ? error.message : '关键点模型加载失败。请检查模型与 WASM 文件，然后重新加载检测。';
      setQuality({ ready: false, message });
    });
    return stop;
  }, [live, retry, video]);

  function takePhoto(adult: boolean, filtered: boolean) {
    if (!detector.current || !quality.ready || !video.current?.videoWidth || !photo.current || analysis.current) return;
    const canvas = photo.current;
    try {
      const image = capture(video.current, canvas);
      const faces = detectFaces(detector.current, canvas);
      const checked = checkQuality(image, faces);
      if (!checked.ready) {
        setQuality(checked);
        canvas.width = canvas.height = 0;
        return;
      }
      const face = faces[0];
      const controller = new AbortController();
      analysis.current = controller;
      const shape = safe('脸型', () => analyzeShape(face, foreheadObstructed(skinRegions(image, face))));
      const skin = safe('皮肤外观', () => analyzeSkin(skinRegions(image, face), filtered));
      if (!adult) {
        setResults({ shape, skin });
        return;
      }
      setResults({ shape, skin, age: { status: 'pending' } });
      void (filtered
        ? Promise.resolve(uncertain('请关闭虚拟摄像头或美颜滤镜，使用原始画面重拍。'))
        : analyzeAge(canvas, face, controller.signal))
        .catch(() => failed('年龄分析失败', '请重拍并检查模型文件。'))
        .then(age => {
          if (!controller.signal.aborted) setResults(current => current && { ...current, age });
        });
    } catch {
      clear();
      setQuality({ ready: false, message: '无法读取这帧画面。请重新取景后重试。' });
    }
  }

  return { results, quality, clear, takePhoto, reload: () => setRetry(value => value + 1) };
}
