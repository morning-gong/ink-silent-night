# Third-party notices

本项目在运行与构建时使用以下开源软件与字体资源。各软件与字体版权归其作者所有，具体许可文本以各上游仓库或包内 LICENSE 文件为准。

| 软件 / 资源 | 版本 / 规格 | 许可 | 用途 |
| --- | --- | --- | --- |
| [three](https://github.com/mrdoob/three.js) | ^0.187.0 | MIT | WebGL 场景、相机、几何、Shader |
| [react](https://github.com/facebook/react) | ^19.3.1 | MIT | UI 渲染 |
| [react-dom](https://github.com/facebook/react) | ^19.3.1 | MIT | DOM 挂载 |
| [vite](https://github.com/vitejs/vite) | ^8.3.8 | MIT | 开发服务器与生产构建 |
| [typescript](https://github.com/microsoft/TypeScript) | ^5.9.3 | Apache-2.0 | 类型系统 |
| [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) | ^6.3.0 | MIT | React 的 Vite 插件 |
| [@mediapipe/tasks-vision](https://github.com/google-ai-edge/mediapipe) | ^1.2.3 | Apache-2.0 | MediaPipe Hand Landmarker 推理 |
| [puppeteer-core](https://github.com/puppeteer/puppeteer) | ^25.18.1 | Apache-2.0 | 端到端验证（仅开发） |
| [Ma Shan Zheng（马善政毛笔楷书）](https://github.com/google/fonts/tree/main/ofl/mashanzheng) | 子集 WOFF2（约 20 KB） | SIL Open Font License 1.1 | 标题、礼签、降临历与贺卡题字书法字体 |

## 书法字体（Ma Shan Zheng / 马善政毛笔楷书）

- **上游来源**：<https://github.com/google/fonts/raw/main/ofl/mashanzheng/MaShanZheng-Regular.ttf>
- **开源协议**：SIL Open Font License 1.1（允许以子集化形式随开源静态站点分发与嵌入，字体本身不可单独作为商业字体包出售）
- **子集构建**：仓库内仅提交经 `scripts/build-font-subset.py` 按静态文案抽字生成的 `src/assets/fonts/MaShanZheng-subset.woff2` 与字表 `src/assets/fonts/subset-chars.txt`；用户自定义输入的贺卡收件人姓名使用系统衬线字体栈（`--font-serif`）回退显示。

## MediaPipe Hand Landmarker 模型

Google MediaPipe 的 WASM 从 npm 依赖复制，手部关键点模型由浏览器或可选下载命令从官方地址取得。源码仓库不随附这些文件。使用或再分发时请遵循相关上游许可与模型说明：

- <https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker>
- <https://github.com/google-ai-edge/mediapipe>

代码中的 CDN 兜底地址为 MediaPipe 官方模型存储：

`https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`

## 视觉与音频素材

宣纸、墨树、水墨礼盒、雪点、降临历挂饰与朱印均由程序在本地绘制；山水轮廓基于设计稿拟合；背景圣诞乐曲与交互音效通过 WebAudio API 实时合成公有领域乐谱（《Jingle Bells》《Silent Night》），不含第三方音频文件。
