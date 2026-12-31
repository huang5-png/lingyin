const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  openDirectory: () => ipcRenderer.invoke('dialog:openDirectory'),
  readDir: (dirPath) => ipcRenderer.invoke('fs:readDir', dirPath),
  readFile: (filePath, encoding) => ipcRenderer.invoke('fs:readFile', filePath, encoding),
  grantReadAccess: (paths) => ipcRenderer.invoke('fs:grantReadAccess', paths),
  fileExists: (filePath) => ipcRenderer.invoke('fs:fileExists', filePath),
  stat: (filePath) => ipcRenderer.invoke('fs:stat', filePath),
  pathJoin: (...parts) => ipcRenderer.invoke('path:join', ...parts),
  pathBasename: (p) => ipcRenderer.invoke('path:basename', p),
  pathDirname: (p) => ipcRenderer.invoke('path:dirname', p),
  getAppPath: (name) => ipcRenderer.invoke('app:getPath', name),
  dlsiteSearch: (query) => ipcRenderer.invoke('dlsite:search', query),
  dlsiteGetDetail: (rjCode) => ipcRenderer.invoke('dlsite:detail', rjCode),
  dbGetAllWorks: () => ipcRenderer.invoke('db:getAllWorks'),
  dbAddWork: (work) => ipcRenderer.invoke('db:addWork', work),
  dbAddWorks: (works) => ipcRenderer.invoke('db:addWorks', works),
  dbUpdateWork: (id, data) => ipcRenderer.invoke('db:updateWork', id, data),
  dbSetWorksAudioFiles: (entries) => ipcRenderer.invoke('db:setWorksAudioFiles', entries),
  dbDeleteWork: (id) => ipcRenderer.invoke('db:deleteWork', id),
  dbGetProgress: (workId, audioFile) => ipcRenderer.invoke('db:getProgress', workId, audioFile),
  dbGetWorkProgress: (workId) => ipcRenderer.invoke('db:getWorkProgress', workId),
  dbGetAllWorksProgress: () => ipcRenderer.invoke('db:getAllWorksProgress'),
  dbSaveProgress: (workId, audioFile, progress) => ipcRenderer.invoke('db:saveProgress', workId, audioFile, progress),
  dbGetSubtitle: (workId, audioFile) => ipcRenderer.invoke('db:getSubtitle', workId, audioFile),
  dbSaveSubtitle: (workId, audioFile, subtitleData) => ipcRenderer.invoke('db:saveSubtitle', workId, audioFile, subtitleData),
  dbGetSettings: () => ipcRenderer.invoke('db:getSettings'),
  dbSaveSettings: (settings) => ipcRenderer.invoke('db:saveSettings', settings),
  dbAppendHistory: (entry) => ipcRenderer.invoke('db:appendHistory', entry),
  dbGetUsageStats: (opts) => ipcRenderer.invoke('db:getUsageStats', opts),
  dbGetAllHistory: () => ipcRenderer.invoke('db:getAllHistory'),
  dbExportHistoryCSV: (opts) => ipcRenderer.invoke('db:exportHistoryCSV', opts),
  dbExportHistoryJSON: (opts) => ipcRenderer.invoke('db:exportHistoryJSON', opts),
  dbGetRecentWorks: (limit) => ipcRenderer.invoke('db:getRecentWorks', limit),
  dbGetLastPlayedAudio: () => ipcRenderer.invoke('db:getLastPlayedAudio'),
  dbDeleteHistoryByWorkId: (workId) => ipcRenderer.invoke('db:deleteHistoryByWorkId', workId),
  dbClearAllHistory: () => ipcRenderer.invoke('db:clearAllHistory'),

  // 播放列表
  playlistGetAll: () => ipcRenderer.invoke('playlist:getAll'),
  playlistCreate: (name) => ipcRenderer.invoke('playlist:create', name),
  playlistRename: (id, name) => ipcRenderer.invoke('playlist:rename', id, name),
  playlistDelete: (id) => ipcRenderer.invoke('playlist:delete', id),
  playlistAddItem: (id, item) => ipcRenderer.invoke('playlist:addItem', id, item),
  playlistRemoveItem: (id, itemId) => ipcRenderer.invoke('playlist:removeItem', id, itemId),
  playlistReorderItems: (id, itemIds) => ipcRenderer.invoke('playlist:reorderItems', id, itemIds),
  playlistClear: (id) => ipcRenderer.invoke('playlist:clear', id),

  // 智能播放列表
  smartPlaylistGetAll: () => ipcRenderer.invoke('smartPlaylist:getAll'),
  smartPlaylistGetItems: (smartId, limit) => ipcRenderer.invoke('smartPlaylist:getItems', smartId, limit),

  logInfo: (message, ...args) => ipcRenderer.invoke('log:info', message, ...args),
  logWarn: (message, ...args) => ipcRenderer.invoke('log:warn', message, ...args),
  logError: (message, ...args) => ipcRenderer.invoke('log:error', message, ...args),
  getLogPath: () => ipcRenderer.invoke('log:getPath'),
  getLogDir: () => ipcRenderer.invoke('log:getDir'),
  openLogFolder: () => ipcRenderer.invoke('log:openFolder'),
  readAudioBuffer: (filePath) => ipcRenderer.invoke('fs:readAudioBuffer', filePath),
  getAudioDuration: (filePath) => ipcRenderer.invoke('fs:getAudioDuration', filePath),
  openSubtitleFile: () => ipcRenderer.invoke('dialog:openSubtitleFile'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  asmrOneGetWorks: (params) => ipcRenderer.invoke('asmrOne:getWorks', params),
  asmrOneGetWorkInfo: (workId) => ipcRenderer.invoke('asmrOne:getWorkInfo', workId),
  asmrOneGetTracks: (workId) => ipcRenderer.invoke('asmrOne:getTracks', workId),
  asmrOneGetTags: () => ipcRenderer.invoke('asmrOne:getTags'),
  asmrOneDownloadFile: (opts) => ipcRenderer.invoke('asmrOne:downloadFile', opts),
  asmrOneCancelDownload: () => ipcRenderer.invoke('asmrOne:cancelDownload'),
  selectDownloadDir: () => ipcRenderer.invoke('dialog:selectDownloadDir'),
  onDownloadProgress: (callback) => {
    const handler = (_, data) => callback(data)
    ipcRenderer.on('download:progress', handler)
    return () => ipcRenderer.removeListener('download:progress', handler)
  },
  downloadAddTask: (data) => ipcRenderer.invoke('download:addTask', data),
  downloadGetState: () => ipcRenderer.invoke('download:getState'),
  downloadCancelTask: (taskId) => ipcRenderer.invoke('download:cancelTask', taskId),
  downloadRemoveTask: (taskId) => ipcRenderer.invoke('download:removeTask', taskId),
  downloadClearCompleted: () => ipcRenderer.invoke('download:clearCompleted'),
  downloadRetryTask: (taskId) => ipcRenderer.invoke('download:retryTask', taskId),
  downloadRetryFile: (taskId, fileIndex) => ipcRenderer.invoke('download:retryFile', taskId, fileIndex),
  onDownloadState: (callback) => {
    const handler = (_, data) => callback(data)
    ipcRenderer.on('download:state', handler)
    return () => ipcRenderer.removeListener('download:state', handler)
  },
  onDownloadTaskComplete: (callback) => {
    const handler = (_, data) => callback(data)
    ipcRenderer.on('download:taskComplete', handler)
    return () => ipcRenderer.removeListener('download:taskComplete', handler)
  },
  onDownloadTaskFailed: (callback) => {
    const handler = (_, data) => callback(data)
    ipcRenderer.on('download:taskFailed', handler)
    return () => ipcRenderer.removeListener('download:taskFailed', handler)
  },
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  windowIsMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  windowHide: () => ipcRenderer.invoke('window:hide'),
  windowShow: () => ipcRenderer.invoke('window:show'),
  windowIsVisible: () => ipcRenderer.invoke('window:isVisible'),

  // 系统托盘
  trayUpdatePlayState: (playing, title) => ipcRenderer.invoke('tray:updatePlayState', playing, title),
  onTrayTogglePlay: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('tray:togglePlay', handler)
    return () => ipcRenderer.removeListener('tray:togglePlay', handler)
  },
  onTrayPrevTrack: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('tray:prevTrack', handler)
    return () => ipcRenderer.removeListener('tray:prevTrack', handler)
  },
  onTrayNextTrack: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('tray:nextTrack', handler)
    return () => ipcRenderer.removeListener('tray:nextTrack', handler)
  },

  // 翻译
  translateText: (text, targetLang, engine, extraOptions) => ipcRenderer.invoke('translate:text', text, targetLang, engine, extraOptions),
  translateBatch: (texts, targetLang, cancelId) => ipcRenderer.invoke('translate:batch', texts, targetLang, cancelId),
  translateCancel: (cancelId) => ipcRenderer.invoke('translate:cancel', cancelId),
  // 翻译缓存
  translateGetCache: (workId, audioPath) => ipcRenderer.invoke('translate:getCache', workId, audioPath),
  translateSaveCache: (workId, audioPath, cues) => ipcRenderer.invoke('translate:saveCache', workId, audioPath, cues),
  translateClearCache: () => ipcRenderer.invoke('translate:clearCache'),

  // 收藏
  favoritesGetAll: () => ipcRenderer.invoke('favorites:getAll'),
  favoritesIsFavorite: (workId) => ipcRenderer.invoke('favorites:isFavorite', workId),
  favoritesAdd: (workId, workInfo) => ipcRenderer.invoke('favorites:add', workId, workInfo),
  favoritesRemove: (workId) => ipcRenderer.invoke('favorites:remove', workId),
  favoritesToggle: (workId, workInfo) => ipcRenderer.invoke('favorites:toggle', workId, workInfo),

  // 文件夹分组
  folderGroupsGetAll: () => ipcRenderer.invoke('folderGroups:getAll'),
  folderGroupsCreate: (name, color) => ipcRenderer.invoke('folderGroups:create', name, color),
  folderGroupsRename: (id, name) => ipcRenderer.invoke('folderGroups:rename', id, name),
  folderGroupsSetColor: (id, color) => ipcRenderer.invoke('folderGroups:setColor', id, color),
  folderGroupsDelete: (id, moveToGroupId) => ipcRenderer.invoke('folderGroups:delete', id, moveToGroupId),
  folderGroupsReorder: (groupIds) => ipcRenderer.invoke('folderGroups:reorder', groupIds),
  folderGroupsSetWorkGroup: (workId, groupId) => ipcRenderer.invoke('folderGroups:setWorkGroup', workId, groupId),
  folderGroupsGetWorks: (groupId) => ipcRenderer.invoke('folderGroups:getWorks', groupId),

  // 书签
  bookmarksGetAll: () => ipcRenderer.invoke('bookmarks:getAll'),
  bookmarksGetByWork: (workId) => ipcRenderer.invoke('bookmarks:getByWork', workId),
  bookmarksGetByAudio: (workId, audioPath) => ipcRenderer.invoke('bookmarks:getByAudio', workId, audioPath),
  bookmarksAdd: (bookmark) => ipcRenderer.invoke('bookmarks:add', bookmark),
  bookmarksUpdate: (id, data) => ipcRenderer.invoke('bookmarks:update', id, data),
  bookmarksDelete: (id) => ipcRenderer.invoke('bookmarks:delete', id),
  bookmarksDeleteByWork: (workId) => ipcRenderer.invoke('bookmarks:deleteByWork', workId),
  bookmarksClearAll: () => ipcRenderer.invoke('bookmarks:clearAll'),

  // 标签管理
  tagsGetAll: () => ipcRenderer.invoke('tags:getAll'),
  tagsGetMetadata: (tagName) => ipcRenderer.invoke('tags:getMetadata', tagName),
  tagsSetColor: (tagName, color) => ipcRenderer.invoke('tags:setColor', tagName, color),
  tagsRename: (oldName, newName) => ipcRenderer.invoke('tags:rename', oldName, newName),
  tagsMerge: (sourceNames, targetName) => ipcRenderer.invoke('tags:merge', sourceNames, targetName),
  tagsDelete: (tagName) => ipcRenderer.invoke('tags:delete', tagName),
  tagsAddToWork: (workId, tagName) => ipcRenderer.invoke('tags:addToWork', workId, tagName),
  tagsRemoveFromWork: (workId, tagName) => ipcRenderer.invoke('tags:removeFromWork', workId, tagName),
  tagsBatchAdd: (workIds, tagNames) => ipcRenderer.invoke('tags:batchAdd', workIds, tagNames),
  tagsBatchRemove: (workIds, tagNames) => ipcRenderer.invoke('tags:batchRemove', workIds, tagNames),

  // 播放队列持久化
  playQueueGet: () => ipcRenderer.invoke('playQueue:get'),
  playQueueSave: (queue) => ipcRenderer.invoke('playQueue:save', queue),
  playQueueClear: () => ipcRenderer.invoke('playQueue:clear'),

  // 上次播放状态
  lastPlayStateGet: () => ipcRenderer.invoke('lastPlayState:get'),
  lastPlayStateSave: (state) => ipcRenderer.invoke('lastPlayState:save', state),

  // 数据备份与恢复
  backupGetStats: () => ipcRenderer.invoke('backup:getStats'),
  backupExport: (keys) => ipcRenderer.invoke('backup:export', keys),
  backupImport: (jsonString, mode) => ipcRenderer.invoke('backup:import', jsonString, mode),
  backupSaveFile: (jsonString, defaultName) => ipcRenderer.invoke('backup:saveFile', jsonString, defaultName),
  backupOpenFile: () => ipcRenderer.invoke('backup:openFile'),

  // 通用文本文件读写（播放列表导出/导入等）
  saveTextFile: (content, defaultName, filterName, extensions) => ipcRenderer.invoke('file:saveText', content, defaultName, filterName, extensions),
  openTextFile: (filterName, extensions) => ipcRenderer.invoke('file:openText', filterName, extensions),

  // 迷你播放器
  miniPlayerOpen: () => ipcRenderer.invoke('miniPlayer:open'),
  miniPlayerClose: () => ipcRenderer.invoke('miniPlayer:close'),
  miniPlayerIsOpen: () => ipcRenderer.invoke('miniPlayer:isOpen'),
  miniPlayerUpdateState: (state) => ipcRenderer.invoke('miniPlayer:updateState', state),
  miniPlayerGetState: () => ipcRenderer.invoke('miniPlayer:getState'),
  miniPlayerTogglePlay: () => ipcRenderer.invoke('miniPlayer:togglePlay'),
  miniPlayerPrevTrack: () => ipcRenderer.invoke('miniPlayer:prevTrack'),
  miniPlayerNextTrack: () => ipcRenderer.invoke('miniPlayer:nextTrack'),
  miniPlayerShowMain: () => ipcRenderer.invoke('miniPlayer:showMain'),
  miniPlayerStartDrag: () => ipcRenderer.invoke('miniPlayer:startDrag'),
  onMiniPlayerStateUpdate: (callback) => {
    const handler = (_, data) => callback(data)
    ipcRenderer.on('miniPlayer:stateUpdate', handler)
    return () => ipcRenderer.removeListener('miniPlayer:stateUpdate', handler)
  },
  onMiniPlayerTogglePlay: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('miniPlayer:togglePlay', handler)
    return () => ipcRenderer.removeListener('miniPlayer:togglePlay', handler)
  },
  onMiniPlayerPrevTrack: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('miniPlayer:prevTrack', handler)
    return () => ipcRenderer.removeListener('miniPlayer:prevTrack', handler)
  },
  onMiniPlayerNextTrack: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('miniPlayer:nextTrack', handler)
    return () => ipcRenderer.removeListener('miniPlayer:nextTrack', handler)
  },

  // 全局媒体快捷键
  globalShortcutRegister: () => ipcRenderer.invoke('globalShortcut:register'),
  globalShortcutUnregister: () => ipcRenderer.invoke('globalShortcut:unregister'),
  globalShortcutIsRegistered: () => ipcRenderer.invoke('globalShortcut:isRegistered'),
  onGlobalShortcutPlayPause: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('globalShortcut:playPause', handler)
    return () => ipcRenderer.removeListener('globalShortcut:playPause', handler)
  },
  onGlobalShortcutNextTrack: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('globalShortcut:nextTrack', handler)
    return () => ipcRenderer.removeListener('globalShortcut:nextTrack', handler)
  },
  onGlobalShortcutPrevTrack: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('globalShortcut:prevTrack', handler)
    return () => ipcRenderer.removeListener('globalShortcut:prevTrack', handler)
  },
  onGlobalShortcutStop: (callback) => {
    const handler = () => callback()
    ipcRenderer.on('globalShortcut:stop', handler)
    return () => ipcRenderer.removeListener('globalShortcut:stop', handler)
  },

  // 系统通知
  notificationShow: (opts) => ipcRenderer.invoke('notification:show', opts),

  // 应用版本与更新
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  updaterCheck: (options) => ipcRenderer.invoke('updater:check', options),
  updaterDownload: (options) => ipcRenderer.invoke('updater:download', options),
  updaterCancelDownload: () => ipcRenderer.invoke('updater:cancelDownload'),
  updaterShowInFolder: (filePath) => ipcRenderer.invoke('updater:showInFolder', filePath),
  updaterOpenRelease: (url) => ipcRenderer.invoke('updater:openRelease', url),
  onUpdateProgress: (callback) => {
    const handler = (_, data) => callback(data)
    ipcRenderer.on('updater:progress', handler)
    return () => ipcRenderer.removeListener('updater:progress', handler)
  },
  onUpdateAvailable: (callback) => {
    const handler = (_, data) => callback(data)
    ipcRenderer.on('updater:updateAvailable', handler)
    return () => ipcRenderer.removeListener('updater:updateAvailable', handler)
  },

  // 媒体库同步与自动刮削
  mediaSyncLibrary: () => ipcRenderer.invoke('mediaSync:syncLibrary'),
  mediaSyncStartAutoScrape: (options) => ipcRenderer.invoke('mediaSync:startAutoScrape', options),
  mediaSyncStopAutoScrape: () => ipcRenderer.invoke('mediaSync:stopAutoScrape'),
  onMediaSyncScrapeProgress: (callback) => {
    const handler = (_, data) => callback(data)
    ipcRenderer.on('mediaSync:scrapeProgress', handler)
    return () => ipcRenderer.removeListener('mediaSync:scrapeProgress', handler)
  },
})
