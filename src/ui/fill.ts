// Заказ «под прогноз на 2 дня» одним нажатием — то же, что кнопка «Заполнить» на складе, сразу с заказом.
// Нужен первому шагу обучения: игрок видит товар на полке через несколько секунд, а не через четыре окна.

import { KIND_CONFIG } from '../engine/catalog'
import { deliveryFeeFor } from '../engine/city'
import { availableCash, availableProducts, capacity, forecastOf, getStore, inTransit, placeOrder, unitCost } from '../engine/engine'
import type { ActionResult, GameState } from '../engine/types'

export function quickOrder(g: GameState, storeId: string): ActionResult {
  const store = getStore(g, storeId)
  const cap = capacity(store)
  const want: { productId: string; qty: number; cost: number }[] = []
  for (const p of availableProducts(g)) {
    const stock = store.stock[p.id]
    const transit = inTransit(g, storeId, p.id)
    const f = forecastOf(g, storeId, p.id).value
    const need = Math.min(cap - stock - transit, Math.ceil(f * 2) - stock - transit)
    if (need > 0) want.push({ productId: p.id, qty: need, cost: unitCost(g, p.id) })
  }
  if (!want.length) return { ok: false, error: 'Товара хватает на 2 дня — заказывать нечего' }
  const k0 = KIND_CONFIG[store.kind]
  const fee = deliveryFeeFor(g, store, k0.deliveryFee)
  const total = want.reduce((s, w) => s + w.qty * w.cost, 0)
  // деньги на сегодняшнюю аренду и зарплату остаются в кассе
  const budget = availableCash(g) - fee - k0.rent - k0.salary
  const k = total > budget ? Math.max(0, budget) / total : 1
  const lines = want.map((w) => ({ productId: w.productId, qty: Math.floor(w.qty * k) })).filter((l) => l.qty > 0)
  if (!lines.length) return { ok: false, error: 'Не хватает денег даже на маленький заказ' }
  return placeOrder(g, storeId, lines, { source: 'player' })
}
