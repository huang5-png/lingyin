import { useState, useCallback, useEffect, useRef } from 'react'
import { scanFolder, scanMediaLibrary, extractRJCode } from '../utils/scanner'
import { normalizeAudioList, sortAudioEntries } from '../utils/audioIndex'

// 构建作品记录的音频索引字段，供智能播放列表与曲目搜索使用
function buildIndexFields(scanAudioFiles) {
  const audioFiles = sortAudioEntries(normalizeAudioList(scanAudioFiles))
  return {
    audioFiles,
    audioCount: audioFiles.length,
    audioIndexUpdatedAt: Date.now(),
  }
}

// 统一的本地作品记录构造：三条添加入口共用，避免字段各自漂移
function buildLocalWorkMetadata(folderPath, folderName, scanAudioFiles) {
  return {
    id: folderPath,
    folderPath,
    folderName,
    rjCode: extractRJCode(folderName),
    title: folderName,
    ...buildIndexFields(scanAudioFiles),
    cover: '',
    rating: 0,
    tags: [],
    cvs: [],
    circle: '',
    description: '',
  }
}

export function useMediaLibrary({ showToast, setSelectedWork, selectedWork }) {
  const [works, setWorks] = useState([])
  const [isLoadingWorks, setIsLoadingWorks] = useState(true)
  const [audioFiles, setAudioFiles] = useState([])
  const [allSubtitleFiles, setAllSubtitleFiles] = useState([])

  // 最新 audioFiles 供轮询使用
  const latestAudioFilesRef = useRef([])
  useEffect(() => {
    latestAudioFilesRef.current = audioFiles
  }, [audioFiles])

  // 选中作品时加载音频文件（优先秒开展示缓存，后台增量刷新）。
  // 只依赖真正影响扫描的字段：收藏/评分/标题等元数据变化不会触发重新扫盘与时长探测。
  const selectedWorkId = selectedWork?.id
  const selectedWorkFolderPath = selectedWork?.folderPath
  const selectedWorkIsOnline = !!selectedWork?.isOnline
  const selectedWorkAudioFiles = selectedWork?.audioFiles
  useEffect(() => {
    let cancelled = false
    if (selectedWork) {
      if (selectedWorkIsOnline) {
        return
      }

      // 1. 极致秒开：若作品已有索引音频文件，立即同步呈现，消除骨架屏等待
      if (Array.isArray(selectedWorkAudioFiles) && selectedWorkAudioFiles.length > 0) {
        setAudioFiles(selectedWorkAudioFiles)
      }

      // 建立已知时长缓存字典
      const durationCache = new Map()
      if (Array.isArray(selectedWorkAudioFiles)) {
        for (const item of selectedWorkAudioFiles) {
          if (item?.path && typeof item.duration === 'number' && item.duration > 0) {
            durationCache.set(item.path, item.duration)
          }
        }
      }

      scanFolder(selectedWorkFolderPath).then(async (r) => {
        if (cancelled) return

        // 2. 带并发限制的受限池（最大 4 并发），防止外置移动硬盘或机械盘卡死
        const poolLimit = 4
        const files = r.audioFiles || []
        let poolIndex = 0

        const filesWithDuration = new Array(files.length)
        const workers = new Array(Math.min(poolLimit, files.length)).fill(0).map(async () => {
          while (poolIndex < files.length && !cancelled) {
            const curIdx = poolIndex++
            const f = files[curIdx]
            // 若缓存中已有合法时长，直接复用，免去磁盘 I/O
            const cachedDur = durationCache.get(f.path)
            if (typeof cachedDur === 'number' && cachedDur > 0) {
              filesWithDuration[curIdx] = { ...f, duration: cachedDur }
              continue
            }
            try {
              const dur = await window.electronAPI.getAudioDuration(f.path)
              filesWithDuration[curIdx] = { ...f, duration: dur ? Math.round(dur) : null }
            } catch {
              filesWithDuration[curIdx] = f
            }
          }
        })

        await Promise.all(workers)

        if (!cancelled) {
          setAudioFiles(filesWithDuration)
          setAllSubtitleFiles(r.subtitleFiles)
        }
      }).catch((err) => {
        if (!cancelled) {
          console.warn('scanFolder failed:', err)
        }
      })
    } else {
      setAudioFiles([])
      setAllSubtitleFiles([])
    }
    return () => {
      cancelled = true
    }
  }, [selectedWorkId, selectedWorkFolderPath, selectedWorkIsOnline, selectedWorkAudioFiles])

  // 加载所有作品
  const loadWorks = useCallback(async () => {
    setIsLoadingWorks(true)
    try {
      const data = await window.electronAPI.dbGetAllWorks()
      setWorks(data || [])
    } catch (e) {
      console.error('Failed to load works:', e)
    } finally {
      setIsLoadingWorks(false)
    }
  }, [])

  // 异步获取 DLsite 元数据（后台运行，不阻塞）
  const fetchDlsiteMetadataAsync = useCallback(async (workId, folderName, rjCode) => {
    try {
      let detail = null
      let searchResults = []

      if (rjCode) {
        try {
          detail = await window.electronAPI.dlsiteGetDetail(rjCode)
        } catch (e) {
          console.warn('DLsite 详情获取失败，尝试搜索:', e.message)
        }
      }

      if (!detail) {
        try {
          searchResults = await window.electronAPI.dlsiteSearch(folderName)
        } catch (e) {
          console.warn('DLsite 搜索失败:', e.message)
        }
      }

      const updates = {}
      if (detail) {
        Object.assign(updates, detail)
      } else if (searchResults.length > 0) {
        const first = searchResults[0]
        updates.cover = first.cover
        updates.title = first.title || folderName
        if (!rjCode && first.rjCode) {
          updates.rjCode = first.rjCode
        }
      }

      if (Object.keys(updates).length > 0) {
        const updated = await window.electronAPI.dbUpdateWork(workId, updates)
        if (updated) {
          setWorks((prev) => prev.map((w) => (w.id === updated.id ? updated : w)))
          setSelectedWork((prev) => (prev && prev.id === updated.id ? updated : prev))
        }
      }
    } catch (e) {
      console.error('异步获取 DLsite 元数据失败:', e)
    }
  }, [setSelectedWork])

  // 添加单个文件夹
  const handleAddFolder = useCallback(async () => {
    try {
      const folderPath = await window.electronAPI.openDirectory()
      if (!folderPath) return

      const scanResult = await scanFolder(folderPath)
      if (scanResult.audioFiles.length === 0) {
        showToast('该文件夹中没有找到音频文件', 'warning')
        return false
      }

      const folderName = scanResult.folderName
      const metadata = buildLocalWorkMetadata(folderPath, folderName, scanResult.audioFiles)

      const savedWork = await window.electronAPI.dbAddWork(metadata)
      // 幂等更新：若该文件夹已在内存列表（重复添加同一目录），只替换不重复追加
      setWorks((prev) => {
        const exists = prev.some((w) => w.id === savedWork.id)
        return exists ? prev.map((w) => (w.id === savedWork.id ? { ...w, ...savedWork } : w)) : [...prev, savedWork]
      })
      setSelectedWork(savedWork)
      fetchDlsiteMetadataAsync(savedWork.id, folderName, metadata.rjCode)
      return true
    } catch (e) {
      console.error('Failed to add folder:', e)
      showToast('添加文件夹失败：' + e.message, 'error')
      return false
    }
  }, [showToast, setSelectedWork, fetchDlsiteMetadataAsync])

  // 批量扫描媒体库
  const handleAddMediaLibrary = useCallback(async () => {
    try {
      const rootPath = await window.electronAPI.openDirectory()
      if (!rootPath) return

      const existingWorks = await window.electronAPI.dbGetAllWorks()
      const existingPaths = new Set(existingWorks.map((w) => w.folderPath))

      const scanResults = await scanMediaLibrary(rootPath)
      if (scanResults.length === 0) {
        showToast('在该目录下没有找到包含音频文件的文件夹', 'warning')
        return
      }

      let addedCount = 0
      const newWorks = []
      const pendingWorks = []

      for (const result of scanResults) {
        if (existingPaths.has(result.folderPath)) {
          continue
        }
        pendingWorks.push(buildLocalWorkMetadata(result.folderPath, result.folderName, result.audioFiles))
        existingPaths.add(result.folderPath)
      }

      if (pendingWorks.length > 0) {
        // 一次 IPC、一次落盘完成批量添加
        const savedWorks = await window.electronAPI.dbAddWorks(pendingWorks)
        for (const savedWork of savedWorks) {
          if (!savedWork) continue
          newWorks.push(savedWork)
          addedCount++
          fetchDlsiteMetadataAsync(savedWork.id, savedWork.folderName, savedWork.rjCode)
        }
      }

      if (newWorks.length > 0) {
        setWorks((prev) => [...prev, ...newWorks])
      }

      showToast('媒体库扫描完成！共找到 ' + scanResults.length + ' 个作品，成功添加 ' + addedCount + ' 个新作品', 'success')
    } catch (e) {
      console.error('Failed to add media library:', e)
      showToast('添加媒体库失败：' + e.message, 'error')
    }
  }, [showToast, fetchDlsiteMetadataAsync])

  // 通过路径添加文件夹（拖拽等场景）
  const handleAddFoldersByPath = useCallback(async (folderPaths) => {
    if (!folderPaths || folderPaths.length === 0) return

    try {
      const existingWorks = await window.electronAPI.dbGetAllWorks()
      const existingPaths = new Set(existingWorks.map((w) => w.folderPath))

      let addedCount = 0
      const newWorks = []
      const pendingWorks = []

      for (const folderPath of folderPaths) {
        if (existingPaths.has(folderPath)) {
          continue
        }

        try {
          const scanResult = await scanFolder(folderPath)
          if (scanResult.audioFiles.length === 0) {
            continue
          }

          const folderName = scanResult.folderName
          pendingWorks.push(buildLocalWorkMetadata(folderPath, folderName, scanResult.audioFiles))
        } catch (e) {
          console.warn('跳过无效的文件夹:', folderPath, e.message)
        }
      }

      if (pendingWorks.length > 0) {
        const savedWorks = await window.electronAPI.dbAddWorks(pendingWorks)
        for (const savedWork of savedWorks) {
          if (!savedWork) continue
          newWorks.push(savedWork)
          addedCount++
          fetchDlsiteMetadataAsync(savedWork.id, savedWork.folderName, savedWork.rjCode)
        }
      }

      if (newWorks.length > 0) {
        setWorks((prev) => [...prev, ...newWorks])
      }

      if (addedCount > 0) {
        showToast('成功添加 ' + addedCount + ' 个作品到媒体库', 'success')
      } else {
        showToast('没有找到新的作品（可能已存在或无音频文件）', 'warning')
      }
    } catch (e) {
      console.error('Failed to add folders by path:', e)
      showToast('添加文件夹失败：' + e.message, 'error')
    }
  }, [showToast, fetchDlsiteMetadataAsync])

  // 删除作品（回调给 App.jsx 清理相关状态）
  const handleDeleteWork = useCallback(async (work, selectedWork, onDelete) => {
    const confirmed = window.confirm(`确定要删除「${work.title || work.folderName}」吗？\n\n（只会删除记录，不会删除本地文件）`)
    if (!confirmed) return

    try {
      await window.electronAPI.dbDeleteWork(work.id)
      setWorks((prev) => prev.filter((w) => w.id !== work.id))
      if (selectedWork && selectedWork.id === work.id) {
        // 回调 App.jsx 清理相关 UI 状态
        if (onDelete) onDelete()
      }
    } catch (e) {
      console.error('Failed to delete work:', e)
      showToast('删除失败：' + e.message, 'error')
    }
  }, [showToast])

  return {
    works,
    isLoadingWorks,
    setWorks,
    loadWorks,
    handleAddFolder,
    handleAddMediaLibrary,
    handleAddFoldersByPath,
    handleDeleteWork,
    fetchDlsiteMetadataAsync,
    audioFiles,
    setAudioFiles,
    allSubtitleFiles,
    setAllSubtitleFiles,
    latestAudioFilesRef,
  }
}
