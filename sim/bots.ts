// Боты для замеров баланса. Каждый бот играет через те же функции движка, что и интерфейс,
// и сообщает харнессу, сколько реального времени заняло каждое действие.
// Модель времени (секунды реального времени игрока):
//   живой день: ×1 — 120, ×2 — 60, ×4 — 30;
//   перемотка: 3 с на запуск (окно, число дней, кнопка);
//   решение (цена, правило, рост, кредит, выбор в событии): 20 с;
//   рутина (ручной заказ, приёмка, «Закрыть день»): 6 с.

import { PRODUCTS } from '../src/engine/catalog'
import { playScene, storyDue } from '../src/engine/story'
import { hrand } from '../src/engine/campaign'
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
  storeSites,
  rentOf,
  trueDemand,
  unitCost,
} from '../src/engine/engine'
import { DISTRICTS } from '../src/engine/catalog'
import { robotsExtraDay, buildDC, DC_COST, DC_DAILY, dcSavingsEstimate, setSupplier } from '../src/engine/city'
import { BRAND_COST, BRAND_QUALITY_COST, choosePath, connectDelivery, DELIVERY_COST, launchBrand, PREMIUM_COST, raiseQuality, renovate } from '../src/engine/path'
import { networkValue, CITIES, CITY_ORDER, type ManagerId, openCity, upgradeCity, upgradeCost } from '../src/engine/regions'
import { buyLoyalty, buyoutCost, buyoutRival, LOYALTY_COST, setStorePriceLevel } from '../src/engine/rival'
import { reconcile } from '../src/engine/reports'
import { resolveEvent } from '../src/engine/campaign'
import type { DistrictId, GameEvent, GameState, PathId, StoreState } from '../src/engine/types'

export const T = { day: { 1: 100, 2: 50, 4: 25 } as Record<number, number>, rewind: 3, decision: 20, routine: 6 }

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
    // сцена сюжета приходит в середине дня, как в игре
    this.sec += T.day[speed] / 2
    this.story()
    this.sec += T.day[speed] / 2
    endDay(this.g, 'player')
    this.after()
  }
  /** Решить все висящие события: каждое — одно решение */
  events(choose: (g: GameState, ev: GameEvent) => string) {
    for (const ev of [...this.g.campaign.events]) {
      const pickId = choose(this.g, ev)
      const r = resolveEvent(this.g, ev.uid, pickId)
      if (!r.ok) resolveEvent(this.g, ev.uid, ev.fallback)
      this.decide()
    }
  }
  /** перемотать n дней одним запуском (с остановками на событиях, как в игре) */
  flags = new Set<string>()
  rewind(n: number) {
    this.sec += T.rewind
    const r = simulateDays(this.g, n, { stops: true })
    if (!r.ok) this.stuck = true
    this.after()
    this.story()
  }
  /** Стоимость сети на 120-й день — по ней сравниваем стратегии между собой */
  value120: number | null = null
  /** Не останавливаться раньше этого дня (для сравнения вариантов на одном дне) */
  minDay = 0
  after() {
    if (this.value120 === null && this.g.day >= 120) this.value120 = networkValue(this.g)
    if (this.g.cash < 0) this.bankrupt++
    if (this.g.stage === 'shop') this.mark('магазин')
    if (this.g.stage === 'chain') this.mark('сеть')
    const n = this.g.stores.length
    if (n >= 3) this.mark('3 точки')
    if (n >= 4) this.mark('4 точки')
    if (this.g.campaign.chapter > 3) this.mark('глава 3')
    if (this.g.campaign.chapter > 4) this.mark('глава 4')
    if (n >= 8) this.mark('8 точек')
    if (this.g.campaign.chapter > 5) this.mark('глава 5')
    if (this.g.campaign.chapter > 6) this.mark('глава 6')
    if (this.g.campaign.chapter > 7) this.mark('финал')
  }
  /** Сцены сюжета, как у игрока: одна в игровой день, выбор — по зерну; каждая сцена — одно решение */
  scenes: string[] = []
  story() {
    const due = storyDue(this.g)
    if (!due) return
    const id = due === 'ending' ? 'ending' : due.id
    const pick = due === 'ending' || !due.options ? 'read' : hrand(this.g.seed, this.scenes.length, 77) < 0.5 ? 'a' : 'b'
    playScene(this.g, id, pick)
    this.scenes.push(id)
    this.decide()
  }
}

