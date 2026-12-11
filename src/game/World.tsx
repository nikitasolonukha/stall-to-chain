import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { PRODUCT_BY_ID } from '../engine/catalog'
import { availableProducts, capacity, fmt } from '../engine/engine'
import type { Customer, Delivery, GameState, StoreState } from '../engine/types'
import { ProductGlyph } from './icons'

export const DAY_START = 8 * 60
export const DAY_END = 22 * 60
/** сколько настоящих миллисекунд покупатель идёт до прилавка на скорости ×1 */
export const WALK_MS = 2200

export interface Leaving {
  key: number
  customer: Customer
  happy: boolean
  amount: number
  missed: string[]
}

interface Props {
  game: GameState
  store: StoreState
  storeIndex: number
  minute: number
  waiting: Customer[]
  leaving: Leaving[]
  hint: 'truck' | 'customer' | null
  /** скорость игры: покупатели на ×4 идут быстрее */
  speed: number
  onServe: (c: Customer) => void
  onAccept: (d: Delivery) => void
}

const SKIN = ['#f3cfae', '#e0aa82', '#b37a52', '#f6d9c1', '#c99068', '#8d5d3d', '#efc6a0', '#a8714d']
const SHIRT = ['#e2553e', '#3d8bd4', '#3ca55c', '#9a6ad0', '#f5b700', '#2fb5a0', '#d4588a', '#5d6b7a']
const HAIR = ['#3b2a1a', '#6b4423', '#1f1a17', '#c98b3a', '#8a3b1f', '#2b2b2b', '#a0a0a0', '#5a3a22']
const PANTS = ['#34405a', '#4a3a2a', '#2f4f4f', '#3b3b55']
const AWNING = [
  ['#e2553e', '#fff4dc'],
  ['#3d8bd4', '#fff4dc'],
  ['#3ca55c', '#fff4dc'],
  ['#9a6ad0', '#fff4dc'],
]

function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}

function skyColors(t: number): [string, string] {
  if (t < 0.65) return [mix('#7ec8ef', '#5fb6ea', t / 0.65), '#cfeefb']
  if (t < 0.88) {
    const k = (t - 0.65) / 0.23
    return [mix('#5fb6ea', '#e98a5c', k), mix('#cfeefb', '#f7cf8f', k)]
  }
  const k = Math.min(1, (t - 0.88) / 0.12)
  return [mix('#e98a5c', '#2c3a66', k), mix('#f7cf8f', '#7a6a8f', k)]
}

