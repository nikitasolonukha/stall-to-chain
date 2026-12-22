import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { PRODUCT_BY_ID } from '../engine/catalog'
import { availableProducts, capacity, fmt } from '../engine/engine'
import type { Customer, Delivery, GameState, StoreState } from '../engine/types'
import { ProductGlyph } from './icons'
import { regularInQueue } from '../engine/street'
import { COLORS, levelInfo, OUTFITS, ownedLooks } from '../engine/progress'
import { hrand } from '../engine/campaign'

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
  const pickColor = COLORS[game.campaign.looks?.colors?.[store.id] ?? 'base']
  const [aw1, aw2] = pickColor?.c1 ? [pickColor.c1, pickColor.c2] : AWNING[storeIndex % AWNING.length]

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
  const weather = weatherOf(game)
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
      <g className="clouds" opacity={weather === 'heat' ? 0 : 1}>
        <Cloud x={160} y={80} s={1} />
        <Cloud x={620} y={50} s={0.8} />
        <Cloud x={980} y={120} s={1.15} />
      </g>

      {/* погода: в дождливый день тучи и капли (только вид), в жару — без облаков */}
      {weather === 'rain' && (
        <g className="rain" pointerEvents="none">
          <rect x="-2000" y={top} width="5200" height={380 - top} fill="#5b6b80" opacity="0.35" />
          {Array.from({ length: 40 }, (_, i) => (
            <line key={i} x1={(i * 97) % 1300} y1={(i * 53) % 300 + top} x2={(i * 97) % 1300 - 8} y2={(i * 53) % 300 + top + 18} stroke="#cfe3f5" strokeWidth="2" opacity="0.7" />
          ))}
        </g>
      )}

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

      {/* примета района за точкой */}
      <Landmark district={store.district ?? 'yard'} night={lampsOn} t={t} />
      {game.campaign.rival && game.campaign.rival.storeId === store.id && game.day >= game.campaign.rival.announced && (
        <RivalShop name={game.campaign.rival.name} open={game.day >= game.campaign.rival.opens} closed={game.campaign.rival.closed !== null} price={game.campaign.rival.priceIdx} night={lampsOn} />
      )}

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
      {!(game.campaign.rival && game.campaign.rival.storeId === store.id) && <Tree x={150} small />}
      <Lamp x={250} on={lampsOn} />
      <Lamp x={1010} on={lampsOn} />

      {/* здание */}
      {isShop ? <ShopBuilding x={bx} w={bw} name={store.name} c1={aw1} c2={aw2} /> : <StallBuilding x={bx} w={bw} c1={aw1} c2={aw2} />}
      <Shelves game={game} store={store} x={bx + (isShop ? 34 : 30)} y={isShop ? 232 : 262} w={bw - (isShop ? 205 : 175)} rows={isShop ? 2 : 1} />
      {/* продавец за прилавком */}
      <Person x={bx + bw - (isShop ? 70 : 56)} y={isShop ? 385 : 372} look={storeIndex + 2} scale={0.85} apron uniform={OUTFITS[game.campaign.looks?.outfit ?? 'base'] ?? OUTFITS.base} />
      <rect x={bx + 10} y={isShop ? 362 : 352} width={bw - 20} height="22" fill="#8a5a36" stroke="#3b2a1a" strokeWidth="2" />
      <CashRegister x={bx + bw - (isShop ? 150 : 140)} y={isShop ? 330 : 320} />

      {/* украшения из коллекции: открываются достижениями, на игру не влияют */}
      <Decor got={game.campaign.achievements} x={bx} w={bw} shop={isShop} lampsOn={lampsOn} />
      <LevelDecor items={ownedLooks(game).decor} gold={levelInfo(game).level >= 30} x={bx} w={bw} shop={isShop} lampsOn={lampsOn} />
      <GrowthLook level={store.growth ?? 0} x={bx} w={bw} shop={isShop} lampsOn={lampsOn} />
      <TreeLook game={game} storeId={store.id} x={bx} w={bw} shop={isShop} lampsOn={lampsOn} />
      {/* следы решений игрока: ящик у входа, столик в день толпы, холодильник Саныча */}
      <StreetProps game={game} storeId={store.id} x={bx} />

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
        const reg = regularInQueue(game, c.id)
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
              <Person x={0} y={452} look={c.look} outfit={reg?.look} />
              {reg && (
                <g pointerEvents="none">
                  <rect x={-reg.name.length * 4 - 8} y={i === 0 ? 236 : 316} width={reg.name.length * 8 + 16} height="22" rx="11" fill="#fff4dc" stroke="#3b2a1a" strokeWidth="2" />
                  <text x="0" y={i === 0 ? 252 : 332} textAnchor="middle" className="w-tag">
                    {reg.name}
                  </text>
                </g>
              )}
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

