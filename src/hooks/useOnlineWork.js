import { useCallback, useRef } from 'react'
import { extractOnlineSubtitles } from '../utils/onlineSubtitles'

function normalizeOnlineId(work) {
  if (!work || typeof work !== 'object') return null
  if (work.onlineId !== undefined && work.onlineId !== null && work.onlineId !== '') {
    return work.onlineId
  }
  if (typeof work.id === 'string' && work.id.startsWith('online_')) {
    return work.id.slice('online_'.length)
  }
  if (work.id !== undefined && work.id !== null && work.id !== '') {
    return work.id
  }
  return null
}

function isValidCachedEntry(cached) {
  return !!cached && Array.isArray(cached.audioFiles) && cached.audioFiles.length > 0
}

// 轻量预热 CDN 域名连接：通过浏览器标准 preconnect 提前完成 DNS/TCP/TLS 握手，缩短首播延迟
const preconnectedOrigins = new Set()
function prewarmAudioHosts(audioList) {
  if (!Array.isArray(audioList) || audioList.length === 0) return
  if (typeof document === 'undefined' || !document.head) return
  let added = 0
  for (const item of audioList) {
    const u = item?.path || item?.lowQualityPath
    if (!u || !/^https?:\/\//i.test(u)) continue
    try {
      const origin = new URL(u).origin
      if (preconnectedOrigins.has(origin)) continue
      preconnectedOrigins.add(origin)
      const link = document.createElement('link')
      link.rel = 'preconnect'
      link.href = origin
      link.crossOrigin = 'anonymous'
      document.head.appendChild(link)
      added += 1
      if (added >= 2) break
    } catch (_) {}
  }
}

export function useOnlineWork({
  showToast,
  selectedWork,
  playingWork,
  audioFiles: loadedAudioFiles,
  setSelectedWork,
  setAudioFiles,
  setCurrentAudio,
  setCurrentCues,
  setCurrentTime,
  setDuration,
  setAllSubtitleFiles,
  setSubtitleOptions,
  setSelectedSubtitleIndex,
}) {
  // 从 tracks 数据中提取音频文件列表
  const extractAudiosFromTracks = useCallback((tracks, folderPath = '') => {
    const audios = []
    if (!tracks) return audios

    let trackList = tracks
    if (!Array.isArray(tracks)) {
      if (tracks.tracks && Array.isArray(tracks.tracks)) {
        trackList = tracks.tracks
      } else if (tracks.data && Array.isArray(tracks.data)) {
        trackList = tracks.data
      } else if (tracks.list && Array.isArray(tracks.list)) {
        trackList = tracks.list
      } else {
        return audios
      }
    }

    for (const track of trackList) {
      if (!track) continue

      if (track.type === 'folder' && track.children) {
        const childAudios = extractAudiosFromTracks(track.children, folderPath ? `${folderPath}/${track.title}` : track.title)
        audios.push(...childAudios)
      } else if (track.type === 'audio') {
        const relPath = folderPath ? `${folderPath}/${track.title}` : track.title
        audios.push({
          name: track.title,
          // 电脑版保持原流优先（mediaStreamUrl），缺失时再回退低码率流或下载流
          path: track.mediaStreamUrl || track.streamLowQualityUrl || track.mediaDownloadUrl || '',
          lowQualityPath: track.streamLowQualityUrl || '',
          isOnline: true,
          duration: track.duration,
          size: track.size,
          folder: folderPath,
          relativePath: relPath,
          displayName: relPath.replace(/\//g, ' / '),
        })
      }
    }
    return audios
  }, [])

  const loadingWorkIdRef = useRef(null)
  // 本次运行内成功加载过的在线作品缓存：onlineId -> { work, audioFiles, subtitleFiles }
  // 退出详情/切走标签页后再点开同一作品时直接恢复曲目列表，不依赖再次请求 tracks，
  // 也不会清空 currentAudio 把正在播放的音频停掉。
  const onlineWorkCacheRef = useRef(new Map())

  // 选择在线作品
  const handleSelectOnlineWork = useCallback(
    async (workSummary) => {
      const clickedWorkId = normalizeOnlineId(workSummary)
      if (clickedWorkId === null) return
      const cacheKey = String(clickedWorkId)
      try {
        // 同一在线作品已经加载完成：直接保留当前曲目列表与正在播放的音频，不重新请求 tracks、不清空 currentAudio
        const sameWorkAlreadyLoaded =
          selectedWork?.isOnline &&
          String(normalizeOnlineId(selectedWork)) === cacheKey &&
          !selectedWork._loadingTracks &&
          !selectedWork._tracksError &&
          Array.isArray(loadedAudioFiles) &&
          loadedAudioFiles.length > 0
        if (sameWorkAlreadyLoaded) return

        const cached = onlineWorkCacheRef.current.get(cacheKey)
        if (isValidCachedEntry(cached)) {
          // 命中有效缓存（曲目数 > 0）：恢复已成功加载过的作品与曲目，保留播放器当前状态（正在播放的音频/字幕）
          loadingWorkIdRef.current = clickedWorkId
          setSelectedWork(cached.work)
          setAudioFiles(cached.audioFiles)
          setAllSubtitleFiles(Array.isArray(cached.subtitleFiles) ? cached.subtitleFiles : [])
          prewarmAudioHosts(cached.audioFiles)
          return
        }

        const isSamePlayingWork =
          playingWork?.isOnline &&
          String(normalizeOnlineId(playingWork)) === cacheKey

        loadingWorkIdRef.current = clickedWorkId

        // 先显示搜索结果数据（不等待 API）
        const searchWork = {
          id: `online_${clickedWorkId}`,
          rjCode: workSummary.source_id || workSummary.rjCode || '',
          title: workSummary.title || '',
          folderName: workSummary.title || workSummary.folderName || '',
          circle: workSummary.name || workSummary.circle || '',
          cover: workSummary.mainCoverUrl || workSummary.thumbnailCoverUrl || workSummary.cover || '',
          thumbnailCover: workSummary.thumbnailCoverUrl || workSummary.thumbnailCover || '',
          samCover: workSummary.samCoverUrl || workSummary.samCover || '',
          cvs: workSummary.vas?.map((v) => v.name) || workSummary.cvs || [],
          tags: workSummary.tags?.map((t) => t.name) || workSummary.tags || [],
          price: workSummary.price || 0,
          rate: workSummary.rate_average_2dp || workSummary.rate || 0,
          dlCount: workSummary.dl_count || workSummary.dlCount || 0,
          releaseDate: workSummary.release || workSummary.releaseDate || '',
          nsfw: workSummary.nsfw || false,
          sourceUrl: workSummary.source_url || workSummary.sourceUrl || '',
          isOnline: true,
          onlineId: clickedWorkId,
          _loadingTracks: true,
          _tracksError: false,
        }
        setSelectedWork(searchWork)
        setAudioFiles([])
        setAllSubtitleFiles([])
        // 如果是同一首正在播放的在线作品（例如缓存未命中时重进详情），保留播放状态不打断音频
        if (!isSamePlayingWork) {
          setCurrentAudio(null)
          setCurrentCues([])
          setCurrentTime(0)
          setDuration(0)
          setSubtitleOptions([])
          setSelectedSubtitleIndex(-1)
        }

        // 后台获取 tracks（播放必需）和 workInfo（补充元数据）
        const [workInfo, tracks] = await Promise.all([
          window.electronAPI.asmrOneGetWorkInfo(clickedWorkId).catch(() => null),
          window.electronAPI.asmrOneGetTracks(clickedWorkId),
        ])

        // Guard: 如果用户在此期间点击了其他作品，丢弃过期结果
        if (cacheKey !== String(loadingWorkIdRef.current)) return

        const audioFiles = extractAudiosFromTracks(tracks)
        const subtitleFiles = extractOnlineSubtitles(tracks)
        const rjCode = workInfo?.source_id || searchWork.rjCode
        const resolvedOnlineId = workInfo?.id ?? clickedWorkId

        // 构建完整作品对象
        const fullWork = {
          id: `online_${resolvedOnlineId}`,
          rjCode,
          title: workInfo?.title || searchWork.title,
          folderName: workInfo?.title || searchWork.folderName,
          circle: workInfo?.name || searchWork.circle,
          cover: workInfo?.mainCoverUrl || searchWork.cover,
          thumbnailCover: workInfo?.thumbnailCoverUrl || searchWork.thumbnailCover,
          samCover: workInfo?.samCoverUrl || searchWork.samCover,
          cvs: workInfo?.vas?.map((v) => v.name) || searchWork.cvs,
          tags: workInfo?.tags?.map((t) => t.name) || searchWork.tags,
          price: workInfo?.price ?? searchWork.price,
          rate: workInfo?.rate_average_2dp ?? searchWork.rate,
          dlCount: workInfo?.dl_count ?? searchWork.dlCount,
          releaseDate: workInfo?.release || searchWork.releaseDate,
          nsfw: workInfo?.nsfw ?? searchWork.nsfw,
          sourceUrl: workInfo?.source_url || searchWork.sourceUrl,
          isOnline: true,
          onlineId: resolvedOnlineId,
          _loadingTracks: false,
          _tracksError: false,
        }

        setSelectedWork(fullWork)
        setAudioFiles(audioFiles)
        setAllSubtitleFiles(subtitleFiles)
        prewarmAudioHosts(audioFiles)
        // 仅缓存非空曲目列表，防止空响应/异常数据被永久缓存成 "0 首"
        if (audioFiles.length > 0) {
          const entry = { work: fullWork, audioFiles, subtitleFiles }
          onlineWorkCacheRef.current.set(cacheKey, entry)
          onlineWorkCacheRef.current.set(String(resolvedOnlineId), entry)
        }
      } catch (e) {
        console.error('Failed to load online work tracks:', e)
        if (cacheKey !== String(loadingWorkIdRef.current)) return
        setSelectedWork((prev) =>
          prev && prev.isOnline && String(normalizeOnlineId(prev)) === cacheKey
            ? { ...prev, _loadingTracks: false, _tracksError: true }
            : prev,
        )
        showToast?.('加载在线作品曲目失败，请点击重试', 'error')
      }
    },
    [
      extractAudiosFromTracks,
      selectedWork,
      playingWork,
      loadedAudioFiles,
      showToast,
      setSelectedWork,
      setAudioFiles,
      setCurrentAudio,
      setCurrentCues,
      setCurrentTime,
      setDuration,
      setAllSubtitleFiles,
      setSubtitleOptions,
      setSelectedSubtitleIndex,
    ],
  )

  // 恢复已加载过的在线作品详情与曲目列表（用于点击底部播放器封面、队列切换等不打断当前播放的场景）
  const handleRestoreOnlineWork = useCallback(
    async (work) => {
      const workId = normalizeOnlineId(work)
      if (workId === null) return
      const cacheKey = String(workId)

      const sameWorkAlreadyLoaded =
        selectedWork?.isOnline &&
        String(normalizeOnlineId(selectedWork)) === cacheKey &&
        !selectedWork._loadingTracks &&
        !selectedWork._tracksError &&
        Array.isArray(loadedAudioFiles) &&
        loadedAudioFiles.length > 0
      if (sameWorkAlreadyLoaded) return

      const cached = onlineWorkCacheRef.current.get(cacheKey)
      if (isValidCachedEntry(cached)) {
        loadingWorkIdRef.current = workId
        setSelectedWork(cached.work)
        setAudioFiles(cached.audioFiles)
        setAllSubtitleFiles(Array.isArray(cached.subtitleFiles) ? cached.subtitleFiles : [])
        prewarmAudioHosts(cached.audioFiles)
        return
      }

      // 缓存未命中或为空：重新拉取曲目，但保留正在播放的音频与字幕状态
      loadingWorkIdRef.current = workId
      const pendingWork = {
        ...work,
        id: work.id || `online_${workId}`,
        isOnline: true,
        onlineId: workId,
        _loadingTracks: true,
        _tracksError: false,
      }
      setSelectedWork(pendingWork)
      setAudioFiles([])
      setAllSubtitleFiles([])
      try {
        const tracks = await window.electronAPI.asmrOneGetTracks(workId)
        if (cacheKey !== String(loadingWorkIdRef.current)) return
        const audioFiles = extractAudiosFromTracks(tracks)
        const subtitleFiles = extractOnlineSubtitles(tracks)
        const restoredWork = { ...pendingWork, _loadingTracks: false, _tracksError: false }
        if (audioFiles.length > 0) {
          onlineWorkCacheRef.current.set(cacheKey, { work: restoredWork, audioFiles, subtitleFiles })
        }
        setSelectedWork((prev) =>
          prev && prev.isOnline && String(normalizeOnlineId(prev)) === cacheKey
            ? { ...prev, _loadingTracks: false, _tracksError: false }
            : prev,
        )
        setAudioFiles(audioFiles)
        setAllSubtitleFiles(subtitleFiles)
        prewarmAudioHosts(audioFiles)
      } catch (e) {
        console.error('Failed to restore online work tracks:', e)
        if (cacheKey !== String(loadingWorkIdRef.current)) return
        setSelectedWork((prev) =>
          prev && prev.isOnline && String(normalizeOnlineId(prev)) === cacheKey
            ? { ...prev, _loadingTracks: false, _tracksError: true }
            : prev,
        )
      }
    },
    [extractAudiosFromTracks, selectedWork, loadedAudioFiles, setSelectedWork, setAudioFiles, setAllSubtitleFiles],
  )

  // 重新加载在线作品 tracks
  const handleReloadOnlineTracks = useCallback(async (work) => {
    const workId = normalizeOnlineId(work)
    if (!work || typeof work !== 'object' || !work.isOnline || workId === null) return
    const cacheKey = String(workId)
    loadingWorkIdRef.current = workId
    setSelectedWork((prev) =>
      prev && prev.isOnline && String(normalizeOnlineId(prev)) === cacheKey
        ? { ...prev, _loadingTracks: true, _tracksError: false }
        : prev,
    )
    try {
      const tracks = await window.electronAPI.asmrOneGetTracks(workId)
      if (cacheKey !== String(loadingWorkIdRef.current)) return
      const audioFiles = extractAudiosFromTracks(tracks)
      const subtitleFiles = extractOnlineSubtitles(tracks)
      if (audioFiles.length > 0) {
        const mergedWork = { ...work, onlineId: workId, _loadingTracks: false, _tracksError: false }
        onlineWorkCacheRef.current.set(cacheKey, { work: mergedWork, audioFiles, subtitleFiles })
      }
      setSelectedWork((prev) =>
        prev && prev.isOnline && String(normalizeOnlineId(prev)) === cacheKey
          ? { ...prev, _loadingTracks: false, _tracksError: false }
          : prev,
      )
      setAudioFiles(audioFiles)
      setAllSubtitleFiles(subtitleFiles)
      prewarmAudioHosts(audioFiles)
    } catch (e) {
      console.error('Failed to reload online work tracks:', e)
      if (cacheKey !== String(loadingWorkIdRef.current)) return
      setSelectedWork((prev) =>
        prev && prev.isOnline && String(normalizeOnlineId(prev)) === cacheKey
          ? { ...prev, _loadingTracks: false, _tracksError: true }
          : prev,
      )
    }
  }, [extractAudiosFromTracks, setSelectedWork, setAudioFiles, setAllSubtitleFiles])

  return {
    handleSelectOnlineWork,
    handleRestoreOnlineWork,
    handleReloadOnlineTracks,
    extractAudiosFromTracks,
    loadingWorkIdRef,
    onlineWorkCacheRef,
  }
}