export function World({ game, store, storeIndex, minute, waiting, leaving, hint, speed, onServe, onAccept }: Props) {
  const t = Math.max(0, Math.min(1, (minute - DAY_START) / (DAY_END - DAY_START)))
  const [skyTop, skyBottom] = skyColors(t)
  const dusk = t > 0.8 ? Math.min(0.38, (t - 0.8) * 1.9) : 0
  const lampsOn = t > 0.78
  const sunX = 80 + t * 1040
  const sunY = 300 - Math.sin(Math.PI * t) * 240
  const isShop = store.kind === 'shop'
  const arrived = game.deliveries.filter((d) => d.storeId === store.id && d.status === 'arrived')
  const inTransit = game.deliveries.filter((d) => d.storeId === store.id && d.status === 'in_transit').length
  const visible = waiting.slice(0, 8)
  const more = waiting.length - visible.length
  const [aw1, aw2] = AWNING[storeIndex % AWNING.length]

  const bx = isShop ? 250 : 300 // левый край здания
  const bw = isShop ? 460 : 340
  const counterX = bx + bw + 30 // где стоит первый покупатель

  const narrow = useNarrow()
  // На телефоне показываем всю улицу от грузовика до очереди, а лишнюю высоту отдаём небу
  const svgRef = useRef<SVGSVGElement>(null)
  const [aspect, setAspect] = useState(1)
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      if (e.contentRect.height > 0) setAspect(e.contentRect.width / e.contentRect.height)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [narrow])
  const nW = isShop ? 940 : 840
  const nH = Math.max(560, nW / aspect)
  const top = narrow ? 560 - nH : 0
  // Широкий и низкий экран (ноутбук 1366×768): не срезаем верх с вывеской, а показываем больше улицы по бокам
  const wideW = 560 * aspect
  const viewBox = narrow ? `0 ${top} ${nW} ${nH}` : wideW > 1200 ? `${600 - wideW / 2} 0 ${wideW} 560` : '0 0 1200 560'
  return (
    <svg className="world" ref={svgRef} viewBox={viewBox} preserveAspectRatio={narrow ? 'xMinYMax slice' : 'xMidYMax slice'} role="img" aria-label={`${store.name}, ${Math.floor(minute / 60)}:${String(Math.floor(minute % 60)).padStart(2, '0')}. Ждут ${waiting.length} покупателей`}>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skyTop} />
          <stop offset="1" stopColor={skyBottom} />
        </linearGradient>
        <radialGradient id="lamp" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffe9a8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* небо и солнце */}
      <rect x="-2000" y={top} width="5200" height={380 - top} fill="url(#sky)" />
      {t < 0.93 ? <circle cx={sunX} cy={sunY} r="34" fill="#ffd54a" opacity="0.95" /> : <circle cx={1040} cy={90} r="26" fill="#f2e3a0" />}
      <g className="clouds">
        <Cloud x={160} y={80} s={1} />
        <Cloud x={620} y={50} s={0.8} />
        <Cloud x={980} y={120} s={1.15} />
      </g>

      {/* город на фоне */}
      <g fill={mix('#9fb7c9', '#4b4f73', Math.min(1, t * 1.1))} opacity="0.75">
        <rect x="0" y="230" width="90" height="150" />
        <rect x="95" y="190" width="70" height="190" />
        <rect x="170" y="250" width="110" height="130" />
        <rect x="760" y="210" width="80" height="170" />
        <rect x="845" y="250" width="120" height="130" />
        <rect x="970" y="180" width="70" height="200" />
        <rect x="1045" y="235" width="155" height="145" />
      </g>
      <g fill={lampsOn ? '#ffe08a' : '#ffffff'} opacity={lampsOn ? 0.85 : 0.35}>
        {[[110, 210], [130, 250], [110, 290], [190, 270], [990, 200], [1010, 250], [870, 270], [1070, 260], [1120, 300]].map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="12" height="14" />
        ))}
      </g>

      {/* тротуар и дорога */}
      <rect x="-2000" y="372" width="5200" height="12" fill="#b9a98c" />
      <rect x="-2000" y="384" width="5200" height="76" fill="#d9ccb0" />
      {Array.from({ length: 25 }, (_, i) => (
        <line key={i} x1={i * 50} y1="384" x2={i * 50 - 20} y2="460" stroke="#c7b896" strokeWidth="2" />
      ))}
      <rect x="-2000" y="460" width="5200" height="10" fill="#9a9184" />
      <rect x="-2000" y="470" width="5200" height="90" fill="#5b5f66" />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={i * 110 + 20} y="512" width="60" height="6" fill="#e9e3cf" opacity="0.8" />
      ))}

      {/* дерево и фонари */}
      <Tree x={1110} />
      <Tree x={150} small />
      <Lamp x={250} on={lampsOn} />
      <Lamp x={1010} on={lampsOn} />

      {/* здание */}
      {isShop ? <ShopBuilding x={bx} w={bw} name={store.name} c1={aw1} c2={aw2} /> : <StallBuilding x={bx} w={bw} c1={aw1} c2={aw2} />}
      <Shelves game={game} store={store} x={bx + (isShop ? 34 : 30)} y={isShop ? 232 : 262} w={bw - (isShop ? 205 : 175)} rows={isShop ? 2 : 1} />
      {/* продавец за прилавком */}
      <Person x={bx + bw - (isShop ? 70 : 56)} y={isShop ? 385 : 372} look={storeIndex + 2} scale={0.85} apron />
      <rect x={bx + 10} y={isShop ? 362 : 352} width={bw - 20} height="22" fill="#8a5a36" stroke="#3b2a1a" strokeWidth="2" />
      <CashRegister x={bx + bw - (isShop ? 150 : 140)} y={isShop ? 330 : 320} />

      {/* грузовик */}
      {arrived.length > 0 && (
        <g className={`truck ${hint === 'truck' ? 'pulse' : ''}`} role="button" tabIndex={0} aria-label={`Принять поставку №${arrived[0].id}`} onClick={() => onAccept(arrived[0])} onKeyDown={(e) => e.key === 'Enter' && onAccept(arrived[0])}>
          {/* невидимая зона клика: табличка и грузовик целиком, без щелей между ними */}
          <rect x="26" y="352" width="230" height="168" fill="transparent" />
          <Truck x={30} y={420} />
          <g className="truck-label">
            <rect x="52" y="356" width="164" height="40" rx="10" fill="#fff4dc" stroke="#3b2a1a" strokeWidth="2.5" />
            <text x="134" y="374" textAnchor="middle" className="w-label">
              Поставка · {fmt(arrived[0].cost + arrived[0].fee)} ₽
            </text>
            <text x="134" y="389" textAnchor="middle" className="w-sub">
              нажмите, чтобы принять
            </text>
          </g>
        </g>
      )}
      {arrived.length === 0 && inTransit > 0 && (
        <text x="40" y="500" className="w-road">
          поставка в пути · утром
        </text>
      )}

      {/* очередь */}
      {visible.map((c, i) => {
        const x = counterX + i * (narrow ? 42 : 58)
        // каждый новый покупатель идёт пешком от правого края улицы до своего места в очереди
        const walk = WALK_MS / 1000 / speed
        return (
          <g
            key={c.id}
            className={`customer ${i === 0 && hint === 'customer' ? 'pulse' : ''}`}
            style={{ transform: `translateX(${x}px)` }}
            role="button"
            tabIndex={0}
            aria-label={`Покупатель: ${c.items.map((it) => `${PRODUCT_BY_ID[it.productId].name} ×${it.qty}`).join(', ')}`}
            onClick={() => onServe(c)}
            onKeyDown={(e) => e.key === 'Enter' && onServe(c)}
          >
            <g
              className="walk-in"
              style={{ '--from': `${(narrow ? nW : 1200) + 60 - x}px`, '--walk': `${walk}s`, '--steps': Math.max(2, Math.round(walk / 0.3)) } as React.CSSProperties}
            >
              <Person x={0} y={452} look={c.look} />
              {i === 0 && <Basket items={c.items} />}
            </g>
          </g>
        )
      })}
      {more > 0 && (
        <g>
          <rect x={(narrow ? nW : 1200) - 90} y="300" width="80" height="34" rx="17" fill="#fff4dc" stroke="#3b2a1a" strokeWidth="2.5" />
          <text x={(narrow ? nW : 1200) - 50} y="322" textAnchor="middle" className="w-label">
            +{more}
          </text>
        </g>
      )}

      {/* уходящие покупатели */}
      {leaving.slice(-2).map((l) => (
        <g key={l.key} className={`leaving ${l.happy ? 'happy' : 'sad'}`} style={{ transform: `translateX(${counterX}px)` }}>
          <g className="leave-anim">
          <Person x={0} y={452} look={l.customer.look} bag={l.happy} sad={!l.happy} />
          {!l.happy && (
            <g transform="translate(-30 266)">
              <rect width="60" height="40" rx="10" fill="#fff4dc" stroke="#3b2a1a" strokeWidth="2.5" />
              <g transform="translate(18 8)">
                <ProductGlyph id={l.missed[0]} />
              </g>
              <path d="M16 6 l28 28 M44 6 l-28 28" stroke="#e2553e" strokeWidth="4" strokeLinecap="round" />
            </g>
          )}
          </g>
        </g>
      ))}
      {leaving
        .filter((l) => l.happy)
        .slice(-1)
        .map((l) => (
          <g key={`c${l.key}`} className="coin-pop">
            <circle cx={narrow ? bx + bw / 2 + 40 : bx + bw + 20} cy={narrow ? 236 : 244} r="13" fill="#f5c430" stroke="#8a5a00" strokeWidth="2.5" />
            <text x={narrow ? bx + bw / 2 + 60 : bx + bw + 40} y={narrow ? 243 : 251} className="w-coin">
              +{fmt(l.amount)} ₽
            </text>
          </g>
        ))}

      {waiting.length === 0 && leaving.length === 0 && (
        <text x={narrow ? 470 : counterX + 150} y={narrow ? 448 : 430} textAnchor="middle" className="w-road dark">
          {minute >= DAY_END - 30 ? 'магазин закрывается' : 'покупателей пока нет'}
        </text>
      )}

      <rect x="-2000" y={top} width="5200" height={560 - top} fill="#1b2550" opacity={dusk} pointerEvents="none" />
      {lampsOn && (
        <g pointerEvents="none">
          <circle cx="250" cy="290" r="70" fill="url(#lamp)" />
          <circle cx="1010" cy="290" r="70" fill="url(#lamp)" />
        </g>
      )}
    </svg>
  )
}

