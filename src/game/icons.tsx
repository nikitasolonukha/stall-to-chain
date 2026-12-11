// Рисованные иконки товаров и кнопок. Координаты в квадрате 24×24,
// поэтому одну и ту же иконку можно вставить и в SVG сцены, и в HTML.

import type { ReactNode } from 'react'

const S = '#3b2a1a' // контур

export function ProductGlyph({ id }: { id: string }): ReactNode {
  switch (id) {
    case 'water':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <rect x="10" y="1.5" width="4" height="3" rx="0.6" fill="#2f6fb0" />
          <path d="M9 5 h6 l1.5 3 v13 a1.5 1.5 0 0 1 -1.5 1.5 h-6 a1.5 1.5 0 0 1 -1.5 -1.5 v-13 z" fill="#a9d8f5" />
          <rect x="7.5" y="11" width="9" height="5" fill="#3d8bd4" />
        </g>
      )
    case 'bread':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <path d="M3 15 q0 -8 9 -8 q9 0 9 8 q0 3 -3 3 h-12 q-3 0 -3 -3 z" fill="#d99a4e" />
          <path d="M8 10 l-1.5 3 M12 9.5 l-1 3.2 M16 10 l-0.8 3" fill="none" />
        </g>
      )
    case 'milk':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <path d="M7 7 l2 -4 h6 l2 4 v14 h-10 z" fill="#fbfaf5" />
          <path d="M7 7 h10" fill="none" />
          <rect x="7" y="11" width="10" height="5" fill="#5aa0dc" />
        </g>
      )
    case 'chips':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <path d="M5 3 h14 l-1 2 l1 2 v12 l-1 2 l1 2 h-14 l1 -2 l-1 -2 v-12 l1 -2 z" fill="#f2b632" />
          <circle cx="12" cy="13" r="3.5" fill="#e0662f" />
        </g>
      )
    case 'gum':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <rect x="3" y="8" width="18" height="8" rx="1.5" fill="#ee8aa6" />
          <path d="M8 8 v8 M16 8 v8" fill="none" />
        </g>
      )
    case 'eggs':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <path d="M2.5 12 h19 l-2 7 h-15 z" fill="#c9a77a" />
          <ellipse cx="7" cy="10.5" rx="2.6" ry="3.2" fill="#fff6e6" />
          <ellipse cx="12" cy="10" rx="2.6" ry="3.4" fill="#fff6e6" />
          <ellipse cx="17" cy="10.5" rx="2.6" ry="3.2" fill="#fff6e6" />
        </g>
      )
    case 'cheese':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <path d="M3 17 l15 -10 l3 3 v9 h-18 z" fill="#f7cf45" />
          <path d="M3 17 h18" fill="none" />
          <circle cx="9" cy="18.5" r="1" fill="#d9a520" />
          <circle cx="16" cy="14" r="1.3" fill="#d9a520" />
        </g>
      )
    case 'apples':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <path d="M12 8 c-3 -2 -8 -1 -8 5 c0 5 4 8 6 8 c1 0 1.5 -0.6 2 -0.6 s1 0.6 2 0.6 c2 0 6 -3 6 -8 c0 -6 -5 -7 -8 -5 z" fill="#d9452f" />
          <path d="M12 8 q0 -3 2 -5" fill="none" />
          <path d="M13.5 4.5 q3 -1 4 1 q-3 1.5 -4 -1 z" fill="#5fa043" />
        </g>
      )
    case 'energy':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <rect x="7" y="3" width="10" height="18" rx="2" fill="#2fb59a" />
          <path d="M7 6 h10 M7 18 h10" fill="none" />
          <path d="M13 8 l-3 5 h2.5 l-1.5 4 l4 -5.5 h-2.5 z" fill="#f5e04a" strokeWidth="0.9" />
        </g>
      )
    case 'choco':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <rect x="4" y="5" width="16" height="14" rx="1" fill="#6b3d26" />
          <path d="M4 10 h16 M4 14.5 h16 M9.5 5 v14 M14.5 5 v14" fill="none" stroke="#4a2716" />
          <path d="M4 5 h8 l-8 9 z" fill="#c8402f" />
        </g>
      )
    case 'pizza':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <rect x="2.5" y="5" width="19" height="14" rx="1" fill="#f3e6cc" />
          <circle cx="12" cy="12" r="5" fill="#e3a043" />
          <circle cx="10.5" cy="10.5" r="1.1" fill="#c8402f" />
          <circle cx="13.5" cy="13" r="1.1" fill="#c8402f" />
          <circle cx="11" cy="14" r="0.8" fill="#c8402f" />
        </g>
      )
    case 'soap':
      return (
        <g stroke={S} strokeWidth="1.2" strokeLinejoin="round">
          <path d="M10 2 h4 v3 h-4 z" fill="#e6e6e6" />
          <path d="M8 6 h8 l1 3 v11 a1.5 1.5 0 0 1 -1.5 1.5 h-7 a1.5 1.5 0 0 1 -1.5 -1.5 v-11 z" fill="#6fb6e3" />
          <circle cx="12" cy="14" r="2.6" fill="#ffffff" />
        </g>
      )
    default:
      return <rect x="4" y="4" width="16" height="16" rx="3" fill="#ccc" stroke={S} />
  }
}

