import { describe, expect, it } from 'vitest'
import { LOAN_LIMIT, RESERVE_DAYS } from './catalog'
import {
  storeSites,
  acceptDelivery,
  addRule,
  availableCash,
  createGame,
  deposit,
  endDay,
  fixedCosts,
  nextStoreName,
  openStore,
  openStoreChecks,
  upgradeToShop,
  placeOrder,
  repayLoan,
  setPrice,
  simulateDays,
  takeLoan,
  upgradeChecks,
  withdraw,
} from './engine'
import { reconcile, summarize } from './reports'
import { extraDistrictSlot } from './city'
import type { GameState } from './types'

const allOk = (g: GameState) => {
  for (const row of reconcile(g)) expect(row.ok, `${row.label}: ждали ${row.expected}, получили ${row.actual}`).toBe(true)
}

describe('деньги: минус в кассе и выход из него', () => {
  it('робот не тратит резерв на аренду и зарплату', () => {
    const g = createGame(5)
    addRule(g, { name: 'Много', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'stock_below', units: 60 }, action: { kind: 'fixed', qty: 60 } })
    endDay(g)
    // после ночного автозаказа свободных денег остаётся не меньше резерва
    expect(availableCash(g)).toBeGreaterThanOrEqual(RESERVE_DAYS * fixedCosts(g) - 1)
    allOk(g)
  })

  it('перемотка останавливается в первый вечер, когда касса ушла в минус', () => {
    const g = createGame(7)
    withdraw(g, 5000) // пустой склад, пустая касса — аренда уведёт в минус в первый же вечер
    const r = simulateDays(g, 30)
    expect(r.ok).toBe(true)
    expect(g.day).toBe(2)
    expect(g.cash).toBeLessThan(0)
    expect(r.ok && r.message).toMatch(/остановлена/)
    expect(g.messages.at(-1)!.kind).toBe('bad')
  })

  it('владелец вкладывает деньги из кармана: касса выходит из минуса, сверка сходится, это не выручка', () => {
    const g = createGame(8)
    withdraw(g, 5000)
    endDay(g)
    expect(g.cash).toBeLessThan(0)
    expect(placeOrder(g, 's1', [{ productId: 'water', qty: 10 }], { source: 'player' }).ok).toBe(false)
    expect(deposit(g, 999999).ok).toBe(false)
    expect(deposit(g, 3000).ok).toBe(true)
    expect(g.ownerWallet).toBe(2000)
    expect(g.cash).toBeGreaterThan(0)
    const d = placeOrder(g, 's1', [{ productId: 'water', qty: 10 }], { source: 'player' })
    expect(d.ok).toBe(true)
    acceptDelivery(g, d.deliveryId!, 'player')
    const s = summarize(g.ops, { fromDay: 1, toDay: g.day, storeId: 'all' }, g.archive)
    expect(s.deposits).toBe(3000)
    expect(s.revenue).toBe(0)
    expect(s.result).toBe(s.netCash + s.withdrawals - s.deposits - s.loanNet)
    allOk(g)
  })

  it('кредит: лимит по этапу, проценты каждый вечер, погашение и сверка долга', () => {
    const g = createGame(9)
    expect(takeLoan(g, LOAN_LIMIT.stall + 1).ok).toBe(false)
    expect(takeLoan(g, 5000).ok).toBe(true)
    expect(g.loan).toBe(5000)
    const cash = g.cash
    endDay(g)
    const interest = g.ops.filter((o) => o.category === 'interest')
    expect(interest).toHaveLength(1)
    expect(interest[0].amount).toBe(-50)
    expect(g.cash).toBe(cash - 500 - 50)
    expect(repayLoan(g, 2000).ok).toBe(true)
    expect(g.loan).toBe(3000)
    expect(repayLoan(g, 99999).ok).toBe(true) // гасится не больше долга
    expect(g.loan).toBe(0)
    expect(repayLoan(g, 1).ok).toBe(false)
    const s = summarize(g.ops, { fromDay: 1, toDay: g.day, storeId: 'all' }, g.archive)
    expect(s.loanNet).toBe(0)
    expect(s.expenses.interest).toBe(50)
    expect(s.result).toBe(s.netCash + s.withdrawals - s.deposits - s.loanNet)
    allOk(g)
  })

  it('для перестройки нужны деньги на ремонт и запас на первые дни магазина', () => {
    const g = createGame(3)
    const money = upgradeChecks(g).find((c) => c.label.startsWith('Деньги'))!
    expect(Number(money.target.replace(/\D/g, ''))).toBeGreaterThan(20000)
  })

  it('пассивный игрок с роботом не уходит в минус за 30 дней', () => {
    const g = createGame(5)
    const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 20 })), { source: 'player' })
    acceptDelivery(g, d.deliveryId!, 'player')
    addRule(g, { name: 'Умный', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 1.5 }, action: { kind: 'cover', days: 2.5 } })
    simulateDays(g, 30)
    expect(g.ops.some((o) => o.cashAfter < 0)).toBe(false)
    allOk(g)
  })
})