function Cloud({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="#ffffff" opacity="0.85">
      <ellipse cx="0" cy="0" rx="50" ry="18" />
      <ellipse cx="-22" cy="-12" rx="24" ry="18" />
      <ellipse cx="18" cy="-16" rx="28" ry="22" />
    </g>
  )
}

function Tree({ x, small }: { x: number; small?: boolean }) {
  const s = small ? 0.75 : 1
  return (
    <g transform={`translate(${x} 384) scale(${s})`}>
      <rect x="-8" y="-90" width="16" height="90" fill="#7a4e2d" stroke="#3b2a1a" strokeWidth="2.5" />
      <circle cx="0" cy="-120" r="50" fill="#5fa043" stroke="#3b2a1a" strokeWidth="2.5" />
      <circle cx="-30" cy="-95" r="30" fill="#4f8f36" stroke="#3b2a1a" strokeWidth="2.5" />
      <circle cx="32" cy="-98" r="28" fill="#6db24e" stroke="#3b2a1a" strokeWidth="2.5" />
    </g>
  )
}

function Lamp({ x, on }: { x: number; on: boolean }) {
  return (
    <g>
      <rect x={x - 3} y="290" width="6" height="94" fill="#3b3f46" />
      <rect x={x - 12} y="278" width="24" height="16" rx="4" fill={on ? '#ffe08a' : '#d8d2bd'} stroke="#3b2a1a" strokeWidth="2" />
    </g>
  )
}

