import { describe, expect, it } from 'vitest'
import { dayVerdict, stuckAdvice } from './advice'
import { effectMult, resolveEvent } from './campaign'
import { acceptDelivery, addRule, createGame, endDay, placeOrder, priceBounds, setPrice } from './engine'
import { reconcile } from './reports'
import { makeStreetEvent } from './street'
import type { GameState } from './types'

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }
function start(seed = 5): GameState {
  const g = createGame(seed)
  const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  acceptDelivery(g, d.deliveryId!, 'player')
  addRule(g, { name: 'Под прогноз', storeId: 's1', ...ROBOT })
  return g
}
const ok = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, row.label).toBe(true)
}

describe('первые минуты: решения улицы', () => {
  it('первое решение — в первый же день: что выставить у входа', () => {
    const g = createGame(11)
    expect(g.campaign.events[0]?.kind).toBe('feature')
  })

  it('товар у входа: спрос с завтра +40% на 3 дня, рисуется на улице', () => {
    const g = start()
    const ev = g.campaign.events.find((e) => e.kind === 'feature')!
    const pick = ev.choices[0].id
    expect(resolveEvent(g, ev.uid, pick).ok).toBe(true)
    expect(effectMult(g, 's1', pick as never, g.day)).toBe(1)
    expect(effectMult(g, 's1', pick as never, g.day + 1)).toBeCloseTo(1.4)
    expect(effectMult(g, 's1', pick as never, g.day + 4)).toBe(1)
    expect(g.campaign.feature?.productId).toBe(pick)
  })

  it('просьба бабы Вали: цена ниже, а прибавка работает, только пока цена не выше обещанной', () => {
    const g = start()
    g.campaign.events = []
    g.day = 3
    let ev = makeStreetEvent(g, 'regular')!
    while (ev.who !== 'valya') {
      g.campaign.regulars[ev.who!] = { met: 1, yes: false }
      ev = makeStreetEvent(g, 'regular')!
    }
    g.campaign.events.push(ev)
    expect(resolveEvent(g, ev.uid, 'yes').ok).toBe(true)
    expect(g.stores[0].prices.milk).toBe(ev.qty)
    expect(effectMult(g, 's1', 'milk', g.day + 1)).toBeCloseTo(1.3)
    setPrice(g, 's1', 'milk', priceBounds('milk')[1])
    expect(effectMult(g, 's1', 'milk', g.day + 1)).toBe(1)
  })

  it('холодильник Саныча и столик у остановки — расходы через журнал', () => {
    const g = start()
    for (let i = 0; i < 3; i++) endDay(g)
    g.campaign.events = []
    g.campaign.regulars = { valya: { met: 1, yes: false }, tyoma: { met: 1, yes: false } }
    const ev = makeStreetEvent(g, 'regular')!
    expect(ev.who).toBe('sanych')
    g.campaign.events.push(ev)
    const cash = g.cash
    expect(resolveEvent(g, ev.uid, 'yes').ok).toBe(true)
    expect(g.cash).toBe(cash - 1500)
    const rush = makeStreetEvent(g, 'rush')!
    g.campaign.events.push(rush)
    expect(resolveEvent(g, rush.uid, 'buy').ok).toBe(true)
    expect(effectMult(g, 's1', 'water', g.day + 1)).toBeCloseTo(1.2 * 1.7)
    ok(g)
  })

  it('отказ ничего не меняет: спрос и деньги те же', () => {
    const a = start()
    const b = structuredClone(a)
    for (const ev of [...b.campaign.events]) resolveEvent(b, ev.uid, 'skip')
    for (let i = 0; i < 5; i++) {
      endDay(a)
      endDay(b)
    }
    expect(b.cash).toBe(a.cash)
  })
})

describe('понятные последствия', () => {
  it('итог дня — из журнала: лучший товар и что помешало', () => {
    const g = start()
    endDay(g)
    const v = dayVerdict(g, g.day - 1)!
    expect(v.helped).toMatch(/Больше всего заработали/)
    expect(v.tomorrow).toMatch(/^Завтра/)
  })

  it('жадные цены два дня подряд — причина и два выхода, один из них «цены к 100%»', () => {
    const g = start()
    for (const p of Object.keys(g.stores[0].prices)) setPrice(g, 's1', p as never, priceBounds(p as never)[1])
    for (let i = 0; i < 5; i++) endDay(g)
    const a = stuckAdvice(g)!
    expect(a.reason).toMatch(/цены/)
    expect(a.exits).toHaveLength(2)
    expect(a.exits[0].id).toBe('prices100')
  })

  it('обычная игра не «застревает»', () => {
    const g = start()
    for (let i = 0; i < 8; i++) endDay(g)
    expect(stuckAdvice(g)).toBeNull()
  })
})

describe('застрял на доставке', () => {
  it('рейтинг стоит — подсказка называет товар и точку, где теряются заказы', async () => {
    const { stuckAdvice } = await import('./advice')
    const g = createGame(4)
    for (let i = 0; i < 3; i++) endDay(g)
    g.campaign.chapter = 6
    g.campaign.chapterStart[6] = 1
    g.campaign.path = 'delivery'
    g.campaign.pathStores = ['s1']
    g.campaign.rating = 4
    g.campaign.days = g.campaign.days.map((d) => ({ ...d, result: 100, missed: 0 }))
    g.ops.push({ id: 99999, day: g.day, type: 'sale', storeId: 's1', source: 'auto', lines: [], amount: 0, missed: [{ productId: 'water', qty: 30 }] } as never)
    g.day += 14
    g.ops.at(-1)!.day = g.day
    const a = stuckAdvice(g)
    expect(a?.reason).toMatch(/Вода/)
    expect(a?.exits.map((e) => e.id)).toEqual(['robots', 'stock'])
  })
})

it('«Что выставить у входа?» не чаще раза в 4 дня (новичок жаловался на повторы)', async () => {
  const { createGame, endDay } = await import('./engine')
  const { resolveEvent } = await import('./campaign')
  for (const seed of [1, 2, 3, 4, 5]) {
    const g = createGame(seed)
    const days: number[] = []
    for (let i = 0; i < 20; i++) {
      for (const ev of [...g.campaign.events]) {
        if (ev.kind === 'feature') days.push(g.day)
        resolveEvent(g, ev.uid, ev.fallback)
      }
      endDay(g, 'player')
    }
    for (let i = 1; i < days.length; i++) expect(days[i] - days[i - 1], `зерно ${seed}: ${days.join(',')}`).toBeGreaterThanOrEqual(4)
  }
})
