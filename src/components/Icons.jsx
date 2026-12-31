import { memo } from 'react'

// 统一线性 SVG 图标（描边 1.75px，round 端点），替代各处混用的 emoji 与字符符号
function svgProps(size = 16, className = '') {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    className: className || undefined,
    'aria-hidden': true,
  }
}

export const CloseIcon = memo(({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
))

export const CheckIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <polyline points="20 6 9 17 4 12" />
  </svg>
))

export const MinusIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
))

export const PlayIcon = memo(({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className || undefined} aria-hidden="true">
    <path d="M6.5 4.2L19.5 12L6.5 19.8V4.2Z" />
  </svg>
))

export const PauseIcon = memo(({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className || undefined} aria-hidden="true">
    <rect x="6" y="4" width="4.2" height="16" rx="1" />
    <rect x="13.8" y="4" width="4.2" height="16" rx="1" />
  </svg>
))

export const MoreHorizontalIcon = memo(({ size = 18, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
  </svg>
))

export const ScriptIcon = memo(({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="8" y1="13" x2="16" y2="13" />
    <line x1="8" y1="17" x2="13" y2="17" />
  </svg>
))

export const BookIcon = memo(({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </svg>
))

export const SparklesIcon = memo(({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3z" />
    <path d="M19 3v3M17.5 4.5h3" />
  </svg>
))

export const StarIcon = memo(({ size = 14, className, filled = false }) => (
  <svg
    {...svgProps(size, className)}
    fill={filled ? 'currentColor' : 'none'}
  >
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
))

export const TagIcon = memo(({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
    <line x1="7" y1="7" x2="7.01" y2="7" />
  </svg>
))

export const MicIcon = memo(({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="22" />
  </svg>
))

export const UsersIcon = memo(({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
))

export const TrophyIcon = memo(({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
    <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
    <path d="M4 22h16" />
    <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
    <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
    <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
  </svg>
))

export const SearchIcon = memo(({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
))

export const RadioIcon = memo(({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="2" />
    <path d="M16.24 7.76a6 6 0 0 1 0 8.49" />
    <path d="M7.76 16.24a6 6 0 0 1 0-8.49" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    <path d="M4.93 19.07a10 10 0 0 1 0-14.14" />
  </svg>
))

export const AlertTriangleIcon = memo(({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
))

export const SwapIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <polyline points="17 2 21 6 17 10" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <polyline points="7 22 3 18 7 14" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </svg>
))

export const ScaleIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M12 3v18" />
    <path d="M5 7h14" />
    <path d="M3 14l2-7 2 7a2.5 2.5 0 0 1-4 0z" />
    <path d="M17 14l2-7 2 7a2.5 2.5 0 0 1-4 0z" />
    <path d="M8 21h8" />
  </svg>
))

export const DiscIcon = memo(({ size = 20, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="3" />
  </svg>
))

export const HeadphonesIcon = memo(({ size = 20, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
    <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z" />
    <path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
  </svg>
))

export const InfoIcon = memo(({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="16" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12.01" y2="8" />
  </svg>
))

export const FolderIcon = memo(({ size = 15, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </svg>
))

export const CopyIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
))

export const BellIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </svg>
))

export const MessageIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
))

export const TargetIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
  </svg>
))

export const LayersIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 17 12 22 22 17" />
    <polyline points="2 12 12 17 22 12" />
  </svg>
))

export const CompassIcon = memo(({ size = 14, className }) => (
  <svg {...svgProps(size, className)}>
    <circle cx="12" cy="12" r="10" />
    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
  </svg>
))

export const ChevronUpIcon = memo(({ size = 12, className }) => (
  <svg {...svgProps(size, className)}>
    <polyline points="18 15 12 9 6 15" />
  </svg>
))

export const ChevronDownIcon = memo(({ size = 12, className }) => (
  <svg {...svgProps(size, className)}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
))

export const ChevronRightIcon = memo(({ size = 16, className }) => (
  <svg {...svgProps(size, className)}>
    <polyline points="9 18 15 12 9 6" />
  </svg>
))
