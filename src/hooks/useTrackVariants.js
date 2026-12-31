import { useState, useMemo, useCallback } from 'react'
import { detectTrackVariants, getVariantDiffSummary } from '../utils/trackVariants'
import { getPlaybackTime } from './usePlaybackTime'

/**
 * 声态异构 · 音轨同态变体与无缝热切 Hook
 * 
 * @param {Object} params
 * @param {Array} params.audioFiles 当前作品的所有音频文件
 * @param {Object} params.currentAudio 当前正在播放的音频
 * @param {number} params.currentTime 当前播放时间戳 (秒)
 * @param {Object} params.playerRef 播放器命令式引用
 * @param {Function} params.onSelectAudio 切歌方法
 * @param {Function} params.onToast Toast 提示方法
 */
export function useTrackVariants({
  audioFiles = [],
  currentAudio = null,
  playerRef = null,
  onSelectAudio = null,
  onToast = null,
}) {
  // 是否在曲目列表中聚合折叠同场景变体
  const [collapseVariants, setCollapseVariants] = useState(() => {
    try {
      return localStorage.getItem('lingyin_collapse_variants') === 'true'
    } catch (e) {
      return true
    }
  })

  // 对比弹窗状态
  const [comparisonTarget, setComparisonTarget] = useState(null)
  const [isComparisonOpen, setIsComparisonOpen] = useState(false)

  // 1. 全局解算当前作品的变体聚类
  const variantAnalysis = useMemo(() => {
    return detectTrackVariants(audioFiles)
  }, [audioFiles])

  // 2. 当前正在播放的音频在变体组中的状态
  const currentVariantLookup = useMemo(() => {
    if (!currentAudio || !variantAnalysis.hasVariants) return null
    return variantAnalysis.fileToGroupMap[currentAudio.path] || null
  }, [currentAudio, variantAnalysis])

  const hasVariants = !!currentVariantLookup
  const currentVariant = currentVariantLookup?.currentVariant || null
  const siblingVariants = currentVariantLookup?.otherVariants || []

  // 3. 切换曲目聚合折叠偏好
  const toggleCollapseVariants = useCallback(() => {
    setCollapseVariants((prev) => {
      const next = !prev
      try {
        localStorage.setItem('lingyin_collapse_variants', String(next))
      } catch (e) {}
      return next
    })
  }, [])

  // 4. 毫秒级无损跨轨同态热切 (Seamless Hot-Swap)
  // 兼容两种入参：完整变体对象 { audio/track, label, icon, ... }（曲目列表药丸、变体胶囊、对比弹窗），
  // 或直接传入原始音频对象 { path, name, ... }。
  // 续播不再用 setInterval + playPause 轮询：切歌时把目标进度与是否续播交给 usePlayer/AudioPlayer，
  // 由新音频在元数据就绪后一次性定位并决定是否自动播放，避免把已自动播放的新音频又 toggle 成暂停。
  const handleHotSwapVariant = useCallback(
    (targetVariant) => {
      if (!targetVariant || !onSelectAudio) return
      const targetAudio =
        targetVariant.audio ||
        targetVariant.track ||
        (targetVariant.path ? targetVariant : null)
      if (!targetAudio || !targetAudio.path) return
      if (targetAudio.path === currentAudio?.path) return

      const wasPlaying = playerRef?.current?.isPlaying?.() ?? true
      const liveTime = playerRef?.current?.getCurrentTime?.() || getPlaybackTime() || 0

      // 切换音频：新音轨就绪后定位到原进度；原为暂停态则保持暂停
      onSelectAudio(targetAudio, undefined, { startAt: liveTime, autoPlay: wasPlaying })

      if (typeof onToast === 'function') {
        const label = targetVariant.label || targetVariant.shortTag || targetAudio.name || '其他版本'
        const icon = targetVariant.icon ? `${targetVariant.icon} ` : ''
        onToast(`声态热切：${icon}${label}（已平滑对齐进度）`, 'info')
      }
    },
    [currentAudio, playerRef, onSelectAudio, onToast],
  )

  // 5. 打开声学差异对比弹窗
  const openComparisonModal = useCallback((targetVariant) => {
    setComparisonTarget(targetVariant)
    setIsComparisonOpen(true)
  }, [])

  const closeComparisonModal = useCallback(() => {
    setIsComparisonOpen(false)
    setComparisonTarget(null)
  }, [])

  const comparisonSummary = useMemo(() => {
    if (!currentAudio || !comparisonTarget?.audio) return null
    return getVariantDiffSummary(currentAudio, comparisonTarget.audio)
  }, [currentAudio, comparisonTarget])

  return {
    variantAnalysis,
    hasVariants,
    currentVariant,
    siblingVariants,
    collapseVariants,
    toggleCollapseVariants,
    handleHotSwapVariant,
    isComparisonOpen,
    comparisonTarget,
    comparisonSummary,
    openComparisonModal,
    closeComparisonModal,
  }
}
