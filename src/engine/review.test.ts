// Ошибки, найденные независимым ревью ветки game-v2: на каждую — проверка, что она не вернётся
import { describe, expect, it } from 'vitest'
import { campaignMorning, recentSummary, resolveEvent } from './campaign'
import { buildDC, maxStores, robotsExtraDay } from './city'
import { acceptDelivery, addRule, availableCash, createGame, openStoreChecks, weekdayIndex, endDay, openStore, placeOrder, storeSites, takeLoan, upgradeToShop } from './engine'
import { makeIncident } from './incidents'
import { migrateSave } from './migrate'
import { buyLoyalty, buyoutCost, buyoutRival, RIVAL_OWNER, rivalNextMove, setStorePriceLevel, startRival } from './rival'
import { reconcile } from './reports'
import type { GameEvent, GameState } from './types'

const ROBOT = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }

function net(seed = 21, n = 4): GameState {
  const g = createGame(seed)
  const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  acceptDelivery(g, d.deliveryId!, 'player')
  addRule(g, { name: 'Под прогноз', storeId: 's1', ...ROBOT })
  for (let i = 0; i < 120 && g.stores.length < n; i++) {
    for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.fallback, true)
    endDay(g)
    if (g.stage === 'stall') upgradeToShop(g)
    else if (openStore(g, storeSites(g)[g.stores.length === 3 ? 1 : 0]).ok && g.stores.length === 2) addRule(g, { name: 'Сеть', storeId: '*', ...ROBOT })
  }
  return g
}
const base = net()
const ok = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, row.label).toBe(true)
}
const day = (g: GameState) => {
  for (const ev of [...g.campaign.events]) resolveEvent(g, ev.uid, ev.fallback, true)
  endDay(g)
}
/** Глава 4 и открытый конкурент */
function withRival(): GameState {
  const g = structuredClone(base)
  g.campaign.chapter = 4
  startRival(g)
  while (g.day < g.campaign.rival!.opens) day(g)
  return g
}
const push = (g: GameState, ev: GameEvent | null) => {
  expect(ev).not.toBeNull()
  g.campaign.events.push(ev!)
  return ev!
}

describe('ревью: деньги', () => {
  it('выкуп конкурента отключает карту лояльности, после него карту не купить', () => {
    const g = withRival()
    takeLoan(g, 150000)
    takeLoan(g, 150000)
    expect(buyLoyalty(g).ok).toBe(true)
    // накопить на выкуп: несколько дней торговли
    while (g.cash < 200000 + 2 * g.campaign.rival!.budget + 1000 && g.day < 400) day(g)
    const r = buyoutRival(g)
    expect(r.ok ? '' : r.error).toBe('')
    expect(g.campaign.rival!.loyalty).toBe(false)
    const before = g.ops.length
    day(g)
    expect(g.ops.slice(before).some((o) => o.note?.startsWith('Карта лояльности'))).toBe(false)
    expect(buyLoyalty(g).ok).toBe(false)
    ok(g)
  })

  it('карту не купить до открытия конкурента', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 4
    startRival(g)
    takeLoan(g, 150000)
    expect(buyLoyalty(g).ok).toBe(false)
  })

  it('итог дня учитывает вечерние деньги: РЦ, карту, штрафы', () => {
    const g = withRival()
    g.campaign.chapter = 5
    takeLoan(g, 150000)
    takeLoan(g, 150000)
    expect(buildDC(g).ok).toBe(true)
    expect(buyLoyalty(g).ok).toBe(true)
    for (let i = 0; i < 3; i++) {
      const d = g.day
      day(g)
      const rec = g.campaign.days.find((x) => x.day === d)!
      expect(rec.result).toBe(recentSummary(g, d, d).result)
    }
    ok(g)
  })

  it('витрину в одну точку второй раз не предложат и не продадут', () => {
    const g = withRival()
    takeLoan(g, 50000)
    const ev = push(g, makeIncident(g, 'heat'))
    expect(resolveEvent(g, ev.uid, 'showcase').ok).toBe(true)
    const again = push(g, makeIncident(g, 'heat'))
    expect(again.storeId).toBe(ev.storeId)
    expect(again.choices.some((c) => c.id === 'showcase')).toBe(false)
    expect(resolveEvent(g, again.uid, 'showcase').ok).toBe(false)
    expect(g.campaign.perks.filter((p) => p.id === 'showcase')).toHaveLength(1)
    ok(g)
  })

  it('договор «на 30 дней» действует ровно 30 дней', () => {
    const g = withRival()
    takeLoan(g, 50000)
    const ev = push(g, makeIncident(g, 'contract'))
    const d = g.day
    expect(resolveEvent(g, ev.uid, 'sign').ok).toBe(true)
    expect(g.campaign.discounts.at(-1)!.to - d + 1).toBe(30)
  })
})

