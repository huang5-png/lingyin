import { describe, it, expect, vi } from 'vitest'
import { formatMediaTime, formatDateYMD, formatDownloadSize, formatSpeed } from '../format'
import { throttle } from '../throttle'

describe('formatMediaTime', () => {
  it('formats under one hour as M:SS', () => {
    expect(formatMediaTime(0)).toBe('0:00')
    expect(formatMediaTime(65.9)).toBe('1:05')
    expect(formatMediaTime(3599)).toBe('59:59')
  })

  it('formats one hour or more as H:MM:SS', () => {
    expect(formatMediaTime(3600)).toBe('1:00:00')
    expect(formatMediaTime(3725)).toBe('1:02:05')
  })

  it('handles invalid input', () => {
    expect(formatMediaTime(null)).toBe('0:00')
    expect(formatMediaTime(-3)).toBe('0:00')
    expect(formatMediaTime('abc')).toBe('0:00')
  })
})

describe('formatDateYMD', () => {
  it('returns empty string for missing or invalid dates', () => {
    expect(formatDateYMD('')).toBe('')
    expect(formatDateYMD('not-a-date')).toBe('')
  })

  it('formats a local date with zero padding', () => {
    expect(formatDateYMD(new Date(2026, 0, 5, 12, 0, 0))).toBe('2026-01-05')
  })
})

describe('download formatters', () => {
  it('formats sizes and speeds', () => {
    expect(formatDownloadSize(0)).toBe('--')
    expect(formatDownloadSize(1536)).toBe('1.5 KB')
    expect(formatDownloadSize(1024 ** 3 * 2)).toBe('2.00 GB')
    expect(formatSpeed(0)).toBe('--')
    expect(formatSpeed(2048)).toBe('2.0 KB/s')
  })
})

describe('throttle', () => {
  it('runs at most once per delay window', () => {
    let calls = 0
    let now = 1000
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now)
    try {
      const fn = throttle(() => { calls++ }, 100)
      fn(); fn(); now = 1050; fn(); now = 1100; fn()
      expect(calls).toBe(2)
    } finally {
      spy.mockRestore()
    }
  })
})
