import { describe, expect, it } from 'vitest'
import { checkChapter, effectMult, resolveEvent } from './campaign'
import { makeIncident } from './incidents'
import { procurementMult as contractMult } from './city'
import { buyLoyalty, LOYALTY_COST, rivalActive, rivalMult, setStorePriceLevel, startRival } from './rival'
import { acceptDelivery, addRule, takeLoan, withdraw, createGame, endDay, openStore, placeOrder, storeSites, unitCost, upgradeToShop } from './engine'
import { reconcile } from './reports'
import type { GameState } from './types'
import { PRODUCTS } from './catalog'

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }

/** Сеть из 4 точек в двух районах, глава 4 только началась */
function chapter4(seed = 2026): GameState {
  const g = createGame(seed)
  const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  acceptDelivery(g, d.deliveryId!, 'player')
  addRule(g, { name: 'Под прогноз', storeId: 's1', ...ROBOT })
  for (let i = 0; i < 120 && g.campaign.chapter < 4; i++) {
    for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.fallback, true)
    endDay(g)
    if (g.stage === 'stall') upgradeToShop(g)
    else if (g.stores.length < 4) {
      const sites = storeSites(g)
      if (openStore(g, g.stores.length === 3 ? sites[1] : 'yard').ok && g.stores.length === 2) addRule(g, { name: 'Сеть', storeId: '*', ...ROBOT })
    }
  }
  expect(g.campaign.chapter).toBe(4)
  return g
}

const ok = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, row.label).toBe(true)
}

describe('глава 4: конкурент', () => {
  const base = chapter4()

  it('конкурент объявлен у самой выручки, через 3 дня отбирает долю только по своим товарам', () => {
    const g = structuredClone(base)
    const r = g.campaign.rival!
    expect(r).not.toBeNull()
    expect(r.opens).toBe(r.announced + 3)
    expect(rivalActive(g)).toBeNull()
    expect(rivalMult(g, r.storeId, 'water', g.day)).toBe(1)
    const open = r.opens
    expect(rivalMult(g, r.storeId, 'water', open)).toBeLessThan(0.65)
    expect(rivalMult(g, r.storeId, 'cheese', open)).toBe(1)
    const other = g.stores.find((s) => s.id !== r.storeId)!
    expect(rivalMult(g, other.id, 'water', open)).toBe(1)
  })

  it('цены ниже и карта лояльности уменьшают его долю; карта — вложение и процент каждый вечер', () => {
    const g = structuredClone(base)
    const r = g.campaign.rival!
    const day = r.opens
    const before = rivalMult(g, r.storeId, 'water', day)
    setStorePriceLevel(g, r.storeId, 0.9)
    const cheaper = rivalMult(g, r.storeId, 'water', day)
    expect(cheaper).toBeGreaterThan(before)
    // карту запускают, когда он уже открылся
    expect(buyLoyalty(g).ok).toBe(false)
    while (g.day < r.opens) endDay(g)
    const cash = g.cash
    expect(buyLoyalty(g).ok).toBe(true)
    expect(g.cash).toBe(cash - LOYALTY_COST)
    expect(rivalMult(g, r.storeId, 'water', day)).toBeGreaterThan(cheaper)
    endDay(g)
    expect(g.ops.some((o) => o.category === 'service' && o.note?.startsWith('Карта лояльности'))).toBe(true)
    ok(g)
  })

  it('ценовая война: при низких ценах конкурент рано или поздно закрывается; глава 4 засчитывается', () => {
    const g = structuredClone(base)
    const r = g.campaign.rival!
    setStorePriceLevel(g, r.storeId, 0.8)
    buyLoyalty(g)
    for (let i = 0; i < 90 && !g.campaign.rival!.closed && g.campaign.rival!.streak < 7; i++) {
      for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.fallback, true)
      endDay(g)
    }
    const rv = g.campaign.rival!
    expect(rv.closed !== null || rv.streak >= 7).toBe(true)
    ok(g)
  })

  it('без ответа конкурент не закрывается сам за месяц', () => {
    const g = structuredClone(base)
    for (let i = 0; i < 30; i++) {
      for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.fallback, true)
      endDay(g)
    }
    expect(g.campaign.rival!.closed).toBeNull()
    expect(g.campaign.rival!.streak).toBeLessThan(7)
    ok(g)
  })

  it('повторный старт не создаёт второго конкурента; переход главы идёт один раз', () => {
    const g = structuredClone(base)
    const r = g.campaign.rival
    startRival(g)
    expect(g.campaign.rival).toBe(r)
    checkChapter(g)
    expect(g.campaign.chapter).toBe(4)
  })
})

