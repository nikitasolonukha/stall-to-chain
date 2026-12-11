import { PRODUCT_BY_ID } from '../engine/catalog'
import { availableProducts, capacity } from '../engine/engine'
import type { Delivery, GameState, Operation, StoreState } from '../engine/types'
import { fmt } from '../engine/engine'

const SKIN = ['#f1c7a5', '#d9a07a', '#a8714f', '#f5d6bd', '#c58b63', '#8a5a3c', '#eac09c', '#b47f5a']
const SHIRT = ['#3b6e8f', '#b5523b', '#5d8a4a', '#8a6bb0', '#c99a2e', '#41807a', '#9b4a6b', '#55606e']

interface Props {
  game: GameState
  store: StoreState
  lastOp: Operation | undefined
  onServe: (customerId: number) => void
  onAccept: (d: Delivery) => void
}

export function Scene({ game, store, lastOp, onServe, onAccept }: Props) {
  const products = availableProducts(game)
  const cap = capacity(store)
  const isShop = store.kind === 'shop'
  const visible = store.queue.slice(0, 6)
  const rest = store.queue.length - visible.length
  const arrived = game.deliveries.filter((d) => d.storeId === store.id && d.status === 'arrived')
  const transit = game.deliveries.filter((d) => d.storeId === store.id && d.status === 'in_transit')
  const first = store.queue[0]

  // Полки: столбик на товар, высота — доля от вместимости склада
  const shelfX = isShop ? 196 : 222
  const shelfW = isShop ? 248 : 156
  const barW = Math.min(18, (shelfW - 8) / products.length - 4)
  const shelfTop = isShop ? 120 : 132
  const shelfH = isShop ? 62 : 52

  const floating = lastOp && lastOp.storeId === store.id && (lastOp.type === 'sale' || lastOp.type === 'purchase' || lastOp.type === 'missed') ? lastOp : undefined

  return (
    <svg className="scene" viewBox="0 0 720 270" role="img" aria-label={`${store.name}: очередь ${store.queue.length}, поставок ждут приёмки ${arrived.length}`}>
      <rect x="0" y="0" width="720" height="270" fill="#e4ebe8" />
      <rect x="0" y="222" width="720" height="48" fill="#d8cdb6" />
      <rect x="0" y="220" width="720" height="4" fill="#c4b79c" />

      {/* здание */}
      {isShop ? (
        <g>
          <rect x="170" y="62" width="300" height="160" fill="#efe6d4" stroke="#8d7f68" strokeWidth="2" />
          <rect x="170" y="48" width="300" height="22" fill="#2d4a3e" />
          <text x="320" y="64" textAnchor="middle" className="scene-sign">МАГАЗИН</text>
          <rect x={shelfX - 8} y={shelfTop - 14} width={shelfW + 16} height={shelfH + 30} fill="#f8f4ea" stroke="#8d7f68" />
          <rect x="420" y="150" width="34" height="72" fill="#b9a988" stroke="#8d7f68" />
          <circle cx="428" cy="188" r="2" fill="#5a4e3c" />
        </g>
      ) : (
        <g>
          <rect x="206" y="96" width="188" height="126" fill="#efe6d4" stroke="#8d7f68" strokeWidth="2" />
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} d={`M${200 + i * 25} 82 h25 v18 q-12.5 10 -25 0 z`} fill={i % 2 ? '#f3eee4' : '#b5523b'} stroke="#8d7f68" strokeWidth="1" />
          ))}
          <rect x="200" y="74" width="200" height="10" fill="#8d7f68" />
          <text x="300" y="70" textAnchor="middle" className="scene-sign dark">ЛАРЁК</text>
          <rect x="206" y="190" width="188" height="10" fill="#b9a988" />
        </g>
      )}

      {/* полки с товаром */}
      <g>
        {products.map((p, i) => {
          const q = store.stock[p.id]
          const h = Math.max(q > 0 ? 2 : 0, (q / cap) * shelfH)
          const x = shelfX + 4 + i * (barW + 4)
          return (
            <g key={p.id}>
              <title>{`${p.name}: ${q} из ${cap}`}</title>
              <rect x={x} y={shelfTop} width={barW} height={shelfH} fill="#e9e1cf" />
              <rect x={x} y={shelfTop + shelfH - h} width={barW} height={h} fill={p.color} stroke="#00000022" />
              {q === 0 && <text x={x + barW / 2} y={shelfTop + shelfH - 4} textAnchor="middle" className="scene-empty">0</text>}
            </g>
          )
        })}
        <rect x={shelfX} y={shelfTop + shelfH} width={shelfW} height="4" fill="#8d7f68" />
      </g>

      {/* грузовик поставщика */}
      {arrived.length > 0 && (
        <g className="truck" role="button" tabIndex={0} onClick={() => onAccept(arrived[0])} onKeyDown={(e) => e.key === 'Enter' && onAccept(arrived[0])}>
          <title>Принять поставку №{arrived[0].id}</title>
          <rect x="14" y="150" width="96" height="58" rx="3" fill="#f3eee4" stroke="#55606e" strokeWidth="2" />
          <rect x="110" y="170" width="38" height="38" rx="3" fill="#3b6e8f" stroke="#55606e" strokeWidth="2" />
          <rect x="118" y="176" width="22" height="14" fill="#cfe0ea" />
          <circle cx="40" cy="212" r="10" fill="#2f2f2f" />
          <circle cx="126" cy="212" r="10" fill="#2f2f2f" />
          <text x="62" y="176" textAnchor="middle" className="scene-truck">Поставка</text>
          <text x="62" y="194" textAnchor="middle" className="scene-truck strong">{fmt(arrived[0].cost + arrived[0].fee)} ₽</text>
          <text x="80" y="140" textAnchor="middle" className="scene-hint">нажмите, чтобы принять</text>
        </g>
      )}
      {arrived.length === 0 && transit.length > 0 && (
        <text x="20" y="200" className="scene-hint">в пути: {transit.length} пост., утром</text>
      )}

      {/* очередь */}
      {visible.map((c, i) => {
        const x = 500 + i * 34
        const y = 160
        return (
          <g key={c.id} className="customer" role="button" tabIndex={0} onClick={() => onServe(c.id)} onKeyDown={(e) => e.key === 'Enter' && onServe(c.id)}>
            <title>{`Покупатель: ${c.items.map((it) => `${PRODUCT_BY_ID[it.productId].name} ×${it.qty}`).join(', ')}. Нажмите, чтобы обслужить`}</title>
            <rect x={x - 11} y={y + 14} width="22" height="34" rx="9" fill={SHIRT[c.look]} />
            <rect x={x - 9} y={y + 44} width="7" height="16" fill="#3a3a3a" />
            <rect x={x + 2} y={y + 44} width="7" height="16" fill="#3a3a3a" />
            <circle cx={x} cy={y + 4} r="10" fill={SKIN[c.look]} />
          </g>
        )
      })}
      {first && (
        <g>
          <rect x="478" y="100" width={Math.max(60, first.items.length * 40 + 12)} height="34" rx="6" fill="#fffdf8" stroke="#8d7f68" />
          <path d="M496 134 l6 10 l6 -10 z" fill="#fffdf8" stroke="#8d7f68" />
          <rect x="497" y="133" width="10" height="3" fill="#fffdf8" />
          {first.items.map((it, i) => (
            <g key={it.productId}>
              <rect x={486 + i * 40} y="108" width="14" height="18" rx="2" fill={PRODUCT_BY_ID[it.productId].color} stroke="#00000033" />
              <text x={504 + i * 40} y="122" className="scene-qty">×{it.qty}</text>
            </g>
          ))}
        </g>
      )}
      {rest > 0 && <text x="706" y="246" textAnchor="end" className="scene-hint">ещё {rest}</text>}
      {store.queue.length === 0 && (
        <text x="600" y="190" textAnchor="middle" className="scene-hint">Покупатели на сегодня закончились</text>
      )}

      {floating && (
        <text key={floating.id} x={isShop ? 320 : 300} y="40" textAnchor="middle" className={`scene-float ${floating.amount > 0 ? 'pos' : floating.amount < 0 ? 'neg' : 'zero'}`}>
          {floating.type === 'missed' ? 'нет товара' : `${floating.amount > 0 ? '+' : '−'}${fmt(Math.abs(floating.amount))} ₽`}
        </text>
      )}
    </svg>
  )
}
