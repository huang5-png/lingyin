import { useEffect, useRef, useState, useCallback, useImperativeHandle, forwardRef, memo } from 'react'
import { formatTime } from '../utils/subtitleParser'
import { PLAYBACK_RATES } from '../utils/playback'
import { extractPeaksFromAudioBuffer } from '../utils/waveformPeaks'
import { buildPeaksCacheKey, getCachedPeaks, setCachedPeaks } from '../utils/peaksCache'
import QueuePanel from './QueuePanel'
import TrackVariantCapsule from './TrackVariantCapsule'
import { ScriptIcon } from './Icons'
import './AudioPlayer.css'

// WaveSurfer 体积较大且只有本地文件生成波形时才用到：改为动态加载，不进入首屏主包；
// 首次本地播放时按需拉取（本地资产），此后复用同一个模块 Promise。
let waveSurferLoader = null
function loadWaveSurfer() {
  if (!waveSurferLoader) {
    waveSurferLoader = import('wavesurfer.js')
      .then((mod) => mod.default || mod)
      .catch((e) => {
        waveSurferLoader = null
        throw e
      })
  }
  return waveSurferLoader
}

// 本地波形解码串行化：同一时刻只允许一个整首 decodeAudioData，避免快速连续切歌时多份整段 PCM 同时驻留内存
let decodeChain = Promise.resolve()
function runExclusiveDecode(task) {
  const run = decodeChain.then(task, task)
  decodeChain = run.then(() => undefined, () => undefined)
  return run
}

// 每声道 2000 点即可覆盖桌面波形宽度（WaveSurfer 官方建议 1000–2000 点/声道）
const WAVEFORM_PEAK_COUNT = 2000

function peaksPerf() {
  const perf = (window.__lingyinPerf = window.__lingyinPerf || {})
  if (!perf.peaks) {
    perf.peaks = { hits: 0, misses: 0, decodes: 0, cacheWrites: 0, cacheErrors: 0, lastDecodeMs: 0, lastPoints: 0 }
  }
  return perf.peaks
}

