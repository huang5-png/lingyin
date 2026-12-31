// 集中存放会被多个组件复用的格式化函数（纯函数，便于单测）

/** 媒体时长：不足 1 小时显示 M:SS，超过 1 小时显示 H:MM:SS */
export function formatMediaTime(seconds) {
  if (!seconds || !Number.isFinite(Number(seconds)) || seconds < 0) return '0:00'
  const total = Math.floor(Number(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

/** 年-月-日（本地时区），无效输入返回空串 */
export function formatDateYMD(dateInput) {
  if (!dateInput) return ''
  const date = new Date(dateInput)
  if (Number.isNaN(date.getTime())) return ''
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 文件大小，下载面板口径（1 KB = 1024 B） */
export function formatDownloadSize(bytes) {
  if (!bytes) return '--'
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
}

/** 下载/网络速率 */
export function formatSpeed(bps) {
  if (!bps) return '--'
  if (bps < 1024) return bps + ' B/s'
  if (bps < 1024 * 1024) return (bps / 1024).toFixed(1) + ' KB/s'
  return (bps / (1024 * 1024)).toFixed(1) + ' MB/s'
}
