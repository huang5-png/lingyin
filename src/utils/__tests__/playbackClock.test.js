import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  getPlaybackTime,
  setPlaybackTime,
  resetPlaybackTime,
  subscribePlaybackTime,
} from '../../hooks/usePlaybackTime'

describe('usePlaybackTime external clock store', () => {
  beforeEach(() => {
    resetPlaybackTime()
  })

  it('stores positive finite numbers and clamps invalid/negative values to 0', () => {
    setPlaybackTime(12.5)
    expect(getPlaybackTime()).toBe(12.5)

    setPlaybackTime(-3)
    expect(getPlaybackTime()).toBe(0)

    setPlaybackTime(Number.NaN)
    expect(getPlaybackTime()).toBe(0)
  })

  it('notifies subscribers only on changes and isolates listener errors', () => {
    const badListener = vi.fn(() => {
      throw new Error('boom')
    })
    const goodListener = vi.fn()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const unsub1 = subscribePlaybackTime(badListener)
    const unsub2 = subscribePlaybackTime(goodListener)

    setPlaybackTime(5)
    expect(badListener).toHaveBeenCalledTimes(1)
    expect(goodListener).toHaveBeenCalledTimes(1)

    // 相同值不重复通知
    setPlaybackTime(5)
    expect(goodListener).toHaveBeenCalledTimes(1)

    unsub1()
    unsub2()
    setPlaybackTime(9)
    expect(goodListener).toHaveBeenCalledTimes(1)

    warnSpy.mockRestore()
  })
})