/** Здание на заднем плане, по которому видно район точки */
/** Дискаунтер конкурента слева на заднем плане: объявлен — леса, открыт — вывеска и ценник, закрыт — доски */
function RivalShop({ name, open, closed, price, night }: { name: string; open: boolean; closed: boolean; price: number; night: boolean }) {
  const st = { stroke: '#3b2a1a', strokeWidth: 2.5, strokeLinejoin: 'round' as const }
  return (
    <g {...st} className="rival-shop">
      <rect x="20" y="262" width="220" height="118" fill="#e9e2d3" />
      <rect x="20" y="246" width="220" height="30" fill={closed ? '#9a9184' : '#d8452f'} />
      <text x="130" y="269" textAnchor="middle" fill="#fff" stroke="none" style={{ fontWeight: 800, fontSize: 20, letterSpacing: 1 }}>
        {name.toUpperCase()}
      </text>
      <rect x="36" y="292" width="110" height="70" fill={night && open && !closed ? '#ffe08a' : '#cfe6f2'} />
      <rect x="168" y="300" width="52" height="80" fill="#8a7a66" />
      {!open && !closed && (
        <g>
          {[40, 80, 120, 160, 200].map((x) => (
            <path key={x} d={`M${x} 380 V250`} stroke="#b4874f" strokeWidth="4" />
          ))}
          <path d="M20 300 H240 M20 340 H240" stroke="#b4874f" strokeWidth="4" />
          <text x="130" y="326" textAnchor="middle" className="w-sub" stroke="none">СКОРО</text>
        </g>
      )}
      {open && !closed && (
        <g>
          <path d="M60 300 l50 0 l8 14 l-8 14 l-50 0 z" fill="#ffd54a" />
          <text x="86" y="320" textAnchor="middle" fill="#3b2a1a" stroke="none" style={{ fontWeight: 800, fontSize: 16 }}>
            {price < 1 ? `−${Math.round((1 - price) * 100)}%` : 'ЦЕНЫ'}
          </text>
        </g>
      )}
      {closed && (
        <g>
          <path d="M30 300 L150 356 M30 356 L150 300" stroke="#8a5a36" strokeWidth="7" />
          <text x="130" y="244" textAnchor="middle" className="w-sub" stroke="none">ЗАКРЫТО</text>
        </g>
      )}
    </g>
  )
}