function StallBuilding({ x, w, c1, c2 }: { x: number; w: number; c1: string; c2: string }) {
  const stripes = 8
  const sw = (w + 20) / stripes
  return (
    <g stroke="#3b2a1a" strokeWidth="2.5" strokeLinejoin="round">
      <rect x={x} y="232" width={w} height="152" fill="#f3e3c3" />
      <rect x={x + 18} y="252" width={w - 36} height="100" fill="#fbf2de" />
      {Array.from({ length: stripes }, (_, i) => (
        <path key={i} d={`M${x - 10 + i * sw} 212 h${sw} v22 q${-sw / 2} 14 ${-sw} 0 z`} fill={i % 2 ? c2 : c1} />
      ))}
      <rect x={x - 14} y="198" width={w + 28} height="16" rx="3" fill="#8a5a36" />
      <rect x={x + w / 2 - 60} y="168" width="120" height="32" rx="6" fill="#fff4dc" />
      <text x={x + w / 2} y="190" textAnchor="middle" className="w-sign" stroke="none">
        ЛАРЁК
      </text>
    </g>
  )
}

function ShopBuilding({ x, w, name, c1, c2 }: { x: number; w: number; name: string; c1: string; c2: string }) {
  const stripes = 12
  const sw = (w + 20) / stripes
  return (
    <g stroke="#3b2a1a" strokeWidth="2.5" strokeLinejoin="round">
      <rect x={x} y="150" width={w} height="234" fill="#efd9b4" />
      {Array.from({ length: 9 }, (_, i) => (
        <line key={i} x1={x} y1={168 + i * 24} x2={x + w} y2={168 + i * 24} stroke="#e0c79c" strokeWidth="2" />
      ))}
      <rect x={x - 10} y="110" width={w + 20} height="44" rx="6" fill="#2e4b3f" />
      <text x={x + w / 2} y="140" textAnchor="middle" className="w-sign light" stroke="none">
        {name.replace('Магазин ', 'МАГАЗИН ').toUpperCase()}
      </text>
      <rect x={x + 18} y="222" width={w - 36} height="132" fill="#e6f4fb" />
      {Array.from({ length: stripes }, (_, i) => (
        <path key={i} d={`M${x - 10 + i * sw} 196 h${sw} v22 q${-sw / 2} 14 ${-sw} 0 z`} fill={i % 2 ? c2 : c1} />
      ))}
      <rect x={x - 14} y="186" width={w + 28} height="12" rx="3" fill="#8a5a36" />
    </g>
  )
}

