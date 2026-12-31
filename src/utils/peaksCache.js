// 本地音频波形 peaks 的 IndexedDB 持久缓存。
// 背景：WaveSurfer 官方指出整首 decodeAudioData 会把整段 PCM 解进内存（长音频可达数百 MB）。
// 本应用本地文件仍沿用“先播、后台生成波形”的 MediaElement 后端方案，这里只缓存抽出的峰值：
// 同一文件（路径 + 大小 + mtime 指纹一致）再次播放/切回时直接用缓存 peaks 渲染波形，
// 不再整首读取 + 解码；未命中时行为与旧版一致（后台解码一次并写缓存）。
const DB_NAME = 'lingyin-waveform-cache'
const DB_VERSION = 1
const STORE_NAME = 'peaks'
const LAST_USED_INDEX = 'lastUsed'
const CACHE_VERSION = 1
const MAX_ENTRIES = 200

let dbPromise = null
let writeCount = 0

function peaksPerf() {
  const perf = (window.__lingyinPerf = window.__lingyinPerf || {})
  if (!perf.peaks) {
    perf.peaks = { hits: 0, misses: 0, decodes: 0, cacheWrites: 0, cacheErrors: 0, lastDecodeMs: 0, lastPoints: 0 }
  }
  return perf.peaks
}

function hasIndexedDB() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null
}

function openDb() {
  if (!hasIndexedDB()) return Promise.resolve(null)
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION)
        request.onupgradeneeded = () => {
          try {
            const db = request.result
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })
              store.createIndex(LAST_USED_INDEX, 'lastUsed')
            }
          } catch (_) {}
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => { dbPromise = null; resolve(null) }
        request.onblocked = () => resolve(null)
      } catch (_) {
        dbPromise = null
        resolve(null)
      }
    })
  }
  return dbPromise
}

// 指纹：路径 + 文件大小 + mtime；文件被替换/修改后自动失效，不会画出旧波形
export function buildPeaksCacheKey(audioPath, statInfo) {
  const size = statInfo && Number.isFinite(Number(statInfo.size)) ? Number(statInfo.size) : 0
  let mtime = 0
  if (statInfo && statInfo.mtime !== undefined && statInfo.mtime !== null) {
    const t = statInfo.mtime instanceof Date ? statInfo.mtime.getTime() : Number(statInfo.mtime)
    if (Number.isFinite(t)) mtime = Math.round(t)
  }
  return `v${CACHE_VERSION}|${audioPath}|${size}|${mtime}`
}

// 压缩成每通道 2000 点的 Float32Array（保留正负号，与 WaveSurfer exportPeaks 口径一致）；
// 相比旧版 4000 点 number[]，内存与序列化体积更小，在桌面波形宽度下观感一致。
export function encodePeaksForCache(peaks) {
  if (!Array.isArray(peaks)) return []
  return peaks.map((channel) => Float32Array.from(channel || [], (v) => {
    const n = Number(v) || 0
    return Math.round(n * 1000) / 1000
  }))
}

function recordIsValid(rec) {
  return !!(
    rec &&
    rec.version === CACHE_VERSION &&
    Array.isArray(rec.peaks) &&
    rec.peaks.length > 0 &&
    Number(rec.duration) > 0 &&
    rec.peaks.every((channel) => Array.isArray(channel) || ArrayBuffer.isView(channel))
  )
}

async function pruneOldEntries(db) {
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    const countReq = store.count()
    countReq.onsuccess = () => {
      const overflow = (countReq.result || 0) - MAX_ENTRIES
      if (overflow <= 0) return
      let remaining = overflow
      const cursorReq = store.index(LAST_USED_INDEX).openCursor()
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result
        if (!cursor || remaining <= 0) return
        cursor.delete()
        remaining -= 1
        cursor.continue()
      }
    }
    await new Promise((resolve) => {
      tx.oncomplete = resolve
      tx.onerror = resolve
      tx.onabort = resolve
    })
  } catch (_) {}
}

export async function getCachedPeaks(key) {
  const stats = peaksPerf()
  try {
    const db = await openDb()
    if (!db || !key) return null
    const record = await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const getReq = store.get(key)
        let found = null
        getReq.onsuccess = () => {
          const rec = getReq.result
          if (recordIsValid(rec)) {
            found = rec
            // 命中即刷新 lastUsed（用于 LRU 淘汰）
            try { store.put({ ...rec, lastUsed: Date.now() }) } catch (_) {}
          }
        }
        tx.oncomplete = () => resolve(found)
        tx.onerror = () => resolve(null)
        tx.onabort = () => resolve(null)
      } catch (_) {
        resolve(null)
      }
    })
    if (!record) return null
    stats.hits += 1
    return { peaks: record.peaks, duration: Number(record.duration) }
  } catch (_) {
    stats.cacheErrors += 1
    return null
  }
}

export async function setCachedPeaks(key, peaks, duration) {
  const stats = peaksPerf()
  try {
    const db = await openDb()
    if (!db || !key) return false
    const compact = encodePeaksForCache(peaks)
    if (!compact.length || !(Number(duration) > 0) || !compact[0].length) return false
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put({
          key,
          version: CACHE_VERSION,
          peaks: compact,
          duration: Number(duration),
          peakCount: compact[0].length,
          lastUsed: Date.now(),
        })
        tx.oncomplete = resolve
        tx.onerror = resolve
        tx.onabort = resolve
      } catch (_) {
        resolve()
      }
    })
    writeCount += 1
    if (writeCount % 8 === 0) pruneOldEntries(db)
    return true
  } catch (_) {
    stats.cacheErrors += 1
    return false
  }
}

export async function clearPeaksCache() {
  try {
    const db = await openDb()
    if (!db) return false
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).clear()
        tx.oncomplete = resolve
        tx.onerror = resolve
        tx.onabort = resolve
      } catch (_) {
        resolve()
      }
    })
    return true
  } catch (_) {
    return false
  }
}
