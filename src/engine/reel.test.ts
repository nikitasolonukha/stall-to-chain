import { describe, expect, it } from 'vitest'
import { PRODUCTS } from './catalog'
import { acceptDelivery, addRule, createGame, endDay, openStore, placeOrder, priceBounds, setPrice, upgradeToShop } from './engine'
import { reconcile } from './reports'

// Стартовый путь из рилса (выход 24.12): зерно 2026, один робот «под прогноз», рост при первой возможности.
// Всё новое в игре добавляется так, чтобы этот путь не сдвинулся ни на день и ни на рубль.
// Если тест упал — новая механика влезла в начало игры; менять цифры здесь можно только с согласия владельца.

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }

describe('путь из рилса', () => {
  it('магазин на 18-й день, точки на 32, 37 и 42-й', () => {
    const g = createGame(2026)
    const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
    acceptDelivery(g, d.deliveryId!, 'player')
    addRule(g, { name: 'Под прогноз', storeId: 's1', ...ROBOT })
    const days: number[] = []
    for (let i = 0; i < 150 && days.length < 4; i++) {
      endDay(g)
      if (g.stage === 'stall') {
        if (upgradeToShop(g).ok) days.push(g.day)
      } else if (openStore(g).ok) {
        days.push(g.day)
        if (days.length === 2) addRule(g, { name: 'Сеть', storeId: '*', ...ROBOT })
      }
    }
    expect(days).toEqual([18, 32, 37, 42])
    expect(g.cash).toBe(56920)
    expect(reconcile(g).every((r) => r.ok)).toBe(true)
  })

  it('цены ×2 отпугивают поток: около 11 покупателей в день вместо 52', () => {
    const queues = (mult: 1 | 2) => {
      const g = createGame(2026)
      for (const p of PRODUCTS.filter((x) => x.unlock === 'stall')) setPrice(g, 's1', p.id, mult === 2 ? priceBounds(p.id)[1] : p.basePrice)
      const q: number[] = []
      for (let i = 0; i < 14; i++) {
        endDay(g)
        q.push(g.stores[0].queue.length)
      }
      return q
    }
    const base = queues(1)
    const double = queues(2)
    expect(base).toEqual([49, 49, 58, 56, 59, 61, 49, 48, 50, 45, 41, 58, 55, 52])
    expect(double).toEqual([13, 10, 9, 12, 12, 11, 8, 9, 12, 10, 10, 19, 13, 7])
    const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
    expect(Math.round(avg(base))).toBe(52)
    expect(Math.round(avg(double))).toBe(11)
  })
})
