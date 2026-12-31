import { describe, it, expect } from 'vitest'
import { findAllSubtitlesForAudio } from '../scanner'

describe('findAllSubtitlesForAudio (multi-ext & track isolation)', () => {
  it('matches multi-extension online subtitle (.wav.vtt) to .m4a audio accurately', () => {
    const subs = [
      { name: 'Track01：おやすみ.wav.vtt', path: '/a/Track01：おやすみ.wav.vtt' },
      { name: 'Track02：耳かき.wav.vtt', path: '/a/Track02：耳かき.wav.vtt' },
      { name: 'Track02：耳かき.wav.txt', path: '/b/Track02：耳かき.wav.txt' },
    ]
    const matched = findAllSubtitlesForAudio('Track02：耳かき.m4a', subs, '/a/Track02：耳かき.m4a')
    expect(matched.map((m) => m.file.name)).not.toContain('Track01：おやすみ.wav.vtt')
    expect(matched[0].file.name).toBe('Track02：耳かき.wav.vtt')
    expect(matched[0].matchScore).toBeGreaterThanOrEqual(95)
    expect(matched.some((m) => m.file.name === 'Track02：耳かき.wav.txt')).toBe(true)
  })

  it('excludes subtitles explicitly belonging to another Track number even with similar names', () => {
    const subs = [
      { name: 'Track01_朝のご挨拶と耳かき.vtt', path: '/sub/Track01_朝のご挨拶と耳かき.vtt' },
      { name: '第3轨_夜のささやき.srt', path: '/sub/第3轨_夜のささやき.srt' },
    ]
    const matched = findAllSubtitlesForAudio('Track02_朝のご挨拶と耳かき.wav', subs, '/audio/Track02_朝のご挨拶と耳かき.wav')
    expect(matched).toHaveLength(0)
  })
})