describe('ревью: двойные нажатия и пределы', () => {
  it('«Роботам запас +1 день» не поднимает запас выше 6 дней и не трогает выключенных роботов', () => {
    const g = structuredClone(base)
    addRule(g, { name: 'Выключен', storeId: 's1', ...ROBOT, enabled: false })
    for (let i = 0; i < 1000; i++) robotsExtraDay(g)
    for (const r of g.rules) {
      if (r.action.kind !== 'cover') continue
      if (r.enabled) expect(r.action.days).toBeLessThanOrEqual(6)
      else expect(r.action.days).toBe(2.5)
    }
  })

  it('цель «принять предложение» не выполняется сама: вариант по умолчанию и отказ не считаются', () => {
    const g = withRival()
    takeLoan(g, 50000)
    const a = push(g, makeIncident(g, 'inspection'))
    resolveEvent(g, a.uid, a.fallback, true)
    expect(g.campaign.decisions.at(-1)!.active).toBe(false)
    const b = push(g, makeIncident(g, 'contract'))
    resolveEvent(g, b.uid, 'skip')
    expect(g.campaign.decisions.at(-1)!.active).toBe(false)
    const c = push(g, makeIncident(g, 'contract'))
    resolveEvent(g, c.uid, 'sign')
    expect(g.campaign.decisions.at(-1)!.active).toBe(true)
  })

  it('событие решается один раз: повторный выбор не списывает деньги', () => {
    const g = withRival()
    takeLoan(g, 50000)
    const ev = push(g, makeIncident(g, 'contract'))
    expect(resolveEvent(g, ev.uid, 'sign').ok).toBe(true)
    const cash = g.cash
    for (let i = 0; i < 100; i++) expect(resolveEvent(g, ev.uid, 'sign').ok).toBe(false)
    expect(g.cash).toBe(cash)
  })
})

describe('тупик: выкуп при полном лимите точек', () => {
  it('выкупленная точка не занимает место под свою — во втором районе открыть можно', () => {
    const g = net(21, 3)
    g.campaign.chapter = 4
    startRival(g)
    while (g.day < g.campaign.rival!.opens) day(g)
    g.campaign.chapter = 3
    expect(g.stores.length).toBe(3)
    const before = maxStores(g)
    while (availableCash(g) < buyoutCost(g)) day(g)
    expect(buyoutRival(g).ok).toBe(true)
    expect(g.stores.length).toBe(4)
    expect(maxStores(g)).toBe(before + 1)
    expect(openStoreChecks(g).find((c) => c.label === 'Точек в сети')!.ok).toBe(true)
    ok(g)
  })
})

describe('характер конкурента', () => {
  it('накануне хода он предупреждает, и ход совпадает с предсказанием', () => {
    const g = withRival()
    setStorePriceLevel(g, g.campaign.rival!.storeId, 0.85) // игрок сбивает цены — он ответит
    let checked = 0
    for (let i = 0; i < 28; i++) {
      const m = rivalNextMove(g)
      const wd = weekdayIndex(g.day)
      const before = g.campaign.rival!.priceIdx
      day(g)
      if (wd === 6 && m) {
        expect(g.campaign.rival!.priceIdx).toBe(m.priceIdx)
        if (m.priceIdx !== before) checked++
      }
      if (wd === 5 && m && m.priceIdx !== before) expect(g.messages.some((x) => x.text.includes(RIVAL_OWNER))).toBe(true)
    }
    expect(checked).toBeGreaterThan(0)
  })
})

describe('касса в минусе', () => {
  it('отказаться от события можно и с минусом в кассе, платный вариант — нет', () => {
    const g = createGame(5)
    const ev = g.campaign.events[0]
    expect(ev).toBeDefined()
    g.cash = -500 // как после аренды при пустой кассе
    const paid = ev.choices.find((ch) => ch.id !== 'skip' && (ch.cost ?? ev.cost ?? 0) > 0)
    if (paid) expect(resolveEvent(g, ev.uid, paid.id).ok).toBe(false)
    expect(resolveEvent(g, ev.uid, 'skip').ok).toBe(true)
  })
})

describe('ревью: сохранения и перемотка', () => {
  it('сохранение ранней сборки версии 2 в главе 4 без конкурента получает конкурента', () => {
    const g = structuredClone(base) as GameState & { schema?: number }
    g.campaign.chapter = 4
    ;(g.campaign as { rival?: unknown }).rival = undefined
    migrateSave(g, 'x')
    expect(g.campaign.rival).not.toBeNull()
  })

  it('в свободной игре событие не останавливает перемотку', () => {
    const g = structuredClone(base)
    g.campaign.chapter = 8
    g.campaign.nextEventDay = g.day
    g.campaign.events = []
    g.campaign.stop = null
    for (let i = 0; i < 20 && !g.campaign.events.length; i++) {
      g.campaign.nextEventDay = g.day
      campaignMorning(g)
      if (!g.campaign.events.length) g.day++
    }
    expect(g.campaign.events.length).toBe(1)
    expect(g.campaign.stop).toBeNull()
  })
})
