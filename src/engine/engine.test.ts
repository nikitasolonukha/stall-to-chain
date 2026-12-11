import { describe, expect, it } from 'vitest'
import { OPEN_STORE, UPGRADE_SHOP } from './catalog'
import {
  acceptDelivery,
  addRule,
  availableCash,
  createGame,
  endDay,
  forecastOf,
  openStore,
  placeOrder,
  resetAdaptation,
  serveCustomer,
  setPrice,
  simulateDays,
  upgradeToShop,
  withdraw,
} from './engine'
import { reconcile, summarize } from './reports'
import type { GameState } from './types'

function allOk(state: GameState) {
  for (const row of reconcile(state)) expect(row.ok, `${row.label}: ждали ${row.expected}, получили ${row.actual}`).toBe(true)
}

function stockUp(state: GameState, storeId = 's1', qty = 30) {
  const r = placeOrder(state, storeId, [{ productId: 'water', qty }, { productId: 'bread', qty }], { source: 'player' })
  expect(r.ok).toBe(true)
  expect(acceptDelivery(state, r.deliveryId!, 'player').ok).toBe(true)
}

describe('поставка и продажа', () => {
  it('поставка увеличивает запас и уменьшает деньги', () => {
    const g = createGame(1)
    const cash0 = g.cash
    const r = placeOrder(g, 's1', [{ productId: 'water', qty: 20 }], { source: 'player' })
    expect(r.ok).toBe(true)
    // до приёмки деньги только зарезервированы
    expect(g.cash).toBe(cash0)
    expect(availableCash(g)).toBe(cash0 - 20 * 22 - 150)
    acceptDelivery(g, r.deliveryId!, 'player')
    expect(g.stores[0].stock.water).toBe(20)
    expect(g.cash).toBe(cash0 - 20 * 22 - 150)
    const purchase = g.ops.find((o) => o.type === 'purchase')!
    expect(purchase.lines[0]).toMatchObject({ productId: 'water', qty: 20, stockAfter: 20 })
    allOk(g)
  })

  it('продажа уменьшает запас и увеличивает деньги', () => {
    const g = createGame(2)
    stockUp(g)
    const store = g.stores[0]
    const customer = store.queue.find((c) => c.items.every((i) => i.productId === 'water' || i.productId === 'bread'))!
    expect(customer).toBeTruthy()
    const cash0 = g.cash
    const stock0 = { ...store.stock }
    serveCustomer(g, 's1', customer.id, 'player')
    const sale = g.ops[g.ops.length - 1]
    expect(sale.type).toBe('sale')
    expect(g.cash - cash0).toBe(sale.amount)
    for (const it of customer.items) expect(store.stock[it.productId]).toBe(stock0[it.productId] - it.qty)
    allOk(g)
  })

  it('нельзя продать товар, которого нет', () => {
    const g = createGame(3)
    const cash0 = g.cash
    serveCustomer(g, 's1', undefined, 'player')
    const op = g.ops[g.ops.length - 1]
    expect(op.type).toBe('missed')
    expect(op.amount).toBe(0)
    expect(op.lines).toHaveLength(0)
    expect(g.cash).toBe(cash0)
    expect(Object.values(g.stores[0].stock).every((q) => q === 0)).toBe(true)
  })

  it('заказ без денег не создаётся и объясняет причину', () => {
    const g = createGame(4)
    const r = placeOrder(g, 's1', [{ productId: 'milk', qty: 60 }, { productId: 'chips', qty: 60 }], { source: 'player' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/Не хватает денег/)
    expect(g.deliveries).toHaveLength(0)
  })

  it('заказ больше вместимости склада отклоняется', () => {
    const g = createGame(5)
    const r = placeOrder(g, 's1', [{ productId: 'gum', qty: 61 }], { source: 'player' })
    expect(r.ok).toBe(false)
  })
})

describe('деньги владельца', () => {
  it('вывод хранится отдельно и не путается с кассой', () => {
    const g = createGame(6)
    const r = withdraw(g, 1000)
    expect(r.ok).toBe(true)
    expect(g.ownerWallet).toBe(1000)
    expect(g.cash).toBe(4000)
    const s = summarize(g.ops, { fromDay: 1, toDay: 999, storeId: 'all' }, g.archive)
    expect(s.withdrawals).toBe(1000)
    expect(s.result).toBe(0) // вывод денег не расход бизнеса
    expect(withdraw(g, 999999).ok).toBe(false)
    allOk(g)
  })
})

describe('массовая симуляция и сверка', () => {
  it('90 дней с правилами, ростом и выводом денег — итоги сходятся с журналом', () => {
    const g = createGame(7)
    addRule(g, { name: 'Всё под прогноз', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 2 }, action: { kind: 'cover', days: 3 } })
    stockUp(g)
    simulateDays(g, 20)
    allOk(g)
    expect(g.ops.length).toBeGreaterThan(500)
    // ремонт требует запаса на первые дни магазина: копим, пока не хватит
    for (let i = 0; i < 20 && g.stage === 'stall'; i++) {
      if (!upgradeToShop(g).ok) simulateDays(g, 1)
    }
    expect(g.stage).toBe('shop')
    addRule(g, { name: 'Под прогноз в магазине', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 2 }, action: { kind: 'cover', days: 3 } })
    simulateDays(g, 40)
    withdraw(g, 5000)
    allOk(g)
    const before = g.opsMade
    const r = openStore(g)
    if (r.ok) {
      addRule(g, { name: 'Сеть', enabled: true, storeId: '*', productId: '*', trigger: { kind: 'cover_below', days: 2 }, action: { kind: 'cover', days: 3 } })
    }
    simulateDays(g, 30)
    expect(g.opsMade).toBeGreaterThan(before)
    allOk(g)
    // результат за всё время по формуле = движение денег + вывод владельцу
    const s = summarize(g.ops, { fromDay: 1, toDay: g.day, storeId: 'all' }, g.archive)
    expect(s.result).toBe(s.netCash + s.withdrawals)
    expect(g.cash + g.ownerWallet - g.initialCash).toBe(s.result)
  })

  it('одинаковые действия дают одинаковый результат (детерминированность)', () => {
    const run = () => {
      const g = createGame(42)
      stockUp(g)
      addRule(g, { name: 'Вода', enabled: true, storeId: 's1', productId: 'water', trigger: { kind: 'stock_below', units: 15 }, action: { kind: 'up_to', level: 50 } })
      simulateDays(g, 15)
      return [g.cash, g.ops.length, g.stores[0].stock.water]
    }
    expect(run()).toEqual(run())
  })

  it('состояние переживает сериализацию (как в IndexedDB)', () => {
    const g = createGame(8)
    stockUp(g)
    simulateDays(g, 5)
    const copy = structuredClone(g)
    const copyJson = JSON.parse(JSON.stringify(g)) as GameState
    endDay(g)
    endDay(copy)
    endDay(copyJson)
    expect(copy.cash).toBe(g.cash)
    expect(copyJson.cash).toBe(g.cash)
  })
})

