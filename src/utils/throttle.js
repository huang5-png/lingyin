/** 基于 performance.now() 的前沿节流：delay 毫秒内只执行一次 */
export function throttle(fn, delay) {
  let lastTime = 0
  return function throttled(...args) {
    const now = performance.now()
    if (now - lastTime >= delay) {
      lastTime = now
      return fn.apply(this, args)
    }
  }
}