function Landmark({ district, night, t }: { district: string; night: boolean; t: number }) {
  const wall = mix('#c9b79c', '#5e5a78', Math.min(1, t * 1.1))
  const win = night ? '#ffe08a' : '#cfe6f2'
  const st = { stroke: '#3b2a1a', strokeWidth: 2.5, strokeLinejoin: 'round' as const }
  if (district === 'station')
    return (
      <g {...st}>
        <rect x="800" y="240" width="300" height="140" fill={wall} />
        <rect x="910" y="150" width="80" height="100" fill={wall} />
        <circle cx="950" cy="190" r="24" fill="#fff4dc" />
        <path d="M950 190 v-14 M950 190 l10 6" strokeWidth="3" />
        {[830, 880, 1010, 1060].map((x) => (
          <path key={x} d={`M${x} 360 v-60 a14 14 0 0 1 28 0 v60 z`} fill={win} />
        ))}
        <rect x="930" y="300" width="40" height="80" fill="#8a5a36" />
        <text x="950" y="272" textAnchor="middle" className="w-sub" stroke="none">ВОКЗАЛ</text>
      </g>
    )
  if (district === 'uni')
    return (
      <g {...st}>
        <path d="M800 250 l150 -60 l150 60 z" fill={wall} />
        <rect x="810" y="250" width="280" height="22" fill={wall} />
        {[830, 880, 930, 980, 1030, 1070].map((x) => (
          <rect key={x} x={x} y="272" width="16" height="96" fill="#f3e3c3" />
        ))}
        <rect x="800" y="366" width="300" height="14" fill={wall} />
        <text x="950" y="244" textAnchor="middle" className="w-sub" stroke="none">УНИВЕРСИТЕТ</text>
      </g>
    )
  if (district === 'office')
    return (
      <g {...st}>
        <rect x="820" y="90" width="120" height="290" fill={mix('#7fb3d5', '#3a4f78', Math.min(1, t * 1.1))} />
        <rect x="960" y="150" width="130" height="230" fill={mix('#9cc6de', '#41577f', Math.min(1, t * 1.1))} />
        {Array.from({ length: 9 }, (_, r) => (
          <g key={r}>
            <line x1="820" y1={120 + r * 30} x2="940" y2={120 + r * 30} strokeWidth="1.5" />
            <line x1="960" y1={180 + r * 24} x2="1090" y2={180 + r * 24} strokeWidth="1.5" />
          </g>
        ))}
        {night && [130, 190, 250, 214, 286].map((y, i) => <rect key={y} x={i < 3 ? 840 + i * 30 : 980 + i * 20} y={y} width="18" height="10" fill={win} strokeWidth="1" />)}
      </g>
    )
  if (district === 'sleep')
    return (
      <g {...st}>
        {[800, 960].map((x, k) => (
          <g key={x}>
            <rect x={x} y={k ? 200 : 170} width="140" height={k ? 180 : 210} fill={wall} />
            {Array.from({ length: k ? 6 : 7 }, (_, r) =>
              Array.from({ length: 4 }, (_, c) => <rect key={`${r}-${c}`} x={x + 14 + c * 32} y={(k ? 214 : 184) + r * 26} width="16" height="14" fill={(r + c + k) % 3 ? win : '#e9dcc0'} strokeWidth="1.5" />),
            )}
          </g>
        ))}
      </g>
    )
  return null
}