function Shelves({ game, store, x, y, w, rows }: { game: GameState; store: StoreState; x: number; y: number; w: number; rows: number }) {
  const products = availableProducts(game)
  const perRow = Math.ceil(products.length / rows)
  const slot = w / perRow
  const cap = capacity(store)
  return (
    <g>
      {Array.from({ length: rows }, (_, r) => (
        <rect key={r} x={x - 6} y={y + 40 + r * 56} width={w + 12} height="7" fill="#a8743f" stroke="#3b2a1a" strokeWidth="2" />
      ))}
      {products.map((p, i) => {
        const r = Math.floor(i / perRow)
        const c = i % perRow
        const q = store.stock[p.id]
        const n = q === 0 ? 0 : Math.max(1, Math.min(3, Math.ceil((q / cap) * 3)))
        const cx = x + c * slot + slot / 2
        const base = y + 40 + r * 56
        return (
          <g key={p.id}>
            <title>{`${p.name}: ${q} из ${cap}`}</title>
            {n === 0 ? (
              <g transform={`translate(${cx - 16} ${base - 33}) scale(1.35)`} opacity="0.25">
                <ProductGlyph id={p.id} />
              </g>
            ) : (
              Array.from({ length: n }, (_, k) => (
                <g key={k} transform={`translate(${cx - 16 + (k - (n - 1) / 2) * 11} ${base - 33 - (k % 2) * 3}) scale(1.35)`}>
                  <ProductGlyph id={p.id} />
                </g>
              ))
            )}
            <text x={cx} y={base + 20} textAnchor="middle" className={`w-qty ${q === 0 ? 'out' : ''}`}>
              {q === 0 ? 'нет' : q}
            </text>
          </g>
        )
      })}
    </g>
  )
}

function CashRegister({ x, y }: { x: number; y: number }) {
  return (
    <g stroke="#3b2a1a" strokeWidth="2.2" strokeLinejoin="round">
      <rect x={x} y={y + 8} width="44" height="24" rx="3" fill="#5d6b7a" />
      <rect x={x + 6} y={y} width="26" height="12" rx="2" fill="#a8e0b0" />
    </g>
  )
}

