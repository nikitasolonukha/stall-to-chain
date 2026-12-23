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
import { ProductIcon, UiIcon } from '../game/icons'
import { num, rub } from './format'
import { Advisor, Chips, ViewSwitch } from './kit'

type StockFilter = 'all' | 'low' | 'out' | 'transit'

export function ProductsTab({ game, store }: { game: GameState; store: StoreState }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [stockFilter, setStockFilter] = useState<StockFilter>('all')
  const [order, setOrder] = useState<Record<string, string>>({})
  const [view, setView] = useState<'cards' | 'table'>('cards')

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
    // оставляем деньги на сегодняшнюю аренду и зарплату, иначе касса уйдёт в минус
    const budget = free - fee - KIND_CONFIG[store.kind].rent - KIND_CONFIG[store.kind].salary
    const k = total > budget ? Math.max(0, budget) / total : 1
    const next: Record<string, string> = {}
    for (const w of want) {
      const q = Math.floor(w.qty * k)
      if (q > 0) next[w.id] = String(q)
    }
    setOrder(next)
    if (k < 1) toast('info', `Под прогноз нужно ${rub(total + fee)}, свободно ${rub(free)} (часть оставлена на аренду) — заказ уменьшен пропорционально`)
  }

  const submit = () => {
    const res = act((g) => placeOrder(g, store.id, lines, { source: 'player' }))
    if (res?.ok) setOrder({})
  }

  const deliveries = game.deliveries.filter((d) => d.storeId === store.id)
  const bump = (id: string, delta: number) => {
    const cur = Math.floor(Number(order[id] ?? 0)) || 0
    const next = Math.max(0, cur + delta)
    setOrder({ ...order, [id]: next ? String(next) : '' })
  }
  const changePrice = (id: string, price: number, quiet = false) => act((g) => setPrice(g, store.id, id, price), { quiet })

  return (
    <div className="tab-body">
      <Advisor id="stock" title="Склад: что лежит на полках">
        У каждого товара своя карточка: сколько на полке, сколько берут в день и цена. Кнопками «+» заказывайте товар, внизу появится сумма. Нажмите
        «Заказать у поставщика» — к магазину подъедет грузовик. Платите, когда примете товар. Дороже цена — больше прибыль со штуки, но меньше покупателей. И не только на этот товар: если в среднем цены выше рекомендованных, к точке вообще приходит меньше людей.
      </Advisor>
      {deliveries.length > 0 && (
        <section className="deliveries">
          {deliveries.map((d) => (
            <div key={d.id} className={`delivery ${d.status}`}>
              <UiIcon name="truck" size={36} />
              <div className="delivery-text">
                <strong>Поставка №{d.id}</strong> · {d.status === 'arrived' ? 'приехала, ждёт приёмки' : `в пути, прибудет в день ${d.arriveDay}`}{' '}
                {d.source === 'auto' && <span className="tag">автозаказ</span>}
                <div className="delivery-lines">
                  {d.lines.map((l) => (
                    <span key={l.productId} className="dl">
                      <ProductIcon id={l.productId} size={20} />×{l.qty}
                    </span>
                  ))}
                  <span className="muted small">
                    товар {rub(d.cost)} + доставка {rub(d.fee)}
                  </span>
                </div>
              </div>
              <div className="row-actions">
                {d.status === 'arrived' && (
                  <button className="gbtn green" onClick={() => act((g) => acceptDelivery(g, d.id, 'player'))}>
                    Принять и оплатить
                  </button>
                )}
                <button className="gbtn" onClick={() => act((g) => cancelDelivery(g, d.id))}>
                  Отменить
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="search-row">
        <label className="search">
          <UiIcon name="search" size={22} />
          <input type="search" placeholder="Поиск товара" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Поиск товара" />
        </label>
        <button className="gbtn gold" onClick={fillByForecast} title="Заполнить заказ так, чтобы хватило на 2 дня по прогнозу" data-tut="fill">
          <UiIcon name="brain" size={22} /> Заполнить под прогноз на 2 дня
        </button>
        <ViewSwitch value={view} onChange={setView} options={[{ value: 'cards', label: 'Карточки' }, { value: 'table', label: 'Таблица' }]} />
      </div>
      <div className="filter-bar">
        <Chips label="Остаток" value={stockFilter} onChange={setStockFilter} options={[
          { value: 'all', label: 'Все' },
          { value: 'low', label: 'Кончается' },
          { value: 'out', label: 'Пусто' },
          { value: 'transit', label: 'В пути', icon: <UiIcon name="truck" size={18} /> },
        ]} />
        {categories.length > 1 && (
          <Chips label="Категория" value={category} onChange={setCategory} options={[{ value: 'all', label: 'Все категории' }, ...categories.map((c) => ({ value: c, label: c }))]} />
        )}
      </div>

      {view === 'cards' ? (
        <div className="pcards">
          {rows.map(({ p, stock, transit, f, cover, cost }) => {
            const price = store.prices[p.id]
            const [lo, hi] = priceBounds(p.id)
            const q = order[p.id] ?? ''
            return (
              <article key={p.id} className={`pcard ${stock === 0 ? 'out' : cover < 1 ? 'low' : ''}`}>
                <div className="pcard-top">
                  <ProductIcon id={p.id} size={44} />
                  <div>
                    <div className="pcard-name">{p.name}</div>
                    <div className="muted small">{p.category}</div>
                  </div>
                  <div className="pcard-stock">
                    <b>{stock}</b>
                    <span className="small muted">из {cap}</span>
                  </div>
                </div>
                <div className="pbar">
                  <span style={{ width: `${(stock / cap) * 100}%` }} />
                  {transit > 0 && <span className="transit" style={{ width: `${(transit / cap) * 100}%` }} />}
                </div>
                <div className="pcard-facts">
                  <span title="Прогноз спроса, шт. в день">
                    спрос ≈ <b>{num(f)}</b>/день
                  </span>
                  <span>{stock === 0 ? <b className="neg">пусто</b> : <>хватит на <b>{num(cover)}</b> дн.</>}</span>
                  <span>
                    сегодня {store.todaySold[p.id] ?? 0}/{store.todayRequested[p.id] ?? 0}
                  </span>
                  {transit > 0 && <span className="pos">в пути {transit}</span>}
                </div>
                <div className="pcard-row">
                  <span className="lbl">Цена</span>
                  <span className="stepper">
                    <button onClick={() => changePrice(p.id, price - 1, true)} disabled={price <= lo} aria-label={`Дешевле ${p.name}`}>
                      −
                    </button>
                    <input
                      key={`${store.id}-${p.id}-${price}`}
                      type="number"
                      min={lo}
                      max={hi}
                      defaultValue={price}
                      aria-label={`Цена ${p.name}`}
                      onBlur={(e) => {
                        const el = e.currentTarget
                        const v = Number(el.value)
                        if (el.value.trim() !== '' && v !== price) changePrice(p.id, v)
                        // неверный ввод (−5, 1e12, пусто) не остаётся в поле: показываем действующую цену
                        el.value = String(price)
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    />
                    <button onClick={() => changePrice(p.id, price + 1, true)} disabled={price >= hi} aria-label={`Дороже ${p.name}`}>
                      +
                    </button>
                  </span>
                  <span className="small muted">
                    закупка {rub(cost)} · наценка {Math.round(((price - cost) / cost) * 100)}%
                  </span>
                </div>
                <div className="pcard-row">
                  <span className="lbl">Заказ</span>
                  <span className="stepper">
                    <button onClick={() => bump(p.id, -10)} aria-label={`Меньше ${p.name}`}>
                      −
                    </button>
                    <input type="number" min={0} max={cap} placeholder="0" value={q} aria-label={`Заказать ${p.name}`} onChange={(e) => {
                      // только целые штуки и не больше, чем влезет на склад
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 6)
                      setOrder({ ...order, [p.id]: digits === '' ? '' : String(Math.min(cap, Number(digits))) })
                    }} />
                    <button onClick={() => bump(p.id, 10)} aria-label={`Больше ${p.name}`}>
                      +
                    </button>
                  </span>
                  {Number(q) > 0 && <span className="small">= {rub(Number(q) * cost)}</span>}
                </div>
              </article>
            )
          })}
          {rows.length === 0 && <p className="empty">Под фильтр не попал ни один товар</p>}
        </div>
      ) : (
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
                <th className="r">Прогноз/день</th>
                <th className="r">Хватит на</th>
                <th className="r">Сегодня</th>
                <th className="r">Заказать</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, stock, transit, f, cover, cost }) => {
                const price = store.prices[p.id]
                return (
                  <tr key={p.id}>
                    <td data-label="Товар">
                      <span className="tcell-name">
                        <ProductIcon id={p.id} size={22} />
                        {p.name}
                      </span>
                    </td>
                    <td className="r" data-label="Остаток">
                      {stock}
                    </td>
                    <td className="r" data-label="В пути">
                      {transit || '—'}
                    </td>
                    <td className="r" data-label="Закупка">
                      {rub(cost)}
                    </td>
                    <td className="r" data-label="Цена">
                      {rub(price)}
                    </td>
                    <td className="r" data-label="Наценка">
                      {Math.round(((price - cost) / cost) * 100)}%
                    </td>
                    <td className="r" data-label="Прогноз/день">
                      {num(f)}
                    </td>
                    <td className="r" data-label="Хватит на">
                      {stock === 0 ? <span className="neg">пусто</span> : `${num(cover)} дн.`}
                    </td>
                    <td className="r" data-label="Сегодня">
                      {store.todaySold[p.id] ?? 0}/{store.todayRequested[p.id] ?? 0}
                    </td>
                    <td className="r" data-label="Заказать">
                      <input className="qty-input" type="number" min={0} max={cap} placeholder="0" value={order[p.id] ?? ''} aria-label={`Заказать ${p.name} (таблица)`} onChange={(e) => setOrder({ ...order, [p.id]: e.target.value })} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="order-bar">
        <div>
          {lines.length ? (
            <>
              Заказ: {lines.length} поз., товар {rub(goods)} + доставка {rub(fee)} = <strong>{rub(goods + fee)}</strong>
              <span className={goods + fee > free ? 'neg' : 'muted'}> · свободно {rub(free)}</span>
            </>
          ) : (
            <span className="muted">Укажите, сколько заказать. Поставщик приедет сразу, оплата при приёмке. На полке помещается {cap} шт. каждого товара.</span>
          )}
        </div>
        <div className="row-actions">
          {lines.length > 0 && (
            <button className="gbtn" onClick={() => setOrder({})}>
              Очистить
            </button>
          )}
          <button className="gbtn green big" disabled={!lines.length} onClick={submit} data-tut="order">
            Заказать у поставщика
          </button>
        </div>
      </div>
    </div>
  )
}