/** Украшения улицы из коллекции достижений */
function Decor({ got, x, w, shop, lampsOn }: { got: Record<string, number>; x: number; w: number; shop: boolean; lampsOn: boolean }) {
  const has = (id: string) => !!got[id]
  const roof = shop ? 110 : 168
  const awningY = shop ? 186 : 198
  return (
    <g stroke="#3b2a1a" strokeWidth="2.5" strokeLinejoin="round" pointerEvents="none">
      {has('first_sale') &&
        [x - 58, x - 26].map((px, i) => (
          <g key={px} transform={`translate(${px} 384)`}>
            <path d="M-12 0 l3 -22 h18 l3 22 z" fill="#c8643a" />
            <circle cx="-5" cy="-30" r="7" fill={i ? '#f5b700' : '#e2553e'} />
            <circle cx="6" cy="-34" r="7" fill={i ? '#e07a8f' : '#f5b700'} />
            <circle cx="0" cy="-26" r="4" fill="#fff4dc" strokeWidth="1.5" />
          </g>
        ))}
      {has('clean_day') && (
        <g>
          <path d={`M${x - 14} ${awningY} q${(w + 28) / 2} 26 ${w + 28} 0`} fill="none" strokeWidth="2" />
          {Array.from({ length: 9 }, (_, i) => {
            const t = (i + 0.5) / 9
            const px = x - 14 + t * (w + 28)
            const py = awningY + 4 * 26 * t * (1 - t) * 0.5 * 2
            return <circle key={i} cx={px} cy={py + 4} r="5" fill={lampsOn ? ['#ffe08a', '#ff8fa3', '#8fd3ff'][i % 3] : ['#e2c79a', '#e5b8bf', '#b9d6e6'][i % 3]} strokeWidth="1.5" />
          })}
        </g>
      )}
      {has('shop') && (
        <g transform={`translate(${x + w - 26} ${roof + 6})`}>
          <path d="M0 -16 l4.7 9.6 10.6 1.5 -7.7 7.5 1.8 10.5 -9.4 -5 -9.4 5 1.8 -10.5 -7.7 -7.5 10.6 -1.5 z" fill="#f5b700" />
        </g>
      )}
      {has('four') && (
        <rect x={shop ? x - 16 : x + w / 2 - 66} y={shop ? roof - 6 : roof - 6} width={shop ? w + 32 : 132} height={shop ? 56 : 44} rx="10" fill="none" stroke={lampsOn ? '#ff5fa2' : '#c98aa6'} strokeWidth="4" opacity={lampsOn ? 1 : 0.7} />
      )}
      {has('rev1m') && (
        <g transform={`translate(${x + 24} ${roof - 4})`}>
          <rect x="-2" y="-64" width="4" height="64" fill="#5d6b7a" />
          <path d="M2 -62 h34 l-8 10 8 10 h-34 z" fill="#3ca55c" />
        </g>
      )}
      {has('fair') && (
        <g transform="translate(1180 384)">
          <rect x="-58" y="-26" width="76" height="8" rx="3" fill="#a8743f" />
          <rect x="-58" y="-40" width="76" height="8" rx="3" fill="#a8743f" />
          <path d="M-52 -18 v18 M12 -18 v18" />
        </g>
      )}
      {has('rival_out') && (
        <g transform={`translate(${x + w - 40} ${roof - 2})`}>
          <path d="M-12 -30 h24 v8 q0 14 -12 16 q-12 -2 -12 -16 z" fill="#f5b700" />
          <path d="M-12 -26 q-10 0 -8 8 q2 6 8 4 M12 -26 q10 0 8 8 q-2 6 -8 4" fill="none" strokeWidth="2" />
          <rect x="-4" y="-6" width="8" height="6" fill="#c8901a" />
        </g>
      )}
      {has('dc') && (
        <g transform="translate(850 384)">
          <rect x="0" y="-34" width="46" height="30" rx="3" fill="#f3e3c3" />
          <path d="M46 -26 h16 l10 12 v10 h-26 z" fill="#3f7fbf" />
          <circle cx="14" cy="-2" r="7" fill="#3b2a1a" />
          <circle cx="58" cy="-2" r="7" fill="#3b2a1a" />
          <text x="23" y="-15" textAnchor="middle" stroke="none" style={{ fontSize: 11, fontWeight: 800 }} fill="#3b2a1a">РЦ</text>
        </g>
      )}
      {has('eight') && (
        <g transform={`translate(${x - 70} 300)`}>
          {[['#e2553e', -8, 0], ['#3f7fbf', 8, -10], ['#f5b700', 0, -22]].map(([c, dx, dy]) => (
            <g key={String(c)}>
              <path d={`M${dx} ${Number(dy) + 14} q-4 30 4 70`} fill="none" strokeWidth="1.5" />
              <ellipse cx={dx} cy={dy} rx="10" ry="13" fill={String(c)} />
            </g>
          ))}
        </g>
      )}
      {has('delivery') && (
        <g transform={`translate(${x + w + 40} 384)`}>
          <path d="M-18 -10 h26 l8 -14 h6" fill="none" strokeWidth="3" />
          <rect x="-24" y="-30" width="20" height="16" rx="2" fill="#e2553e" />
          <circle cx="-18" cy="-4" r="7" fill="#3b2a1a" />
          <circle cx="16" cy="-4" r="7" fill="#3b2a1a" />
        </g>
      )}
      {has('city') && (
        <g transform={`translate(${x + w - 10} ${roof - 4})`}>
          <rect x="-2" y="-54" width="4" height="54" fill="#5d6b7a" />
          <path d="M2 -52 h28 l-7 8 7 8 h-28 z" fill="#3f7fbf" />
        </g>
      )}
      {has('final') && lampsOn && (
        <g transform="translate(600 70)" strokeWidth="2">
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2
            return <path key={i} d={`M${Math.cos(a) * 8} ${Math.sin(a) * 8} L${Math.cos(a) * 34} ${Math.sin(a) * 34}`} stroke={['#ffe08a', '#ff8fa3', '#8fd3ff'][i % 3]} />
          })}
        </g>
      )}
      {has('stars25') && (
        <g transform={`translate(${x + 30} ${shop ? 150 : 232})`}>
          <path d="M-14 0 q0 -16 14 -16 q14 0 14 16 z" fill="#5d6b7a" />
          <circle cx="0" cy="-20" r="9" fill="#5d6b7a" />
          <path d="M-7 -27 l2 -7 4 5 M7 -27 l-2 -7 -4 5" fill="#5d6b7a" />
          <circle cx="-3" cy="-21" r="1.5" fill="#ffe08a" stroke="none" />
          <circle cx="3" cy="-21" r="1.5" fill="#ffe08a" stroke="none" />
        </g>
      )}
    </g>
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

