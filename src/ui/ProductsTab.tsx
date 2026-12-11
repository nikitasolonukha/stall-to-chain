import { useState } from 'react'
import { KIND_CONFIG } from '../engine/catalog'
import {
  acceptDelivery,
  availableCash,
  availableProducts,
  cancelDelivery,
  capacity,
  forecastOf,
  inTransit,
  placeOrder,
  priceBounds,
  setPrice,
  unitCost,
} from '../engine/engine'
import type { GameState, StoreState } from '../engine/types'
import { act, toast } from '../store'
import { num, pname, rub } from './format'

type StockFilter = 'all' | 'low' | 'out' | 'transit'

export function ProductsTab({ game, store }: { game: GameState; store: StoreState }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [stockFilter, setStockFilter] = useState<StockFilter>('all')
  const [order, setOrder] = useState<Record<string, string>>({})

  const products = availableProducts(game)
  const categories = [...new Set(products.map((p) => p.category))]
  const cap = capacity(store)

  const rows = products
        .map((p) => {
          const stock = store.stock[p.id]
          const transit = inTransit(game, store.id, p.id)
          const f = forecastOf(game, store.id, p.id).value
          return { p, stock, transit, f, cover: stock / Math.max(f, 0.1), cost: unitCost(game, p.id) }
        })
        .filter(({ p, stock, transit, cover }) => {
          if (search && !p.name.toLowerCase().includes(search.trim().toLowerCase())) return false
          if (category !== 'all' && p.category !== category) return false
          if (stockFilter === 'out' && stock > 0) return false
          if (stockFilter === 'low' && cover >= 1) return false
          if (stockFilter === 'transit' && transit === 0) return false
          return true
        })

  const lines = Object.entries(order)
    .map(([productId, v]) => ({ productId, qty: Math.floor(Number(v)) }))
    .filter((l) => l.qty > 0)
  const goods = lines.reduce((s, l) => s + l.qty * unitCost(game, l.productId), 0)
  const fee = KIND_CONFIG[store.kind].deliveryFee
  const free = availableCash(game)

  const fillByForecast = () => {
    const want: { id: string; qty: number; cost: number }[] = []
    for (const r of rows) {
      const need = Math.min(cap - r.stock - r.transit, Math.ceil(r.f * 2) - r.stock - r.transit)
      if (need > 0) want.push({ id: r.p.id, qty: need, cost: r.cost })
    }
    // Если денег не хватает на всё, уменьшаем каждую позицию пропорционально
    const total = want.reduce((s, w) => s + w.qty * w.cost, 0)
    const budget = free - fee
    const k = total > budget ? Math.max(0, budget) / total : 1
    const next: Record<string, string> = {}
    for (const w of want) {
      const q = Math.floor(w.qty * k)
      if (q > 0) next[w.id] = String(q)
    }
    setOrder(next)
    if (k < 1) toast('info', `Под прогноз нужно ${rub(total + fee)}, свободно ${rub(free)} — заказ уменьшен пропорционально`)
  }

  const submit = () => {
    const res = act((g) => placeOrder(g, store.id, lines, { source: 'player' }))
    if (res?.ok) setOrder({})
  }

  const deliveries = game.deliveries.filter((d) => d.storeId === store.id)

  return (
    <div className="tab-body">
      {deliveries.length > 0 && (
        <section className="deliveries">
          <h3>Поставки</h3>
          {deliveries.map((d) => (
            <div key={d.id} className={`delivery ${d.status}`}>
              <div>
                <strong>№{d.id}</strong> · {d.status === 'arrived' ? 'приехала, ждёт приёмки' : `в пути, прибудет в день ${d.arriveDay}`}
                {d.source === 'auto' && <span className="tag">автозаказ</span>}
                <div className="muted small">
                  {d.lines.map((l) => `${pname(l.productId)} ×${l.qty}`).join(', ')} · товар {rub(d.cost)} + доставка {rub(d.fee)}
                </div>
              </div>
              <div className="row-actions">
                {d.status === 'arrived' && (
                  <button className="btn primary" onClick={() => act((g) => acceptDelivery(g, d.id, 'player'))}>
                    Принять и оплатить
                  </button>
                )}
                <button className="btn ghost" onClick={() => act((g) => cancelDelivery(g, d.id))}>
                  Отменить
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="filters">
        <input type="search" placeholder="Поиск товара" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Поиск товара" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Категория">
          <option value="all">Все категории</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={stockFilter} onChange={(e) => setStockFilter(e.target.value as StockFilter)} aria-label="Остаток">
          <option value="all">Любой остаток</option>
          <option value="low">Меньше чем на день</option>
          <option value="out">Нет в наличии</option>
          <option value="transit">Есть в пути</option>
        </select>
        <button className="btn" onClick={fillByForecast} title="Заполнить заказ так, чтобы хватило на 2 дня по прогнозу">
          Заполнить под прогноз на 2 дня
        </button>
      </div>

      <div className="table-wrap">
        <table className="table products">
          <thead>
            <tr>
              <th>Товар</th>
              <th className="r">Остаток</th>
              <th className="r">В пути</th>
              <th className="r">Закупка</th>
              <th className="r">Цена</th>
              <th className="r">Наценка</th>
              <th className="r" title="Прогноз спроса, шт. в день (адаптируется по продажам)">Прогноз/день</th>
              <th className="r">Хватит на</th>
              <th className="r" title="Продано / спросили сегодня">Сегодня</th>
              <th className="r">Заказать</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, stock, transit, f, cover, cost }) => {
              const price = store.prices[p.id]
              const [lo, hi] = priceBounds(p.id)
              const requested = store.todayRequested[p.id] ?? 0
              const sold = store.todaySold[p.id] ?? 0
              return (
                <tr key={p.id}>
                  <td data-label="Товар">
                    <span className="swatch" style={{ background: p.color }} />
                    {p.name}
                    <div className="muted small">{p.category}</div>
                  </td>
                  <td className="r" data-label="Остаток">
                    <div className={`stock ${stock === 0 ? 'out' : cover < 1 ? 'low' : ''}`}>
                      {stock}
                      <span className="bar">
                        <span style={{ width: `${(stock / cap) * 100}%` }} />
                      </span>
                    </div>
                  </td>
                  <td className="r" data-label="В пути">{transit || '—'}</td>
                  <td className="r" data-label="Закупка">{rub(cost)}</td>
                  <td className="r" data-label="Цена">
                    <input
                      key={`${store.id}-${p.id}-${price}`}
                      className="price-input"
                      type="number"
                      min={lo}
                      max={hi}
                      defaultValue={price}
                      aria-label={`Цена ${p.name}`}
                      onBlur={(e) => Number(e.target.value) !== price && act((g) => setPrice(g, store.id, p.id, Number(e.target.value)))}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    />
                  </td>
                  <td className="r" data-label="Наценка">{Math.round(((price - cost) / cost) * 100)}%</td>
                  <td className="r" data-label="Прогноз/день">{num(f)}</td>
                  <td className="r" data-label="Хватит на">{stock === 0 ? <span className="neg">пусто</span> : `${num(cover)} дн.`}</td>
                  <td className="r" data-label="Сегодня">
                    {sold}/{requested}
                  </td>
                  <td className="r" data-label="Заказать">
                    <input
                      className="qty-input"
                      type="number"
                      min={0}
                      max={cap}
                      placeholder="0"
                      value={order[p.id] ?? ''}
                      aria-label={`Заказать ${p.name}`}
                      onChange={(e) => setOrder({ ...order, [p.id]: e.target.value })}
                    />
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={10} className="empty">
                  Под фильтр не попал ни один товар
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="order-bar">
        <div>
          {lines.length ? (
            <>
              Заказ: {lines.length} поз., товар {rub(goods)} + доставка {rub(fee)} = <strong>{rub(goods + fee)}</strong>
              <span className={goods + fee > free ? 'neg' : 'muted'}> · свободно {rub(free)}</span>
            </>
          ) : (
            <span className="muted">Введите количество в колонке «Заказать». Поставщик приедет сразу, оплата при приёмке. Вместимость склада — {cap} шт. на товар.</span>
          )}
        </div>
        <div className="row-actions">
          {lines.length > 0 && (
            <button className="btn ghost" onClick={() => setOrder({})}>
              Очистить
            </button>
          )}
          <button className="btn primary" disabled={!lines.length} onClick={submit}>
            Заказать у поставщика
          </button>
        </div>
      </div>
    </div>
  )
}
