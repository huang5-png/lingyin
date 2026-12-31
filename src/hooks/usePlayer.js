import { useState, useRef, useCallback, useEffect } from 'react'
import { getExtension } from '../utils/scanner'
import { parseSubtitle } from '../utils/subtitleParser'
import { setPlaybackTime } from './usePlaybackTime'

const PROGRESS_SAVE_INTERVAL = 5000 // 每 5 秒保存一次播放进度

export function usePlayer({
  selectedWork,
  audioFiles,
  settings,
  playerRef,
  showToast,
  findMatchedSubtitles,
  detectSubtitleLanguagesAsync,
  loadSavedSubtitle,
  selectSubtitleByPriority,
  handleAutoTranslate,
  setSubtitleOptions,
  setSelectedSubtitleIndex,
  queueIndex,
  playQueue,
  advanceQueue,
  recordHistoryIfNeeded,
  handleSelectAudioRef: externalHandleSelectAudioRef,
}) {
  const [playingWork, setPlayingWork] = useState(null)
  const [currentAudio, setCurrentAudio] = useState(null)
  const [currentCues, setCurrentCues] = useState([])
  const [duration, setDuration] = useState(0)
  // 播放进度不再存入 React state（否则 4–15Hz 的 timeupdate 会让 App 整棵树重渲染）：
  // 统一写入外部播放时钟，只有真正需要进度的组件/派生值订阅它。
  const setCurrentTime = useCallback((time) => setPlaybackTime(time), [])
  // 切歌时是否自动开始播放：默认 true；同态热切从暂停态切换时传 false，只对齐进度不自动播放
  const [selectionAutoPlay, setSelectionAutoPlay] = useState(true)
  // 待应用的续播位置：由 AudioPlayer 在音频元数据就绪后消费一次，
  // 避免用 setInterval 轮询导致切歌后旧定时器把新曲跳转走
  const [pendingSeek, setPendingSeek] = useState(null)

  const playingWorkRef = useRef(null)
  const currentAudioRef = useRef(null)
  // 每次选曲递增，用于丢弃过期的字幕/进度异步结果
  const selectionSeqRef = useRef(0)
  const lastSaveTimeRef = useRef(0)
  const durationRef = useRef(0)
  const internalHandleSelectAudioRef = useRef(null)
  const handleSelectAudioRef = externalHandleSelectAudioRef || internalHandleSelectAudioRef

  const setPlayingWorkWithRef = useCallback((work) => {
    playingWorkRef.current = work
    setPlayingWork(work)
  }, [])

  useEffect(() => {
    if (playingWork) {
      playingWorkRef.current = playingWork
    }
  }, [playingWork])

  const handleSelectAudio = useCallback(
    async (audio, explicitWork, options = {}) => {
      const targetWork = explicitWork || selectedWork
      if (!targetWork) return

      // 可选的显式续播点：同态变体无缝热切时传入当前播放进度（秒）与是否续播
      const startAt = Number(options?.startAt)
      const hasExplicitStart = Number.isFinite(startAt) && startAt > 0
      const autoPlay = options?.autoPlay !== false

      const seq = ++selectionSeqRef.current
      const isStale = () => seq !== selectionSeqRef.current
      playingWorkRef.current = targetWork
      currentAudioRef.current = audio
      setPlayingWork(targetWork)
      setCurrentAudio(audio)
      setCurrentCues([])
      setCurrentTime(0)
      setSelectionAutoPlay(autoPlay)
      // 显式续播点优先于数据库进度：AudioPlayer 在元数据就绪后定位一次
      setPendingSeek(hasExplicitStart ? { path: audio.path, time: startAt } : null)

      let foundSubtitleOptions = []

      // 本地与在线音频都匹配字幕：在线字幕已由 tracks 的 text 轨道提取到 allSubtitleFiles
      foundSubtitleOptions = findMatchedSubtitles(audio.name, audio.path)
      detectSubtitleLanguagesAsync(foundSubtitleOptions)

      setSubtitleOptions(foundSubtitleOptions)

      // 显式传入目标作品/曲目：此时 state 仍是上一首，闭包里的 currentAudio 不可依赖
      const { savedIndex, updatedOptions } =
        await loadSavedSubtitle(foundSubtitleOptions, { workId: targetWork.id, audioPath: audio.path })
      if (isStale()) return
      if (updatedOptions !== foundSubtitleOptions) {
        setSubtitleOptions(updatedOptions)
      }

      const selectedIndex = selectSubtitleByPriority(updatedOptions, savedIndex)
      setSelectedSubtitleIndex(selectedIndex)
      console.info(
        `[Subtitle] options=${updatedOptions.length} selectedIndex=${selectedIndex} ` +
        updatedOptions
          .slice(0, 6)
          .map((s) => `${s.displayName || s.file?.name}(${s.matchScore || 0}/${s.language || '?'}${s.file?.isOnline ? '/online' : ''})`)
          .join(' | '),
      )

      if (selectedIndex >= 0 && updatedOptions[selectedIndex]) {
        try {
          const sub = updatedOptions[selectedIndex]
          const content = await window.electronAPI.readFile(sub.file.path, 'utf-8')
          if (isStale()) return
          if (content) {
            const ext = getExtension(sub.file.name)
            let cues = parseSubtitle(content, ext)
            console.info(
              `[Subtitle] loaded file="${sub.displayName || sub.file.name}" format=${ext} cues=${cues.length} ` +
              `first=${cues[0] ? Number(cues[0].time).toFixed(3) : '-'} last=${cues.length ? Number(cues[cues.length - 1].time).toFixed(3) : '-'} audio="${audio.name}"`,
            )
            if (cues.length === 0) {
              console.warn('[Subtitle] parsed 0 cues; content head:', String(content).slice(0, 120).replace(/\s+/g, ' '))
            }

            handleAutoTranslate(cues, sub, setCurrentCues, {
              workId: targetWork.id,
              audioPath: audio.path,
              isStale,
            })

            setCurrentCues(cues)
          }
        } catch (e) {
          console.error('Failed to load subtitle:', e)
          if (window.electronAPI?.logError) {
            window.electronAPI.logError('Failed to load subtitle:', e.message)
          }
        }
      }

      if (!audio.isOnline) {
        try {
          const progress = await window.electronAPI.dbGetProgress(targetWork.id, audio.path)
          if (isStale()) return
          // 热切等显式指定了续播位置时，不再用数据库里的旧进度覆盖
          if (!hasExplicitStart && progress && progress.currentTime > 5 && progress.duration > 0) {
            // 临近结尾的进度回到曲首，剩余不足 1 秒时按 1 秒处理
            const targetTime = Math.min(progress.currentTime, Math.max(0, progress.duration - 1))
            if (targetTime > 5) setPendingSeek({ path: audio.path, time: targetTime })
          }
        } catch (e) {
          console.error('Failed to load progress:', e)
        }
      }
    },
    [
      selectedWork,
      findMatchedSubtitles,
      detectSubtitleLanguagesAsync,
      loadSavedSubtitle,
      selectSubtitleByPriority,
      handleAutoTranslate,
      setSubtitleOptions,
      setSelectedSubtitleIndex,
      setCurrentTime,
    ],
  )

  handleSelectAudioRef.current = handleSelectAudio

  const handleTimeUpdate = useCallback(
    (time) => {
      setCurrentTime(time)

      // 使用真实正在播放的作品，切忌随用户点击查看而改变的 selectedWork
      const activeWork = playingWorkRef.current || playingWork || selectedWork
      const audio = currentAudioRef.current
      if (activeWork && audio && time > 0) {
        const now = Date.now()
        if (!audio.isOnline && now - lastSaveTimeRef.current > PROGRESS_SAVE_INTERVAL) {
          lastSaveTimeRef.current = now
          window.electronAPI.dbSaveProgress(activeWork.id, audio.path, {
            currentTime: time,
            duration: durationRef.current,
          })
        }
        recordHistoryIfNeeded(activeWork, audio, now)
      }
    },
    [playingWork, selectedWork, recordHistoryIfNeeded, setCurrentTime],
  )

  const handleReady = useCallback((dur) => {
    setDuration(dur)
    durationRef.current = dur
  }, [])

  const handleSeek = useCallback((time) => {
    if (playerRef.current) {
      playerRef.current.seekTo(time)
    }
  }, [playerRef])

  const handlePrevAudio = useCallback(() => {
    if (queueIndex >= 0 && playQueue.length > 0) {
      if (advanceQueue(-1, false)) return
    }
    if (!currentAudio || audioFiles.length === 0) return
    const currentIndex = audioFiles.findIndex((f) => f.path === currentAudio.path)
    if (currentIndex <= 0) return
    handleSelectAudio(audioFiles[currentIndex - 1])
  }, [queueIndex, playQueue, advanceQueue, currentAudio, audioFiles, handleSelectAudio])

  const handleNextAudio = useCallback(() => {
    if (queueIndex >= 0 && playQueue.length > 0) {
      if (advanceQueue(1, false)) return
    }
    if (!currentAudio || audioFiles.length === 0) return
    const currentIndex = audioFiles.findIndex((f) => f.path === currentAudio.path)
    if (currentIndex < 0 || currentIndex >= audioFiles.length - 1) return
    handleSelectAudio(audioFiles[currentIndex + 1])
  }, [queueIndex, playQueue, advanceQueue, currentAudio, audioFiles, handleSelectAudio])

  const handleFinish = useCallback(() => {
    if (!settings?.autoPlayNext) return
    if (queueIndex >= 0 && playQueue.length > 0) {
      if (advanceQueue(1, true)) return
    }
    if (!currentAudio || audioFiles.length === 0) return
    const currentIndex = audioFiles.findIndex((f) => f.path === currentAudio.path)
    if (currentIndex < 0 || currentIndex >= audioFiles.length - 1) return
    handleSelectAudio(audioFiles[currentIndex + 1])
  }, [settings, queueIndex, playQueue, advanceQueue, currentAudio, audioFiles, handleSelectAudio])

  return {
    playingWork,
    setPlayingWork: setPlayingWorkWithRef,
    currentAudio,
    setCurrentAudio,
    currentCues,
    setCurrentCues,
    setCurrentTime,
    duration,
    setDuration,
    pendingSeek,
    selectionAutoPlay,
    handleSelectAudio,
    handleSelectAudioRef,
    handleTimeUpdate,
    handleReady,
    handleSeek,
    handlePrevAudio,
    handleNextAudio,
    handleFinish,
    durationRef,
  }
}