function Person({ x, y, look, scale = 1, bag, sad, apron, outfit, uniform }: { x: number; y: number; look: number; scale?: number; bag?: boolean; sad?: boolean; apron?: boolean; outfit?: { coat: string; hair: string; hat?: boolean }; uniform?: { apron: string; stripe?: string; hat?: string; jacket?: boolean } }) {
  const skin = SKIN[look % SKIN.length]
  const shirt = apron ? '#fff4dc' : (outfit?.coat ?? SHIRT[look % SHIRT.length])
  const hair = outfit?.hair ?? HAIR[(look * 3) % HAIR.length]
  const pants = PANTS[look % PANTS.length]
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} stroke="#3b2a1a" strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round">
      <g className="legs">
        <rect className="leg l" x="-11" y="-34" width="9" height="34" rx="3" fill={pants} />
        <rect className="leg r" x="2" y="-34" width="9" height="34" rx="3" fill={pants} />
      </g>
      <rect x="-17" y="-78" width="34" height="48" rx="12" fill={shirt} />
      {apron && uniform?.jacket && <path d="M-17 -74 l17 22 l17 -22 v40 h-34 z" fill={uniform.apron} />}
      {apron && !uniform?.jacket && <rect x="-11" y="-66" width="22" height="34" rx="4" fill={uniform?.apron ?? '#3ca55c'} />}
      {apron && uniform?.stripe && [0, 1, 2].map((i) => <rect key={i} x="-11" y={-60 + i * 10} width="22" height="3" fill={uniform.stripe} stroke="none" />)}
      <rect x="-24" y="-74" width="9" height="32" rx="4.5" fill={shirt} />
      <rect x="15" y="-74" width="9" height="32" rx="4.5" fill={shirt} />
      {bag && <path d="M18 -48 h16 l-2 22 h-12 z" fill="#f2d9a5" />}
      <circle cx="0" cy="-96" r="18" fill={skin} />
      <path d={look % 2 ? 'M-18 -98 q2 -22 18 -21 q16 -1 18 21 q-8 -10 -18 -9 q-10 -1 -18 9 z' : 'M-19 -94 q-2 -26 19 -26 q21 0 19 26 q-4 -12 -19 -12 q-15 0 -19 12 z'} fill={hair} />
      <circle cx="-6" cy="-95" r="2" fill="#3b2a1a" stroke="none" />
      <circle cx="6" cy="-95" r="2" fill="#3b2a1a" stroke="none" />
      <path d={sad ? 'M-6 -85 q6 -5 12 0' : 'M-6 -88 q6 6 12 0'} fill="none" strokeWidth="2" />
      {outfit?.hat && <path d="M-20 -104 q20 -26 40 0 z" fill="#c8643a" />}
      {uniform?.hat && (
        <>
          <path d="M-18 -104 q18 -22 36 0 z" fill={uniform.hat} />
          <path d="M8 -106 l18 2 l-2 4 l-16 -1 z" fill={uniform.hat} />
        </>
      )}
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

/** Что игрок поставил на улице своими решениями: видно сразу после выбора */
function StreetProps({ game, storeId, x }: { game: GameState; storeId: string; x: number }) {
  const c = game.campaign
  const feature = c.feature && c.feature.storeId === storeId && c.feature.to >= game.day ? c.feature.productId : null
  const rush = c.rush && c.rush.storeId === storeId && c.rush.day >= game.day ? c.rush : null
  const fridge = c.regulars.sanych?.yes && storeId === game.stores[0].id
  return (
    <g stroke="#3b2a1a" strokeWidth="2.5" strokeLinejoin="round" pointerEvents="none">
      {fridge && (
        <g transform={`translate(${x - 168} 384)`}>
          <g className="prop-pop">
            <rect x="-18" y="-62" width="36" height="62" rx="4" fill="#dfe9f2" />
            <rect x="-13" y="-56" width="26" height="40" rx="2" fill="#8fd3ff" />
            {[-8, 0, 8].map((dx) => (
              <rect key={dx} x={dx - 2.5} y="-50" width="5" height="12" rx="1.5" fill="#5b9bd5" strokeWidth="1.2" />
            ))}
            <rect x="-13" y="-10" width="26" height="5" rx="2" fill="#3d6fb4" strokeWidth="1.2" />
          </g>
        </g>
      )}
      {feature && (
        <g key={feature} transform={`translate(${x - 112} 384)`}>
          <g className="prop-pop">
            <rect x="-22" y="-24" width="44" height="24" rx="3" fill="#c8964a" />
            <path d="M-22 -12 h44" strokeWidth="1.5" />
            <g transform="translate(-14 -50) scale(1.2)">
              <ProductGlyph id={feature} />
            </g>
            <rect x="-18" y="-66" width="36" height="13" rx="4" fill="#fff4dc" strokeWidth="1.5" />
            <text x="0" y="-56" textAnchor="middle" stroke="none" fill="#3b2a1a" style={{ fontSize: 9, fontWeight: 800 }}>
              ХИТ
            </text>
          </g>
        </g>
      )}
      {rush && (
        <g transform={`translate(${x - 230} 384)`}>
          <g className="prop-pop">
            <rect x="-34" y="-30" width="68" height="8" rx="3" fill="#e2553e" />
            <path d="M-28 -22 v22 M28 -22 v22" />
            {['water', 'chips'].map((id, i) => (
              <g key={id} transform={`translate(${i * 26 - 24} -54) scale(0.95)`}>
                <ProductGlyph id={id} />
              </g>
            ))}
          </g>
        </g>
      )}
    </g>
  )
}

