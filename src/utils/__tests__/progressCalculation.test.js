import { describe, it, expect } from 'vitest'
import { calculateWorkProgress } from '../../../electron/db.js'

describe('calculateWorkProgress 收听进度精准计算', () => {
  it('单曲目作品听了 90% 时，进度正确显示为 90%', () => {
    const work = {
      id: 'work_1',
      audioFiles: [{ path: 'track1.mp3' }],
    }
    const progressMap = {
      'work_1::track1.mp3': { currentTime: 90, duration: 100, lastPlayed: 1000 },
    }
    const result = calculateWorkProgress(work, progressMap)
    expect(result.percentage).toBe(90)
    expect(result.totalPlayed).toBe(90)
    expect(result.totalDuration).toBe(100)
    expect(result.lastPlayed).toBe(1000)
  })

  it('多曲目作品：只听了其中一首的 90% 时，整部作品进度按全部曲目等比均摊（如2首应为45%而非90%）', () => {
    const work = {
      id: 'work_multi',
      audioFiles: [
        { path: 'track1.mp3' },
        { path: 'track2.mp3' },
      ],
    }
    const progressMap = {
      'work_multi::track1.mp3': { currentTime: 90, duration: 100, lastPlayed: 1000 },
    }
    const result = calculateWorkProgress(work, progressMap)
    expect(result.percentage).toBe(45)
    expect(result.totalPlayed).toBe(90)
    expect(result.totalDuration).toBe(100)
  })

  it('多曲目作品全部曲目听完时，进度为 100%', () => {
    const work = {
      id: 'work_complete',
      audioFiles: [
        { path: 'track1.mp3' },
        { path: 'track2.mp3' },
      ],
    }
    const progressMap = {
      'work_complete::track1.mp3': { currentTime: 100, duration: 100, lastPlayed: 1000 },
      'work_complete::track2.mp3': { currentTime: 200, duration: 200, lastPlayed: 2000 },
    }
    const result = calculateWorkProgress(work, progressMap)
    expect(result.percentage).toBe(100)
    expect(result.lastPlayed).toBe(2000)
  })

  it('无任何播放记录时，进度返回 0%', () => {
    const work = {
      id: 'work_empty',
      audioFiles: [{ path: 'track1.mp3' }],
    }
    const result = calculateWorkProgress(work, {})
    expect(result.percentage).toBe(0)
    expect(result.totalPlayed).toBe(0)
  })

  it('audioFiles 尚未加载时通过 audioCount 作为分母兜底计算', () => {
    const work = {
      id: 'work_count_fallback',
      audioFiles: [],
      audioCount: 4,
    }
    const progressMap = {
      'work_count_fallback::track1.mp3': { currentTime: 100, duration: 100, lastPlayed: 1000 },
    }
    const result = calculateWorkProgress(work, progressMap)
    // 1 首听完占总 4 首的 25%
    expect(result.percentage).toBe(25)
  })
})
