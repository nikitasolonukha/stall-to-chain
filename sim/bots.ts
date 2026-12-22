// Боты для замеров баланса. Каждый бот играет через те же функции движка, что и интерфейс,
// и сообщает харнессу, сколько реального времени заняло каждое действие.
// Модель времени (секунды реального времени игрока):
//   живой день: ×1 — 120, ×2 — 60, ×4 — 30;
//   перемотка: 3 с на запуск (окно, число дней, кнопка);
//   решение (цена, правило, рост, кредит, выбор в событии): 20 с;
//   рутина (ручной заказ, приёмка, «Закрыть день»): 6 с.

import { PRODUCTS } from '../src/engine/catalog'
import {
  acceptDelivery,
  addRule,
  availableCash,
  availableProducts,
  createGame,
  endDay,
  forecastOf,
  openStore,
  openStoreChecks,
  openStoreNeed,
  placeOrder,
  priceBounds,
  setPrice,
  simulateDays,
  takeLoan,
  upgradeChecks,
  upgradeNeed,
  upgradeToShop,
  repayLoan,
  loanLimit,
  capacity,
} from '../src/engine/engine'
import { reconcile } from '../src/engine/reports'
import type { GameState } from '../src/engine/types'

export const T = { day: { 1: 120, 2: 60, 4: 30 } as Record<number, number>, rewind: 3, decision: 20, routine: 6 }

export interface Milestone {
  key: string
  day: number
  sec: number
}

export class Run {
  g: GameState
  sec = 0
  decisions: number[] = [] // секунда каждого решения
  routine = 0
  milestones: Milestone[] = []
  bankrupt = 0
  stuck = false
  constructor(seed: number) {
    this.g = createGame(seed)
  }
  decide(n = 1) {
    for (let i = 0; i < n; i++) {
      this.sec += T.decision
      this.decisions.push(this.sec)
    }
  }
  chore(n = 1) {
    this.sec += T.routine * n
    this.routine += n
  }
  mark(key: string) {
    if (!this.milestones.some((m) => m.key === key)) this.milestones.push({ key, day: this.g.day, sec: this.sec })
  }
  /** прожить день вживую на скорости */
  liveDay(speed: number) {
    this.sec += T.day[speed]
    endDay(this.g, 'player')
    this.after()
  }
  /** перемотать n дней одним запуском */
  rewind(n: number) {
    this.sec += T.rewind
    const r = simulateDays(this.g, n)
    if (!r.ok) this.stuck = true
    this.after()
  }
  after() {
    if (this.g.cash < 0) this.bankrupt++
    if (this.g.stage === 'shop') this.mark('магазин')
    if (this.g.stage === 'chain') this.mark('сеть')
    const n = this.g.stores.length
    if (n >= 3) this.mark('3 точки')
    if (n >= 4) this.mark('4 точки')
  }
}

export interface Bot {
  name: string
  /** сыграть до конца или до лимита дней */
  play(r: Run, maxDays: number): void
}

const ROBOT = (storeId: string) => ({ name: storeId === '*' ? 'Сеть' : 'Под прогноз', enabled: true, storeId, productId: '*', trigger: { kind: 'cover_below' as const, days: 1.5 }, action: { kind: 'cover' as const, days: 2.5 } })

function firstStock(r: Run) {
  const d = placeOrder(r.g, 's1', ['water', 'bread', 'milk', 'chips', 'gum'].map((productId) => ({ productId, qty: 25 })), { source: 'player' })
  if (d.ok) acceptDelivery(r.g, d.deliveryId!, 'player')
  r.decide()
}