function pathToFileURL(filePath) {
  if (!filePath) return ''
  let normalizedPath = filePath.replace(/\\/g, '/')
  if (/^[a-zA-Z]:\//.test(normalizedPath)) {
    return 'file:///' + normalizedPath.split('/').map((part, i) => {
      if (i === 0) return part
      return encodeURIComponent(part)
    }).join('/')
  }
  if (normalizedPath.startsWith('/')) {
    return 'file://' + normalizedPath.split('/').map((part, i) => {
      if (i === 0) return ''
      return encodeURIComponent(part)
    }).join('/')
  }
  return 'file:///' + normalizedPath.split('/').map(encodeURIComponent).join('/')
}

  const AudioPlayer = memo(forwardRef(function AudioPlayer(
  {
    audioPath, title, cover, onTimeUpdate, onReady, onPlayingChange, onFinish, workId,
    waveformHeight = 70, defaultVolume = 80, skipSeconds = 5,
    resumeTime = null,
    autoPlayOnLoad = true,
    onPrev, onNext, onToggleImmersive, onToast,
    // 播放队列相关
    queue = [], queueIndex = -1, loopMode = 'none', shuffle = false, showQueuePanel = false,
    onToggleQueue, onToggleLoop, onToggleShuffle,
    onPlayFromQueue, onRemoveFromQueue, onClearQueue, onReorderQueue, onCloseQueuePanel,
    // 播放速度相关
    playbackRate = 1, onPlaybackRateChange,
    // 书签相关
    onAddBookmark, hasCurrentBookmark = false, bookmarkCount = 0, onToggleBookmarksTab,
    // 剧情章节相关
    chapters = [],
    activeChapter = null,
    onSeekToChapter,
    onToggleChaptersTab,
    // 画集相关
    galleryImages = [],
    onOpenLightbox,
    onToggleGalleryTab,
    onToggleScriptTab,
    // 声态异构变体相关
    hasTrackVariants = false,
    currentTrackVariant = null,
    siblingTrackVariants = [],
    onHotSwapVariant,
    onOpenVariantCompare,
  },
  ref,
) {
  const waveformRef = useRef(null)
  const waveformContainerRef = useRef(null)
  const wavesurferRef = useRef(null)
  const audioElementRef = useRef(null)
  // 当前选曲是否允许加载完成后自动播放（同态热切从暂停态切换时为 false）
  const autoPlayOnLoadRef = useRef(autoPlayOnLoad)
  autoPlayOnLoadRef.current = autoPlayOnLoad
  const [audioElementReady, setAudioElementReady] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)

  // 同步播放状态给上层（沉浸模式播放/暂停图标等）
  useEffect(() => {
    if (typeof onPlayingChange === 'function') onPlayingChange(!!isPlaying)
  }, [isPlaying, onPlayingChange])
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(defaultVolume / 100)
  // 静音只影响实际输出音量，volume 始终保留静音前的记忆值，取消静音即可还原
  const [muted, setMuted] = useState(false)
  const effectiveVolume = muted ? 0 : volume
  const [isReady, setIsReady] = useState(false)
  const [error, setError] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [showTooltip, setShowTooltip] = useState(false)
  const [tooltipTime, setTooltipTime] = useState(0)
  const [tooltipPosition, setTooltipPosition] = useState(0)
  const volumeSliderRef = useRef(null)
  const [showPlaybackRate, setShowPlaybackRate] = useState(false)
  // A-B 片段循环：a/b 为秒数，enabled 表示已开始循环；按曲目维度使用，换曲自动清空
  const [abLoop, setAbLoop] = useState({ a: null, b: null, enabled: false })
  const abLoopRef = useRef(abLoop)
  // 续播位置：等底层 audio 元数据就绪后只应用一次（按 曲目+时间 去重）
  const resumeTimeRef = useRef(resumeTime)
  resumeTimeRef.current = resumeTime
  const resumeAppliedKeyRef = useRef(null)

  useEffect(() => {
    abLoopRef.current = abLoop
  }, [abLoop])

  // 切换音频时清空 A-B 循环（区间只对当前曲目有意义）
  useEffect(() => {
    setAbLoop((prev) => (
      prev.a === null && prev.b === null && !prev.enabled
        ? prev
        : { a: null, b: null, enabled: false }
    ))
  }, [audioPath])

  // 过滤 wavesurfer.js 内部的 AbortError 未捕获 Promise rejection
  useEffect(() => {
    const handler = (e) => {
      if (e.reason?.name === 'AbortError' || e.reason?.message?.includes('signal is aborted')) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('unhandledrejection', handler)
    return () => window.removeEventListener('unhandledrejection', handler)
  }, [])

  useImperativeHandle(ref, () => ({
    seekTo: (time) => {
      if (useSimpleMode && simpleAudioRef.current && duration > 0) {
        simpleAudioRef.current.currentTime = Math.max(0, Math.min(time, duration))
      } else if (wavesurferRef.current && duration > 0) {
        wavesurferRef.current.seekTo(time / duration)
      }
    },
    getCurrentTime: () => currentTime,
    getDuration: () => duration,
    play: () => {
      if (useSimpleMode && simpleAudioRef.current) {
        if (simpleAudioRef.current.paused) {
          simpleAudioRef.current.play()?.catch?.(() => {})
        }
      } else if (wavesurferRef.current && !wavesurferRef.current.isPlaying?.()) {
        wavesurferRef.current.play()
      }
    },
    playPause: () => {
      if (useSimpleMode && simpleAudioRef.current) {
        if (simpleAudioRef.current.paused) {
          simpleAudioRef.current.play()
        } else {
          simpleAudioRef.current.pause()
        }
      } else if (wavesurferRef.current) {
        wavesurferRef.current.playPause()
      }
    },
    pause: () => {
      if (useSimpleMode && simpleAudioRef.current) {
        if (!simpleAudioRef.current.paused) {
          simpleAudioRef.current.pause()
        }
      } else if (wavesurferRef.current) {
        if (wavesurferRef.current.isPlaying?.()) {
          wavesurferRef.current.pause()
        }
      }
    },
    setVolume: (v) => {
      const clamped = Math.max(0, Math.min(1, v))
      setVolume(clamped)
      // 调到非零音量时自动解除静音，让快捷键/睡眠定时器恢复音量即可出声
      if (clamped > 0) setMuted(false)
      if (useSimpleMode && simpleAudioRef.current) {
        simpleAudioRef.current.volume = clamped
      } else if (wavesurferRef.current) {
        wavesurferRef.current.setVolume(clamped)
      }
    },
    getVolume: () => volume,
    toggleMute: () => setMuted((prev) => !prev),
    setMuted: (v) => setMuted(!!v),
    getMuted: () => muted,
    skipBackward: (seconds) => {
      if (useSimpleMode && simpleAudioRef.current && currentTime > 0) {
        simpleAudioRef.current.currentTime = Math.max(0, simpleAudioRef.current.currentTime - (seconds || skipSeconds))
      } else if (wavesurferRef.current && currentTime > 0) {
        wavesurferRef.current.skip(-(seconds || skipSeconds))
      }
    },
    skipForward: (seconds) => {
      if (useSimpleMode && simpleAudioRef.current && currentTime < duration) {
        simpleAudioRef.current.currentTime = Math.min(duration, simpleAudioRef.current.currentTime + (seconds || skipSeconds))
      } else if (wavesurferRef.current && currentTime < duration) {
        wavesurferRef.current.skip(seconds || skipSeconds)
      }
    },
    setPlaybackRate: (rate) => {
      if (useSimpleMode && simpleAudioRef.current) {
        simpleAudioRef.current.playbackRate = rate
      } else if (wavesurferRef.current) {
        wavesurferRef.current.setPlaybackRate(rate)
      }
    },
    getPlaybackRate: () => playbackRate,
    isPlaying: () => isPlaying,
    getAudioElement: () => audioElementRef.current,
    // A-B 循环：供沉浸模式等外部调用
    cycleAbLoop: () => cycleAbLoop(),
    getAbLoop: () => abLoopRef.current,
  }))

  const handlePlayPause = () => {
    if (useSimpleMode && simpleAudioRef.current) {
      if (simpleAudioRef.current.paused) {
        simpleAudioRef.current.play()
      } else {
        simpleAudioRef.current.pause()
      }
    } else if (wavesurferRef.current) {
      wavesurferRef.current.playPause()
    }
  }

  const handleVolumeChange = (e) => {
    const v = parseFloat(e.target.value)
    setVolume(v)
    // 拖动音量条到非零值即视为解除静音
    if (v > 0) setMuted(false)
    if (useSimpleMode && simpleAudioRef.current) {
      simpleAudioRef.current.volume = v
    } else if (wavesurferRef.current) {
      wavesurferRef.current.setVolume(v)
    }
  }

  const skipBackward = () => {
    if (useSimpleMode && simpleAudioRef.current && currentTime > 0) {
      simpleAudioRef.current.currentTime = Math.max(0, simpleAudioRef.current.currentTime - skipSeconds)
    } else if (wavesurferRef.current && currentTime > 0) {
      wavesurferRef.current.skip(-skipSeconds)
    }
  }

  const skipForward = () => {
    if (useSimpleMode && simpleAudioRef.current && currentTime < duration) {
      simpleAudioRef.current.currentTime = Math.min(duration, simpleAudioRef.current.currentTime + skipSeconds)
    } else if (wavesurferRef.current && currentTime < duration) {
      wavesurferRef.current.skip(skipSeconds)
    }
  }

  const handleWaveformMouseMove = (e) => {
    if (!waveformContainerRef.current || !isReady || duration <= 0) return

    const rect = waveformContainerRef.current.getBoundingClientRect()
    const x = e.clientX - rect.left
    const percentage = Math.max(0, Math.min(1, x / rect.width))
    const time = percentage * duration

    // 使用百分比定位，避免大窗口下像素偏差
    setTooltipPosition(percentage * 100)
    setTooltipTime(time)
    setShowTooltip(true)
  }

  const handleWaveformMouseLeave = () => {
    setShowTooltip(false)
  }

  const handleWaveformClick = (e) => {
    if (!isReady) return
    if (duration <= 0) return

    const container = waveformContainerRef.current
    if (!container) return

    const rect = container.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const percentage = clickX / rect.width
    const clampedPercentage = Math.max(0, Math.min(1, percentage))

    if (useSimpleMode && simpleAudioRef.current) {
      simpleAudioRef.current.currentTime = clampedPercentage * duration
    } else if (wavesurferRef.current) {
      wavesurferRef.current.seekTo(clampedPercentage)
    }
  }

  const [useSimpleMode, setUseSimpleMode] = useState(false)
  const simpleAudioRef = useRef(null)

  // 读取播放器当前真实时间（优先从底层媒体元素取，避免依赖节流后的 state）
  const getLiveTime = useCallback(() => {
    if (useSimpleMode && simpleAudioRef.current) {
      return simpleAudioRef.current.currentTime || 0
    }
    const ws = wavesurferRef.current
    if (ws && typeof ws.getCurrentTime === 'function') {
      return ws.getCurrentTime() || 0
    }
    return currentTime
  }, [useSimpleMode, currentTime])

  const tryApplyResume = useCallback((media) => {
    const t = resumeTimeRef.current
    if (!media || typeof t !== 'number' || !Number.isFinite(t) || t <= 0) return
    if (typeof media.readyState === 'number' && media.readyState < 1) return
    const key = `${audioPath}|${t}`
    if (resumeAppliedKeyRef.current === key) return
    const maxTime = media.duration && Number.isFinite(media.duration)
      ? Math.min(t, Math.max(0, media.duration - 0.5))
      : t
    try {
      media.currentTime = maxTime
      resumeAppliedKeyRef.current = key
      setCurrentTime(maxTime)
      onTimeUpdate?.(maxTime)
    } catch (e) {
      console.warn('恢复播放位置失败:', e.message)
    }
  }, [audioPath, onTimeUpdate])

  // A-B 循环三态切换：设置 A 点 → 设置 B 点并开启 → 关闭
  const cycleAbLoop = useCallback(() => {
    const cur = abLoopRef.current
    const t = getLiveTime()

    if (cur.enabled) {
      const next = { a: null, b: null, enabled: false }
      abLoopRef.current = next
      setAbLoop(next)
      onToast?.('A-B 循环已关闭', 'info')
      return
    }

    if (cur.a == null) {
      const next = { a: t, b: null, enabled: false }
      abLoopRef.current = next
      setAbLoop(next)
      onToast?.(`已设置 A 点：${formatTime(t)}，再次点击设置 B 点`, 'success')
      return
    }

    if (t <= cur.a + 0.3) {
      onToast?.('B 点需在 A 点之后', 'warning')
      return
    }

    const next = { a: cur.a, b: t, enabled: true }
    abLoopRef.current = next
    setAbLoop(next)
    // 立即跳回 A 点开始循环
    if (useSimpleMode && simpleAudioRef.current) {
      simpleAudioRef.current.currentTime = cur.a
    } else if (wavesurferRef.current && duration > 0) {
      wavesurferRef.current.seekTo(cur.a / duration)
    }
    setCurrentTime(cur.a)
    onToast?.(`A-B 循环已开启：${formatTime(cur.a)} - ${formatTime(t)}`, 'success')
  }, [getLiveTime, onToast, useSimpleMode, duration])

  const abLoopTitle = abLoop.enabled
    ? `A-B 循环中：${formatTime(abLoop.a)} - ${formatTime(abLoop.b)}，点击关闭`
    : abLoop.a != null
      ? `A 点 ${formatTime(abLoop.a)}，点击设置 B 点`
      : 'A-B 片段循环：点击设置 A 点'

  // 波形上的 A-B 区间高亮（未设置 B 点时预览到当前播放位置）
  const abRegion = (() => {
    if (abLoop.a == null || duration <= 0) return null
    const end = abLoop.b != null ? abLoop.b : Math.max(currentTime, abLoop.a)
    const startPct = Math.max(0, Math.min(100, (abLoop.a / duration) * 100))
    const widthPct = Math.max(0, Math.min(100 - startPct, ((end - abLoop.a) / duration) * 100))
    return { startPct, widthPct, hasB: abLoop.b != null }
  })()

  useEffect(() => {
    let cancelled = false

    function loadAudio() {
      if (!audioPath) {
        return
      }

      const fileUrl = audioPath.startsWith('http') ? audioPath : pathToFileURL(audioPath)
      const isOnline = audioPath.startsWith('http')

      // waveformRef 可能因为 useSimpleMode=true 而不在 DOM 中
      // 简单模式不需要 waveformRef，直接 fallbackToSimpleMode
      // 在线音频也强制走简单模式：WaveSurfer 会单独 fetch 音频 URL，容易被 CDN 403 拒绝
      // 简单模式用 <audio> 元素直接播放（走 session 拦截器注入 Referer），后再异步生成波形
      if (!waveformRef.current || isOnline) {
        fallbackToSimpleMode()
        return
      }

      setIsReady(false)
      setAudioElementReady(false)
      setCurrentTime(0)
      setDuration(0)
      setError(null)
      setIsLoading(true)
      setUseSimpleMode(false)

      if (wavesurferRef.current) {
        wavesurferRef.current.destroy()
        wavesurferRef.current = null
      }

      function fallbackToSimpleMode() {
        if (cancelled) return
        // 切歌/重新加载时清理上一首残留的错误与进度状态，避免成功播放后仍显示旧错误
        setError(null)
        setIsReady(false)
        setAudioElementReady(false)
        setCurrentTime(0)
        setDuration(0)
        setUseSimpleMode(true)
        setIsLoading(false)

        const audio = new Audio()
        audio.preload = 'auto'
        audio.volume = effectiveVolume
        let autoPlayAttempted = false
        const hasPendingResume =
          typeof resumeTimeRef.current === 'number' &&
          Number.isFinite(resumeTimeRef.current) &&
          resumeTimeRef.current > 0

        const triggerAutoPlayOnce = () => {
          if (cancelled || autoPlayAttempted || autoPlayOnLoadRef.current === false) return
          autoPlayAttempted = true
          const playPromise = audio.play()
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch((e) => {
              if (cancelled) return
              // 用户手动暂停/快速切歌导致的 AbortError 不复位标记，避免后续 canplay 强行续播
              if (e?.name !== 'AbortError') {
                autoPlayAttempted = false
                console.warn('播放失败:', e.message, audioPath)
              }
            })
          }
        }

        const handleLoadedMetadata = () => {
          if (cancelled) return
          setError(null)
          if (audio.duration && audio.duration !== Infinity) {
            setDuration(audio.duration)
            if (onReady) onReady(audio.duration)
          }
          setIsReady(true)
          // 续播位置在元数据就绪后一次性落位；在线音频落位后立即起播，不再苦等 readyState=4
          tryApplyResume(audio)
          if (isOnline && hasPendingResume) {
            triggerAutoPlayOnce()
          }
        }
        const handleCanPlay = () => {
          if (cancelled) return
          setError(null)
          setIsReady(true)
          tryApplyResume(audio)
          // 只在首次可播时自动播放一次；缓冲恢复触发的后续 canplay 不再重复调 play()，
          // 否则会与 pause/seek 互相打断（AbortError），也会在用户暂停后被 canplay 强行续播。
          triggerAutoPlayOnce()
        }
        const handleTimeUpdate = () => {
          if (cancelled) return
          // A-B 循环：到达 B 点立即回到 A 点
          const { a, b, enabled } = abLoopRef.current
          if (enabled && a != null && b != null && b > a && audio.currentTime >= b) {
            audio.currentTime = a
          }
          setCurrentTime(audio.currentTime)
          if (onTimeUpdate) onTimeUpdate(audio.currentTime)
        }
        const handleEnded = () => {
          if (cancelled) return
          setIsPlaying(false)
          if (onFinish) onFinish()
        }
        const handlePlay = () => { if (!cancelled) { setError(null); setIsPlaying(true) } }
        const handlePause = () => { if (!cancelled) setIsPlaying(false) }
        const handleError = () => {
          if (cancelled) return
          setIsLoading(false)
          setIsPlaying(false)
          setError('音频加载失败')
          console.error('audio error 事件:', audio.error, 'audioPath=', audioPath)
        }
        const handleStalled = () => {
          if (!cancelled) console.warn('音频加载停滞（stalled）:', audioPath)
        }

        audio.addEventListener('loadedmetadata', handleLoadedMetadata)
        audio.addEventListener('canplay', handleCanPlay)
        audio.addEventListener('timeupdate', handleTimeUpdate)
        audio.addEventListener('ended', handleEnded)
        audio.addEventListener('play', handlePlay)
        audio.addEventListener('pause', handlePause)
        audio.addEventListener('error', handleError)
        audio.addEventListener('stalled', handleStalled)

        simpleAudioRef.current = audio
        audioElementRef.current = audio
        setAudioElementReady(true)

        // 主进程获取 duration 作为兜底
        if (!audioPath.startsWith('http') && window.electronAPI?.getAudioDuration) {
          window.electronAPI.getAudioDuration(audioPath).then(dur => {
            if (cancelled) return
            if (dur && dur > 0) {
              setDuration(dur)
              setIsReady(true)
              if (onReady) onReady(dur)
            }
          }).catch((e) => {
            console.error('主进程 getAudioDuration 失败:', e, audioPath)
          })
        }

        audio.src = fileUrl
        if (isOnline && !hasPendingResume && autoPlayOnLoadRef.current !== false) {
          // 在线音频无续播定位时直接发起 play()：进入低延迟起播，首段可解码音频帧到达即出声
          triggerAutoPlayOnce()
        } else {
          audio.load()
        }

        // 在线音频保持纯流式简单 <audio> 播放，绝不触发整首下载/解码/WaveSurfer 重载，
        // 避免双倍流量与重载 audio 重置 currentTime 导致音画/字幕错位。
        if (isOnline) {
          console.info('[AudioPlayer] online audio: stream-only simple mode (skip waveform reload)')
        }

        // 本地文件异步初始化 WaveSurfer 生成波形（不阻塞播放）
        // 复用同一个 audio 元素；对超过 60MB 的大文件跳过后台解码，避免爆内存与卡死。
        // 峰值按「路径+大小+mtime」缓存到 IndexedDB：再次播放/切回直接秒出波形，不再整首读取+解码。
        if (waveformRef.current && !cancelled && !isOnline) {
          const tryInitWaveSurfer = async () => {
            let fileStat = null
            try {
              if (window.electronAPI?.stat && !audioPath.startsWith('http')) {
                fileStat = await window.electronAPI.stat(audioPath)
                const sizeMB = (fileStat?.size || 0) / (1024 * 1024)
                if (sizeMB > 60) return
              }
            } catch (_) {}

            await new Promise((resolve) => setTimeout(resolve, 100))
            if (cancelled || !simpleAudioRef.current || !waveformRef.current) return

            const perf = peaksPerf()
            let decodedPeaks = null
            let decodedDuration = 0
            const cacheKey = buildPeaksCacheKey(audioPath, fileStat)

            try {
              // 1) 命中缓存：直接使用持久化的 Float32 峰值，零解码、零整首读取
              const cached = await getCachedPeaks(cacheKey)
              if (cancelled || !simpleAudioRef.current || !waveformRef.current) return
              if (cached && cached.peaks && cached.peaks.length && cached.duration > 0) {
                decodedPeaks = cached.peaks
                decodedDuration = cached.duration
              } else {
                perf.misses += 1
                // 2) 未命中：先播后算；整首读取+解码串行执行，避免快速切歌时多份 PCM 同时驻留内存
                const startedAt = performance.now()
                const decodedData = await runExclusiveDecode(async () => {
                  if (cancelled) return null
                  // webSecurity 开启后渲染层 fetch(file://) 会被拦截：改由主进程读取音频字节，
                  // 在渲染层解码并抽出峰值，再把 peaks 交给 WaveSurfer（不再让它 fetch 本地文件）
                  let raw = null
                  try {
                    raw = await window.electronAPI?.readAudioBuffer?.(audioPath)
                  } catch (_) {}
                  if (cancelled || !raw) return null
                  const AudioCtx = window.AudioContext || window.webkitAudioContext
                  const audioCtx = new AudioCtx()
                  try {
                    const decoded = await audioCtx.decodeAudioData(raw)
                    return { peaks: extractPeaksFromAudioBuffer(decoded, WAVEFORM_PEAK_COUNT), duration: decoded.duration }
                  } finally {
                    audioCtx.close?.().catch?.(() => {})
                  }
                })
                if (decodedData && decodedData.peaks && decodedData.peaks.length && decodedData.duration > 0) {
                  decodedPeaks = decodedData.peaks
                  decodedDuration = decodedData.duration
                  perf.decodes += 1
                  perf.lastDecodeMs = Math.round(performance.now() - startedAt)
                  perf.lastPoints = WAVEFORM_PEAK_COUNT
                  // 缓存写入异步进行，失败不影响本次波形展示
                  setCachedPeaks(cacheKey, decodedPeaks, decodedDuration)
                    .then((ok) => { if (ok) perf.cacheWrites += 1 })
                    .catch(() => {})
                }
              }
            } catch (decodeErr) {
              console.warn('波形峰值预解码失败，保留简单播放模式:', decodeErr?.message)
              decodedPeaks = null
            }
            if (cancelled || !simpleAudioRef.current || !waveformRef.current) return
            try {
              const WaveSurfer = await loadWaveSurfer()
              if (cancelled || !simpleAudioRef.current || !waveformRef.current) return
              // 记录升级前的播放位置与状态，ready 后恢复
              const savedPosition = audio.currentTime || 0
              const wasPlayingBeforeUpgrade = !audio.paused
              const ws = WaveSurfer.create({
                container: waveformRef.current,
                waveColor: 'rgba(201, 100, 66, 0.4)',
                progressColor: '#ec4899',
                cursorColor: 'rgba(255, 255, 255, 0.9)',
                cursorWidth: 2,
                barWidth: 2,
                barGap: 1,
                barRadius: 2,
                height: waveformHeight,
                normalize: true,
                hideScrollbar: true,
                barAlign: 'center',
                backend: 'MediaElement',
                media: audio, // 复用同一 audio 元素
              })

              wavesurferRef.current = ws

              ws.on('ready', () => {
                if (cancelled) return
                // WaveSurfer 重新装载 media 元素会丢失当前播放位置/状态，这里恢复
                const media = ws.getMediaElement?.() || simpleAudioRef.current
                if (media) {
                  if (savedPosition > 0.05) {
                    try {
                      media.currentTime = savedPosition
                      setCurrentTime(savedPosition)
                      onTimeUpdate?.(savedPosition)
                    } catch (_) {}
                  } else {
                    tryApplyResume(media)
                  }
                  if (wasPlayingBeforeUpgrade) media.play?.().catch(() => {})
                }
                // 波形生成完，切换到波形模式（隐藏简单进度条）
                setUseSimpleMode(false)
                setIsLoading(false)
              })

              ws.on('error', (err) => {
                const errMsg = err?.message || err || ''
                if (errMsg.includes('AbortError') || errMsg.includes('signal is aborted')) return
                console.warn('WaveSurfer 波形生成失败（不影响播放）:', errMsg, audioPath)
              })

              // 有峰值（缓存命中或刚解码）时带 peaks/duration，WaveSurfer 不会再次 fetch/解码音频
              if (decodedPeaks && decodedDuration > 0) {
                ws.load(fileUrl, decodedPeaks, decodedDuration)
              } else {
                ws.load(fileUrl)
              }
            } catch (e) {
              console.warn('WaveSurfer 初始化失败（不影响播放）:', e, audioPath)
            }
          }
          tryInitWaveSurfer()
        }
      }

      const checkSizeAndLoad = async () => {
        if (cancelled) return
        if (audioPath.startsWith('http')) {
          // 在线音频用 WaveSurfer（流式加载，可生成波形）
          loadWithWaveSurfer()
          return
        }
        // 本地音频：默认用简单模式，秒开播放（和 PotPlayer 一样）
        // 波形生成需要解码整个文件，对大文件不友好
        fallbackToSimpleMode()
      }
      checkSizeAndLoad()

      async function loadWithWaveSurfer() {
        if (cancelled) return
        try {
          const WaveSurfer = await loadWaveSurfer()
          if (cancelled) return
          const ws = WaveSurfer.create({
            container: waveformRef.current,
            waveColor: 'rgba(201, 100, 66, 0.4)',
            progressColor: '#ec4899',
            cursorColor: 'rgba(255, 255, 255, 0.9)',
            cursorWidth: 2,
            barWidth: 2,
            barGap: 1,
            barRadius: 2,
            height: waveformHeight,
            normalize: true,
            hideScrollbar: true,
            barAlign: 'center',
            backend: 'MediaElement',
            partialRender: true,
          })

          wavesurferRef.current = ws

          ws.load(fileUrl)
          ws.setVolume(effectiveVolume)

          ws.on('ready', () => {
            if (cancelled) return
            setIsLoading(false)
            setIsReady(true)
            const dur = ws.getDuration()
            setDuration(dur)

            const media = ws.getMediaElement?.()
            if (media) {
              audioElementRef.current = media
              setAudioElementReady(true)
            }

            ws.setPlaybackRate(playbackRate)
            if (autoPlayOnLoadRef.current !== false) ws.play()
            if (onReady) onReady(dur)
          })

          ws.on('error', (err) => {
            if (cancelled) return
            const errMsg = err?.message || err || ''
            if (errMsg.includes('AbortError') || errMsg.includes('signal is aborted')) {
              return
            }
            if (errMsg.includes('could not be read') || errMsg.includes('permission')) {
              fallbackToSimpleMode()
              return
            }
            setIsLoading(false)
            setError(errMsg || '加载失败')
            console.error('WaveSurfer error:', err)
          })

          let lastProcessTime = 0
          ws.on('audioprocess', (time) => {
            if (cancelled) return
            // A-B 循环：到达 B 点立即回到 A 点
            const { a, b, enabled } = abLoopRef.current
            if (enabled && a != null && b != null && b > a && time >= b) {
              const dur = ws.getDuration()
              if (dur > 0) {
                ws.seekTo(a / dur)
                setCurrentTime(a)
                if (onTimeUpdate) onTimeUpdate(a)
                return
              }
            }
            const now = performance.now()
            if (now - lastProcessTime < 66) return
            lastProcessTime = now
            setCurrentTime(time)
            if (onTimeUpdate) onTimeUpdate(time)
          })

          let lastSeekTime = 0
          ws.on('seek', (time) => {
            if (cancelled) return
            const now = performance.now()
            if (now - lastSeekTime < 66) return
            lastSeekTime = now
            setCurrentTime(time)
            if (onTimeUpdate) onTimeUpdate(time)
          })

          ws.on('play', () => !cancelled && setIsPlaying(true))
          ws.on('pause', () => !cancelled && setIsPlaying(false))
          ws.on('finish', () => {
            if (cancelled) return
            setIsPlaying(false)
            if (onFinish) onFinish()
          })
        } catch (e) {
          if (cancelled) return
          fallbackToSimpleMode()
        }
      }
    }

    loadAudio()

    return () => {
      cancelled = true
      if (wavesurferRef.current) {
        wavesurferRef.current.destroy()
        wavesurferRef.current = null
      }
          // 完全销毁 audio 元素，释放所有资源
          if (simpleAudioRef.current) {
            simpleAudioRef.current.pause()
            simpleAudioRef.current.src = ''
            simpleAudioRef.current = null
          }
          audioElementRef.current = null
        }
  }, [audioPath, waveformHeight])

  useEffect(() => {
    if (useSimpleMode && simpleAudioRef.current) {
      simpleAudioRef.current.volume = effectiveVolume
    } else if (wavesurferRef.current) {
      wavesurferRef.current.setVolume(effectiveVolume)
    }
    if (volumeSliderRef.current) {
      volumeSliderRef.current.style.backgroundSize = `${volume * 100}% 100%`
    }
  }, [effectiveVolume, volume, useSimpleMode])

  useEffect(() => {
    if (useSimpleMode && simpleAudioRef.current && isReady) {
      simpleAudioRef.current.playbackRate = playbackRate
    } else if (wavesurferRef.current && isReady) {
      wavesurferRef.current.setPlaybackRate(playbackRate)
    }
  }, [playbackRate, isReady, useSimpleMode])

  useEffect(() => {
    if (typeof resumeTime !== 'number' || resumeTime <= 0) return
    const media = audioElementRef.current || simpleAudioRef.current
    if (media) tryApplyResume(media)
  }, [resumeTime, audioPath, audioElementReady, useSimpleMode, isReady, tryApplyResume])

  return (
    <div className="audio-player">
      <div className="player-left">
        {cover ? (
          <img
            src={cover}
            alt=""
            className="player-cover"
            onClick={onToggleImmersive}
            title="点击进入沉浸模式"
          />
        ) : (
          <div className="player-cover-placeholder" onClick={onToggleImmersive} title="点击进入沉浸模式">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l12-2v13"/>
              <circle cx="6" cy="18" r="3"/>
              <circle cx="18" cy="16" r="3"/>
            </svg>
          </div>
        )}
      </div>

      <div className="player-center">
        <div className="player-info-bar">
          <div className={`player-title ${isLoading ? 'loading' : ''} ${error ? 'error' : ''}`}>
            {isLoading && '加载中...'}
            {error && `错误: ${error}`}
            {!isLoading && !error && (title || '未选择音频')}
            {activeChapter && (
              <span
                className="player-chapter-badge"
                title={`当前章节：${activeChapter.title} (${activeChapter.timeFormatted})`}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                </svg>
                {activeChapter.title}
              </span>
            )}
            {hasTrackVariants && currentTrackVariant && (
              <TrackVariantCapsule
                currentVariant={currentTrackVariant}
                siblingVariants={siblingTrackVariants}
                onHotSwap={onHotSwapVariant}
                onOpenCompare={onOpenVariantCompare}
              />
            )}
          </div>
          <div className="time-display">
            <span>{formatTime(currentTime)}</span>
            <span>/</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="waveform-wrapper">
          <div
            ref={waveformContainerRef}
            className={`waveform-container ${isLoading ? 'loading' : ''} ${isPlaying ? 'playing' : ''}`}
            style={{ height: `${waveformHeight}px` }}
            onMouseMove={handleWaveformMouseMove}
            onMouseLeave={handleWaveformMouseLeave}
            onClick={handleWaveformClick}
          >
            <div ref={waveformRef} className="waveform" />
            <div className="waveform-gradient-overlay" />
            {/* 章节时间戳图钉 */}
            {chapters && chapters.length > 0 && duration > 0 && (
              <div className="waveform-chapters-layer">
                {chapters.map((ch, idx) => {
                  const pct = Math.max(0, Math.min(100, (ch.startTime / duration) * 100))
                  const isAct = activeChapter && activeChapter.id === ch.id
                  return (
                    <div
                      key={ch.id || idx}
                      className={`waveform-chapter-pin ${isAct ? 'active' : ''}`}
                      style={{ left: `${pct}%` }}
                      title={`章节 ${idx + 1}: ${ch.title} (${ch.timeFormatted})`}
                      onClick={(e) => {
                        e.stopPropagation()
                        onSeekToChapter?.(ch)
                      }}
                    >
                      <div className="chapter-pin-line" />
                      <div className="chapter-pin-head" />
                    </div>
                  )
                })}
              </div>
            )}
            {abRegion && (
              <>
                <div
                  className={`waveform-ab-region ${abLoop.enabled ? 'active' : ''}`}
                  style={{ left: `${abRegion.startPct}%`, width: `${abRegion.widthPct}%` }}
                />
                <div className="waveform-ab-marker a" style={{ left: `${abRegion.startPct}%` }} />
                {abRegion.hasB && (
                  <div
                    className="waveform-ab-marker b"
                    style={{ left: `${abRegion.startPct + abRegion.widthPct}%` }}
                  />
                )}
              </>
            )}
            {useSimpleMode && (
              <>
                <div className="simple-progress-bg" />
                <div
                  className="simple-progress-fill"
                  style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
                />
                <div
                  className="simple-progress-thumb"
                  style={{ left: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
                />
              </>
            )}
          </div>
          <div
            className={`waveform-tooltip ${showTooltip ? 'visible' : ''}`}
            style={{ left: `${tooltipPosition}%` }}
          >
            {formatTime(tooltipTime)}
          </div>
        </div>

        <div className="player-controls">
          <button className="ctrl-btn prev-next-btn" onClick={onPrev} title="上一曲" disabled={!isReady || !onPrev}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 20L9 12l10-8v16z"/>
              <rect x="5" y="4" width="2" height="16" rx="1"/>
            </svg>
          </button>
          <button className="ctrl-btn skip-btn" onClick={skipBackward} title={`后退${skipSeconds}秒`} disabled={!isReady}>
            -{skipSeconds}s
          </button>
          <button className="ctrl-btn play-btn" onClick={handlePlayPause} title="播放/暂停" disabled={!isReady}>
            {isPlaying ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <rect x="5" y="3" width="5" height="18" rx="1" />
                <rect x="14" y="3" width="5" height="18" rx="1" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6 3.5L19 12L6 20.5V3.5Z" />
              </svg>
            )}
          </button>
          <button className="ctrl-btn skip-btn" onClick={skipForward} title={`前进${skipSeconds}秒`} disabled={!isReady}>
            +{skipSeconds}s
          </button>
          <button className="ctrl-btn prev-next-btn" onClick={onNext} title="下一曲" disabled={!isReady || !onNext}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M5 4l10 8-10 8V4z"/>
              <rect x="17" y="4" width="2" height="16" rx="1"/>
            </svg>
          </button>
        </div>
      </div>

      <div className="player-right">
        <div className="volume-control">
          <button
            className={`volume-icon ${muted ? 'muted' : ''}`}
            onClick={() => setMuted((prev) => !prev)}
            title={muted ? '取消静音' : '静音'}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
              {muted ? (
                <>
                  <line x1="23" y1="9" x2="17" y2="15"/>
                  <line x1="17" y1="9" x2="23" y2="15"/>
                </>
              ) : (
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
              )}
            </svg>
          </button>
          <input
            ref={volumeSliderRef}
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={handleVolumeChange}
            className="volume-slider"
          />
        </div>
        <div className="queue-controls">
          <button
            className={`ctrl-btn loop-btn ${loopMode !== 'none' ? 'active' : ''}`}
            onClick={onToggleLoop}
            title={`循环模式：${loopMode === 'one' ? '单曲循环' : loopMode === 'list' ? '列表循环' : '顺序播放'}`}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="17 1 21 5 17 9" />
              <path d="M3 11V9a4 4 0 0 1 4-4h14" />
              <polyline points="7 23 3 19 7 15" />
              <path d="M21 13v2a4 4 0 0 1-4 4H3" />
              {loopMode === 'one' && (
                <text x="12" y="14.5" textAnchor="middle" fontSize="7" fill="currentColor" stroke="none" fontWeight="700">1</text>
              )}
            </svg>
          </button>
          <button
            className={`ctrl-btn shuffle-btn ${shuffle ? 'active' : ''}`}
            onClick={onToggleShuffle}
            title={shuffle ? '随机：开' : '随机：关'}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="16 3 21 3 21 8" />
              <line x1="4" y1="20" x2="21" y2="3" />
              <polyline points="21 16 21 21 16 21" />
              <line x1="15" y1="15" x2="21" y2="21" />
              <line x1="4" y1="4" x2="9" y2="9" />
            </svg>
          </button>
          <button
            className={`ctrl-btn queue-btn ${showQueuePanel ? 'active' : ''}`}
            onClick={onToggleQueue}
            title="播放队列"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="8" y1="6" x2="21" y2="6" />
              <line x1="8" y1="12" x2="21" y2="12" />
              <line x1="8" y1="18" x2="21" y2="18" />
              <line x1="3" y1="6" x2="3.01" y2="6" />
              <line x1="3" y1="12" x2="3.01" y2="12" />
              <line x1="3" y1="18" x2="3.01" y2="18" />
            </svg>
            {queue.length > 0 && <span className="queue-badge">{queue.length}</span>}
          </button>
        </div>
        <div className="bookmark-control">
          <button
            className={`ctrl-btn bookmark-btn ${hasCurrentBookmark ? 'active' : ''}`}
            onClick={() => onAddBookmark && onAddBookmark(currentTime)}
            title={hasCurrentBookmark ? '当前位置已有书签' : '在当前位置添加书签'}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill={hasCurrentBookmark ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
            </svg>
            {bookmarkCount > 0 && <span className="bookmark-badge">{bookmarkCount}</span>}
          </button>
        </div>
        {chapters && chapters.length > 0 && onToggleChaptersTab && (
          <div className="chapter-control">
            <button
              className={`ctrl-btn chapter-btn ${activeChapter ? 'active' : ''}`}
              onClick={onToggleChaptersTab}
              title={`剧情章节（共 ${chapters.length} 节）：当前位于 ${activeChapter?.title || '未开始'}`}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
              <span className="chapter-badge">{chapters.length}</span>
            </button>
          </div>
        )}
        {galleryImages && galleryImages.length > 0 && (
          <div className="gallery-control">
            <button
              className="ctrl-btn gallery-btn"
              onClick={onOpenLightbox ? () => onOpenLightbox(0) : onToggleGalleryTab}
              title={`作品画集（共 ${galleryImages.length} 张），点击全屏浏览`}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
              <span className="gallery-badge">{galleryImages.length}</span>
            </button>
          </div>
        )}
        {onToggleScriptTab && (
          <div className="script-control">
            <button
              className="ctrl-btn script-btn"
              onClick={onToggleScriptTab}
              title="切换台本剧场面板 (快捷键 Alt+S)"
            >
              <span className="script-ctrl-icon"><ScriptIcon size={15} /></span>
            </button>
          </div>
        )}
        <div className="ab-loop-control">
          <button
            className={`ctrl-btn ab-loop-btn ${abLoop.enabled ? 'active' : ''} ${!abLoop.enabled && abLoop.a != null ? 'pending' : ''}`}
            onClick={cycleAbLoop}
            title={abLoopTitle}
          >
            <span className="ab-loop-text">A-B</span>
            {abLoop.a != null && (
              <span className="ab-loop-badge">
                {abLoop.enabled ? `${formatTime(abLoop.a)}-${formatTime(abLoop.b)}` : formatTime(abLoop.a)}
              </span>
            )}
          </button>
        </div>
        <div className="playback-rate-control">
          <button
            className={`ctrl-btn playback-rate-btn ${playbackRate !== 1 ? 'active' : ''}`}
            onClick={() => setShowPlaybackRate(!showPlaybackRate)}
            title={`播放速度：${playbackRate}x`}
          >
            <span className="playback-rate-text">{playbackRate}x</span>
          </button>
          {showPlaybackRate && (
            <div className="playback-rate-dropdown">
              <div className="playback-rate-header">播放速度</div>
              <div className="playback-rate-options">
                {PLAYBACK_RATES.map((rate) => (
                  <button
                    key={rate}
                    className={`playback-rate-option ${playbackRate === rate ? 'active' : ''}`}
                    onClick={() => {
                      if (onPlaybackRateChange) onPlaybackRateChange(rate)
                      setShowPlaybackRate(false)
                    }}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mini-player-control">
          <button
            className="ctrl-btn mini-player-btn"
            onClick={() => {
              if (window.electronAPI?.miniPlayerOpen) {
                window.electronAPI.miniPlayerOpen()
              }
            }}
            title="迷你播放器模式"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <line x1="9" y1="21" x2="9" y2="14" />
              <line x1="15" y1="21" x2="15" y2="14" />
              <line x1="9" y1="10" x2="9" y2="3" />
              <line x1="15" y1="10" x2="15" y2="3" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </button>
        </div>
      </div>
      {showQueuePanel && (
        <QueuePanel
          queue={queue}
          queueIndex={queueIndex}
          loopMode={loopMode}
          shuffle={shuffle}
          onPlay={onPlayFromQueue}
          onRemove={onRemoveFromQueue}
          onClear={onClearQueue}
          onReorder={onReorderQueue}
          onToggleLoop={onToggleLoop}
          onToggleShuffle={onToggleShuffle}
          onClose={onCloseQueuePanel}
        />
      )}
    </div>
  )
}))

export default AudioPlayer
