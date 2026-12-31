// 在线作品（asmr.one / ASMR-One API）字幕提取工具
// tracks 树里的 type:'text' 文件是字幕/台本，例如：
//   WAV/无SE/Track01：xxx.wav.vtt   （与音频同目录同名的 WebVTT 字幕）
//   大家一起来翻译_台本/Track01：xxx.txt （内容同样是 WEBVTT 的翻译字幕）
// 同一个字幕可能出现在多个目录（WAV、WAV/无SE、翻译台本），这里做归一化去重。
import { getBasename, getExtension, audioExts } from './scanner'

const SUBTITLE_EXTS = ['.vtt', '.srt', '.lrc', '.ass', '.ssa', '.txt']

function normalizeTracks(tracks) {
  if (!tracks) return []
  if (Array.isArray(tracks)) return tracks
  if (Array.isArray(tracks.tracks)) return tracks.tracks
  if (Array.isArray(tracks.data)) return tracks.data
  if (Array.isArray(tracks.list)) return tracks.list
  if (typeof tracks === 'object') {
    const keys = Object.keys(tracks)
    if (keys.length > 0 && keys.every((k) => /^\d+$/.test(k))) return keys.map((k) => tracks[k])
  }
  return []
}

// "Track01：xxx.wav.vtt" -> "track01：xxx"
// "Track01：xxx.txt" -> "track01：xxx"
function normalizeStem(name) {
  let base = getBasename(name || '')
  for (let i = 0; i < 6; i++) {
    const ext = getExtension(base)
    if (audioExts.includes(ext) || SUBTITLE_EXTS.includes(ext)) base = getBasename(base)
    else break
  }
  return base.trim().toLowerCase()
}

export function extractOnlineSubtitles(tracks) {
  const root = normalizeTracks(tracks)
  const candidates = []
  const walk = (list, folderPath) => {
    for (const track of list || []) {
      if (!track) continue
      if (track.type === 'folder' && Array.isArray(track.children)) {
        walk(track.children, folderPath ? `${folderPath}/${track.title}` : track.title)
      } else if (track.type === 'text') {
        const title = track.title || ''
        const ext = getExtension(title)
        if (!SUBTITLE_EXTS.includes(ext)) continue
        // API 文本流地址（与音频同样的接口域名，需要代理/VPN 才能访问）
        const url = track.mediaStreamUrl || track.mediaDownloadUrl || ''
        if (!url) continue
        const relPath = folderPath ? `${folderPath}/${title}` : title
        candidates.push({
          name: title,
          path: url,
          isOnline: true,
          size: track.size || 0,
          duration: track.duration || null,
          folder: folderPath || '',
          relativePath: relPath,
          displayName: relPath.replace(/\//g, ' / '),
          onlineHash: track.hash || '',
          downloadUrl: track.mediaDownloadUrl || '',
        })
      }
    }
  }
  walk(root, '')

  // 优先保留正式字幕扩展名（.vtt/.srt/...），.txt 翻译稿排在后面
  const sorted = candidates.map((c, idx) => ({ c, idx })).sort((a, b) => {
    const at = getExtension(a.c.name) === '.txt' ? 1 : 0
    const bt = getExtension(b.c.name) === '.txt' ? 1 : 0
    if (at !== bt) return at - bt
    return a.idx - b.idx
  })

  const result = []
  const seen = new Set()
  for (const { c } of sorted) {
    const key = `${normalizeStem(c.name)}|${c.size || 0}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(c)
  }
  // 按曲目/文件名自然顺序排列
  result.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'zh-CN', { numeric: true }))
  return result
}