/** «Заполнить под прогноз на 2 дня» вручную для одной точки */
function manualFill(r: Run, storeId: string, days = 2) {
  const g = r.g
  const s = g.stores.find((x) => x.id === storeId)!
  const lines = availableProducts(g)
    .map((p) => ({ productId: p.id, qty: Math.max(0, Math.min(capacity(s) - s.stock[p.id], Math.ceil(forecastOf(g, storeId, p.id).value * days) - s.stock[p.id])) }))
    .filter((l) => l.qty > 0)
  if (!lines.length) return
  // денег может не хватить — урезаем поровну
  const cost = lines.reduce((a, l) => a + l.qty * PRODUCTS.find((p) => p.id === l.productId)!.buyPrice, 0)
  const free = availableCash(g) - 300 - 2000
  const k = Math.min(1, free / Math.max(1, cost))
  if (k <= 0.05) return
  const scaled = lines.map((l) => ({ ...l, qty: Math.floor(l.qty * k) })).filter((l) => l.qty > 0)
  if (!scaled.length) return
  const d = placeOrder(g, storeId, scaled, { source: 'player' })
  if (d.ok) {
    acceptDelivery(g, d.deliveryId!, 'player')
    r.chore(2)
  }
}

function tryGrow(r: Run, extra = 1): boolean {
  const g = r.g
  if (g.stage === 'stall') {
    if (upgradeChecks(g).every((c) => c.ok) && availableCash(g) >= upgradeNeed() * extra && upgradeToShop(g).ok) {
      r.decide()
      r.after()
      return true
    }
    return false
  }
  if (openStoreChecks(g).every((c) => c.ok) && availableCash(g) >= openStoreNeed(g) * extra && openStore(g).ok) {
    r.decide()
    if (g.stores.length === 2 && !g.rules.some((x) => x.storeId === '*')) {
      addRule(g, ROBOT('*'))
      r.decide()
    }
    r.after()
    return true
  }
  return false
}

const done = (r: Run) => r.g.stores.length >= 4

/** Путь из рилса: один робот под прогноз, растёт при первой возможности, всё на перемотке */
export const oneRobot: Bot = {
  name: 'один робот',
  play(r, maxDays) {
    firstStock(r)
    addRule(r.g, ROBOT('s1'))
    r.decide()
    while (r.g.day < maxDays && !r.stuck) {
      r.rewind(1)
      r.sec -= T.rewind // один запуск перемотки до момента, когда можно расти
      if (tryGrow(r)) r.sec += T.rewind
      if (done(r)) break
    }
    r.sec += T.rewind
  },
}

/** Новичок: первые дни вручную вживую, робота ставит только в магазине, растёт с запаздыванием */
export const novice: Bot = {
  name: 'новичок',
  play(r, maxDays) {
    firstStock(r)
    let canGrowSince = 0
    while (r.g.day < maxDays && !r.stuck) {
      const g = r.g
      if (!g.rules.length) {
        for (const s of g.stores) manualFill(r, s.id)
      }
      if (g.day === 6 && !g.rules.length) {
        addRule(g, ROBOT('s1'))
        r.decide()
      }
      const can = g.stage === 'stall' ? upgradeChecks(g).every((c) => c.ok) : openStoreChecks(g).every((c) => c.ok)
      if (can && !canGrowSince) canGrowSince = g.day
      if (can && g.day - canGrowSince >= 2) {
        tryGrow(r)
        canGrowSince = 0
      }
      if (g.cash < 0) {
        // новичок берёт кредит, когда видит минус
        takeLoan(g, Math.min(loanLimit(g) - g.loan, 3000))
        r.decide()
      }
      r.liveDay(g.day <= 3 ? 1 : 2)
      if (done(r)) break
    }
  },
}

/** Осторожный: робот сразу, растёт только с запасом в полтора раза, играет на ×4 */
export const cautious: Bot = {
  name: 'осторожный',
  play(r, maxDays) {
    firstStock(r)
    addRule(r.g, ROBOT('s1'))
    r.decide()
    while (r.g.day < maxDays && !r.stuck) {
      tryGrow(r, 1.5)
      r.liveDay(4)
      if (done(r)) break
    }
  },
}

