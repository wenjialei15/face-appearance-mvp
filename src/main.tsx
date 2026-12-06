import { useCallback, useRef, useState, type ReactNode } from 'react';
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
    <header><span className="card-icon"><Icon kind={kind} /></span><span className="tag" aria-live="polite">{statuses[status]}</span></header>
    <h3>{label}</h3>
    <div aria-live="polite">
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
  const [adult, setAdult] = useState(false);
  const [filter, setFilter] = useState(false);
  const photo = useRef<HTMLCanvasElement>(null);
  const stopWork = useRef<() => void>(() => {});
  const stopAnalysis = useCallback(() => stopWork.current(), []);
  const camera = useCamera(stopAnalysis);
  const live = camera.state.phase === 'live';
  const opening = camera.state.phase === 'opening';
  const analysis = useAnalysis(live, camera.video, photo, stopWork);
  const { results, quality } = analysis;
  const virtual = live && camera.video.current?.srcObject instanceof MediaStream &&
    camera.video.current.srcObject.getVideoTracks().some(track => /virtual camera|obs virtual|snap camera|manycam|虚拟摄像头/i.test(track.label));
  const filtered = filter || virtual;
  const message = results ? '已拍摄。重拍后可调整取景和拍摄选项。'
    : quality.ready ? '可以拍照' : quality.message;

  return <main className="shell">
    <header className="hero">
      <div className="mark"><Icon kind="camera" /></div>
      <div><h1>面部外观分析</h1><p>用摄像头拍一张正脸照，查看脸型、皮肤外观与外观年龄估计。</p></div>
      <div className="privacy"><Icon kind="lock" /> 本地处理</div>
    </header>
    <div className="workspace">
      <section className="capture-panel" aria-labelledby="camera-title">
        <div className="panel-title"><h2 id="camera-title">{results ? '拍摄照片' : '摄像头预览'}</h2>
          <span className={live ? 'live' : 'offline'}>{live ? '摄像头开启' : opening ? '请求权限中' : '摄像头关闭'}</span>
        </div>
        <div className="viewfinder">
          <video ref={camera.video} muted playsInline hidden={!live || !!results} />
          <canvas ref={photo} aria-label="刚拍摄的照片" hidden={!results} width="0" height="0" />
          {!live && <div className="placeholder">
            <Icon kind="camera" />
            {!opening && <button className="primary" aria-describedby="start-guide" onClick={() => void camera.start()}>开启摄像头</button>}
            <p id="start-guide">{opening ? '请在浏览器提示中允许使用摄像头。' : '请正对镜头，让光从正前方照过来。'}</p>
            {camera.state.message && <p className="camera-error" role="status">{camera.state.message}</p>}
          </div>}
          {live && !results && <div className={`guide ${quality.ready ? 'ready' : ''}`} aria-hidden="true" />}
          {live && <div className="viewfinder-status"><p id="capture-message" role="status">{message}</p></div>}
        </div>
        {(live || opening) && <div className="actions">
          {live && !results && <button className="primary" aria-describedby="capture-message" disabled={!quality.ready} onClick={() => analysis.takePhoto(adult, filtered)}>拍照分析</button>}
          {live && results && <button className="primary" onClick={analysis.clear}>重拍</button>}
          {results && <button onClick={analysis.clear}>清除结果</button>}
          {live && !quality.ready && !results && /模型|检测失败/.test(message) && !message.includes('正在') &&
            <button onClick={analysis.reload}>重新加载检测</button>}
          {(live || opening) && <button onClick={camera.stop}>{opening ? '取消开启' : '关闭摄像头'}</button>}
        </div>}
      </section>
      <section className="results" aria-labelledby="results-title">
        <h2 id="results-title">分析结果</h2>
        <Card kind="shape" label="脸型" result={results?.shape} />
        <Card kind="skin" label="皮肤外观" result={results?.skin}>
          <div className="card-option">
            <label><input type="checkbox" checked={filter} disabled={!!results} aria-describedby="filter-effect"
              onChange={event => setFilter(event.target.checked)} /> 当前画面使用了美颜或滤镜</label>
            <p id="filter-effect">勾选后将跳过皮肤外观和年龄估计。</p>
            {filtered && !results && <p className="option-notice" aria-live="polite">检测条件受限。{skinFilterGuidance}</p>}
          </div>
        </Card>
        <Card kind="age" label="外观年龄估计" result={results?.age} enabled={adult}>
          <div className="card-option">
            <label><input type="checkbox" checked={adult} disabled={!!results}
              onChange={event => setAdult(event.target.checked)} /> 照片中的人在 18–75 岁范围内，启用年龄估计</label>
          </div>
        </Card>
      </section>
    </div>
    <footer><Icon kind="lock" /> 照片与结果仅留在当前页面，清除、关闭摄像头或离开页面后释放。</footer>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
