import { useCallback, useEffect, useRef, useState } from 'react';

type CameraState = { phase: 'off' | 'opening' | 'live' | 'error'; message?: string };

function cameraError(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  return ({
    NotAllowedError: '摄像头授权被拒绝。请在地址栏的网站权限中允许摄像头，再点开启。',
    NotFoundError: '未找到摄像头。请连接摄像头或在系统设置中启用，然后重试。',
    NotReadableError: '摄像头无法读取，可能被其他应用占用。请关闭视频会议等应用后重试。',
    OverconstrainedError: '摄像头不支持当前设置。请换一个摄像头后重试。',
    AbortError: '摄像头启动中断。请重新开启摄像头。',
  } as Record<string, string>)[name] ?? '无法启动预览。请检查系统摄像头权限并重试。';
}

export function useCamera(onStop: () => void) {
  const video = useRef<HTMLVideoElement>(null);
  const active = useRef<MediaStream | null>(null);
  const revision = useRef(0);
  const [state, setState] = useState<CameraState>({ phase: 'off' });
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selected, setSelected] = useState('');

  useEffect(() => {
    if (state.phase !== 'live' || !navigator.mediaDevices?.enumerateDevices) return;
    let disposed = false;
    const refresh = () => {
      void navigator.mediaDevices.enumerateDevices().then(all => {
        if (!disposed) setDevices(all.filter(device => device.kind === 'videoinput' && device.deviceId));
      }).catch(() => {});
    };
    refresh();
    navigator.mediaDevices.addEventListener('devicechange', refresh);
    return () => {
      disposed = true;
      navigator.mediaDevices.removeEventListener('devicechange', refresh);
    };
  }, [state.phase]);

  const release = useCallback(() => {
    revision.current++;
    active.current?.getTracks().forEach(track => track.stop());
    active.current = null;
    if (video.current) {
      video.current.pause();
      video.current.srcObject = null;
    }
    onStop();
  }, [onStop]);

  const stop = useCallback(() => {
    release();
    setState({ phase: 'off' });
  }, [release]);

  useEffect(() => {
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      release();
    };
  }, [release, stop]);

  const start = useCallback(async (deviceId = '') => {
    release();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setState({ phase: 'error', message: '请用支持摄像头的浏览器，在 localhost 或 HTTPS 页面打开。' });
      return;
    }
    const request = revision.current;
    setState({ phase: 'opening' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'user' } }),
          width: { ideal: 1280 }, height: { ideal: 720 },
        },
      });
      if (request !== revision.current || !video.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      active.current = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (active.current !== stream) return;
          release();
          setState({ phase: 'error', message: '摄像头连接已断开。请检查设备，再重新开启。' });
        }, { once: true });
      }
      video.current.srcObject = stream;
      await video.current.play();
      if (request === revision.current) {
        setSelected(stream.getVideoTracks()[0]?.getSettings().deviceId ?? deviceId);
        setState({ phase: 'live' });
      }
    } catch (error) {
      if (request !== revision.current) return;
      release();
      setState({ phase: 'error', message: cameraError(error) });
    }
  }, [release]);

  return { video, state, start, stop, devices, selected };
}
