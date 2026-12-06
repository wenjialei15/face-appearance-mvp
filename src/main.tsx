import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { useCamera } from './camera';
import { useAnalysis } from './useAnalysis';
import type { Result } from './result';
import { skinFilterGuidance } from './skin';
import './style.css';

function Icon({ kind }: { kind: 'camera' | 'shape' | 'skin' | 'age' | 'lock' }) {
  const paths = {
    camera: 'M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm8 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
    shape: 'M5 8a7 7 0 1 1 14 0v4c0 5-4 9-7 9s-7-4-7-9V8Zm4 3h.01M15 11h.01M10 15q2 2 4 0',
    skin: 'M12 2c2 4 7 8 7 13a7 7 0 0 1-14 0c0-5 5-9 7-13Zm-3 13a3 3 0 0 0 3 3',
    age: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    lock: 'M6 10h12v10H6zm2 0V7a4 4 0 0 1 8 0v3m-4 4v2',
  };
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind]} /></svg>;
}

function Card({ kind, label, result, enabled = true, children }: {
  kind: 'shape' | 'skin' | 'age'; label: string; result?: Result; enabled?: boolean; children?: ReactNode;
}) {
  const status = enabled ? result?.status ?? 'empty' : 'disabled';
  const statuses = { disabled: '未启用', empty: '待拍摄', pending: '分析中', success: '已完成', error: '不可用', uncertain: '无法判断' };
  return <article className="card" data-status={status} aria-label={label}>
    <header><span className="card-icon"><Icon kind={kind} /></span><h3>{label}</h3>
      {status !== 'empty' && <span className="tag">{statuses[status]}</span>}
    </header>
    <div>
      {enabled && result && result.status !== 'pending' && <>
        <p className="finding">{result.title}</p>
        {result.details.map(detail => <p key={detail}>{detail}</p>)}
      </>}
      {enabled && result?.status === 'pending' && <p>正在浏览器里运行年龄模型…</p>}
    </div>
    {children}
  </article>;
}

