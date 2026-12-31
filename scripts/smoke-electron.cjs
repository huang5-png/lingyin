/**
 * 隐藏窗口冒烟测试：以临时 userData 目录启动 Electron，验证 preload 桥接、
 * React 首屏渲染、只读白名单与运行时图标后自动退出，不触碰真实用户数据。
 * 用法：npm run smoke（需先 npm run build:vite）
 */
const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const electron = require('electron')
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'lingyin-smoke-'))
const env = {
  ...process.env,
  NODE_ENV: 'production',
  LINGYIN_SMOKE_TEST: '1',
  LINGYIN_USER_DATA_DIR: userData,
}
delete env.ELECTRON_RUN_AS_NODE

const child = spawn(electron, ['.'], { cwd: path.resolve(__dirname, '..'), env, stdio: 'inherit' })
const hardTimeout = setTimeout(() => {
  console.error('[smoke] hard timeout, killing electron')
  try { child.kill() } catch (_) {}
}, 45000)

child.on('exit', (code) => {
  clearTimeout(hardTimeout)
  // 清理本次临时用户数据
  try { fs.rmSync(userData, { recursive: true, force: true }) } catch (_) {}
  console.log(`[smoke] electron exited with code ${code}`)
  process.exit(code ?? 1)
})
child.on('error', (err) => {
  clearTimeout(hardTimeout)
  console.error('[smoke] failed to launch electron:', err.message)
  process.exit(1)
})
