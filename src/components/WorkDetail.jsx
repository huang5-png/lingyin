import { useState, useRef, useMemo, useEffect, memo } from 'react'
import './WorkDetail.css'
import { buildDirectoryTree } from '@/utils/scanner'
import { detectFranchiseSeries } from '@/utils/seriesMatcher'
import StateView from './StateView'
import { formatMediaTime } from '../utils/format'
import {
  PlayIcon,
  BookIcon,
  StarIcon,
  LayersIcon,
  CloseIcon,
} from './Icons'

// 曲目骨架屏组件
const TrackSkeletonItem = memo(function TrackSkeletonItem({ hasDuration = true }) {
  return (
    <div className="audio-item wd-skeleton-item">
      <div className="audio-indicator" />
      <div className="audio-index wd-skeleton-index" />
      <div className="audio-name wd-skeleton-name" />
      {hasDuration && <div className="audio-duration wd-skeleton-duration" />}
    </div>
  )
})

const WorkDetail = memo(function WorkDetail({
  work,
  audioFiles,
  currentAudio,
  onSelectAudio,
  onEditMetadata,
  onRefreshMetadata,
  onRefreshSubtitles,
  onFilterCV,
  onFilterTag,
  onToggleTagFilter,
  onCircleClick,
  activeCV,
  activeTag,
  onDownload,
  onReloadTracks,
  onTranslate,
  onTranslateBatch,
  getTranslatedText,
  isTranslated,
  isTranslating,
  onAddToPlaylist,
  onAddToQueue,
  onPlayNext,
  isFavorite,
  onToggleFavorite,
  folderGroups,
  onSetWorkGroup,
  onAddTag,
  onRemoveTag,
  allTags,
  getTagColor,
  allWorks,
  onSelectWork,
  onOpenSeiyuuProfile,
  // 声态异构变体相关
  variantAnalysis = null,
  collapseVariants = true,
  onToggleCollapseVariants = null,
  onHotSwapVariant = null,
}) {
  const [showEditor, setShowEditor] = useState(false)
  const [editData, setEditData] = useState(work || {})
  const [currentDirPath, setCurrentDirPath] = useState(null)
  const [showGroupMenu, setShowGroupMenu] = useState(false)
  const [showTagInput, setShowTagInput] = useState(false)
  const [newTagValue, setNewTagValue] = useState('')
  const [tagInputFocused, setTagInputFocused] = useState(false)
  const coverImgRef = useRef(null)
  const tagInputRef = useRef(null)

  useEffect(() => {
    setCurrentDirPath(null)
  }, [work?.id])

  useEffect(() => {
    if (!showGroupMenu) return
    const handleClickOutside = () => setShowGroupMenu(false)
    document.addEventListener('click', handleClickOutside)
    return () => document.removeEventListener('click', handleClickOutside)
  }, [showGroupMenu])

  const directoryTree = useMemo(() => {
    if (!work || !audioFiles || audioFiles.length === 0) return null
    return buildDirectoryTree(audioFiles, work.folderPath || work.title || '')
  }, [work, audioFiles])

  const franchise = useMemo(() => {
    return detectFranchiseSeries(work, allWorks)
  }, [work, allWorks])

  const currentDir = useMemo(() => {
    if (!directoryTree) return null
    if (!currentDirPath) return directoryTree
    
    const parts = currentDirPath.split(/[\\/]/).filter(Boolean)
    let node = directoryTree
    for (const part of parts) {
      const child = node.children.find(c => c.isDirectory && c.name === part)
      if (child) {
        node = child
      } else {
        return directoryTree
      }
    }
    return node
  }, [directoryTree, currentDirPath])

  const breadcrumbs = useMemo(() => {
    if (!currentDirPath || !work) return []
    const parts = currentDirPath.split(/[\\/]/).filter(Boolean)
    const result = []
    let currentPath = ''
    for (const part of parts) {
      currentPath = currentPath ? currentPath + '/' + part : part
      result.push({ name: part, path: currentPath })
    }
    return result
  }, [currentDirPath, work])

  const handleEnterFolder = (folder) => {
    setCurrentDirPath((prev) => (prev ? `${prev}/${folder.name}` : folder.name))
  }

  const handleGoBack = () => {
    if (!currentDirPath) return
    const parts = currentDirPath.split(/[\\/]/).filter(Boolean)
    parts.pop()
    setCurrentDirPath(parts.length === 0 ? null : parts.join('/'))
  }

  const handleBreadcrumbClick = (index) => {
    if (index === -1) {
      setCurrentDirPath(null)
    } else {
      setCurrentDirPath(breadcrumbs[index].path)
    }
  }

  // 递归查找当前目录下第一首可播音频（兼容所有音轨都在子目录内的作品）
  const firstPlayableAudio = useMemo(() => {
    const findFirstInNode = (node) => {
      if (!node || !Array.isArray(node.children)) return null
      const direct = node.children.find((c) => !c.isDirectory)
      if (direct) return direct
      for (const child of node.children) {
        if (child.isDirectory) {
          const nested = findFirstInNode(child)
          if (nested) return nested
        }
      }
      return null
    }
    return findFirstInNode(currentDir) || (Array.isArray(audioFiles) && audioFiles.length > 0 ? audioFiles[0] : null)
  }, [currentDir, audioFiles])

  const handlePlayAll = () => {
    if (firstPlayableAudio) {
      onSelectAudio(firstPlayableAudio)
    }
  }

  if (!work) {
    return (
      <div className="work-detail empty">
        <StateView
          type="empty"
          iconType="empty"
          title="选择一个作品开始播放"
          description="从左侧列表选择作品，或添加新文件夹"
        />
      </div>
    )
  }

  const isLoadingTracks = work._loadingTracks
  const hasTracksError = work._tracksError

  const handleEdit = () => {
    setEditData({
      title: work.title || '',
      cover: work.cover || '',
      cvs: work.cvs ? work.cvs.join(', ') : '',
      circle: work.circle || '',
      tags: work.tags ? work.tags.join(', ') : '',
      description: work.description || '',
    })
    setShowEditor(true)
  }

  const handleSave = () => {
    const data = {
      title: editData.title,
      cover: editData.cover,
      cvs: editData.cvs
        ? editData.cvs
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      circle: editData.circle,
      tags: editData.tags
        ? editData.tags
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      description: editData.description,
    }
    onEditMetadata(data)
    setShowEditor(false)
  }

  const formatDuration = (seconds) => {
    if (!seconds) return null
    return formatMediaTime(seconds)
  }

  const handleOpenDLsite = () => {
    if (work.rjCode) {
      const url = `https://www.dlsite.com/maniax/work/=/product_id/${work.rjCode}.html`
      window.electronAPI.openExternal(url)
    }
  }

  return (
    <div className="work-detail">
      <div className="work-detail-content" key={work?.id}>
      <div className="work-hero">
        <div className="hero-content">
          <div className="work-cover-large">
            {work.cover ? (
              <img ref={coverImgRef} src={work.cover} alt="" />
            ) : (
              <div className="cover-placeholder">
                <svg className="cover-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 18V5l12-2v13"/>
                  <circle cx="6" cy="18" r="3"/>
                  <circle cx="18" cy="16" r="3"/>
                </svg>
              </div>
            )}
          </div>
          <div className="work-info-main">
            <div className="work-title-row">
              <h1 className="work-title-large">{getTranslatedText?.(work.title || work.folderName) || work.title || work.folderName}</h1>
              {onTranslate && (
                <button
                  className={`translate-btn ${isTranslated?.(work.title || work.folderName) ? 'active' : ''}`}
                  onClick={() => {
                    const texts = [work.title || work.folderName]
                    if (work.circle) texts.push(work.circle)
                    if (work.cvs) work.cvs.forEach(cv => texts.push(cv))
                    if (work.tags) work.tags.slice(0, 10).forEach(tag => texts.push(tag))
                    // 加入曲目文件名
                    if (audioFiles) audioFiles.forEach(f => { if (f.name) texts.push(f.name) })
                    onTranslateBatch(texts)
                  }}
                  title={isTranslated?.(work.title || work.folderName) ? '取消翻译' : '翻译为中文'}
                  disabled={isTranslating?.(work.title || work.folderName)}
                >
                  {isTranslating?.(work.title || work.folderName) ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                  ) : isTranslated?.(work.title || work.folderName) ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h7"/><path d="M9 3v2c0 4.418-2.239 8-5 8"/><path d="M5 9c0 2.144 2.952 3.908 6.7 4"/><path d="M12 20l4-9 4 9"/><path d="M19.1 18h-6.2"/></svg>
                  )}
                </button>
              )}
            </div>
            {work.rjCode && (
              <div className="work-rj-row">
                <div className="work-rj">RJ 编号: {work.rjCode}</div>
                <button className="dlsite-btn" onClick={handleOpenDLsite}>
                  <span className="dlsite-icon">↗</span>
                  查看 DLsite
                </button>
              </div>
            )}
            <div className="work-meta-row">
              {work.rating > 0 && <span className="rating"><svg className="star-icon" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> {work.rating.toFixed(2)}</span>}
              {work.circle && <span className="circle clickable" onClick={() => onCircleClick?.(getTranslatedText?.(work.circle) || work.circle)} title="点击筛选此社团">社团: {getTranslatedText?.(work.circle) || work.circle}</span>}
            </div>
            {franchise && (
              <div className="work-franchise-bar">
                <span className="franchise-flag"><BookIcon size={13} /> 同系列</span>
                <span className="franchise-stem-name">{franchise.franchiseName}</span>
                <span className="franchise-part-text">第 {franchise.currentPartIndex} 部 / 共 {franchise.totalParts} 部</span>
                <div className="franchise-nav-actions">
                  {franchise.prevWork && (
                    <button
                      className="franchise-nav-btn"
                      onClick={() => onSelectWork?.(franchise.prevWork)}
                      title={`上一部：${franchise.prevWork.title || franchise.prevWork.folderName}`}
                    >
                      ⏮️ 上一部
                    </button>
                  )}
                  {franchise.nextWork && (
                    <button
                      className="franchise-nav-btn"
                      onClick={() => onSelectWork?.(franchise.nextWork)}
                      title={`下一部：${franchise.nextWork.title || franchise.nextWork.folderName}`}
                    >
                      ⏭️ 下一部
                    </button>
                  )}
                </div>
              </div>
            )}
            {work.cvs && work.cvs.length > 0 && (
              <div className="work-cvs">
                <span className="label">CV:</span>
                {work.cvs.map((cv, i) => (
                  <span
                    key={i}
                    className={`cv-tag ${activeCV === cv ? 'active' : ''}`}
                    onClick={(e) => { e.stopPropagation(); onFilterCV?.(activeCV === cv ? '' : cv) }}
                    title="点击筛选此 CV，点击星标开启声优星盘"
                  >
                    {getTranslatedText?.(cv) || cv}
                    {onOpenSeiyuuProfile && (
                      <button
                        className="cv-astral-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          onOpenSeiyuuProfile(cv)
                        }}
                        title={`查看「${cv}」声优星盘档案`}
                      >
                        <StarIcon size={12} />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
            {work.tags && work.tags.length > 0 && (
              <div className="work-tags">
                {work.tags.map((tag, i) => {
                  const tagColor = getTagColor?.(tag) || ''
                  const isActive = Array.isArray(activeTag) ? activeTag.includes(tag) : activeTag === tag
                  return (
                    <span
                      key={i}
                      className={`tag ${isActive ? 'active' : ''}`}
                      style={tagColor ? { '--tag-color': tagColor } : {}}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (onToggleTagFilter) {
                          onToggleTagFilter(tag)
                        } else if (onFilterTag) {
                          onFilterTag(isActive ? '' : tag)
                        }
                      }}
                    >
                      {getTranslatedText?.(tag) || tag}
                      {onRemoveTag && (
                        <button
                          className="tag-remove-btn"
                          onClick={(e) => {
                            e.stopPropagation()
                            onRemoveTag(work.id, tag)
                          }}
                          title="移除标签"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  )
                })}
                {onAddTag && (
                  <button
                    className="add-tag-btn"
                    onClick={(e) => {
                      e.stopPropagation()
                      setShowTagInput(true)
                      setTimeout(() => tagInputRef.current?.focus(), 0)
                    }}
                    title="添加标签"
                  >
                    + 添加
                  </button>
                )}
              </div>
            )}
            {showTagInput && onAddTag && (
              <div className="tag-input-wrapper">
                <input
                  ref={tagInputRef}
                  type="text"
                  className="tag-input"
                  placeholder="输入标签名，回车添加"
                  value={newTagValue}
                  onChange={(e) => setNewTagValue(e.target.value)}
                  onFocus={() => setTagInputFocused(true)}
                  onBlur={() => {
                    setTagInputFocused(false)
                    setTimeout(() => {
                      setShowTagInput(false)
                      setNewTagValue('')
                    }, 150)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newTagValue.trim()) {
                      onAddTag(work.id, newTagValue.trim())
                      setNewTagValue('')
                    } else if (e.key === 'Escape') {
                      setShowTagInput(false)
                      setNewTagValue('')
                    }
                  }}
                />
                {tagInputFocused && allTags && allTags.length > 0 && newTagValue && (
                  <div className="tag-suggestions">
                    {allTags
                      .filter(t => t.name.toLowerCase().includes(newTagValue.toLowerCase()) && !(work.tags || []).includes(t.name))
                      .slice(0, 6)
                      .map(t => (
                        <div
                          key={t.name}
                          className="tag-suggestion-item"
                          onClick={() => {
                            onAddTag(work.id, t.name)
                            setNewTagValue('')
                          }}
                        >
                          <span
                            className="tag-suggestion-dot"
                            style={{ backgroundColor: t.color || '#888' }}
                          />
                          {t.name}
                          <span className="tag-suggestion-count">{t.count}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
            <div className="work-actions">
              <button
                className="action-btn primary play-all-btn"
                onClick={handlePlayAll}
                disabled={isLoadingTracks || hasTracksError || !firstPlayableAudio}
                title="开始播放作品音频"
              >
                <PlayIcon size={15} />
                播放全部
              </button>
              <button
                className={`action-btn favorite-btn ${isFavorite ? 'favorited' : ''}`}
                onClick={() => onToggleFavorite?.(work)}
                title={isFavorite ? '取消收藏' : '添加收藏'}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill={isFavorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                </svg>
                {isFavorite ? '已收藏' : '收藏'}
              </button>
              {folderGroups && folderGroups.length > 0 && !work.isOnline && (
                <div className="action-btn-group">
                  <button
                    className="action-btn move-group-btn"
                    onClick={() => setShowGroupMenu(prev => !prev)}
                    title="移动到分组"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                    </svg>
                    移动到分组
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9"/>
                    </svg>
                  </button>
                  {showGroupMenu && (
                    <div className="group-menu-dropdown" onClick={(e) => e.stopPropagation()}>
                      <div
                        className={`group-menu-item ${!work.folderGroupId ? 'active' : ''}`}
                        onClick={() => {
                          onSetWorkGroup?.(work.id, null)
                          setShowGroupMenu(false)
                        }}
                      >
                        未分组
                      </div>
                      {folderGroups.map(group => (
                        <div
                          key={group.id}
                          className={`group-menu-item ${work.folderGroupId === group.id ? 'active' : ''}`}
                          onClick={() => {
                            onSetWorkGroup?.(work.id, group.id)
                            setShowGroupMenu(false)
                          }}
                        >
                          <div
                            className="group-menu-dot"
                            style={{ backgroundColor: group.color || 'var(--accent-primary)' }}
                          />
                          {group.name}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button className="action-btn" onClick={handleEdit}>
                <svg className="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.32 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
                </svg> 编辑元数据
              </button>
              <button className="action-btn" onClick={onRefreshMetadata}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg> 重新刮削
              </button>
              <button className="action-btn" onClick={onRefreshSubtitles}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg> 刷新字幕
              </button>
              {work.isOnline && onDownload && (
              <button className="action-btn download" onClick={onDownload}>
                <svg className="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="7 10 12 15 17 10"/>
                  <line x1="12" y1="15" x2="12" y2="3"/>
                </svg> 下载
              </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="audio-list-section">
        <div className="section-header">
          <div className="section-title-row">
            <h2 className="section-title">曲目列表</h2>
            <div className="breadcrumb-nav">
              <span className="breadcrumb-item" onClick={() => handleBreadcrumbClick(-1)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg> 根目录
              </span>
              {breadcrumbs.map((crumb, idx) => (
                <span key={idx} className="breadcrumb-sep">/</span>
              ))}
              {breadcrumbs.map((crumb, idx) => (
                <span
                  key={idx}
                  className={`breadcrumb-item ${idx === breadcrumbs.length - 1 ? 'active' : ''}`}
                  onClick={() => handleBreadcrumbClick(idx)}
                >
                  {crumb.name}
                </span>
              ))}
            </div>
          </div>
          <div className="section-header-right">
            {variantAnalysis?.hasVariants && onToggleCollapseVariants && (
              <button
                className={`variant-toggle-btn ${collapseVariants ? 'active' : ''}`}
                onClick={onToggleCollapseVariants}
                title={collapseVariants ? '当前已聚合同态变体，点击展开全部衍生音轨' : '当前展示全部音轨，点击智能折叠聚合同态变体'}
              >
                <span className="variant-toggle-icon"><LayersIcon size={13} /></span>
                <span className="variant-toggle-label">{collapseVariants ? '变体聚合' : '完整展开'}</span>
              </button>
            )}
            <span className="section-count">
              {isLoadingTracks ? '加载中...' : hasTracksError ? '加载失败' : `${audioFiles.length} 首`}
            </span>
            {hasTracksError && onReloadTracks && (
              <button className="retry-btn" onClick={() => onReloadTracks()}>
                重试
              </button>
            )}
            {currentDirPath && (
              <button className="back-btn" onClick={handleGoBack}>
                ← 返回上一级
              </button>
            )}
          </div>
        </div>
        <div className="audio-list">
          {isLoadingTracks ? (
            <div className="audio-list wd-skeleton-list">
              {Array.from({ length: 8 }).map((_, i) => (
                <TrackSkeletonItem key={i} hasDuration={i % 3 !== 2} />
              ))}
            </div>
          ) : hasTracksError ? (
            <StateView
              type="error"
              title="曲目列表加载失败"
              action={
                onReloadTracks && (
                  <button className="retry-btn-large" onClick={() => onReloadTracks()}>
                    点击重试
                  </button>
                )
              }
            />
          ) : work.isOnline && audioFiles.length === 0 ? (
            <StateView
              type="empty"
              iconType="empty"
              title="暂无可播放曲目"
              action={
                onReloadTracks && (
                  <button className="retry-btn-large" onClick={() => onReloadTracks()}>
                    重新加载
                  </button>
                )
              }
            />
          ) : (
            currentDir?.children.map((item, idx) => {
              if (item.isDirectory) {
                return (
                  <div
                    key={item.path}
                    className="audio-item folder-item"
                    onClick={() => handleEnterFolder(item)}
                  >
                    <div className="audio-indicator" />
                    <span className="audio-index">
                      <span className="folder-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
                      </span>
                    </span>
                    <span className="audio-name">{getTranslatedText?.(item.name) || item.name}</span>
                    <span className="audio-duration">{item.audioCount} 首</span>
                  </div>
                )
              }

              const group = variantAnalysis?.sceneGroupMap?.get(item.path)
              const isPrimary = !group || group.primaryTrack.path === item.path

              // 折叠变体模式下，非代表轨不单独占一行
              if (collapseVariants && group && group.variants.length > 1 && !isPrimary) {
                return null
              }

              const singleVariant = variantAnalysis?.trackVariantMap?.get(item.path)
              const isDirectPlaying = currentAudio?.path === item.path
              const isGroupPlaying = isDirectPlaying || (collapseVariants && Boolean(group?.variants?.some(v => v.track.path === currentAudio?.path)))

              return (
                <div
                  key={item.path}
                  className={`audio-item ${isGroupPlaying ? 'playing' : ''}`}
                  onClick={() => onSelectAudio(item)}
                >
                  <div className="audio-indicator" />
                  <span className="audio-index">
                    {isGroupPlaying ? (
                      <span className="playing-icon">
                        <span className="bar bar-1" />
                        <span className="bar bar-2" />
                        <span className="bar bar-3" />
                      </span>
                    ) : (
                      idx + 1
                    )}
                  </span>
                  <div className="audio-item-content">
                    <div className="audio-item-main">
                      <span className="audio-name">{getTranslatedText?.(item.name) || item.name}</span>
                      {(!collapseVariants || !group || group.variants.length <= 1) && singleVariant && (
                        <span className="track-single-variant-tag" title={singleVariant.label}>
                          {singleVariant.icon} {singleVariant.label}
                        </span>
                      )}
                    </div>
                    {collapseVariants && group && group.variants.length > 1 && (
                      <div className="track-sibling-pills" onClick={(e) => e.stopPropagation()}>
                        {group.variants.map((v) => {
                          const isThisActive = currentAudio?.path === v.track.path
                          return (
                            <button
                              key={v.track.path}
                              className={`track-sibling-pill ${isThisActive ? 'active' : ''}`}
                              onClick={() => {
                                if (isThisActive) return
                                if (currentAudio && group.variants.some(gv => gv.track.path === currentAudio.path) && onHotSwapVariant) {
                                  // 热切接口接收完整变体对象（含 audio/track、label、icon），保证切换同组版本时生效
                                  onHotSwapVariant(v)
                                } else {
                                  onSelectAudio(v.audio || v.track)
                                }
                              }}
                              title={`${v.variantInfo.label} (${v.track.name}) - 点击${isThisActive ? '当前播放中' : '无缝热切'}`}
                            >
                              <span className="sibling-pill-icon">{v.variantInfo.icon}</span>
                              <span className="sibling-pill-label">{v.variantInfo.label}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                  {item.duration && <span className="audio-duration">{formatDuration(item.duration)}</span>}
                  <div className="audio-action-btns">
                    {onPlayNext && (
                      <button
                        className="audio-action-btn audio-play-next-btn"
                        title="下一首播放"
                        onClick={(e) => {
                          e.stopPropagation()
                          onPlayNext(item)
                        }}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polygon points="4 4 14 12 4 20" fill="currentColor" stroke="none"/>
                          <line x1="17" y1="6" x2="17" y2="18" />
                          <line x1="20" y1="9" x2="20" y2="15" />
                        </svg>
                      </button>
                    )}
                    {onAddToQueue && (
                      <button
                        className="audio-action-btn audio-add-to-queue-btn"
                        title="加入队列"
                        onClick={(e) => {
                          e.stopPropagation()
                          onAddToQueue(item)
                        }}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="8" y1="6" x2="20" y2="6" />
                          <line x1="8" y1="12" x2="20" y2="12" />
                          <line x1="8" y1="18" x2="14" y2="18" />
                          <line x1="18" y1="15" x2="18" y2="21" />
                          <line x1="15" y1="18" x2="21" y2="18" />
                        </svg>
                      </button>
                    )}
                    {onAddToPlaylist && (
                      <button
                        className="audio-action-btn audio-add-to-playlist-btn"
                        title="加入播放列表"
                        onClick={(e) => {
                          e.stopPropagation()
                          onAddToPlaylist(item)
                        }}
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="12" y1="5" x2="12" y2="19" />
                          <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
      </div>

      {showEditor && (
        <div className="modal-overlay" onClick={() => setShowEditor(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>编辑元数据</h3>
              <button className="close-btn" onClick={() => setShowEditor(false)} aria-label="关闭">
                <CloseIcon size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>标题</label>
                <input
                  type="text"
                  value={editData.title}
                  onChange={(e) => setEditData({ ...editData, title: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>封面图片 URL</label>
                <input
                  type="text"
                  value={editData.cover}
                  onChange={(e) => setEditData({ ...editData, cover: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>CV (用逗号分隔)</label>
                <input
                  type="text"
                  value={editData.cvs}
                  onChange={(e) => setEditData({ ...editData, cvs: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>社团</label>
                <input
                  type="text"
                  value={editData.circle}
                  onChange={(e) => setEditData({ ...editData, circle: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>标签 (用逗号分隔)</label>
                <input
                  type="text"
                  value={editData.tags}
                  onChange={(e) => setEditData({ ...editData, tags: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>简介</label>
                <textarea
                  rows="4"
                  value={editData.description}
                  onChange={(e) => setEditData({ ...editData, description: e.target.value })}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setShowEditor(false)}>
                取消
              </button>
              <button className="btn-primary" onClick={handleSave}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
})

export default WorkDetail
