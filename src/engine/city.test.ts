import { describe, expect, it } from 'vitest'
import { resolveEvent } from './campaign'
import { buildDC, CITY_STORE_COST, DC_COST, DC_DAILY, maxStores, setSupplier, storeCost } from './city'
import { acceptDelivery, addRule, createGame, endDay, openStore, openStoreChecks, placeOrder, storeSites, takeLoan, unitCost, upgradeToShop } from './engine'
import { reconcile } from './reports'
import type { GameState } from './types'

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }

/** Сеть из 4 точек; главу 5 открываем напрямую — проверяем механику города, а не прохождение главы 4 */
function city(seed = 11): GameState {
  const g = createGame(seed)
  const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  acceptDelivery(g, d.deliveryId!, 'player')
  addRule(g, { name: 'Под прогноз', storeId: 's1', ...ROBOT })
  for (let i = 0; i < 120 && g.stores.length < 4; i++) {
    for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.fallback, true)
    endDay(g)
    if (g.stage === 'stall') upgradeToShop(g)
    else if (openStore(g, storeSites(g)[g.stores.length === 3 ? 1 : 0]).ok && g.stores.length === 2) addRule(g, { name: 'Сеть', storeId: '*', ...ROBOT })
  }
  expect(g.stores).toHaveLength(4)
  return g
}

const ok = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, row.label).toBe(true)
}

describe('глава 5: город', () => {
  const base = city()

  it('до главы 5 — не больше 4 точек, первые четыре по 45 000 ₽ как в версии 1', () => {
    const g = structuredClone(base)
    expect(maxStores(g)).toBe(4)
    expect(openStoreChecks(g).find((c) => c.label === 'Точек в сети')!.ok).toBe(false)
    expect(setSupplier(g, 'bulk').ok).toBe(false)
    expect(buildDC(g).ok).toBe(false)
    expect(g.ops.filter((o) => o.category === 'open_store').every((o) => o.amount === -45000)).toBe(true)
  })

  it('в главе 5 можно до 8 точек, пятая стоит 90 000 ₽', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 5
    expect(maxStores(g)).toBe(8)
    expect(storeCost(g)).toBe(CITY_STORE_COST)
    takeLoan(g, 150000)
    for (let i = 0; i < 10 && g.stores.length < 5; i++) {
      if (!openStore(g, 'yard').ok) endDay(g)
    }
    expect(g.stores).toHaveLength(5)
    expect(g.ops.filter((o) => o.category === 'open_store').at(-1)!.amount).toBe(-CITY_STORE_COST)
    ok(g)
  })

  it('оптовая база: закупка на 10% дешевле, поставки игрока и робота идут на день дольше', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 5
    const before = unitCost(g, 'water')
    expect(setSupplier(g, 'bulk').ok).toBe(true)
    expect(unitCost(g, 'water')).toBeLessThan(before)
    expect(Math.abs(unitCost(g, 'water') - before * 0.9)).toBeLessThanOrEqual(1)
    const st = g.stores.find((s) => s.stock.cheese < 150)!
    const o = placeOrder(g, st.id, [{ productId: 'cheese', qty: 1 }], { source: 'player' })
    expect(o.ok).toBe(true)
    expect(g.deliveries.find((d) => d.id === o.deliveryId)!.arriveDay).toBe(g.day + 1)
    endDay(g)
    const robot = g.deliveries.filter((d) => d.source === 'auto' && d.createdDay === g.day - 1)
    for (const d of robot) expect(d.arriveDay).toBe(d.createdDay + 2)
    ok(g)
  })

  it('РЦ: вложение, расход каждый день, бесплатная доставка, закупка ещё на 4% дешевле, опт без задержки', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 5
    setSupplier(g, 'bulk')
    const bulkCost = unitCost(g, 'milk')
    takeLoan(g, 150000)
    for (let i = 0; i < 30 && !g.campaign.dc; i++) if (!buildDC(g).ok) endDay(g)
    expect(g.campaign.dc).not.toBeNull()
    expect(g.ops.some((o) => o.category === 'dc' && o.amount === -DC_COST)).toBe(true)
    expect(unitCost(g, 'milk')).toBeLessThan(bulkCost)
    const st = g.stores.find((s) => s.stock.cheese < 150)!
    const o = placeOrder(g, st.id, [{ productId: 'cheese', qty: 1 }], { source: 'player' })
    expect(g.deliveries.find((d) => d.id === o.deliveryId)!).toMatchObject({ arriveDay: g.day, fee: 0 })
    endDay(g)
    expect(g.ops.filter((o) => o.category === 'dc' && o.day === g.day - 1 && o.amount === -DC_DAILY)).toHaveLength(1)
    ok(g)
  })
})
