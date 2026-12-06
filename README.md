# 面部外观分析 Web MVP

使用摄像头拍摄正脸，或从设备选择照片，在当前页面查看脸型、皮肤外观和外观年龄估计。React、TypeScript、Vite 和浏览器端 WebAssembly 即可运行。[English guide](README.en.md)

## 启动

需要 Node.js 20.19+（20.x）或 22.12 及以上。建议使用近期桌面 Chrome 或 Edge。摄像头要求可信页面来源，例如 `localhost` 或 HTTPS。直接双击 HTML 或从局域网 IP 的普通 HTTP 地址访问时，摄像头可能不可用。还需在浏览器与操作系统中允许摄像头访问。

```sh
npm ci
npm run models
npm run dev
```

打开终端显示的地址，通常是 [http://localhost:5173](http://localhost:5173)。初始化时，`npm run models` 会下载并校验固定版本的关键点权重，同时把 MediaPipe 的 WASM 和许可证放进 `public/models/`。

从取景区中央选择「开启摄像头」或「选择本地照片」。选图支持不超过 20 MB 的 JPEG、PNG 和 WebP，使用与拍摄相同的质量检查，无需摄像头权限。使用摄像头时，看到「可以拍照」后点击「拍照分析」，或在非输入控件上按空格。可选 3 秒倒计时，Esc 可关闭摄像头。设备提供多个可用镜头时，开启摄像头后可切换。年龄估计默认开启，适用范围为 18–75 岁。可在分析前于年龄卡关闭。

构建使用 `npm run build`，本地预览构建使用 `npm run preview`。部署时用 HTTPS 静态托管 `dist/`，保持目录结构，并为 `.wasm` 提供 `application/wasm` 类型。应在构建前完成模型安装。

GitHub Pages 的发布来源设为 GitHub Actions 后，推送到 `main` 会运行 [Pages 工作流](.github/workflows/pages.yml)。工作流根据固定版本的公开来源准备两套模型，并上传构建后的静态文件。

## 安装可选的年龄模型

需要 Python 3.11 或 3.12，用于安装时转换一次权重。网页和静态托管环境只需要浏览器端运行时。以下命令使用独立虚拟环境。

```sh
npm run models -- --age-source
python -m venv .venv
```

Windows PowerShell

```powershell
.venv\Scripts\python.exe -m pip install openvino2onnx==1.1.0 onnx==1.18.0
.venv\Scripts\python.exe scripts/convert-age.py
```

macOS / Linux

```sh
.venv/bin/python -m pip install openvino2onnx==1.1.0 onnx==1.18.0
.venv/bin/python scripts/convert-age.py
```

安装脚本把 Intel 原始 IR 文件放进 `.model-source/` 并按发布清单校验 SHA-384，同时准备浏览器所需的 WASM 与许可文件。转换脚本生成 `public/models/age-gender-recognition-retail-0013.onnx` 和修改说明。模型缺失、下载失败、初始化失败、推理失败与画面不适用均有独立状态。若刚完成安装，可回到开发页面重拍，或重新构建静态站点。

## 模型和运行时

| 组件 | 固定版本与来源 | 许可与用途 |
| --- | --- | --- |
| 人脸关键点 | `@mediapipe/tasks-vision@0.10.21`、Face Landmarker float16/1 | SDK 与模型卡标注 Apache-2.0。部署随模型放置许可证。[Web 接口](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker?tab=Web) · [官方模型卡](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker) · [固定权重](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) |
| 年龄模型 | Intel Open Model Zoo 2023.0 FP32，`age-gender-recognition-retail-0013` | 权重清单明确指定 Apache-2.0。项目将 IR 转为 ONNX opset 19，移除性别输出及其分支，保留原始年龄回归权重。分发转换文件时带上 `LICENSE-OpenModelZoo.txt` 和 `NOTICE-age-model.txt`。[权重清单](https://github.com/openvinotoolkit/open_model_zoo/blob/master/models/intel/age-gender-recognition-retail-0013/model.yml) · [模型接口](https://github.com/openvinotoolkit/open_model_zoo/blob/master/models/intel/age-gender-recognition-retail-0013/README.md) |
| 年龄推理运行时 | `onnxruntime-web@1.23.2`，单线程 WASM | MIT，安装脚本同时写入 MIT 许可证与上游第三方告知。[Web 兼容性](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) · [版本许可证](https://cdn.jsdelivr.net/gh/microsoft/onnxruntime@v1.23.2/LICENSE) |

MediaPipe 的 Web 指南列出支持 WebAssembly 的现代 Chrome、Edge、Safari 与 Firefox。年龄运行时使用 WASM SIMD。浏览器实测范围见下方。模型和运行时文件由应用同源提供，页面运行时无需连接权重下载站点。[MediaPipe Web 设置指南](https://developers.google.com/edge/mediapipe/solutions/setup_web)

## 分析规则与局限

- **取景与质量。** 预览定期检查无人脸、多人脸、偏头、脸太小或出框、过暗、过曝及模糊。多人脸判断取决于检测器能否发现第二张脸，背景中的小脸或半张脸可能漏检。
- **脸型。** 使用脸长与颧宽、下颌与颧宽、太阳穴附近宽度和下颌下段收窄比例，衡量与六类参考轮廓的距离。相邻得分接近时展示两个候选。疑似额头被刘海或阴影遮挡时可以弃判。额顶部来自面部轮廓关键点，发际线与遮挡判断仍是近似，脸型分界没有人群样本校准。
- **皮肤外观。** 对额头与双颊的小区域统计亮度、饱和度、相对色度。用本张脸的区域中位数和相近亮度的像素作参照，减少不同肤色、曝光和白平衡的影响。遇到阴影、通道溢出、偏色或可能的强磨皮时，提示重拍。均匀色偏、轻度美颜与真实肤色变化有时无法从单张照片区分。勾选美颜选项或识别到已知虚拟摄像头时会暂停皮肤和年龄估计。皮肤卡只描述照片中可观察到的反光、偏红和色调差异。
- **外观年龄估计。** 适用于用户确认的 18–75 岁。面部关键点提供裁剪框，缩放至 62×62，按 `data` 输入未归一化的 float32 BGR NCHW。读取 `fc3_a × 100`，以 30、45、60 为分界映射为 18–29、30–44、45–59、60–75 岁。超出模型范围时弃判。上游内部数据的平均误差约 7 岁，MVP 不把这个整体误差用作个人置信度。

## 数据处理

媒体流、预览帧、拍摄或选中的照片、关键点和结果都在当前页面内存中处理。应用没有登录、分析 API、遥测、持久化或照片上传。重拍或换图清空上次画布和结果，忽略迟到的推理结果。年龄模型会话在本轮操作中复用，推理结束后释放输入和输出张量。清除照片、关闭摄像头或离开页面时，应用释放模型与检测器，停止视频轨道。预览检测跟随视频帧回调并限频，切到后台时暂停。

## 验证

Playwright 把固定照片绘制为模拟摄像头媒体流。多人脸、低光等场景通过变换图像产生，分析使用与正常页面相同的模型和代码。测试图为 scikit-image 提供的 NASA 公有领域照片，只在测试中使用。[素材说明](https://scikit-image.org/docs/stable/api/skimage.data.html#skimage.data.astronaut)

```sh
npm run models -- --test-fixture
npx playwright install chromium
npm run build
npm test
```

全套测试需要已安装两套模型。也可把环境变量 `CHROME_PATH` 指向本机 Chrome，使用现有浏览器。测试默认使用 4179 端口，可用 `E2E_PORT` 覆盖。

Windows Chrome 的生产构建测试覆盖桌面和移动视口的首屏按钮、本地选图、倒计时、键盘快捷键、镜头切换、年龄开关、模型会话复用、真实权重推理和媒体资源释放。异常场景覆盖拒绝授权、无设备、设备读取失败、无人脸、多人脸、低光、模糊、歪头、年龄文件缺失或损坏、关键点加载失败与重试。完整流程同时检查所有 HTTP 请求均为同源读取。使用构造样本核对质量状态码、六类脸型与边界候选，以及两种基础色调下的相对色度判断。

Vite 开发入口也通过了完整拍摄流程。设置 `E2E_DEV=1` 可让测试启动开发服务器。

待真机核对的项目包括摄像头权限弹窗、自动曝光和对焦、物理占用及拔插、Edge／Safari／Firefox 的兼容性，以及不同肤色、光源、刘海或美颜条件下的误判与弃判率。

## 模块

| 路径 | 职责 |
| --- | --- |
| `src/camera.ts` | 设备权限、预览与轨道生命周期 |
| `src/landmarks.ts`、`src/frame.ts`、`src/quality.ts` | 关键点、取帧、采样与拍摄质量 |
| `src/shape.ts`、`src/skin.ts`、`src/age.ts` | 三项分析 |
| `src/useAnalysis.ts`、`src/main.tsx` | 分析调度、资源清理和交互 |
| `scripts/`、`tests/` | 模型安装、格式转换与验证 |