/** Жадный: все цены на максимум, кредит на рост, перемотка */
export const greedy: Bot = {
  name: 'жадный',
  play(r, maxDays) {
    const g = r.g
    firstStock(r)
    addRule(g, ROBOT('s1'))
    r.decide()
    const maxPrices = () => {
      for (const s of g.stores) for (const p of availableProducts(g)) setPrice(g, s.id, p.id, priceBounds(p.id)[1])
      r.decide()
    }
    maxPrices()
    let stage = g.stage
    let stores = g.stores.length
    while (g.day < maxDays && !r.stuck) {
      // кредит на рост: берёт недостающее, если остальные условия выполнены
      const checks = g.stage === 'stall' ? upgradeChecks(g) : openStoreChecks(g)
      const moneyCheck = checks[checks.length - (g.stage === 'stall' ? 1 : 2)]
      if (checks.every((c) => c === moneyCheck || c.ok) && !moneyCheck.ok) {
        const need = (g.stage === 'stall' ? upgradeNeed() : openStoreNeed(g)) - availableCash(g)
        if (need > 0 && need <= loanLimit(g) - g.loan) {
          takeLoan(g, need + 100)
          r.decide()
        }
      }
      tryGrow(r)
      if (g.stage !== stage || g.stores.length !== stores) {
        stage = g.stage
        stores = g.stores.length
        maxPrices()
      }
      if (g.loan > 0 && availableCash(g) > 20000) repayLoan(g, Math.min(g.loan, availableCash(g) - 15000))
      r.rewind(1)
      r.sec -= T.rewind - 0.5
      if (done(r)) break
    }
  },
}

/** Лучший: робот, цены по эластичности, кредит ровно на рост, растёт при первой возможности */
export const best: Bot = {
  name: 'лучший',
  play(r, maxDays) {
    const g = r.g
    firstStock(r)
    addRule(g, ROBOT('s1'))
    r.decide()
    const tune = () => {
      // неэластичное дороже, эластичное чуть дешевле: индекс цен около 1
      for (const s of g.stores)
        for (const p of availableProducts(g)) {
          const k = p.elasticity < 0.9 ? 1.25 : p.elasticity < 1.15 ? 1.05 : 0.92
          setPrice(g, s.id, p.id, Math.round(p.basePrice * k))
        }
      r.decide()
    }
    tune()
    let stage = g.stage
    let stores = g.stores.length
    while (g.day < maxDays && !r.stuck) {
      const checks = g.stage === 'stall' ? upgradeChecks(g) : openStoreChecks(g)
      const moneyIdx = g.stage === 'stall' ? 2 : 3
      if (checks.every((c, i) => i === moneyIdx || c.ok) && !checks[moneyIdx].ok) {
        const need = (g.stage === 'stall' ? upgradeNeed() : openStoreNeed(g)) - availableCash(g)
        if (need > 0 && need <= (loanLimit(g) - g.loan) && need < 15000) {
          takeLoan(g, need + 100)
          r.decide()
        }
      }
      tryGrow(r)
      if (g.stage !== stage || g.stores.length !== stores) {
        stage = g.stage
        stores = g.stores.length
        tune()
      }
      if (g.loan > 0 && availableCash(g) > openStoreNeed(g) * 0.5) repayLoan(g, Math.min(g.loan, availableCash(g) - 10000))
      r.rewind(1)
      r.sec -= T.rewind - 0.5
      if (done(r)) break
    }
  },
}

export const BOTS: Bot[] = [novice, cautious, greedy, oneRobot, best]

export interface RunResult {
  bot: string
  seed: number
  days: number
  minutes: number
  milestones: Milestone[]
  decisions: number
  maxGapMin: number
  bankrupt: number
  stuck: boolean
  cash: number
  netWorth: number
  reconcileOk: boolean
}

export function runBot(bot: Bot, seed: number, maxDays = 200): RunResult {
  const r = new Run(seed)
  bot.play(r, maxDays)
  const ds = [0, ...r.decisions, r.sec]
  let gap = 0
  for (let i = 1; i < ds.length; i++) gap = Math.max(gap, ds[i] - ds[i - 1])
  return {
    bot: bot.name,
    seed,
    days: r.g.day,
    minutes: r.sec / 60,
    milestones: r.milestones,
    decisions: r.decisions.length,
    maxGapMin: gap / 60,
    bankrupt: r.bankrupt,
    stuck: r.stuck,
    cash: r.g.cash,
    netWorth: r.g.cash + r.g.ownerWallet - r.g.loan,
    reconcileOk: reconcile(r.g).every((x) => x.ok),
  }
}
