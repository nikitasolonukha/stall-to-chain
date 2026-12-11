import { describe, expect, it } from 'vitest'
import { addRule, createGame, deposit, JOURNAL_DAYS, openStore, simulateDays, takeLoan, upgradeToShop, withdraw } from './engine'
import { dailySeries, reconcile, summarize } from './reports'

describe('журнал сворачивается и сверка продолжает сходиться', () => {
  it('300 дней: подробно хранятся только последние дни, итоги за всё время совпадают с кассой', () => {
    const g = createGame(7)
    addRule(g, { name: 'Под прогноз', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 2 }, action: { kind: 'cover', days: 3 } })
    for (let i = 0; i < 30; i++) {
      simulateDays(g, 10)
      if (g.stage === 'stall') upgradeToShop(g)
      else openStore(g)
      if (i === 5) withdraw(g, 1000)
      if (i === 7) deposit(g, 500)
      if (i === 9) takeLoan(g, 2000)
    }
    expect(g.day).toBeGreaterThan(250)
    // журнал не растёт бесконечно
    expect(Math.min(...g.ops.map((o) => o.day))).toBeGreaterThanOrEqual(g.day - JOURNAL_DAYS)
    expect(g.archive.length).toBeGreaterThan(200)
    expect(g.opsMade).toBeGreaterThan(g.ops.length * 3)
    // все печати сверки, включая архив
    for (const r of reconcile(g)) expect(r.ok, `${r.label}: ${r.expected} ≠ ${r.actual}`).toBe(true)
    const s = summarize(g.ops, { fromDay: 1, toDay: g.day, storeId: 'all' }, g.archive)
    expect(s.result).toBe(g.cash - g.initialCash + s.withdrawals - s.deposits - g.loan)
    expect(s.opsCount).toBe(g.opsMade)
    // итоги по точкам и по компании складываются в общий итог
    const parts = [...g.stores.map((st) => st.id)].reduce((t, id) => t + summarize(g.ops, { fromDay: 1, toDay: g.day, storeId: id }, g.archive).revenue, 0)
    expect(parts).toBe(s.revenue)
    // график за всё время: по дню на точку, касса последнего дня = касса игры
    const series = dailySeries(g)
    expect(series[0].day).toBe(1)
    expect(series[series.length - 1].cashEnd).toBe(g.cash)
  })

  it('сохранение остаётся небольшим на долгой игре в сети', () => {
    const g = createGame(3)
    addRule(g, { name: 'Под прогноз', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 2 }, action: { kind: 'cover', days: 3 } })
    for (let i = 0; i < 60; i++) {
      simulateDays(g, 10)
      if (g.stage === 'stall') upgradeToShop(g)
      else openStore(g)
    }
    expect(g.stores.length).toBe(4)
    // чеки свёрнутых дней store.ts выгружает в отдельный архив IndexedDB до записи состояния
    const archived = g.pendingArchive.length
    expect(archived).toBeGreaterThan(0)
    g.pendingArchive = []
    const size = JSON.stringify(g).length
    expect(size).toBeLessThan(15_000_000)
  })
})

describe('перемотка при минусе в кассе', () => {
  it('не запускается, пока касса в минусе, и после пополнения снова работает', () => {
    const g = createGame(5)
    withdraw(g, g.cash)
    const r1 = simulateDays(g, 120)
    expect(r1.ok).toBe(true)
    expect(g.cash).toBeLessThan(0)
    const day = g.day
    const r2 = simulateDays(g, 120)
    expect(r2.ok).toBe(false)
    expect(g.day).toBe(day)
    deposit(g, 5000)
    expect(simulateDays(g, 1).ok).toBe(true)
  })
})
