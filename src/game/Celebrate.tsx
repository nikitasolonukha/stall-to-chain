import { useEffect, useState } from 'react'
import { reducedMotion } from './sfx'

// Конфетти на открытии точки и новом уровне, монеты из рук покупателя в кассу.
// При системной настройке «меньше движения» ничего не летает.

const COLORS = ['#f5b700', '#e2553e', '#3ca55c', '#3f7fbf', '#e07a8f', '#fff4dc']

export function Confetti({ burst }: { burst: number }) {
  const [pieces, setPieces] = useState<{ id: number; left: number; delay: number; color: string; rot: number }[]>([])
  useEffect(() => {
    if (!burst || reducedMotion()) return
    const p = Array.from({ length: 36 }, (_, i) => ({ id: burst * 100 + i, left: Math.random() * 100, delay: Math.random() * 0.35, color: COLORS[i % COLORS.length], rot: Math.random() * 360 }))
    setPieces(p)
    const t = setTimeout(() => setPieces([]), 2200)
    return () => clearTimeout(t)
  }, [burst])
  if (!pieces.length) return null
  return (
    <div className="confetti" aria-hidden>
      {pieces.map((p) => (
        <i key={p.id} style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, background: p.color, transform: `rotate(${p.rot}deg)` }} />
      ))}
    </div>
  )
}

export interface Coin {
  id: number
  x: number
  y: number
  dx: number
  dy: number
}

export function FlyCoins({ coins }: { coins: Coin[] }) {
  return (
    <div className="fly-coins" aria-hidden>
      {coins.map((c) => (
        <i key={c.id} style={{ left: c.x, top: c.y, ['--dx' as string]: `${c.dx}px`, ['--dy' as string]: `${c.dy}px` }} />
      ))}
    </div>
  )
}
