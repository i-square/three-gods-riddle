import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 开发时前端在 5173，接口默认代理到本地 3001 端口的服务端；可用 API_PROXY_TARGET 覆盖。
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3001'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    host: true,
    proxy: { '/api': { target: apiTarget, changeOrigin: true } },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // 3D 引擎单独成块：账号页、后台页用不到它，按需加载
        manualChunks(id) {
          if (/node_modules\/(three|@react-three|postprocessing|maath)/.test(id)) {
            return 'three'
          }
        },
      },
    },
  },
})