function App() {
  const [age, setAge] = useState(true);
  const [filter, setFilter] = useState(false);
  const [delay, setDelay] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const stopWork = useRef<() => void>(() => {});
  const stopAnalysis = useCallback(() => stopWork.current(), []);
  const camera = useCamera(stopAnalysis);
  const live = camera.state.phase === 'live';
  const opening = camera.state.phase === 'opening';
  const analysis = useAnalysis(live, camera.video, stopWork);
  const { results, quality, fileStatus } = analysis;
  const virtual = live && camera.video.current?.srcObject instanceof MediaStream &&
    camera.video.current.srcObject.getVideoTracks().some(track => /virtual camera|obs virtual|snap camera|manycam|虚拟摄像头/i.test(track.label));
  const filtered = filter || virtual;
  const message = results ? (results.age?.status === 'pending' ? '照片已分析，正在估计年龄…' : '分析结果已更新。')
    : fileStatus?.message ?? camera.state.message ?? (opening ? '请在浏览器提示中允许使用摄像头。'
      : live ? (quality.ready ? '可以拍照' : quality.message) : '');
  const shot = useRef(() => {});
  shot.current = () => { void analysis.takePhoto({ age, filtered }); };

  const displayedPhoto = results?.photo;
  useEffect(() => {
    if (displayedPhoto) resultTitle.current?.focus();
  }, [displayedPhoto]);

  useEffect(() => {
    if (!live) {
      setCountdown(null);
      return;
    }
    if (countdown === null) return;
    const timer = setTimeout(() => {
      if (countdown > 1) setCountdown(countdown - 1);
      else {
        setCountdown(null);
        shot.current();
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, live]);

  function shutter() {
    if (!live || results || !quality.ready || countdown !== null) return;
    if (delay) setCountdown(3);
    else shot.current();
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === 'Escape' && (live || opening)) {
        event.preventDefault();
        camera.stop();
      }
      if (event.code === 'Space' && live && !results && quality.ready && countdown === null &&
        !(event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [contenteditable]'))) {
        event.preventDefault();
        shutter();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  return <main className="shell">
    <header className="hero">
      <div className="mark"><Icon kind="camera" /></div>
      <div><h1>面部外观分析</h1><p>拍摄或选择一张正脸照，查看脸型、皮肤外观与外观年龄估计。</p>
        <p className="privacy"><Icon kind="lock" /> 照片与结果仅在此页面本地处理，不上传。</p>
      </div>
    </header>
    <div className="workspace">
      <section className="capture-panel" aria-labelledby="camera-title">
        <div className="panel-title"><h2 id="camera-title">{results ? '照片预览' : '取景与选图'}</h2>
          <span className={live ? 'live' : 'offline'}>{live ? '摄像头开启' : opening ? '请求权限中' : '摄像头关闭'}</span>
        </div>
        <input ref={fileInput} type="file" hidden accept="image/jpeg,image/png,image/webp"
          onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            if (live || opening) camera.stop();
            void analysis.analyzeFile(file, { age, filtered: filter });
          }} />
        <div className="viewfinder" data-preview={results?.source ?? (live ? 'camera' : 'empty')}>
          <video ref={camera.video} muted playsInline hidden={!live || !!results} />
          {results && <div key={results.source} ref={host => { if (host) host.replaceChildren(results.photo); }} />}
          {!live && !results && <div className="placeholder">
            <Icon kind="shape" />
            {!opening && !fileStatus?.busy && <div className="entry-actions">
              <button className="primary" aria-describedby="start-guide" onClick={() => void camera.start()}>开启摄像头</button>
              <button onClick={() => fileInput.current?.click()}>选择本地照片</button>
            </div>}
            {!opening && !fileStatus?.busy && <p id="start-guide">请使用光线均匀、五官清晰的单人正脸照。</p>}
          </div>}
          {live && !results && <div className={`guide ${quality.ready ? 'ready' : ''}`} aria-hidden="true" />}
          {countdown !== null && live && <div className="countdown" aria-hidden="true">{countdown}</div>}
          {results?.source === 'camera' && <div className="shutter-flash" aria-hidden="true" />}
          <div className="viewfinder-status"><p id="capture-message" role="status">{countdown !== null && live ? `${countdown} 秒后拍照` : message}</p></div>
        </div>
        {(live || opening || results) && <div className="actions">
          {live && !results && <button className="primary" aria-describedby="capture-message" disabled={!quality.ready || countdown !== null} onClick={shutter}>拍照分析</button>}
          {live && results && <button className="primary" onClick={analysis.clear}>重拍</button>}
          {results?.source === 'file' && <><button className="primary" onClick={() => fileInput.current?.click()}>换一张照片</button>
            <button onClick={stopAnalysis}>清除照片</button></>}
          {live && !results && <button onClick={() => fileInput.current?.click()}>选择本地照片</button>}
          {live && !quality.ready && !results && (quality.code === 'model-error' || quality.code === 'detection-error') &&
            <button onClick={analysis.reload}>重新加载检测</button>}
          {(live || opening) && <button onClick={camera.stop}>{opening ? '取消开启' : '关闭摄像头'}</button>}
        </div>}
        {live && !results && <div className="capture-options">
          <label><input type="checkbox" checked={delay} disabled={countdown !== null}
            onChange={event => setDelay(event.target.checked)} /> 3 秒倒计时</label>
          {camera.devices.length > 1 && <label>摄像头 <select value={camera.selected} onChange={event => void camera.start(event.target.value)}>
            {!camera.devices.some(device => device.deviceId === camera.selected) && <option value={camera.selected}>当前摄像头</option>}
            {camera.devices.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `摄像头 ${index + 1}`}</option>)}
          </select></label>}
        </div>}
      </section>
      <section className="results" aria-labelledby="results-title">
        <h2 id="results-title" ref={resultTitle} tabIndex={-1}>分析结果</h2>
        {!results && <p className="results-intro">拍一张正脸照或选择本地照片，分析完成后在这里查看结果。</p>}
        <Card kind="shape" label="脸型" result={results?.shape} />
        <Card kind="skin" label="皮肤外观" result={results?.skin}>
          <div className="card-option">
            <label><input type="checkbox" checked={filter} disabled={!!results} aria-describedby="filter-effect"
              onChange={event => setFilter(event.target.checked)} /> 当前画面使用了美颜或滤镜</label>
            <p id="filter-effect">勾选后将跳过皮肤外观和年龄估计。</p>
            {filtered && !results && <p className="option-notice">检测条件受限。{skinFilterGuidance}</p>}
          </div>
        </Card>
        <Card kind="age" label="外观年龄估计" result={results?.age} enabled={age}>
          <div className="card-option">
            <label><input type="checkbox" checked={age} disabled={!!results}
              onChange={event => setAge(event.target.checked)} /> 启用外观年龄估计（适用 18–75 岁）</label>
            <p>照片中的人超出适用年龄范围时，请在分析前关闭。</p>
          </div>
        </Card>
        <div className="review-notes">
          <section><h3>拍摄贴士</h3><p>让镜头与眼睛同高，正对镜头，用均匀的正面光。露出额头和耳朵，关闭滤镜，尽量摘下遮挡五官的粗框眼镜。</p></section>
          <section><h3>结果怎么读</h3><p>脸型是按比例得到的近似分类，皮肤卡描述照片中的可见特征，年龄只给宽年龄段。</p>
            <p>结果仅供娱乐参考，不构成医学或美学评估。</p></section>
        </div>
      </section>
    </div>
  </main>;
}

class AppBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="shell"><h1>页面暂时无法显示</h1>
      <p>请重新加载页面，再试一次。</p>
      <button className="primary" onClick={() => window.location.reload()}>重新加载页面</button>
    </main>;
  }
}

createRoot(document.getElementById('root')!).render(<AppBoundary><App /></AppBoundary>);