function Truck({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="#3b2a1a" strokeWidth="2.5" strokeLinejoin="round">
      <rect x="0" y="0" width="150" height="78" rx="6" fill="#fff4dc" />
      <text x="75" y="46" textAnchor="middle" className="w-truck" stroke="none">
        ОПТ
      </text>
      <path d="M150 22 h44 l26 28 v28 h-70 z" fill="#3d8bd4" />
      <path d="M160 30 h30 l16 18 h-46 z" fill="#cfeefb" />
      <circle cx="40" cy="82" r="15" fill="#2b2b2b" />
      <circle cx="40" cy="82" r="6" fill="#bbb" />
      <circle cx="180" cy="82" r="15" fill="#2b2b2b" />
      <circle cx="180" cy="82" r="6" fill="#bbb" />
    </g>
  )
}

function Basket({ items }: { items: Customer['items'] }) {
  const w = items.length * 46 + 14
  return (
    <g transform={`translate(${-w / 2} 262)`}>
      <g className="basket">
      <rect width={w} height="44" rx="12" fill="#fff4dc" stroke="#3b2a1a" strokeWidth="2.5" />
      <path d={`M${w / 2 - 8} 44 l8 12 l8 -12`} fill="#fff4dc" stroke="#3b2a1a" strokeWidth="2.5" strokeLinejoin="round" />
      <rect x={w / 2 - 7} y="41" width="14" height="5" fill="#fff4dc" />
      {items.map((it, i) => (
        <g key={it.productId} transform={`translate(${8 + i * 46} 10)`}>
          <ProductGlyph id={it.productId} />
          <text x="26" y="19" className="w-basket">
            {it.qty > 1 ? `×${it.qty}` : ''}
          </text>
        </g>
      ))}
      </g>
    </g>
  )
}

function Person({ x, y, look, scale = 1, bag, sad, apron }: { x: number; y: number; look: number; scale?: number; bag?: boolean; sad?: boolean; apron?: boolean }) {
  const skin = SKIN[look % SKIN.length]
  const shirt = apron ? '#fff4dc' : SHIRT[look % SHIRT.length]
  const hair = HAIR[(look * 3) % HAIR.length]
  const pants = PANTS[look % PANTS.length]
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} stroke="#3b2a1a" strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
      <g className="legs">
        <rect className="leg l" x="-11" y="-34" width="9" height="34" rx="3" fill={pants} />
        <rect className="leg r" x="2" y="-34" width="9" height="34" rx="3" fill={pants} />
      </g>
      <rect x="-17" y="-78" width="34" height="48" rx="12" fill={shirt} />
      {apron && <rect x="-11" y="-66" width="22" height="34" rx="4" fill="#3ca55c" />}
      <rect x="-24" y="-74" width="9" height="32" rx="4.5" fill={shirt} />
      <rect x="15" y="-74" width="9" height="32" rx="4.5" fill={shirt} />
      {bag && <path d="M18 -48 h16 l-2 22 h-12 z" fill="#f2d9a5" />}
      <circle cx="0" cy="-96" r="18" fill={skin} />
      <path d={look % 2 ? 'M-18 -98 q2 -22 18 -21 q16 -1 18 21 q-8 -10 -18 -9 q-10 -1 -18 9 z' : 'M-19 -94 q-2 -26 19 -26 q21 0 19 26 q-4 -12 -19 -12 q-15 0 -19 12 z'} fill={hair} />
      <circle cx="-6" cy="-95" r="2" fill="#3b2a1a" stroke="none" />
      <circle cx="6" cy="-95" r="2" fill="#3b2a1a" stroke="none" />
      <path d={sad ? 'M-6 -85 q6 -5 12 0' : 'M-6 -88 q6 6 12 0'} fill="none" strokeWidth="2" />
    </g>
  )
}

/** Узкий экран: сцену прижимаем к левому краю, где грузовик и магазин */
function useNarrow(): boolean {
  const q = '(max-width: 640px)'
  const [narrow, setNarrow] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow
}