export interface Bot {
  name: string
  /** выбор в событии */
  choose?: (g: GameState, ev: GameEvent) => string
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

type SitePick = (g: GameState, sites: DistrictId[]) => DistrictId

/** Оценка участка «на глаз» лучшего игрока: валовая прибыль в день минус аренда, средняя неделя */
export function siteValue(g: GameState, d: DistrictId): number {
  const base = g.stores[0]
  const fake = { ...base, kind: 'shop', district: d, location: Object.fromEntries(Object.keys(base.location).map((k) => [k, 1.1])) } as StoreState
  let gross = 0
  for (const p of availableProducts(g)) {
    let dem = 0
    for (let day = 1; day <= 7; day++) dem += trueDemand(fake, p, day) / 7
    gross += dem * (p.basePrice - unitCost(g, p.id))
  }
  return gross - rentOf(fake)
}

const pickYardThenSecond: SitePick = (g, sites) => (g.stores.length === 3 ? sites[1] : 'yard')
const pickBest: SitePick = (g, sites) => [...sites].sort((a, b) => siteValue(g, b) - siteValue(g, a))[0]
const pickCheap: SitePick = (_g, sites) => [...sites].sort((a, b) => DISTRICTS[a].rent - DISTRICTS[b].rent)[0]
const pickBusy: SitePick = (_g, sites) => [...sites].sort((a, b) => DISTRICTS[b].traffic - DISTRICTS[a].traffic)[0]

function tryGrow(r: Run, extra = 1, site: SitePick = pickYardThenSecond): boolean {
  const g = r.g
  if (g.stage === 'stall') {
    if (upgradeChecks(g).every((c) => c.ok) && availableCash(g) >= upgradeNeed() * extra && upgradeToShop(g).ok) {
      r.decide()
      r.after()
      return true
    }
    return false
  }
  // как игрок: если участок не подошёл (последнее место — только в новом районе), берёт другой из предложенных
  const tryOpen = () => {
    const first = site(g, storeSites(g))
    return openStore(g, first).ok || storeSites(g).some((d) => d !== first && openStore(g, d).ok)
  }
  if (openStoreChecks(g).every((c) => c.ok) && availableCash(g) >= openStoreNeed(g) * extra && tryOpen()) {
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

const done = (r: Run) => r.g.campaign.chapter > 7 && r.g.day >= r.minDay

/** Глава 6: путь бота и его доведение до цели главы */
function pathPlay(r: Run, path: PathId) {
  const g = r.g
  const c = g.campaign
  if (c.chapter < 6) return
  const once = (key: string, fn: () => unknown) => {
    if (r.flags.has(key)) return
    r.flags.add(key)
    fn()
    r.decide()
  }
  if (!c.path) once('path', () => choosePath(g, path))
  if (c.path === 'brand') {
    // категории с наибольшими продажами
    const bySales = [...new Set(availableProducts(g).map((p) => p.category))].sort(
      (a, b) => catSold(g, b) - catSold(g, a),
    )
    for (const cat of bySales.slice(0, 3)) if (!c.brands.includes(cat) && availableCash(g) > BRAND_COST * 1.5) once(`brand-${cat}`, () => launchBrand(g, cat))
    if (c.brands.length && c.quality < 2 && availableCash(g) > BRAND_QUALITY_COST * 2) once(`q${c.quality}`, () => raiseQuality(g))
  } else if (c.path === 'delivery') {
    // кнопка «Роботам запас +1 день» висит, пока рейтинг ниже 4,6: жмём раз в две недели, не больше трёх раз
    const since6 = g.day - (c.chapterStart[6] ?? g.day)
    for (const k of [14, 28, 42]) if (since6 >= k && c.rating < 4.5) once(`extra6-${k}`, () => robotsExtraDay(g))
    const order = [...g.stores].sort((a, b) => Number(b.district === 'sleep' || b.district === 'office') - Number(a.district === 'sleep' || a.district === 'office'))
    for (const st of order.slice(0, 5)) if (!c.pathStores.includes(st.id) && availableCash(g) > DELIVERY_COST * 2) once(`del-${st.id}`, () => connectDelivery(g, st.id))
  } else if (c.path === 'premium') {
    for (const st of g.stores.slice(0, 4))
      if (!st.premium && availableCash(g) > PREMIUM_COST * 1.5)
        once(`prem-${st.id}`, () => {
          renovate(g, st.id)
          setStorePriceLevel(g, st.id, 1.25)
        })
  }
}

function catSold(g: GameState, cat: string): number {
  return availableProducts(g)
    .filter((p) => p.category === cat)
    .reduce((s, p) => s + (g.campaign.sold[p.id] ?? 0) * p.basePrice, 0)
}

/** Глава 7: города по порядку от дешёвого, расширение когда денег с запасом */
function regionPlay(r: Run, manager: ManagerId, upgrade: boolean) {
  const g = r.g
  const c = g.campaign
  if (c.chapter < 7) return
  for (const id of CITY_ORDER) {
    if (c.cities.some((x) => x.id === id)) continue
    if (availableCash(g) > CITIES[id].cost * 1.2) {
      openCity(g, id, manager)
      r.decide()
    }
    break
  }
  if (upgrade)
    for (const city of c.cities)
      if (city.level < 2 && availableCash(g) > upgradeCost(city.id) * 2.5) {
        upgradeCity(g, city.id)
        r.decide()
      }
}

type CityStyle = 'late-bulk' | 'dc' | 'bulk' | 'smart'
/**
 * Глава 5. late-bulk — через неделю переходит на опт (так подсказывает задача главы);
 * dc — строит РЦ, когда он по оценке выгоден; bulk — опт сразу, роботов не трогает;
 * smart — опт сразу, роботам запас на день больше, РЦ когда выгоден.
 */
function cityPlay(r: Run, style: CityStyle) {
  const g = r.g
  const c = g.campaign
  if (c.chapter < 5) return
  const since = g.day - (c.chapterStart[5] ?? g.day)
  const once = (key: string, fn: () => unknown) => {
    if (r.flags.has(key)) return
    r.flags.add(key)
    fn()
    r.decide()
  }
  if (style === 'bulk' || style === 'smart') once('bulk', () => setSupplier(g, 'bulk'))
  if (style === 'late-bulk' && since >= 7) once('bulk', () => setSupplier(g, 'bulk'))
  // новичок читает подсказку после перехода на опт и через пару дней добавляет запас
  if (style === 'late-bulk' && since >= 10) once('extra', () => robotsExtraDay(g))
  if (style === 'dc' && since >= 21 && !c.dc) once('bulk', () => setSupplier(g, 'bulk'))
  if (style === 'smart')
    once('cover', () => {
      for (const rule of g.rules) {
        rule.trigger = { kind: 'cover_below', days: 2.5 }
        rule.action = { kind: 'cover', days: 3.5 }
      }
    })
  if ((style === 'dc' || style === 'smart') && !c.dc && g.stores.length >= 6 && since % 7 === 0) {
    const est = dcSavingsEstimate(g)
    if (est.savings > DC_DAILY && availableCash(g) > DC_COST * 1.3) once('dc', () => buildDC(g))
  }
}

type RivalStyle = 'buyout' | 'late' | 'loyalty' | 'war'
/**
 * Ответ конкуренту в главе 4.
 * buyout — ничего не делает, пока денег не станет на выкуп с запасом;
 * late — через неделю цены 90%, через три недели карта, через шесть — выкуп;
 * loyalty — карта сразу, цены 90% если не помогло; war — карта и цены 85%, при ответе ещё ниже.
 */
function answerRival(r: Run, style: RivalStyle) {
  const g = r.g
  const rv = g.campaign.rival
  if (!rv || rv.closed || g.day < rv.opens) return
  const once = (key: string, fn: () => unknown) => {
    if (r.flags.has(key)) return
    r.flags.add(key)
    fn()
    r.decide()
  }
  const since = g.day - rv.opens
  const buy = () => availableCash(g) >= buyoutCost(g) * 1.3 && once('buyout', () => buyoutRival(g))
  if (style === 'buyout') return void buy()
  if (style === 'late') {
    if (since >= 7) once('p90', () => setStorePriceLevel(g, rv.storeId, 0.9))
    if (since >= 21 && availableCash(g) >= LOYALTY_COST) once('card', () => buyLoyalty(g))
    if (since >= 42) buy()
    return
  }
  if (availableCash(g) >= LOYALTY_COST) once('card', () => buyLoyalty(g))
  if (style === 'loyalty' && since >= 14 && rv.streak === 0) once('p90', () => setStorePriceLevel(g, rv.storeId, 0.9))
  if (style === 'war') {
    once('p85', () => setStorePriceLevel(g, rv.storeId, 0.85))
    if (since >= 14 && rv.share > 0.35) once('p78', () => setStorePriceLevel(g, rv.storeId, 0.78))
  }
}

/** Выбор опытного игрока в событиях главы 4 */
const smartIncident = (g: GameState, ev: GameEvent): string => {
  const pick: Record<string, string> = { heat: 'stock', fridge: 'new', inspection: 'prepare', supply: 'express', holiday: 'decor', contract: 'sign', rival: 'loyalty' }
  return pick[ev.kind] ?? ''
}
const skipAll = (_g: GameState, ev: GameEvent) => ev.fallback

/** Путь из рилса: один робот под прогноз, растёт при первой возможности, всё на перемотке */
export const oneRobot: Bot = {
  name: 'один робот',
  play(r, maxDays) {
    firstStock(r)
    addRule(r.g, ROBOT('s1'))
    r.decide()
    while (r.g.day < maxDays && !r.stuck) {
      r.events(skipAll)
      answerRival(r, 'buyout')
      cityPlay(r, 'bulk')
      pathPlay(r, 'brand')
      regionPlay(r, 'local', false)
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
      r.events((x, ev) => (ev.kind === 'wholesale' ? ev.choices[0].id : ev.fallback))
      answerRival(r, 'late')
      cityPlay(r, 'late-bulk')
      pathPlay(r, 'delivery')
      regionPlay(r, 'local', false)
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
      r.events((x, ev) => (ev.kind === 'wholesale' && availableCash(x) > (ev.cost ?? 0) * 3 ? ev.choices[0].id : ev.kind === 'inspection' ? 'prepare' : ev.fallback))
      answerRival(r, 'loyalty')
      cityPlay(r, 'dc')
      pathPlay(r, 'premium')
      regionPlay(r, 'local', true)
      tryGrow(r, 1.5, pickCheap)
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
      r.events((x, ev) => ev.choices[0].id)
      answerRival(r, 'buyout')
      cityPlay(r, 'bulk')
      pathPlay(r, 'brand')
      regionPlay(r, 'team', true)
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
      tryGrow(r, 1, pickBusy)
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
export function makeBest(path: PathId, rival: RivalStyle, name = 'лучший'): Bot {
  return {
  name,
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
      r.events((x, ev) => smartIncident(x, ev) || (ev.kind === 'ad' && x.stage === 'stall' ? 'skip' : ev.choices[0].id))
      answerRival(r, rival)
      cityPlay(r, 'smart')
      pathPlay(r, path)
      regionPlay(r, 'team', true)
      const checks = g.stage === 'stall' ? upgradeChecks(g) : openStoreChecks(g)
      const moneyIdx = g.stage === 'stall' ? 2 : 3
      if (checks.every((c, i) => i === moneyIdx || c.ok) && !checks[moneyIdx].ok) {
        const need = (g.stage === 'stall' ? upgradeNeed() : openStoreNeed(g)) - availableCash(g)
        if (need > 0 && need <= (loanLimit(g) - g.loan) && need < 15000) {
          takeLoan(g, need + 100)
          r.decide()
        }
      }
      tryGrow(r, 1, pickBest)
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
}

export const best = makeBest('delivery', 'war')

export const BOTS: Bot[] = [novice, cautious, greedy, oneRobot, best]

export interface RunResult {
  bot: string
  seed: number
  days: number
  minutes: number
  milestones: Milestone[]
  value120: number
  decisions: number
  maxGapMin: number
  bankrupt: number
  stuck: boolean
  stars: number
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
    stars: r.g.campaign.stars,
    cash: r.g.cash,
    netWorth: r.g.cash + r.g.ownerWallet - r.g.loan,
    reconcileOk: reconcile(r.g).every((x) => x.ok),
    value120: r.value120 ?? networkValue(r.g),
  }
}