/** Погода дня — только вид: жара, когда идёт событие «жара», иначе иногда дождь (по зерну и дню) */
function weatherOf(game: GameState): 'sun' | 'rain' | 'heat' {
  if (game.campaign.effects.some((e) => e.label.startsWith('Жара') && e.from <= game.day && e.to >= game.day)) return 'heat'
  return hrand(game.seed, game.day, 90) < 0.15 ? 'rain' : 'sun'
}

/** Украшения за уровни владельца: герань, велосипед, доска, скворечник, автомат; на 30-м — золотая вывеска */
function LevelDecor({ items, gold, x, w, shop, lampsOn }: { items: string[]; gold: boolean; x: number; w: number; shop: boolean; lampsOn: boolean }) {
  const has = (id: string) => items.includes(id)
  const roof = shop ? 110 : 168
  return (
    <g stroke="#3b2a1a" strokeWidth="2.5" strokeLinejoin="round" pointerEvents="none">
      {has('geranium') && (
        <g transform={`translate(${x + w + 14} 384)`}>
          <path d="M-12 0 l3 -20 h18 l3 20 z" fill="#c8643a" />
          <circle cx="-6" cy="-26" r="6" fill="#e2553e" />
          <circle cx="5" cy="-30" r="6" fill="#e2553e" />
          <circle cx="0" cy="-22" r="5" fill="#3ca55c" />
        </g>
      )}
      {has('bike') && (
        <g transform={`translate(${x + w + 70} 384)`} fill="none" strokeWidth="3">
          <circle cx="-16" cy="-12" r="11" />
          <circle cx="16" cy="-12" r="11" />
          <path d="M-16 -12 l10 -18 h16 l6 18 M-6 -30 l-4 -6 M10 -30 l2 -8 h6" stroke="#2f5d8a" />
        </g>
      )}
      {has('board') && (
        <g transform={`translate(${x + w + 168} 384)`}>
          <path d="M-16 0 l6 -46 h20 l6 46" fill="none" />
          <rect x="-14" y="-44" width="28" height="30" rx="2" fill="#2f3b33" />
          <path d="M-9 -36 h18 M-9 -29 h12 M-9 -22 h15" stroke="#fff4dc" strokeWidth="1.6" />
        </g>
      )}
      {has('birdhouse') && (
        <g transform="translate(1110 250)">
          <rect x="-10" y="-14" width="20" height="20" fill="#c8643a" />
          <path d="M-14 -14 l14 -12 l14 12 z" fill="#8a5a36" />
          <circle cx="0" cy="-4" r="4" fill="#3b2a1a" />
        </g>
      )}
      {has('soda') && (
        <g transform={`translate(${x + w + 120} 384)`}>
          <rect x="-16" y="-70" width="32" height="70" rx="4" fill="#d8382c" />
          <rect x="-11" y="-62" width="22" height="26" rx="2" fill={lampsOn ? '#ffe08a' : '#cfe3f5'} />
          <rect x="-9" y="-28" width="18" height="6" fill="#3b2a1a" />
        </g>
      )}
      {gold && <rect x={x + w / 2 - 70} y={roof - 34} width="140" height="22" rx="8" fill={lampsOn ? '#ffd54a' : '#e0a800'} />}
    </g>
  )
}

