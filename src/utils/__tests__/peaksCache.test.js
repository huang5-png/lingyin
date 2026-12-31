import { describe, it, expect } from 'vitest'
import { buildPeaksCacheKey, encodePeaksForCache } from '../peaksCache'

describe('peaksCache helpers', () => {
  it('builds distinct fingerprints when path, size or mtime changes', () => {
    const k1 = buildPeaksCacheKey('E:/audio/t1.wav', { size: 1024, mtime: 1700000000000 })
    const k2 = buildPeaksCacheKey('E:/audio/t1.wav', { size: 2048, mtime: 1700000000000 })
    const k3 = buildPeaksCacheKey('E:/audio/t1.wav', { size: 1024, mtime: new Date(1700000005000) })
    const k4 = buildPeaksCacheKey('E:/audio/t1.wav', { size: 1024, mtime: new Date(1700000000000) })

    expect(k1).not.toBe(k2)
    expect(k1).not.toBe(k3)
    expect(k1).toBe(k4)
  })

  it('encodes peaks into compact Float32Arrays rounded to 3 decimal places', () => {
    const encoded = encodePeaksForCache([[0.123456, -0.987654, NaN]])
    expect(encoded).toHaveLength(1)
    expect(encoded[0]).toBeInstanceOf(Float32Array)
    expect(encoded[0][0]).toBeCloseTo(0.123, 3)
    expect(encoded[0][1]).toBeCloseTo(-0.988, 3)
    expect(encoded[0][2]).toBe(0)
  })
})