describe('глава 4: события с последствиями', () => {
  const base = chapter4(77)

  const run = (kind: Parameters<typeof makeIncident>[1], choice: string) => {
    const g = structuredClone(base)
    takeLoan(g, 50000)
    g.campaign.events = []
    const ev = makeIncident(g, kind)
    expect(ev, kind).not.toBeNull()
    g.campaign.events.push(ev!)
    const r = resolveEvent(g, ev!.uid, choice)
    expect(r.ok, `${kind}/${choice}: ${r.ok ? "" : r.error}`).toBe(true)
    return { g, ev: ev! }
  }

  it('каждый вариант каждого события проходит через журнал и сверку', () => {
    const all: [Parameters<typeof makeIncident>[1], string[]][] = [
      ['heat', ['stock', 'showcase', 'skip']],
      ['fridge', ['urgent', 'normal', 'new']],
      ['inspection', ['prepare', 'risk']],
      ['supply', ['express', 'wait']],
      ['holiday', ['decor', 'skip']],
      ['contract', ['sign', 'skip']],
    ]
    for (const [kind, choices] of all) {
      for (const choice of choices) {
        const { g } = run(kind, choice)
        for (let i = 0; i < 5; i++) endDay(g)
        ok(g)
      }
    }
  })

  it('сломанный холодильник: обычный ремонт — 3 дня без молочного, новый — навсегда +5%', () => {
    const slow = run('fridge', 'normal')
    const st = slow.ev.storeId
    expect(effectMult(slow.g, st, 'milk', slow.g.day + 1)).toBe(0)
    expect(effectMult(slow.g, st, 'milk', slow.g.day + 4)).toBeGreaterThan(0)
    const fresh = run('fridge', 'new')
    expect(effectMult(fresh.g, st, 'milk', fresh.g.day + 100)).toBeCloseTo(1.05 * effectMult(base, st, 'milk', fresh.g.day + 100), 5)
  })

  it('договор: закупка категории на 10% дешевле 30 дней', () => {
    const { g, ev } = run('contract', 'sign')
    const p = PRODUCTS.find((x) => x.category === ev.productId)!.id
    expect(contractMult(g, p)).toBe(0.9)
    expect(unitCost(g, p)).toBeLessThan(unitCost(base, p))
    for (let i = 0; i < 31; i++) endDay(g)
    expect(contractMult(g, p)).toBe(1)
    expect(ev.productId).toBeDefined()
  })

  it('срыв поставки: завтрашний заказ в точку приезжает на день позже', () => {
    const { g, ev } = run('supply', 'wait')
    // любая поставка, которая должна приехать завтра (робот уже заказал или заказываем сами)
    const st = g.stores.find((s) => s.id === ev.storeId)!
    const pid = (['cheese', 'apples', 'soap', 'pizza', 'eggs', 'bread'] as const).find((id) => st.stock[id] < 150)!
    const o = placeOrder(g, ev.storeId, [{ productId: pid, qty: 1 }], { source: 'player', arriveDay: g.day + 1 })
    expect(o.ok, o.ok ? "" : o.error).toBe(true)
    endDay(g)
    expect(g.deliveries.find((d) => d.id === o.deliveryId)!.arriveDay).toBe(g.day + 1)
  })

  it('без решения вечером срабатывает вариант по умолчанию, даже если денег не хватает', () => {
    const g = structuredClone(base)
    g.campaign.events = []
    const ev = makeIncident(g, 'fridge')!
    g.campaign.events.push(ev)
    withdraw(g, Math.max(0, g.cash - 100))
    endDay(g)
    expect(g.campaign.events.find((e) => e.uid === ev.uid)).toBeUndefined()
    expect(g.campaign.decisions.at(-1)!.choice).toBe('normal')
    ok(g)
  })
})