describe('цены', () => {
  it('высокие цены отпугивают покупателей всей точки, и «всё на максимум» не выигрывает у рекомендованных', () => {
    const run = (k: number) => {
      const g = createGame(21)
      addRule(g, { name: 'Умный', enabled: true, storeId: 's1', productId: '*', trigger: { kind: 'cover_below', days: 1.5 }, action: { kind: 'cover', days: 2.5 } })
      for (const id of ['water', 'bread', 'milk', 'chips', 'gum']) setPrice(g, 's1', id, Math.floor(g.stores[0].prices[id] * k))
      const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 20 })), { source: 'player' })
      acceptDelivery(g, d.deliveryId!, 'player')
      simulateDays(g, 30)
      return summarize(g.ops, { fromDay: 1, toDay: g.day, storeId: 'all' }, g.archive).result
    }
    expect(run(2)).toBeLessThan(run(1))
  })
})

describe('развитие сети', () => {
  it('новую точку нельзя открыть сразу после предыдущей: «можно расти» не висит по кругу', () => {
    const g = createGame(1)
    const d = placeOrder(g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 20 })), { source: 'player' })
    acceptDelivery(g, d.deliveryId!, 'player')
    const smart = { enabled: true, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } }
    addRule(g, { name: 'Ларёк', storeId: 's1', ...smart })
    const opened: number[] = []
    for (let i = 0; i < 150 && g.stores.length < 4; i++) {
      endDay(g)
      if (g.stage === 'stall') upgradeToShop(g)
      else {
        const name = nextStoreName(g)
        if (openStore(g).ok) {
          if (!opened.length) addRule(g, { name: 'Сеть', storeId: '*', ...smart })
          opened.push(g.day)
          expect(g.stores.at(-1)!.name).toBe(name)
          // новая точка открывается не с пустыми полками: стартовый завоз на 2 дня
          expect(Object.values(g.stores.at(-1)!.stock).reduce((x, y) => x + y, 0)).toBeGreaterThan(0)
          // сразу после открытия следующая точка закрыта условием «дней работы последней точки»
          expect(openStoreChecks(g).find((c) => c.label.startsWith('Дней'))!.ok).toBe(false)
          expect(openStore(g).ok).toBe(false)
        }
      }
    }
    expect(g.stores).toHaveLength(4)
    for (let i = 1; i < opened.length; i++) expect(opened[i] - opened[i - 1]).toBeGreaterThanOrEqual(5)
    if (extraDistrictSlot(g)) {
      // все четыре во дворе, а глава 3 просит второй район: последнее место есть, но только в новом районе — без тупика
      for (let i = 0; i < 60 && !openStoreChecks(g).every((c) => c.ok); i++) endDay(g)
      const yard = openStore(g, 'yard')
      expect(!yard.ok && yard.error).toMatch(/новом районе/)
      expect(openStore(g, storeSites(g)[1]).ok).toBe(true)
      expect(nextStoreName(g)).toBeNull()
    } else expect(nextStoreName(g)).toBeNull()
    allOk(g)
  })
})
