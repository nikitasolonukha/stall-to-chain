// Лица героев: простые плоские портреты в стиле улицы. Один компонент на всех — меняются кожа, волосы, шапка, усы, очки.

export type FaceId = 'rival' | 'valya' | 'tyoma' | 'sanych' | 'mentor' | 'seller' | 'supplier' | 'hero'
export type Mood = 'calm' | 'angry' | 'broke' | 'happy' | 'sad'

interface Look {
  skin: string
  hair: string
  /** причёска: короткая, платок, кепка, лысина, хвост */
  top: 'short' | 'scarf' | 'cap' | 'bald' | 'bun' | 'curly'
  hat?: string
  mustache?: boolean
  glasses?: boolean
  shirt: string
}

const LOOKS: Record<FaceId, Look> = {
  rival: { skin: '#f1c7a1', hair: '#2b2118', top: 'short', mustache: true, shirt: '#d8382c' },
  valya: { skin: '#f3cfae', hair: '#cfcfcf', top: 'scarf', hat: '#5b8bd9', glasses: true, shirt: '#8a6bbf' },
  tyoma: { skin: '#f6d3b3', hair: '#6b4a2e', top: 'cap', hat: '#2e9e5b', shirt: '#f5b700' },
  sanych: { skin: '#e8b48e', hair: '#8f8f8f', top: 'bald', mustache: true, shirt: '#3d6ea8' },
  mentor: { skin: '#f0c9a5', hair: '#efefef', top: 'bun', glasses: true, shirt: '#2f7d6b' },
  seller: { skin: '#f6d6b8', hair: '#c4572e', top: 'curly', shirt: '#e2553e' },
  supplier: { skin: '#d9a47c', hair: '#1d1d1d', top: 'cap', hat: '#f08a24', mustache: true, shirt: '#5a5a5a' },
  hero: { skin: '#f3cdaa', hair: '#4a3320', top: 'short', shirt: '#f5b700' },
}

const INK = '#3b2a1a'

export function Face({ who, mood = 'calm', size = 56 }: { who: FaceId; mood?: Mood; size?: number }) {
  const l = LOOKS[who]
  const brow = mood === 'angry' ? 'M20 25 L28 28 M44 25 L36 28' : mood === 'sad' || mood === 'broke' ? 'M20 28 L28 25 M44 28 L36 25' : 'M20 26 L28 25 M36 25 L44 26'
  const mouth = mood === 'happy' ? 'M24 43 Q32 51 40 43' : mood === 'angry' ? 'M25 46 L39 44' : mood === 'sad' || mood === 'broke' ? 'M25 47 Q32 41 39 47' : 'M25 44 Q32 48 39 44'
  return (
    <svg className="face" width={size} height={size} viewBox="0 0 64 64" role="img" aria-hidden="true">
      <circle cx="32" cy="32" r="31" fill="#fff4dc" stroke={INK} strokeWidth="2" />
      <path d={`M10 64 Q12 50 32 50 Q52 50 54 64 Z`} fill={l.shirt} stroke={INK} strokeWidth="2" />
      {l.top === 'bun' && <circle cx="32" cy="10" r="6" fill={l.hair} stroke={INK} strokeWidth="2" />}
      {l.top === 'curly' && <path d="M14 30 Q10 12 32 10 Q54 12 50 30 Q50 20 32 18 Q16 20 14 30 Z" fill={l.hair} stroke={INK} strokeWidth="2" />}
      <ellipse cx="32" cy="33" rx="17" ry="19" fill={l.skin} stroke={INK} strokeWidth="2" />
      {l.top === 'short' && <path d="M15 28 Q16 13 32 13 Q48 13 49 28 Q44 19 32 19 Q20 19 15 28 Z" fill={l.hair} stroke={INK} strokeWidth="2" />}
      {l.top === 'bun' && <path d="M15 30 Q16 14 32 14 Q48 14 49 30 Q42 20 32 20 Q22 20 15 30 Z" fill={l.hair} stroke={INK} strokeWidth="2" />}
      {l.top === 'bald' && <path d="M15 32 Q15 26 18 24 M49 32 Q49 26 46 24" stroke={l.hair} strokeWidth="4" fill="none" />}
      {l.top === 'scarf' && <path d="M12 38 Q10 10 32 10 Q54 10 52 38 Q48 18 32 18 Q16 18 12 38 Z" fill={l.hat} stroke={INK} strokeWidth="2" />}
      {l.top === 'cap' && (
        <>
          <path d="M15 24 Q16 11 32 11 Q48 11 49 24 Z" fill={l.hat} stroke={INK} strokeWidth="2" />
          <path d="M40 23 L56 24 Q56 27 48 27 L40 26 Z" fill={l.hat} stroke={INK} strokeWidth="2" />
        </>
      )}
      <path d={brow} stroke={INK} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <circle cx="25" cy="32" r="2.4" fill={INK} />
      <circle cx="39" cy="32" r="2.4" fill={INK} />
      {l.glasses && (
        <g stroke={INK} strokeWidth="1.8" fill="none">
          <circle cx="25" cy="32" r="5.5" />
          <circle cx="39" cy="32" r="5.5" />
          <path d="M30.5 32 L33.5 32" />
        </g>
      )}
      {l.mustache && <path d="M24 41 Q28 37 32 40 Q36 37 40 41 Q36 43 32 41.5 Q28 43 24 41 Z" fill={l.hair === '#8f8f8f' ? '#8f8f8f' : INK} />}
      <path d={mouth} stroke={INK} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      {mood === 'angry' && <path d="M50 14 l4 -4 M53 18 l5 -1 M47 10 l1 -5" stroke="#d8382c" strokeWidth="2.4" strokeLinecap="round" />}
    </svg>
  )
}
