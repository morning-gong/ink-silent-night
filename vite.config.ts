import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  assetsInclude: ['**/landscape-points.bin', '**/*.woff2'],
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5183,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 5184,
    strictPort: true,
  },
  build: {
    target: 'es2020',
    // 警告线按拆分后的实测体积设定：应用入口块约 497 kB、three 厂商块
    // 约 540 kB（three.js 本体不可再拆），上限取 550 kB——任何一块继续
    // 明显变大都会重新触发警告，而不是像以前那样调到 1400 把问题藏起来。
    chunkSizeWarningLimit: 550,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // MediaPipe 只经动态 import 进入，单独成块并保持按需加载
            { name: 'vision', test: /@mediapipe\/tasks-vision/ },
            { name: 'three-core', test: /three\.core/ },
            { name: 'three', test: /node_modules\/three\// },
            { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
            { name: 'vendor', test: /node_modules\// },
          ],
        },
      },
    },
  },
})
