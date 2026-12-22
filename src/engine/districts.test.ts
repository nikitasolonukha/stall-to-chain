import { describe, expect, it } from 'vitest'
import { DISTRICTS, PRODUCT_BY_ID } from './catalog'
import { chapterTasks } from './campaign'
import { acceptDelivery, addRule, createGame, endDay, fixedCosts, openStore, placeOrder, rentOf, storeSites, trueDemand, upgradeToShop } from './engine'
import { reconcile } from './reports'
import type { GameState, StoreState } from './types'

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }

/** Магазин, который проработал месяц: вторая точка ещё не открыта */
function readyForStore(seed = 2026): GameState {
  const g = createGame(seed)
  const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  acceptDelivery(g, d.deliveryId!, 'player')
  addRule(g, { name: 'Под прогноз', storeId: 's1', ...ROBOT })
  for (let i = 0; i < 80; i++) {
    endDay(g)
    if (g.stage === 'stall') upgradeToShop(g)
    if (g.stage === 'shop' && g.day > 30) break
  }
  return g
}

describe('районы точек', () => {
  it('двор считает спрос ровно как точка версии 1', () => {
    const g = createGame(1)
    const s = g.stores[0]
    const legacy = { ...s, district: undefined } as StoreState
    for (const id of ['water', 'bread', 'milk']) {
      for (const day of [3, 6, 7]) expect(trueDemand(s, PRODUCT_BY_ID[id], day)).toBe(trueDemand(legacy, PRODUCT_BY_ID[id], day))
    }
    expect(rentOf(s)).toBe(500)
  })

  it('участков три: двор всегда, два района зависят от зерна и номера точки', () => {
    const g = createGame(5)
    const a = storeSites(g)
    expect(a).toHaveLength(3)
    expect(a[0]).toBe('yard')
    expect(new Set(a).size).toBe(3)
    expect(storeSites(g)).toEqual(a)
    const seen = new Set<string>()
    for (let seed = 1; seed < 40; seed++) for (const d of storeSites(createGame(seed)).slice(1)) seen.add(d)
    expect([...seen].sort()).toEqual(['office', 'sleep', 'station', 'uni'])
  })

  it('районы различаются: аренда, будни и выходные, категории', () => {
    const g = createGame(2)
    const base = g.stores[0]
    const make = (district: StoreState['district']) => ({ ...base, kind: 'shop' as const, district })
    const saturday = 6
    const tuesday = 2
    const energy = PRODUCT_BY_ID.energy
    const bread = PRODUCT_BY_ID.bread
    // университет: энергетики в будни, пусто в выходные
    expect(trueDemand(make('uni'), energy, tuesday)).toBeGreaterThan(trueDemand(make('yard'), energy, tuesday) * 1.8)
    expect(trueDemand(make('uni'), energy, saturday)).toBeLessThan(trueDemand(make('uni'), energy, tuesday) * 0.5)
    // спальный: хлеб в выходные
    expect(trueDemand(make('sleep'), bread, saturday)).toBeGreaterThan(trueDemand(make('yard'), bread, saturday) * 1.6)
    // вокзал дороже по аренде, спальный дешевле
    expect(rentOf(make('station'))).toBe(2400)
    expect(rentOf(make('sleep'))).toBe(1125)
    expect(DISTRICTS.office.elastic).toBeLessThan(1)
  })

  it('точка открывается только на предложенном участке, аренда идёт в расходы, сверка сходится', () => {
    const g = readyForStore()
    for (let i = 0; i < 30 && !openStoreReady(g); i++) endDay(g)
    const sites = storeSites(g)
    const notOffered = (['station', 'sleep', 'uni', 'office'] as const).find((d) => !sites.includes(d))!
    expect(openStore(g, notOffered).ok).toBe(false)
    const before = fixedCosts(g)
    const r = openStore(g, sites[1])
    expect(r.ok).toBe(true)
    const st = g.stores.at(-1)!
    expect(st.district).toBe(sites[1])
    expect(st.name).toContain(DISTRICTS[sites[1]].place!)
    expect(fixedCosts(g) - before).toBe(rentOf(st) + 1200)
    endDay(g)
    const rent = g.ops.filter((o) => o.category === 'rent' && o.storeId === st.id)
    expect(rent.at(-1)!.amount).toBe(-rentOf(st))
    // глава 3 требует точки хотя бы в двух районах
    expect(chapterTasks(g, 3).find((t) => t.label.startsWith('Районов'))!.ok).toBe(true)
    for (const row of reconcile(g)) expect(row.ok, row.label).toBe(true)
  })
})

function openStoreReady(g: GameState): boolean {
  const copy = structuredClone(g)
  return openStore(copy, 'yard').ok
}
