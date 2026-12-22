import { describe, expect, it } from 'vitest'
import { chapterTasks, checkChapter, effectMult, resolveEvent } from './campaign'
import { BRAND_DISCOUNT, choosePath, connectDelivery, COURIER_DAILY, launchBrand, PREMIUM_ELASTIC, raiseQuality, renovate } from './path'
import { CITIES, cityIncome, FINAL_VALUE, networkValue, openCity, upgradeCity } from './regions'
import { acceptDelivery, addRule, createGame, endDay, openStore, placeOrder, storeSites, takeLoan, trueDemand, unitCost, upgradeToShop } from './engine'
import { PRODUCT_BY_ID } from './catalog'
import { reconcile } from './reports'
import type { GameState } from './types'

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }

/** Сеть из 4 точек; нужную главу открываем напрямую — проверяем механику, а не прохождение прошлых глав */
function net(seed = 21): GameState {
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
  return g
}

const ok = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, row.label).toBe(true)
}

/** Денег на вложения: кредит банка — обычная операция журнала */
const fund = (g: GameState, amount: number) => takeLoan(g, Math.min(amount, 150000))

describe('глава 6: свой путь', () => {
  const base = net()

  it('путь выбирается один раз и только в главе 6', () => {
    const g = structuredClone(base)
    expect(choosePath(g, 'brand').ok).toBe(false)
    g.campaign.chapter = 6
    expect(chapterTasks(g, 6)[0].ok).toBe(false)
    expect(choosePath(g, 'brand').ok).toBe(true)
    expect(choosePath(g, 'premium').ok).toBe(false)
    expect(chapterTasks(g, 6)[0].ok).toBe(true)
  })

  it('своя марка: закупка категории дешевле, спрос сначала ниже, качество его поднимает', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 6
    choosePath(g, 'brand')
    fund(g, 150000)
    const cat = PRODUCT_BY_ID.water.category
    const before = unitCost(g, 'water')
    expect(launchBrand(g, cat).ok).toBe(true)
    expect(Math.abs(unitCost(g, 'water') - before * BRAND_DISCOUNT)).toBeLessThanOrEqual(1)
    const low = effectMult(g, 's1', 'water', g.day + 1)
    expect(raiseQuality(g).ok).toBe(true)
    expect(effectMult(g, 's1', 'water', g.day + 1)).toBeGreaterThan(low)
    endDay(g)
    ok(g)
  })

  it('доставка: подключённая точка получает покупателей, курьеры — расход каждый вечер, рейтинг 3–5', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 6
    choosePath(g, 'delivery')
    fund(g, 100000)
    const before = effectMult(g, 's1', 'bread', g.day + 1)
    expect(connectDelivery(g, 's1').ok).toBe(true)
    expect(effectMult(g, 's1', 'bread', g.day + 1)).toBeGreaterThan(before)
    endDay(g)
    expect(g.ops.filter((o) => o.category === 'service' && o.storeId === 's1' && o.amount === -COURIER_DAILY)).toHaveLength(1)
    expect(g.campaign.rating).toBeGreaterThanOrEqual(3)
    expect(g.campaign.rating).toBeLessThanOrEqual(5)
    ok(g)
  })

  it('премиум: после ремонта высокая цена отпугивает меньше', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 6
    choosePath(g, 'premium')
    fund(g, 100000)
    const st = g.stores[0]
    const p = PRODUCT_BY_ID.chips
    st.prices.chips = Math.round(p.basePrice * 1.3)
    const plain = trueDemand(st, p, 3)
    expect(renovate(g, st.id).ok).toBe(true)
    expect(st.premium).toBe(true)
    expect(trueDemand(st, p, 3)).toBeGreaterThan(plain)
    expect(PREMIUM_ELASTIC).toBeLessThan(1)
    endDay(g)
    ok(g)
  })
})

describe('глава 7: новые города и финал', () => {
  const base = net(33)

  it('филиал: вход — вложение, доход каждый вечер — операция журнала, расширение увеличивает доход', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 7
    expect(openCity(g, 'industrial', 'local').ok).toBe(false) // денег нет
    takeLoan(g, 150000)
    // накопим: перемотаем сеть, пока касса не позволит войти в самый дешёвый город
    for (let i = 0; i < 200 && g.cash < CITIES.industrial.cost * 1.6; i++) {
      for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.fallback, true)
      endDay(g)
    }
    expect(openCity(g, 'industrial', 'team').ok).toBe(true)
    endDay(g) // в день открытия дохода ещё нет
    expect(g.ops.some((o) => o.note?.startsWith('Прибыль филиала'))).toBe(false)
    const rev = g.totals.revenue
    endDay(g)
    const inc = g.ops.filter((o) => o.type === 'sale' && o.storeId === null && o.note?.startsWith('Прибыль филиала'))
    expect(inc).toHaveLength(1)
    expect(inc[0].amount).toBeGreaterThan(0)
    expect(g.totals.revenue - rev).toBeGreaterThanOrEqual(inc[0].amount)
    const lvl0 = cityIncome(g, 'industrial')
    expect(upgradeCity(g, 'industrial').ok).toBe(true)
    expect(cityIncome(g, 'industrial')).toBeGreaterThan(lvl0)
    ok(g)
  })

  it('финал: три города и стоимость сети 20 млн — глава 7 пройдена, игра продолжается', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 7
    g.campaign.cities = [
      { id: 'industrial', level: 0, manager: 'local', opened: 1, boostTo: 0 },
      { id: 'resort', level: 0, manager: 'local', opened: 1, boostTo: 0 },
      { id: 'capital', level: 0, manager: 'local', opened: 1, boostTo: 0 },
    ]
    expect(networkValue(g)).toBeLessThan(FINAL_VALUE)
    checkChapter(g)
    expect(g.campaign.chapter).toBe(7)
    g.campaign.cities.forEach((c) => (c.level = 2))
    // филиалы здесь поставлены напрямую (без вложений), стоимость сети растёт их доходом — день за днём
    for (let i = 0; i < 400 && g.campaign.chapter === 7; i++) endDay(g)
    expect(g.campaign.chapter).toBe(8)
    expect(g.campaign.justFinished).toContain(7)
    expect(g.campaign.achievements.final).toBeDefined()
    endDay(g)
    ok(g)
  })
})
