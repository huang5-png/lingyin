import { memo } from 'react'
import DiscoverView from './DiscoverView'
import WorkDetail from './WorkDetail'

const DiscoverLayout = memo(function DiscoverLayout({
  selectedWork,
  settings,
  allWorks,
  discoverViewRef,
  onSelectWork,
  onSelectOnlineWork,
  onTranslate,
  onTranslateBatch,
  getTranslatedText,
  isTranslated,
  isTranslating,
  isAnyTranslating,
  audioFiles,
  currentAudio,
  onSelectAudio,
  onEditMetadata,
  onRefreshMetadata,
  onRefreshSubtitles,
  onFilterCV,
  onFilterTag,
  onCircleClick,
  activeCV,
  activeTag,
  onDownload,
  onReloadTracks,
  onAddToPlaylist,
  onAddToQueue,
  onPlayNext,
  isFavorite,
  onToggleFavorite,
  onCloseDetail,
  contentAreaRef,
  rightPanelWidth,
  onSplitterMouseDown,
  rightTab,
  onTabChange,
  cues,
  onSeek,
  subtitleOptions,
  selectedSubtitleIndex,
  onSelectSubtitle,
  onAddSubtitleFile,
  onToggleTranslate,
  hasTranslation,
  subtitleFontSize,
  subtitleStyleSettings,
  bookmarks,
  onAddBookmark,
  onUpdateBookmark,
  onDeleteBookmark,
  onToast,
  // 画集相关
  galleryImages,
  loadingGallery,
  onOpenLightbox,
  // 章节相关
  chapters,
  activeChapter,
  duration,
  onSeekToChapter,
  onAddCustomChapter,
  onDeleteCustomChapter,
  // 声态异构变体相关
  variantAnalysis = null,
  collapseVariants = true,
  onToggleCollapseVariants = null,
  onHotSwapVariant = null,
  // 声优星盘
  onOpenSeiyuuProfile = null,
  // 双耳声场相关
  audioElement = null,
}) {
  const hasDetail = !!selectedWork && !!selectedWork.isOnline
  const shouldHideSidebar = settings.autoHideSidebar && hasDetail

  return (
    <div className={`discover-layout ${hasDetail ? 'has-detail' : ''} ${shouldHideSidebar ? 'hide-sidebar' : ''}`}>
      <div className="discover-main">
        <DiscoverView
          ref={discoverViewRef}
          onSelectWork={onSelectWork}
          selectedWorkId={selectedWork?.id}
          onTranslate={onTranslate}
          onTranslateBatch={onTranslateBatch}
          getTranslatedText={getTranslatedText}
          isTranslated={isTranslated}
          isTranslating={isTranslating}
          isAnyTranslating={isAnyTranslating}
        />
      </div>
      {hasDetail && (
        <div className="main-content discover-detail-content">
          <div className="content-area" ref={contentAreaRef}>
            <div className="work-detail-wrapper discover-work-detail">
              <button
                className="detail-close-btn"
                onClick={onCloseDetail}
                title="关闭详情"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
              <WorkDetail
                work={selectedWork}
                audioFiles={audioFiles}
                currentAudio={currentAudio}
                onSelectAudio={onSelectAudio}
                onEditMetadata={onEditMetadata}
                onRefreshMetadata={onRefreshMetadata}
                onRefreshSubtitles={onRefreshSubtitles}
                onFilterCV={onFilterCV}
                onFilterTag={onFilterTag}
                onCircleClick={onCircleClick}
                activeCV={activeCV}
                activeTag={activeTag}
                onDownload={onDownload}
                onReloadTracks={onReloadTracks}
                onTranslate={onTranslate}
                onTranslateBatch={onTranslateBatch}
                getTranslatedText={getTranslatedText}
                isTranslated={isTranslated}
                isTranslating={isTranslating}
                onAddToPlaylist={onAddToPlaylist}
                onAddToQueue={onAddToQueue}
                onPlayNext={onPlayNext}
                isFavorite={isFavorite}
                onToggleFavorite={onToggleFavorite}
                allWorks={allWorks}
                onOpenSeiyuuProfile={onOpenSeiyuuProfile}
                variantAnalysis={variantAnalysis}
                collapseVariants={collapseVariants}
                onToggleCollapseVariants={onToggleCollapseVariants}
                onHotSwapVariant={onHotSwapVariant}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
})

export default DiscoverLayout