describe('автоматизация', () => {
  it('правило заказывает при низком остатке и пишет журнал', () => {
    const g = createGame(9)
    const r = addRule(g, { name: 'Вода', enabled: true, storeId: 's1', productId: 'water', trigger: { kind: 'stock_below', units: 10 }, action: { kind: 'fixed', qty: 25 } })
    expect(r.ok).toBe(true)
    endDay(g)
    const entry = g.autoLog.find((e) => e.ruleId === r.ruleId)!
    expect(entry.result).toBe('ordered')
    expect(entry.qty).toBe(25)
    // утром поставка автоматически принята
    expect(g.stores[0].stock.water).toBe(25)
    const purchase = g.ops.find((o) => o.type === 'purchase' && o.source === 'auto')!
    expect(purchase.ruleIds).toContain(r.ruleId)
    allOk(g)
  })

  it('при нехватке денег правило заказывает сколько может или пропускает с причиной', () => {
    const g = createGame(10)
    withdraw(g, 4800)
    addRule(g, { name: 'Молоко', enabled: true, storeId: 's1', productId: 'milk', trigger: { kind: 'stock_below', units: 10 }, action: { kind: 'fixed', qty: 40 } })
    endDay(g)
    const e = g.autoLog[g.autoLog.length - 1]
    expect(e.result).toBe('skipped')
    expect(e.reason).toMatch(/не хватает денег/)
  })

  it('на ларьке разрешено только одно правило', () => {
    const g = createGame(11)
    const base = { name: 'x', enabled: true, storeId: 's1', productId: 'water', trigger: { kind: 'stock_below' as const, units: 5 }, action: { kind: 'fixed' as const, qty: 5 } }
    expect(addRule(g, base).ok).toBe(true)
    expect(addRule(g, base).ok).toBe(false)
  })
})