/** Как выглядит рост точки: вывеска, витрина, касса, скамейка, фасад */
function GrowthLook({ level, x, w, shop, lampsOn }: { level: number; x: number; w: number; shop: boolean; lampsOn: boolean }) {
  if (!level) return null
  const roof = shop ? 110 : 168
  const base = shop ? 362 : 352
  return (
    <g stroke="#3b2a1a" strokeWidth="2.5" strokeLinejoin="round" pointerEvents="none">
      {level >= 1 && (
        <g>
          <rect x={x + 18} y={roof - 30} width="56" height="22" rx="6" fill={lampsOn ? '#fff1a8' : '#f5b700'} />
          <circle cx={x + 46} cy={roof - 19} r="5" fill="#e2553e" />
        </g>
      )}
      {level >= 2 && (
        <g>
          <rect x={x - 6} y={base - 60} width="14" height="58" fill="#cfe9f5" opacity="0.9" />
          <rect x={x - 3} y={base - 40} width="8" height="8" fill="#f5b700" strokeWidth="1.5" />
          <rect x={x - 3} y={base - 24} width="8" height="8" fill="#e2553e" strokeWidth="1.5" />
        </g>
      )}
      {level >= 3 && (
        <g transform={`translate(${x + w + 2} ${base + 22})`}>
          <rect x="-8" y="-58" width="16" height="58" rx="3" fill="#5a5a5a" />
          <rect x="-5" y="-52" width="10" height="12" fill={lampsOn ? '#8fd3ff' : '#b9d6e6'} />
        </g>
      )}
      {level >= 4 && (
        <g transform={`translate(${x + w + 215} 384)`}>
          <rect x="-26" y="-20" width="52" height="7" fill="#8a5a36" />
          <path d="M-20 -13 v13 M20 -13 v13" />
        </g>
      )}
      {level >= 5 && (
        <g>
          <rect x={x - 12} y={roof} width="10" height={base - roof + 22} fill="#efe3c8" />
          <rect x={x + w + 2} y={roof} width="10" height={base - roof - 40} fill="#efe3c8" />
          {lampsOn && <rect x={x - 12} y={roof - 6} width={w + 24} height="5" fill="#ffe08a" stroke="none" />}
        </g>
      )}
    </g>
  )
}

const BRANCH_COLOR: Record<string, string> = { trade: '#e2553e', team: '#3d6ea8', city: '#3ca55c' }

/** Купленные улучшения на улице: вторая касса, «24 часа», листовки акции и ряд значков по веткам на стене */
function TreeLook({ game, storeId, x, w, shop, lampsOn }: { game: GameState; storeId: string; x: number; w: number; shop: boolean; lampsOn: boolean }) {
  const t = game.campaign.tree ?? []
  if (!t.length) return null
  const base = shop ? 362 : 352
  const roof = shop ? 110 : 168
  const night = t.includes('t_night') && game.campaign.night?.includes(storeId)
  const promo = game.campaign.promos?.find((p) => p.storeId === storeId && p.day === game.day)
  return (
    <g stroke="#3b2a1a" strokeWidth="2" strokeLinejoin="round" pointerEvents="none">
      {t.includes('t_second') && shop && (
        <g transform={`translate(${x + 40} ${base - 30})`}>
          <rect x="-14" y="-10" width="28" height="18" rx="3" fill="#5a5a5a" />
          <rect x="-9" y="-7" width="18" height="7" fill="#b9d6e6" />
        </g>
      )}
      {night && (
        <g transform={`translate(${x + w - 34} ${roof + 30})`}>
          <rect x="-18" y="-12" width="36" height="22" rx="5" fill={lampsOn ? '#ff5fa2' : '#7b2ff7'} />
          <text x="0" y="5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff" stroke="none">
            24
          </text>
        </g>
      )}
      {promo && (
        <g transform={`translate(${x - 20} 384)`}>
          <path d="M-10 0 l4 -40 h12 l4 40" fill="none" />
          <rect x="-12" y="-58" width="24" height="22" fill="#f5b700" />
          <path d="M-7 -50 h14 M-7 -44 h9" stroke="#3b2a1a" strokeWidth="1.5" />
        </g>
      )}
      <g transform={`translate(${x + 14} ${base - 6})`}>
        {t.map((id, i) => (
          <circle key={id} cx={i * 9} cy="0" r="3.5" fill={BRANCH_COLOR[id.startsWith('t_') ? 'trade' : id.startsWith('c_') ? 'team' : 'city']} strokeWidth="1.2" />
        ))}
      </g>
    </g>
  )
}
