# 墨境·圣诞 · 墨韵平安夜 | Ink Silent Night

一件可运行于独立 H5 与微信小程序 `<web-view>` 的交互式水墨圣诞体验。九层宣纸折扇宫灯圣诞树与立体折纸描金星自初雪中舒展成形，散开后化作西湖山水长卷与悬空清月；树前有可点击开启的水墨礼盒，枝梢悬着 24 枚降临历挂饰，随昼夜切换宣纸松青文创与立式暖光宫灯两种境界，并可题字落款封缄为双面水墨圣诞贺卡。

![墨境·圣诞 · 宣纸折扇宫灯树（昼）](docs/preview-desktop.png)

![墨境·圣诞 · 宣纸折扇宫灯树（夜）](docs/preview-night.png)

![散墨后的西湖山水与清月](docs/preview-landscape.png)

## 作品特色

- **宣纸折扇宫灯树 · 聚散成画**：九层错落折扇宣纸树冠配镂空菱格窗棂、纤细描金边与 3D 螺旋流金丝带；昼为米白宣纸晕染松青黛绿，夜为深松靛外檐内透琥珀暖烛光的立式宫灯。点击 3D 立体折纸描金星（散墨后化作悬空素月）、按 `Space` 或张掌/握拳即可在宫灯树与西湖山水长卷之间丝滑过渡，亦可切换龙卷风、姜饼人、雪花雨三种形态。
- **水墨礼盒与 24 日降临历**：树前扇形排布三只写意水墨礼盒（12 月 24 日平安夜额外浮现第四只平安夜特别礼盒），枝间按黄金螺旋挂满 24 枚降临历挂饰，每日解锁并收藏当日水墨联语。
- **昼/夜双主题与圣诞乐声**：默认昼宣纸（`#f4efe4`），在夜间时段（18:00–05:59）、开启摄像头或 12 月 24 日平安夜自动切换为夜墨宣纸（`#0f1726`）；内置纯 WebAudio 合成的古筝/编钟版《铃儿响叮当》与《平安夜》及交互音效。
- **双面水墨圣诞贺卡**：一键截取当前三维画面裱框成正面（`1800 × 1200`），背面可题「致 ______」、选用已解锁的降临历联语或经典联语、盖下「墨」字朱印火漆，支持正反单面或合卷（`1800 × 2440`）导出与长按保存。
- **毛笔书法字体子集**：集成开源字体马善政毛笔楷书（Ma Shan Zheng，SIL OFL 1.1）构建期子集（约 20 KB WOFF2），零外网字体请求。

## 微信小程序 `<web-view>` 集成指南

本项目原生支持直接嵌入微信小程序 `<web-view>`（如「圣奶人格研究」小程序）：

1. **安全域与视口**：部署至已在小程序后台配置的 HTTPS 业务域名；页面已配置 `viewport-fit=cover`、`overscroll-behavior: none` 与安全区内边距（`env(safe-area-inset-*)`）。
2. **零阻塞外链**：`<head>` 不加载任何外部阻塞脚本；若宿主环境注入了 `window.__wxjs_environment === 'miniprogram'` 与 `wx.miniProgram`，`src/core/wechat.ts` 会自动安全桥接，在贺卡生成与降临历点亮时尝试发送轻量消息（`wx.miniProgram.postMessage`），缺失时静默降级。
3. **流量与受限能力保护**：
   - 检测到微信 / 小程序 / 移动端环境时，绝不在后台预下载约 37 MB 的手势模型；
   - 点击雪球开启摄像头时优先执行安全上下文与 `getUserMedia` 快速检测，若微信 `<web-view>` 拦截摄像头则立即弹出朱砂礼签降级提示，主三维触屏交互与贺卡功能保持完整可用；
   - 贺卡导出以真实 `<img>` 渲染，支持 iOS 微信 WKWebView 直接长按保存图片。
4. **评测 URL 参数**：
   - `?theme=day` / `?theme=night` / `?theme=auto`：覆盖昼/夜主题
   - `?date=YYYY-MM-DD`：覆盖当前日期（如 `?date=2026-12-24` 预览平安夜全亮与特别礼盒）

## 本地运行与构建

需要 Node.js `>= 22.12.0`；如需重新生成书法字体子集，需 Python 3 及 `fonttools`、`brotli`。

```sh
# 安装依赖
npm ci

# 启动开发服务器（http://127.0.0.1:5183）
npm run dev

# 类型检查与生产构建（输出到 dist/）
npm run typecheck
npm run build
```

### 资源与字体子集命令

```sh
# 复制 MediaPipe WASM（加 --with-model 可同时缓存同域手势模型到 public/models/）
npm run assets:vision

# 基于 src/core/fontChars.ts 重新生成约 20 KB 的 MaShanZheng-subset.woff2
npm run font:subset
```

## 验证命令

- `npm run test:logic`：降临历、设备/微信环境、主题判定、手势分类、状态机、粒子树、水墨礼盒与贺卡逻辑单元测试。
- `npm run verify`：构建并以无头浏览器验证桌面端（`1440×900`）、移动端（`390×844`）、微信 `<web-view>` 模拟、昼夜主题及降级路径，输出截图至 `shots/`。
- `npm run verify:all`：运行全部逻辑测试与无头浏览器回归。

## 许可与致谢

- 项目源码采用 [MIT 许可](LICENSE)。
- 第三方依赖、MediaPipe 模型与马善政毛笔楷书（SIL OFL 1.1）署名见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 仓库地址：<https://github.com/morning-gong/ink-silent-night>