describe('адаптация', () => {
  it('прогноз движется к наблюдаемому спросу, не меняет прошлые операции и сбрасывается', () => {
    const g = createGame(12)
    stockUp(g)
    const initial = forecastOf(g, 's1', 'water').initial
    const opsSnapshot = JSON.stringify(g.ops)
    // без роботов склад пустеет, касса уходит в минус, и перемотка честно останавливается
    simulateDays(g, 25)
    const cell = forecastOf(g, 's1', 'water')
    expect(cell.samples).toBe(g.day - 1)
    expect(cell.samples).toBeGreaterThanOrEqual(10)
    expect(cell.value).not.toBe(initial)
    // прошлые операции те же
    expect(JSON.stringify(g.ops.slice(0, JSON.parse(opsSnapshot).length))).toBe(opsSnapshot)
    // спрос на жвачку падает со временем — прогноз ниже справочного
    expect(forecastOf(g, 's1', 'gum').value).toBeLessThan(forecastOf(g, 's1', 'gum').initial)
    const opsLen = g.ops.length
    resetAdaptation(g)
    expect(forecastOf(g, 's1', 'water').value).toBe(initial)
    expect(g.adaptation.history).toHaveLength(0)
    expect(g.ops.length).toBe(opsLen)
  })

  it('прогноз влияет на будущий автозаказ: после накопления данных объём меняется', () => {
    const g = createGame(13)
    addRule(g, { name: 'Под прогноз', enabled: true, storeId: 's1', productId: 'water', trigger: { kind: 'cover_below', days: 1.5 }, action: { kind: 'cover', days: 2 } })
    endDay(g)
    const first = g.autoLog.find((e) => e.result === 'ordered')!
    // прогноз уже обновлён днём без продаж, правило заказало ровно под него
    expect(first.qty).toBe(Math.ceil(first.forecast * 2))
    simulateDays(g, 20)
    const f = forecastOf(g, 's1', 'water').value
    const last = [...g.autoLog].reverse().find((e) => e.result === 'ordered')!
    expect(last.forecast).not.toBe(first.forecast)
    expect(f).not.toBe(forecastOf(g, 's1', 'water').initial)
  })

  it('цена влияет на будущий спрос', () => {
    const a = createGame(14)
    const b = createGame(14)
    setPrice(b, 's1', 'water', 85)
    endDay(a)
    endDay(b)
    const qa = a.stores[0].queue.flatMap((c) => c.items).filter((i) => i.productId === 'water').reduce((s, i) => s + i.qty, 0)
    const qb = b.stores[0].queue.flatMap((c) => c.items).filter((i) => i.productId === 'water').reduce((s, i) => s + i.qty, 0)
    expect(qb).toBeLessThan(qa)
  })
})

describe('развитие', () => {
  it('нельзя стать магазином без выполнения условий', () => {
    const g = createGame(15)
    expect(upgradeToShop(g).ok).toBe(false)
    expect(openStore(g).ok).toBe(false)
    expect(UPGRADE_SHOP.cost).toBeGreaterThan(0)
    expect(OPEN_STORE.cost).toBeGreaterThan(0)
  })
})
