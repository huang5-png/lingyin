import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // 仅把首屏必需的框架/HTTP 基础库拆成稳定 vendor 块；wavesurfer 等由动态 import 自动拆成按需分包
        manualChunks(id) {
          if (!id || !id.includes('node_modules')) return undefined
          const normalized = id.replace(/\\/g, '/')
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(normalized)) return 'vendor-react'
          if (/\/node_modules\/axios\//.test(normalized)) return 'vendor-http'
          return undefined
        },
      },
    },
  },
  test: {
    // 只跑桌面端源码的测试；手机版是独立工程，不被根目录测试误扫重复执行
    include: ['src/**/*.test.{js,jsx}', 'electron/__tests__/*.test.js'],
    exclude: ['node_modules/**', '聆音手机版/**', 'release/**', 'dist/**', 'dist-electron/**'],
  },
})