export function ProductIcon({ id, size = 28 }: { id: string; size?: number }) {
  return (
    <svg className="picon" width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <ProductGlyph id={id} />
    </svg>
  )
}

export type UiIconName = 'box' | 'robot' | 'book' | 'chart' | 'brain' | 'flag' | 'ff' | 'play' | 'pause' | 'coin' | 'piggy' | 'close' | 'truck' | 'sun' | 'moon' | 'restart' | 'store' | 'help' | 'check' | 'cross' | 'sad' | 'search' | 'lock' | 'star' | 'trash' | 'bag' | 'worker' | 'scales' | 'up' | 'down' | 'chain' | 'hand' | 'music' | 'mute'

export function UiIcon({ name, size = 26 }: { name: UiIconName; size?: number }) {
  const body = (() => {
    switch (name) {
      case 'box':
        return (
          <>
            <path d="M3 8 l9 -4 l9 4 v10 l-9 4 l-9 -4 z" fill="#d9a45b" />
            <path d="M3 8 l9 4 l9 -4 M12 12 v10" fill="none" />
            <path d="M7.5 6 l9 4 v3" fill="none" />
          </>
        )
      case 'robot':
        return (
          <>
            <rect x="4" y="7" width="16" height="12" rx="3" fill="#9fc7e8" />
            <circle cx="9" cy="13" r="1.8" fill="#3b2a1a" />
            <circle cx="15" cy="13" r="1.8" fill="#3b2a1a" />
            <path d="M12 7 v-3" fill="none" />
            <circle cx="12" cy="3.5" r="1.3" fill="#e2553e" />
            <path d="M2 12 v3 M22 12 v3" fill="none" />
          </>
        )
      case 'book':
        return (
          <>
            <path d="M4 4 h12 a3 3 0 0 1 3 3 v13 h-12 a3 3 0 0 1 -3 -3 z" fill="#e2553e" />
            <path d="M7 17 h12" fill="none" />
            <path d="M8 8 h7 M8 11 h7" fill="none" stroke="#fff4dc" />
          </>
        )
      case 'chart':
        return (
          <>
            <rect x="3" y="3" width="18" height="18" rx="2" fill="#fff4dc" />
            <rect x="6" y="12" width="3" height="6" fill="#3ca55c" />
            <rect x="10.5" y="8" width="3" height="10" fill="#f5b700" />
            <rect x="15" y="5" width="3" height="13" fill="#e2553e" />
          </>
        )
      case 'brain':
        return (
          <>
            <circle cx="12" cy="12" r="9" fill="#c9b6f2" />
            <path d="M5 14 l4 -4 l3 3 l6 -6" fill="none" strokeWidth="2" />
            <path d="M15 7 h3 v3" fill="none" strokeWidth="2" />
          </>
        )
      case 'flag':
        return (
          <>
            <path d="M5 21 v-18" fill="none" strokeWidth="2" />
            <path d="M5 4 h13 l-3 4 l3 4 h-13 z" fill="#3ca55c" />
          </>
        )
      case 'ff':
        return (
          <>
            <path d="M3 5 l8 7 l-8 7 z M12 5 l8 7 l-8 7 z" fill="#f5b700" />
          </>
        )
      case 'play':
        return <path d="M7 4 l13 8 l-13 8 z" fill="#3ca55c" />
      case 'pause':
        return (
          <>
            <rect x="6" y="4" width="4.5" height="16" rx="1" fill="#f5b700" />
            <rect x="13.5" y="4" width="4.5" height="16" rx="1" fill="#f5b700" />
          </>
        )
      case 'coin':
        return (
          <>
            <circle cx="12" cy="12" r="9" fill="#f5c430" />
            <circle cx="12" cy="12" r="6" fill="none" stroke="#c48a00" />
            <path d="M10 8 h3 a2.3 2.3 0 0 1 0 4.6 h-3 M10 8 v9 M8.5 15 h5" fill="none" stroke="#8a5a00" strokeWidth="1.4" />
          </>
        )
      case 'piggy':
        return (
          <>
            <path d="M4 12 a8 6.5 0 0 1 15 -2 l2 -1 v4 l-1.5 1 a8 6.5 0 0 1 -3.5 4 v3 h-3 v-2 h-4 v2 h-3 v-3.5 a7 6 0 0 1 -2 -5.5 z" fill="#f4a3b4" />
            <circle cx="15.5" cy="11" r="1" fill="#3b2a1a" />
            <path d="M10 7 h4" fill="none" strokeWidth="1.6" />
          </>
        )
      case 'close':
        return <path d="M6 6 l12 12 M18 6 l-12 12" fill="none" strokeWidth="2.6" />
      case 'truck':
        return (
          <>
            <rect x="2" y="6" width="12" height="10" fill="#fff4dc" />
            <path d="M14 9 h4 l3 3.5 v3.5 h-7 z" fill="#3d8bd4" />
            <circle cx="7" cy="18" r="2" fill="#3b2a1a" />
            <circle cx="17" cy="18" r="2" fill="#3b2a1a" />
          </>
        )
      case 'sun':
        return (
          <>
            <circle cx="12" cy="12" r="5" fill="#f5b700" />
            <path d="M12 2 v3 M12 19 v3 M2 12 h3 M19 12 h3 M5 5 l2 2 M17 17 l2 2 M5 19 l2 -2 M17 7 l2 -2" fill="none" strokeWidth="1.6" />
          </>
        )
      case 'moon':
        return <path d="M15 3 a9 9 0 1 0 6 13 a7 7 0 0 1 -6 -13 z" fill="#f2e3a0" />
      case 'restart':
        return (
          <>
            <path d="M19 12 a7 7 0 1 1 -2.5 -5.4" fill="none" strokeWidth="2.2" />
            <path d="M17.5 3 v4.5 h-4.5" fill="none" strokeWidth="2.2" />
          </>
        )
      case 'store':
        return (
          <>
            <path d="M3 9 l2 -5 h14 l2 5 z" fill="#e2553e" />
            <rect x="4" y="9" width="16" height="11" fill="#fff4dc" />
            <rect x="10" y="13" width="4" height="7" fill="#7a4e2d" />
          </>
        )
      case 'music':
      case 'mute':
        return (
          <>
            <path d="M9 17.5 V6.2 l10 -2.2 v11.5" fill="none" strokeWidth="2" />
            <ellipse cx="6.6" cy="17.8" rx="2.8" ry="2.3" fill="#8e6ad8" />
            <ellipse cx="16.6" cy="15.6" rx="2.8" ry="2.3" fill="#8e6ad8" />
            {name === 'mute' && <path d="M3.5 3.5 L20.5 20.5" stroke="#d64535" strokeWidth="2.8" />}
          </>
        )
      case 'help':
        return (
          <>
            <circle cx="12" cy="12" r="9.5" fill="#f5b700" />
            <path d="M9.2 9.3 a2.9 2.9 0 1 1 4.3 2.5 c-1 .6 -1.5 1.1 -1.5 2.2" fill="none" strokeWidth="2.2" />
            <circle cx="12" cy="17.4" r="0.6" fill="#3b2a1a" strokeWidth="1.6" />
          </>
        )
      case 'check':
        return (
          <>
            <circle cx="12" cy="12" r="9.5" fill="#3ca55c" />
            <path d="M7.5 12.5 l3 3 l6 -6.5" fill="none" stroke="#fff" strokeWidth="2.6" />
          </>
        )
      case 'cross':
        return (
          <>
            <circle cx="12" cy="12" r="9.5" fill="#e2553e" />
            <path d="M8.5 8.5 l7 7 M15.5 8.5 l-7 7" fill="none" stroke="#fff" strokeWidth="2.6" />
          </>
        )
      case 'sad':
        return (
          <>
            <circle cx="12" cy="12" r="9.5" fill="#f5c430" />
            <circle cx="9" cy="10" r="0.8" fill="#3b2a1a" />
            <circle cx="15" cy="10" r="0.8" fill="#3b2a1a" />
            <path d="M8.5 16.5 q3.5 -3 7 0" fill="none" strokeWidth="1.8" />
          </>
        )
      case 'search':
        return (
          <>
            <circle cx="10.5" cy="10.5" r="6" fill="#cfeefb" />
            <path d="M15 15 l5.5 5.5" fill="none" strokeWidth="3" />
          </>
        )
      case 'lock':
        return (
          <>
            <path d="M8 11 v-3 a4 4 0 0 1 8 0 v3" fill="none" strokeWidth="2.2" />
            <rect x="5" y="11" width="14" height="10" rx="2" fill="#c9b48e" />
            <circle cx="12" cy="16" r="1.3" fill="#3b2a1a" />
          </>
        )
      case 'star':
        return <path d="M12 2.5 l2.9 6.2 l6.6 .7 l-5 4.5 l1.4 6.6 l-5.9 -3.4 l-5.9 3.4 l1.4 -6.6 l-5 -4.5 l6.6 -.7 z" fill="#f5b700" />
      case 'trash':
        return (
          <>
            <path d="M4 7 h16" fill="none" strokeWidth="2" />
            <path d="M9 7 v-2.5 h6 v2.5" fill="none" />
            <path d="M6 7 l1 13 h10 l1 -13 z" fill="#e9d7b5" />
            <path d="M10 10.5 v6.5 M14 10.5 v6.5" fill="none" />
          </>
        )
      case 'bag':
        return (
          <>
            <path d="M5 8 h14 l-1.2 13 h-11.6 z" fill="#e7c48b" />
            <path d="M9 10 v-3 a3 3 0 0 1 6 0 v3" fill="none" strokeWidth="1.8" />
          </>
        )
      case 'worker':
        return (
          <>
            <circle cx="12" cy="8" r="4" fill="#c98b5e" />
            <path d="M4.5 21 a7.5 7 0 0 1 15 0 z" fill="#3ca55c" />
            <path d="M8 4.8 a4.4 4 0 0 1 8 0 z" fill="#8a8f98" />
          </>
        )
      case 'scales':
        return (
          <>
            <path d="M12 4 v16 M7 20 h10 M5 7 h14" fill="none" strokeWidth="1.8" />
            <path d="M2.5 14 l2.5 -7 l2.5 7 a2.5 1.6 0 0 1 -5 0 z" fill="#cfeefb" />
            <path d="M16.5 14 l2.5 -7 l2.5 7 a2.5 1.6 0 0 1 -5 0 z" fill="#cfeefb" />
          </>
        )
      case 'up':
        return <path d="M12 3 l8 9 h-5 v9 h-6 v-9 h-5 z" fill="#3ca55c" />
      case 'down':
        return <path d="M12 21 l8 -9 h-5 v-9 h-6 v9 h-5 z" fill="#e2553e" />
      case 'chain':
        return (
          <>
            <path d="M2 10 l1.5 -4 h7 l1.5 4 z" fill="#e2553e" />
            <rect x="2.8" y="10" width="8.4" height="8" fill="#fff4dc" />
            <path d="M12 10 l1.5 -4 h7 l1.5 4 z" fill="#3d8bd4" />
            <rect x="12.8" y="10" width="8.4" height="8" fill="#fff4dc" />
            <rect x="5.5" y="13" width="3" height="5" fill="#7a4e2d" />
            <rect x="15.5" y="13" width="3" height="5" fill="#7a4e2d" />
          </>
        )
      case 'hand':
        return <path d="M9 21 l-4.5 -6.5 a1.6 1.6 0 0 1 2.6 -1.8 l1.9 2.2 v-11 a1.7 1.7 0 0 1 3.4 0 v6 a1.6 1.6 0 0 1 3.2 .3 a1.6 1.6 0 0 1 3.1 .5 a1.6 1.6 0 0 1 3 .7 v4.6 c0 2.5 -1.2 4 -2.5 5 z" fill="#fff4dc" strokeWidth="1.6" />
    }
  })()
  return (
    <svg className="uicon" width={size} height={size} viewBox="0 0 24 24" stroke={S} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      {body}
    </svg>
  )
}

/** Лицо продавца-советника: тот же человек, что стоит за прилавком */
export function Mascot({ size = 56 }: { size?: number }) {
  return (
    <svg className="mascot" width={size} height={size} viewBox="0 0 48 48" stroke={S} strokeWidth="2" strokeLinejoin="round" aria-hidden>
      <circle cx="24" cy="24" r="22" fill="#fbe9c4" />
      <path d="M8 46 a16 13 0 0 1 32 0 z" fill="#3ca55c" />
      <path d="M17 34 l7 5 l7 -5" fill="#fff4dc" />
      <circle cx="24" cy="22" r="10" fill="#c98b5e" />
      <path d="M13.5 19 a10.5 9 0 0 1 21 0 c-3 -3 -7 -4 -10.5 -4 s-7.5 1 -10.5 4 z" fill="#8a8f98" />
      <circle cx="20.5" cy="22.5" r="1.3" fill="#3b2a1a" stroke="none" />
      <circle cx="27.5" cy="22.5" r="1.3" fill="#3b2a1a" stroke="none" />
      <path d="M20 27 q4 3 8 0" fill="none" strokeWidth="1.8" />
    </svg>
  )
}
