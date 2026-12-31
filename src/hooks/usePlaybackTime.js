// 播放时钟外部 store：把 4–15Hz 的播放进度从 React 根组件 state 中拆出来。
// - 需要平滑进度的组件（沉浸页/右侧歌词高亮、时间显示等）用 usePlaybackTime() 订阅完整时间，更新频率与原实现一致；
// - 只需要在某个派生值变化时才重渲染的地方（章节徽标、台本高亮行、书签命中、整数秒显示）用 usePlaybackSelector()，
//   selector 必须返回原始值（string/number/boolean/null），这样每次 tick 只做一次轻量计算，不触发整树渲染。
import { useCallback, useRef, useSyncExternalStore } from 'react'

let playbackTime = 0
const listeners = new Set()

export function getPlaybackTime() {
  return playbackTime
}

export function setPlaybackTime(time) {
  const value = Number(time)
  const next = Number.isFinite(value) && value > 0 ? value : 0
  if (next === playbackTime) return
  playbackTime = next
  for (const listener of listeners) {
    try {
      listener()
    } catch (e) {
      // 单个订阅者异常不能影响其它订阅者与播放主流程
      console.warn('[playbackClock] listener error:', e?.message || e)
    }
  }
}

export function resetPlaybackTime() {
  setPlaybackTime(0)
}

export function subscribePlaybackTime(listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function subscribe(callback) {
  return subscribePlaybackTime(callback)
}

function getServerSnapshot() {
  return 0
}

// 订阅完整播放时间：组件按 timeupdate 的原频率重渲染（仅该组件自身）
export function usePlaybackTime() {
  return useSyncExternalStore(subscribe, getPlaybackTime, getServerSnapshot)
}

// 订阅派生值：只有 selector 结果变化时才触发该组件重渲染
export function usePlaybackSelector(selector) {
  const selectorRef = useRef(selector)
  selectorRef.current = selector
  const getSnapshot = useCallback(() => selectorRef.current(getPlaybackTime()), [])
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
