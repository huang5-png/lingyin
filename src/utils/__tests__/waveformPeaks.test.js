import { describe, it, expect } from 'vitest'
import { computeChannelPeaks, extractPeaksFromAudioBuffer } from '../waveformPeaks'

describe('computeChannelPeaks', () => {
  it('keeps the signed sample with the largest magnitude in each bucket', () => {
    const peaks = computeChannelPeaks([new Float32Array([0.1, -0.9, 0.4, -0.2])], 2)
    expect(peaks).toHaveLength(1)
    expect(peaks[0]).toHaveLength(2)
    expect(peaks[0][0]).toBeCloseTo(-0.9, 5)
    expect(peaks[0][1]).toBeCloseTo(0.4, 5)
  })

  it('limits to two channels and fills empty buckets with zero', () => {
    const peaks = computeChannelPeaks([
      new Float32Array([0]),
      new Float32Array([1]),
      new Float32Array([9]),
    ], 3)
    expect(peaks).toHaveLength(2)
    expect(peaks[0][0]).toBe(0)
    expect(peaks[1][0]).toBe(1)
  })

  it('returns an empty array for missing input', () => {
    expect(computeChannelPeaks(null)).toEqual([])
    expect(extractPeaksFromAudioBuffer(null)).toEqual([])
  })

  it('extracts channels from an AudioBuffer-like object', () => {
    const fake = {
      numberOfChannels: 1,
      getChannelData: () => new Float32Array([0.5, -0.25]),
    }
    const peaks = extractPeaksFromAudioBuffer(fake, 2)
    expect(peaks).toEqual([[0.5, -0.25]])
  })
})
