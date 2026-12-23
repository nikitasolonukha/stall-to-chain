// Игровой движок. Все функции меняют переданное состояние на месте и возвращают
// результат действия. Интерфейс вызывает их через store (см. src/store.ts),
// тесты — напрямую. Внутри нет обращений к DOM, времени или Math.random.

import {
  CHAIN_DISCOUNT,
  DISTRICTS,
  GROWTH_CUSHION_DAYS,
  districtMult,
  KIND_CONFIG,
  LOAN_LIMIT,
  LOAN_RATE,
  OPEN_STORE,
  PRODUCTS,
  PRICE_TRAFFIC_K,
  PRODUCT_BY_ID,
  RESERVE_DAYS,
  RULE_LIMIT,
  START_CASH,
  STORE_NAMES,
  UPGRADE_SHOP,
  isUnlocked,
} from './catalog'
import { campaignCheck, campaignEvening, campaignMorning, effectMult, grant, hrand, newCampaign } from './campaign'
import { applyDelays } from './incidents'
import { PREMIUM_ELASTIC } from './path'
import { has, nightSalary } from './tree'
import { deliveryFeeFor, extraDistrictSlot, maxStores, procurementMult, storeCost, supplierLead } from './city'
import { compactOps } from './reports'
import { nextRandom, poisson, randInt } from './rng'
import type {
  ActionResult,
  BasketItem,
  DistrictId,
  Customer,
  Delivery,
  ExpenseCategory,
  ForecastCell,
  GameMessage,
  GameState,
  OpLine,
  OpSource,
  OpType,
  Operation,
  Product,
  ProductId,
  Rule,
  StoreKind,
  StoreState,
} from './types'

export const MAX_SIM_DAYS = 120
const HISTORY_CAP = 3000
/** Сколько последних дней журнал хранит подробно; старые сворачиваются в дневные итоги */
export const JOURNAL_DAYS = 30
const AUTOLOG_CAP = 3000
const MESSAGES_CAP = 200
export const ALPHA_MIN = 0.05
export const ALPHA_MAX = 0.8
export const DEFAULT_ALPHA = 0.3
/** Прогноз не может уйти дальше этих долей от справочной оценки */
export const FORECAST_MIN_RATIO = 0.2
export const FORECAST_MAX_RATIO = 5

// ───────────────────────── создание игры ─────────────────────────

export function createGame(seed = 20261211): GameState {
  const state: GameState = {
    schema: 2,
    seed,
    rng: seed,
    day: 0,
    stage: 'stall',
    initialCash: START_CASH,
    cash: START_CASH,
    ownerWallet: 0,
    loan: 0,
    archive: [],
    checkpoint: null,
    archiveId: `g${seed}`,
    pendingArchive: [],
    opsMade: 0,
    stores: [],
    deliveries: [],
    ops: [],
    rules: [],
    autoLog: [],
    adaptation: { alpha: DEFAULT_ALPHA, forecast: {}, history: [], resets: 0, lastResetDay: null },
    messages: [],
    nextId: 1,
    stageDays: { stall: 1 },
    totals: { revenue: 0, cogs: 0 },
    campaign: newCampaign(),
  }
  addStore(state, 'Ларёк у остановки', 'stall')
  beginDay(state)
  pushMessage(state, 'info', 'Ларёк открыт. Склад пуст: закажите товар в окне «Склад», примите поставку и обслужите покупателей.')
  return state
}

function newId(state: GameState): number {
  return state.nextId++
}

function addStore(state: GameState, name: string, kind: StoreKind, district: DistrictId = 'yard'): StoreState {
  const id = `s${state.stores.length + 1}`
  const store: StoreState = {
    id,
    name,
    kind,
    district,
    openedDay: Math.max(1, state.day),
    stock: {},
    avgCost: {},
    prices: {},
    location: {},
    queue: [],
    todayRequested: {},
    todaySold: {},
  }
  state.adaptation.forecast[id] = {}
  for (const p of PRODUCTS) {
    store.stock[p.id] = 0
    store.avgCost[p.id] = p.buyPrice
    store.prices[p.id] = p.basePrice
    // Скрытый множитель места: от 0,6 до 1,6. Игрок его не знает.
    store.location[p.id] = Math.round((0.6 + nextRandom(state)) * 100) / 100
    const initial = initialForecast(p, kind, district)
    state.adaptation.forecast[id][p.id] = { value: initial, initial, samples: 0, lastObserved: null, lastDay: null }
  }
  state.stores.push(store)
  return store
}

/** Начальный прогноз: оценка поставщика × поток точки × известный профиль района (скрытый множитель места игрок узнаёт сам) */
export function initialForecast(p: Product, kind: StoreKind, district: DistrictId = 'yard'): number {
  const d = DISTRICTS[district]
  return round2(p.baseDemand * KIND_CONFIG[kind].demandMult * (d.traffic * districtMult(d, p)))
}

export function districtOf(store: StoreState) {
  return DISTRICTS[store.district ?? 'yard']
}

/** Аренда точки в день: по виду точки и району */
/** Аренда точки в день; условие второго прохождения «дорогая аренда» — ×1,5 */
export function rentOf(store: StoreState, state?: GameState): number {
  return Math.round(KIND_CONFIG[store.kind].rent * districtOf(store).rent * (state?.mods?.rent ? 1.5 : 1) * (state && has(state, 'g_rent') ? 0.9 : 1))
}

// ───────────────────────── вспомогательные ─────────────────────────

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function getStore(state: GameState, storeId: string): StoreState {
  const s = state.stores.find((x) => x.id === storeId)
  if (!s) throw new Error(`Нет магазина ${storeId}`)
  return s
}

export function availableProducts(state: GameState): Product[] {
  return PRODUCTS.filter((p) => isUnlocked(p, state.stage))
}

export function reserved(state: GameState): number {
  let sum = 0
  for (const d of state.deliveries) sum += d.cost + d.fee
  return sum
}

/** Деньги, которыми можно распоряжаться: касса минус оплата уже заказанных поставок */
export function availableCash(state: GameState): number {
  return state.cash - reserved(state)
}

/** Постоянные расходы всех точек за день: аренда + зарплата (+ проценты по кредиту) */
export function fixedCosts(state: GameState): number {
  let sum = 0
  for (const s of state.stores) sum += rentOf(s, state) + salaryOf(s) + nightSalary(state, s.id)
  return sum + loanInterest(state)
}

export function loanInterest(state: GameState): number {
  return state.loan > 0 ? Math.max(1, Math.round(state.loan * LOAN_RATE)) : 0
}

/** На сколько дней хватит свободных денег на аренду и зарплату (без продаж) */
export function runwayDays(state: GameState): number {
  const f = fixedCosts(state)
  return f > 0 ? Math.floor(availableCash(state) / f) : Infinity
}

/** Индекс цен точки: средняя по товарам доля текущей цены от рекомендованной */
export function priceIndex(state: GameState, store: StoreState): number {
  const ps = availableProducts(state)
  if (!ps.length) return 1
  return ps.reduce((s, p) => s + store.prices[p.id] / p.basePrice, 0) / ps.length
}

export function inTransit(state: GameState, storeId: string, productId: ProductId): number {
  let q = 0
  for (const d of state.deliveries) {
    if (d.storeId !== storeId) continue
    for (const l of d.lines) if (l.productId === productId) q += l.qty
  }
  return q
}

export function capacity(store: StoreState): number {
  // рост точки, уровень 2 «Витрина»: полки на 20% вместительнее; без роста — как было
  const k = KIND_CONFIG[store.kind].capacity
  return (store.growth ?? 0) >= 2 ? Math.round(k * 1.2) : k
}

/** Зарплата продавца; рост точки, уровень 3 «Касса самообслуживания» — на 20% меньше */
export function salaryOf(store: StoreState): number {
  const k = KIND_CONFIG[store.kind].salary
  return (store.growth ?? 0) >= 3 ? Math.round(k * 0.8) : k
}

export function unitCost(state: GameState, productId: ProductId): number {
  const p = PRODUCT_BY_ID[productId]
  const disc = state.stage === 'chain' ? CHAIN_DISCOUNT : 0
  // договор со скидкой на категорию (глава 4); без договора множитель ровно 1
  return Math.round(p.buyPrice * (1 - disc) * procurementMult(state, productId))
}

export function forecastOf(state: GameState, storeId: string, productId: ProductId): ForecastCell {
  return state.adaptation.forecast[storeId][productId]
}

export function pushMessage(state: GameState, kind: GameMessage['kind'], text: string): void {
  state.messages.push({ id: newId(state), day: state.day, kind, text })
  if (state.messages.length > MESSAGES_CAP) state.messages.splice(0, state.messages.length - MESSAGES_CAP)
}

export function recordOp(
  state: GameState,
  op: Omit<Operation, 'id' | 'day' | 'cashAfter'>,
): Operation {
  state.cash += op.amount
  state.opsMade++
  const full: Operation = { ...op, id: newId(state), day: state.day, cashAfter: state.cash }
  state.ops.push(full)
  return full
}

export function weekdayIndex(day: number): number {
  return (day - 1) % 7 // 0 = понедельник
}

export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

/** Скрытый «настоящий» спрос, шт. в день. Используется только симуляцией покупателей. */
export function trueDemand(store: StoreState, p: Product, day: number, traffic = 1): number {
  const kind = KIND_CONFIG[store.kind]
  // район: у «двора» все множители ровно 1, будни 0,95 и выходные 1,25 — как в версии 1
  const dist = districtOf(store)
  let trend = 1
  if (p.id === 'energy') trend = Math.min(2.5, 1 + 0.02 * day) // набирает популярность
  if (p.id === 'gum') trend = Math.max(0.6, 1 - 0.01 * day) // выходит из моды
  const wd = weekdayIndex(day)
  const weekday = wd >= 5 ? dist.weekend : dist.weekday
  const price = store.prices[p.id]
  const priceFactor = Math.pow(p.basePrice / price, p.elasticity * dist.elastic * (store.premium ? PREMIUM_ELASTIC : 1))
  return p.baseDemand * kind.demandMult * store.location[p.id] * trend * weekday * priceFactor * traffic * (dist.traffic * districtMult(dist, p))
}

/** Высокие цены отпугивают покупателей всей точки, а не только спрос на дорогой товар */
export function storeTraffic(state: GameState, store: StoreState): number {
  return Math.pow(priceIndex(state, store), -PRICE_TRAFFIC_K * (store.premium ? PREMIUM_ELASTIC : 1))
}

// ───────────────────────── день ─────────────────────────

function generateQueue(state: GameState, store: StoreState): Customer[] {
  const picks: ProductId[] = []
  const traffic = storeTraffic(state, store)
  for (const p of availableProducts(state)) {
    // эффекты событий (реклама, ярмарка): без них множитель ровно 1, и спрос считается как в версии 1
    const units = poisson(state, trueDemand(store, p, state.day, traffic * effectMult(state, store.id, p.id, state.day)))
    for (let i = 0; i < units; i++) picks.push(p.id)
  }
  // перемешиваем (Фишер — Йетс)
  for (let i = picks.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(state) * (i + 1))
    ;[picks[i], picks[j]] = [picks[j], picks[i]]
  }
  const queue: Customer[] = []
  let i = 0
  while (i < picks.length) {
    const size = [1, 1, 2, 2, 3][randInt(state, 0, 4)]
    const items: BasketItem[] = []
    for (let k = 0; k < size && i < picks.length; k++, i++) {
      const ex = items.find((it) => it.productId === picks[i])
      if (ex) ex.qty++
      else items.push({ productId: picks[i], qty: 1 })
    }
    queue.push({ id: newId(state), items, look: randInt(state, 0, 7) })
  }
  return queue
}

export function beginDay(state: GameState): void {
  state.day++
  applyDelays(state)
  for (const d of state.deliveries) {
    if (d.status === 'in_transit' && d.arriveDay <= state.day) d.status = 'arrived'
  }
  // Поставки, заказанные автоматикой, принимаются автоматически утром
  for (const d of [...state.deliveries]) {
    if (d.status === 'arrived' && d.source === 'auto') acceptDelivery(state, d.id, 'auto')
  }
  for (const store of state.stores) {
    store.todayRequested = {}
    store.todaySold = {}
    store.queue = generateQueue(state, store)
  }
  campaignMorning(state)
}

/** Закрыть день: принять оставшиеся поставки, обслужить очередь, списать расходы, обновить прогноз, запустить правила. */
export function endDay(state: GameState, source: OpSource = 'sim'): void {
  state.campaign.stop = null
  for (const d of [...state.deliveries]) {
    if (d.status === 'arrived') acceptDelivery(state, d.id, source)
  }
  for (const store of state.stores) {
    while (store.queue.length) serveCustomer(state, store.id, undefined, source)
  }
  for (const store of state.stores) {
    const k = KIND_CONFIG[store.kind]
    const rent = rentOf(store, state)
    if (rent) expense(state, store.id, 'rent', rent, `Аренда, день ${state.day}`)
    if (k.salary) expense(state, store.id, 'salary', salaryOf(store), `Зарплата продавца, день ${state.day}${(store.growth ?? 0) >= 3 ? ', касса самообслуживания' : ''}`)
    const night = nightSalary(state, store.id)
    if (night) expense(state, store.id, 'salary', night, `Ночной продавец, день ${state.day}`)
  }
  const interest = loanInterest(state)
  if (interest) expense(state, null, 'interest', interest, `Проценты по кредиту ${LOAN_RATE * 100}% в день, долг ${fmt(state.loan)} ₽`)
  if (state.cash < 0) {
    pushMessage(state, 'bad', `Касса ушла в минус (${fmt(state.cash)} ₽): аренда и зарплата списываются всегда. Новые заказы не пройдут, пока касса отрицательная. Выход: вложить деньги из кармана владельца или взять кредит (копилка наверху).`)
  } else if (runwayDays(state) < 1) {
    pushMessage(state, 'warn', `Свободных денег ${fmt(availableCash(state))} ₽ — меньше, чем аренда и зарплата за день (${fmt(fixedCosts(state))} ₽). Завтра касса может уйти в минус.`)
  }
  updateForecasts(state)
  runAutomation(state)
  notifyGrowth(state)
  campaignEvening(state)
  // журнал не растёт бесконечно: дни старше JOURNAL_DAYS сворачиваются в итоги, сверка продолжается с контрольной точки
  compactOps(state, state.day - JOURNAL_DAYS)
  beginDay(state)
}

/** Один раз сообщить, что открылся следующий этап развития */
function notifyGrowth(state: GameState): void {
  const say = (text: string) => {
    if (state.messages.some((m) => m.text === text)) return
    pushMessage(state, 'good', text)
    state.campaign.stop = 'Можно расти'
  }
  if (state.stage === 'stall' && upgradeChecks(state).every((c) => c.ok)) say('Условия выполнены: ларёк можно перестроить в магазин (вкладка «Развитие»).')
  if (state.stage === 'shop' && openStoreChecks(state).every((c) => c.ok)) say('Условия выполнены: можно открыть вторую точку и стать сетью (вкладка «Развитие»).')
}

export interface SimOptions {
  /** Остановиться после дня, в который случилось событие с выбором, открылся рост или кончилась глава (так перемотка работает в игре) */
  stops?: boolean
}

export function simulateDays(state: GameState, days: number, opts: SimOptions = {}): ActionResult {
  const n = Math.floor(days)
  if (!(n >= 1 && n <= MAX_SIM_DAYS)) return { ok: false, error: `Можно симулировать от 1 до ${MAX_SIM_DAYS} дней` }
  if (state.cash < 0) {
    return { ok: false, error: `Касса в минусе (${fmt(state.cash)} ₽): перемотка не запускается, иначе аренда и зарплата будут копить долг без продаж. Сначала пополните кассу через копилку — вложите свои деньги или возьмите кредит.` }
  }
  const opsBefore = state.opsMade
  const from = state.day
  let done = 0
  let stopped = ''
  for (let i = 0; i < n; i++) {
    endDay(state, 'sim')
    done++
    // перемотка не проматывает банкротство: останавливаемся в первый вечер с минусом
    if (state.cash < 0) {
      stopped = `Перемотка остановлена после дня ${state.day - 1}: касса ушла в минус (${fmt(state.cash)} ₽). Аренда и зарплата ${fmt(fixedCosts(state))} ₽ в день. Вложите деньги из кармана, возьмите кредит или снизьте закупки.`
      break
    }
    if (opts.stops && state.campaign.stop && i < n - 1) {
      stopped = `Перемотка остановлена: ${state.campaign.stop.charAt(0).toLowerCase()}${state.campaign.stop.slice(1)} (день ${state.day}).`
      break
    }
  }
  const created = state.opsMade - opsBefore
  const bad = stopped.includes('минус')
  pushMessage(state, bad ? 'bad' : 'info', stopped || `Симуляция: дни ${from}–${state.day - 1}, создано ${created} операций.`)
  return { ok: true, message: stopped ? `Прошло ${done} из ${n} дн. — ${stopped}` : `Прошло ${n} дн., создано ${created} операций` }
}

export function expense(state: GameState, storeId: string | null, category: ExpenseCategory, sum: number, note: string, extra: Partial<Operation> = {}): Operation {
  return recordOp(state, { type: 'expense', storeId, source: 'system', lines: [], amount: -sum, category, note, ...extra })
}

// ───────────────────────── продажи ─────────────────────────

export function serveCustomer(state: GameState, storeId: string, customerId: number | undefined, source: OpSource): ActionResult {
  const store = getStore(state, storeId)
  const idx = customerId === undefined ? 0 : store.queue.findIndex((c) => c.id === customerId)
  if (idx < 0 || !store.queue[idx]) return { ok: false, error: 'В очереди никого нет' }
  const [customer] = store.queue.splice(idx, 1)
  const lines: OpLine[] = []
  const missed: BasketItem[] = []
  let revenue = 0
  for (const item of customer.items) {
    store.todayRequested[item.productId] = (store.todayRequested[item.productId] ?? 0) + item.qty
    const have = store.stock[item.productId]
    const sold = Math.min(have, item.qty)
    if (sold > 0) {
      store.stock[item.productId] = have - sold
      store.todaySold[item.productId] = (store.todaySold[item.productId] ?? 0) + sold
      state.campaign.sold[item.productId] = (state.campaign.sold[item.productId] ?? 0) + sold
      const price = store.prices[item.productId]
      const cost = store.avgCost[item.productId]
      revenue += sold * price
      state.totals.revenue += sold * price
      state.totals.cogs += sold * cost
      lines.push({ productId: item.productId, qty: -sold, unitPrice: price, unitCost: cost, stockAfter: store.stock[item.productId] })
    }
    if (sold < item.qty) missed.push({ productId: item.productId, qty: item.qty - sold })
  }
  const type: OpType = lines.length ? 'sale' : 'missed'
  recordOp(state, {
    type,
    storeId,
    source,
    lines,
    amount: revenue,
    missed: missed.length ? missed : undefined,
    note: type === 'missed' ? 'Покупатель ушёл без покупки: товара нет' : missed.length ? 'Часть корзины не нашлась на полке' : undefined,
  })
  if (type === 'missed') return { ok: true, message: 'Нужного товара нет — покупатель ушёл' }
  // первая продажа сразу украшает ларёк (цветы), а не вечером
  if (!state.campaign.achievements.first_sale) grant(state, 'first_sale')
  return { ok: true, message: `Продажа на ${fmt(revenue)} ₽${missed.length ? ', части товара не было' : ''}` }
}

// ───────────────────────── закупки ─────────────────────────

export interface OrderOptions {
  source: OpSource
  ruleIds?: string[]
  /** День прибытия; по умолчанию — сегодня (поставщик приезжает в тот же день) */
  arriveDay?: number
  note?: string
  /** Скидка или наценка к цене закупки (оптовик −35% → 0,65) */
  unitCostMult?: number
}

export function placeOrder(state: GameState, storeId: string, lines: BasketItem[], opts: OrderOptions): ActionResult & { deliveryId?: number } {
  const mult = opts.unitCostMult ?? 1
  const store = getStore(state, storeId)
  const clean = lines.filter((l) => l.qty > 0)
  if (!clean.length) return { ok: false, error: 'Укажите количество больше нуля' }
  for (const l of clean) {
    if (!Number.isInteger(l.qty)) return { ok: false, error: 'Количество должно быть целым' }
    const p = PRODUCT_BY_ID[l.productId]
    if (!p || !isUnlocked(p, state.stage)) return { ok: false, error: `Товар недоступен на этом этапе` }
    const room = capacity(store) - store.stock[l.productId] - inTransit(state, storeId, l.productId)
    if (l.qty > room) return { ok: false, error: `${p.name}: на складе место ещё для ${Math.max(0, room)} шт. (вместимость ${capacity(store)}, с учётом товара в пути)` }
  }
  const dlines = clean.map((l) => ({ productId: l.productId, qty: l.qty, unitCost: mult === 1 ? unitCost(state, l.productId) : Math.round(unitCost(state, l.productId) * mult) }))
  const cost = dlines.reduce((s, l) => s + l.qty * l.unitCost, 0)
  const fee = deliveryFeeFor(state, store, KIND_CONFIG[store.kind].deliveryFee)
  const avail = availableCash(state)
  if (cost + fee > avail) {
    return {
      ok: false,
      error: `Не хватает денег: заказ ${fmt(cost)} ₽ + доставка ${fmt(fee)} ₽, свободно ${fmt(avail)} ₽ (касса ${fmt(state.cash)} ₽ минус уже заказанные поставки ${fmt(reserved(state))} ₽). Заказ не создан.`,
    }
  }
  // оптовая база везёт на день дольше (кроме срочных партий событий: у них свой день)
  const arriveDay = opts.arriveDay ?? state.day + supplierLead(state)
  const d: Delivery = {
    id: newId(state),
    storeId,
    createdDay: state.day,
    arriveDay,
    lines: dlines,
    cost,
    fee,
    source: opts.source,
    ruleIds: opts.ruleIds ?? [],
    note: opts.note,
    status: arriveDay <= state.day ? 'arrived' : 'in_transit',
  }
  state.deliveries.push(d)
  return { ok: true, deliveryId: d.id, message: d.status === 'arrived' ? `Поставщик приехал: ${fmt(cost + fee)} ₽ к оплате при приёмке` : `Поставка придёт в день ${arriveDay}` }
}

export function acceptDelivery(state: GameState, deliveryId: number, source: OpSource): ActionResult {
  const idx = state.deliveries.findIndex((d) => d.id === deliveryId)
  if (idx < 0) return { ok: false, error: 'Поставка не найдена' }
  const d = state.deliveries[idx]
  if (d.status !== 'arrived') return { ok: false, error: `Поставка ещё в пути, прибудет в день ${d.arriveDay}` }
  state.deliveries.splice(idx, 1)
  const store = getStore(state, d.storeId)
  if (state.cash < d.fee) {
    pushMessage(state, 'bad', `Поставка №${d.id} возвращена поставщику: в кассе ${fmt(state.cash)} ₽, не хватает даже на доставку.`)
    return { ok: false, error: 'Не хватает денег на приёмку — поставка возвращена' }
  }
  // Касса могла уменьшиться после заказа (аренда, зарплата). Тогда принимаем столько, сколько можем оплатить.
  let budget = state.cash - d.fee
  const lines: OpLine[] = []
  let cost = 0
  const notes: string[] = []
  for (const l of d.lines) {
    let qty = l.qty
    const room = capacity(store) - store.stock[l.productId]
    if (qty > room) {
      notes.push(`${PRODUCT_BY_ID[l.productId].name}: не влезло ${qty - room} шт.`)
      qty = Math.max(0, room)
    }
    const affordable = Math.floor(budget / l.unitCost)
    if (qty > affordable) {
      notes.push(`${PRODUCT_BY_ID[l.productId].name}: не хватило денег на ${qty - affordable} шт.`)
      qty = affordable
    }
    if (qty <= 0) continue
    const before = store.stock[l.productId]
    store.avgCost[l.productId] = round2((before * store.avgCost[l.productId] + qty * l.unitCost) / (before + qty))
    store.stock[l.productId] = before + qty
    budget -= qty * l.unitCost
    cost += qty * l.unitCost
    lines.push({ productId: l.productId, qty, unitPrice: l.unitCost, stockAfter: store.stock[l.productId] })
  }
  if (!lines.length) {
    pushMessage(state, 'warn', `Поставка №${d.id} не принята: ${notes.join('; ')}`)
    return { ok: false, error: `Ничего не принято: ${notes.join('; ')}` }
  }
  recordOp(state, {
    type: 'purchase',
    storeId: d.storeId,
    source,
    lines,
    amount: -cost,
    deliveryId: d.id,
    ruleIds: d.ruleIds.length ? d.ruleIds : undefined,
    note: notes.length ? `Принято частично: ${notes.join('; ')}` : d.note ?? (d.source === 'auto' ? 'Заказ по правилу автоматизации' : undefined),
  })
  expense(state, d.storeId, 'delivery', d.fee, `Доставка поставки №${d.id}`, { deliveryId: d.id, source })
  if (notes.length) pushMessage(state, 'warn', `Поставка №${d.id} принята частично: ${notes.join('; ')}`)
  return { ok: true, message: `Принято ${lines.reduce((s, l) => s + l.qty, 0)} шт. на ${fmt(cost)} ₽ + доставка ${fmt(d.fee)} ₽` }
}

export function cancelDelivery(state: GameState, deliveryId: number): ActionResult {
  const idx = state.deliveries.findIndex((d) => d.id === deliveryId)
  if (idx < 0) return { ok: false, error: 'Поставка не найдена' }
  state.deliveries.splice(idx, 1)
  return { ok: true, message: 'Заказ отменён, деньги больше не зарезервированы' }
}

// ───────────────────────── деньги владельца, цены ─────────────────────────

/** Почему свободных денег меньше, чем в кассе: минус в кассе или деньги отложены под заказанные поставки */
function notEnough(state: GameState, head: string): string {
  if (state.cash <= 0) return `${head}: касса в минусе (${fmt(state.cash)} ₽)`
  return `${head}: остальное нужно на оплату заказанных поставок`
}

export function withdraw(state: GameState, amount: number): ActionResult {
  const a = Math.floor(amount)
  if (!(a > 0)) return { ok: false, error: 'Сумма должна быть больше нуля' }
  const avail = availableCash(state)
  if (a > avail) return { ok: false, error: notEnough(state, `Можно забрать не больше ${fmt(Math.max(0, avail))} ₽`) }
  state.ownerWallet += a
  recordOp(state, { type: 'withdrawal', storeId: null, source: 'player', lines: [], amount: -a, ownerDelta: a, note: 'Владелец забрал деньги себе' })
  return { ok: true, message: `${fmt(a)} ₽ переведено владельцу` }
}

/** Владелец возвращает свои деньги в бизнес. Это не выручка: в отчёте отдельная строка. */
export function deposit(state: GameState, amount: number): ActionResult {
  const a = Math.floor(amount)
  if (!(a > 0)) return { ok: false, error: 'Сумма должна быть больше нуля' }
  if (a > state.ownerWallet) return { ok: false, error: `В кармане владельца только ${fmt(state.ownerWallet)} ₽` }
  state.ownerWallet -= a
  recordOp(state, { type: 'deposit', storeId: null, source: 'player', lines: [], amount: a, ownerDelta: -a, note: 'Владелец вложил свои деньги в бизнес' })
  return { ok: true, message: `${fmt(a)} ₽ вложено в кассу бизнеса` }
}

export function loanLimit(state: GameState): number {
  return LOAN_LIMIT[state.stage]
}

/** Взять кредит в банке: деньги сразу в кассе, проценты каждый вечер */
export function takeLoan(state: GameState, amount: number): ActionResult {
  const a = Math.floor(amount)
  if (!(a > 0)) return { ok: false, error: 'Сумма должна быть больше нуля' }
  const room = loanLimit(state) - state.loan
  if (a > room) return { ok: false, error: `Банк даст ещё не больше ${fmt(Math.max(0, room))} ₽ (лимит на этапе «${stageTitle(state)}» ${fmt(loanLimit(state))} ₽)` }
  state.loan += a
  recordOp(state, { type: 'loan', storeId: null, source: 'player', lines: [], amount: a, loanDelta: a, note: `Кредит банка под ${LOAN_RATE * 100}% в день` })
  return { ok: true, message: `Банк выдал ${fmt(a)} ₽. Проценты ${fmt(loanInterest(state))} ₽ в день` }
}

export function repayLoan(state: GameState, amount: number): ActionResult {
  const a = Math.floor(Math.min(amount, state.loan))
  if (!(a > 0)) return { ok: false, error: state.loan > 0 ? 'Сумма должна быть больше нуля' : 'Долга нет' }
  const avail = availableCash(state)
  if (a > avail) return { ok: false, error: notEnough(state, `Свободно только ${fmt(Math.max(0, avail))} ₽`) }
  state.loan -= a
  recordOp(state, { type: 'loan', storeId: null, source: 'player', lines: [], amount: -a, loanDelta: -a, note: 'Погашение кредита' })
  return { ok: true, message: state.loan ? `Погашено ${fmt(a)} ₽, осталось ${fmt(state.loan)} ₽` : 'Кредит погашен полностью' }
}

export function priceBounds(productId: ProductId): [number, number] {
  const p = PRODUCT_BY_ID[productId]
  return [Math.ceil(p.basePrice * 0.5), Math.floor(p.basePrice * 2)]
}

export function setPrice(state: GameState, storeId: string, productId: ProductId, price: number): ActionResult {
  const [lo, hi] = priceBounds(productId)
  if (!Number.isFinite(price)) return { ok: false, error: 'Введите число' }
  const v = Math.round(price)
  if (v < lo || v > hi) return { ok: false, error: `Цена от ${lo} до ${hi} ₽` }
  getStore(state, storeId).prices[productId] = v
  return { ok: true, message: `Новая цена ${v} ₽ — повлияет на спрос со следующего дня` }
}

// ───────────────────────── развитие ─────────────────────────

export interface Check {
  label: string
  ok: boolean
  current: string
  target: string
}

export function upgradeChecks(state: GameState): Check[] {
  return [
    { label: 'Выручка за всё время', ok: state.totals.revenue >= UPGRADE_SHOP.minRevenue, current: `${fmt(state.totals.revenue)} ₽`, target: `${fmt(UPGRADE_SHOP.minRevenue)} ₽` },
    { label: 'Дней работы', ok: state.day >= UPGRADE_SHOP.minDay, current: String(state.day), target: String(UPGRADE_SHOP.minDay) },
    { label: 'Деньги на ремонт и 3 дня новых расходов', ok: availableCash(state) >= upgradeNeed(), current: `${fmt(availableCash(state))} ₽`, target: `${fmt(upgradeNeed())} ₽` },
  ]
}

/** Ремонт плюс запас на первые дни магазина: аренда и зарплата растут, а новые товары надо закупить */
export function upgradeNeed(): number {
  const k = KIND_CONFIG.shop
  return UPGRADE_SHOP.cost + GROWTH_CUSHION_DAYS * (k.rent + k.salary)
}

export function openStoreNeed(state: GameState): number {
  const k = KIND_CONFIG.shop
  return storeCost(state) + GROWTH_CUSHION_DAYS * (k.rent + k.salary) + RESERVE_DAYS * fixedCosts(state)
}

export function upgradeToShop(state: GameState): ActionResult {
  if (state.stage !== 'stall') return { ok: false, error: 'Ларёк уже стал магазином' }
  const failed = upgradeChecks(state).filter((c) => !c.ok)
  if (failed.length) return { ok: false, error: `Не выполнено: ${failed.map((c) => c.label.toLowerCase()).join(', ')}` }
  const store = state.stores[0]
  recordOp(state, { type: 'investment', storeId: store.id, source: 'player', lines: [], amount: -UPGRADE_SHOP.cost, category: 'upgrade', note: 'Ремонт и расширение: ларёк → магазин' })
  rescaleForecast(state, store, 'shop')
  store.kind = 'shop'
  store.name = 'Магазин у остановки'
  state.stage = 'shop'
  state.stageDays.shop = state.day
  pushMessage(state, 'good', 'Ларёк стал магазином: больше товаров, покупателей и места на складе. Новые товары нужно заказать.')
  campaignCheck(state)
  return { ok: true, message: 'Теперь у вас магазин' }
}

function rescaleForecast(state: GameState, store: StoreState, kind: StoreKind): void {
  const ratio = KIND_CONFIG[kind].demandMult / KIND_CONFIG[store.kind].demandMult
  for (const p of PRODUCTS) {
    const c = state.adaptation.forecast[store.id][p.id]
    c.initial = initialForecast(p, kind, store.district)
    c.value = round2(c.value * ratio)
  }
}

export function grossProfit(state: GameState): number {
  return Math.round(state.totals.revenue - state.totals.cogs)
}

/** Как будет называться следующая точка сети (или null, если сеть собрана) */
/** Точка, полученная не за деньги открытия (выкуп конкурента): имя по порядку, стартовый завоз через журнал */
export function addAcquiredStore(state: GameState, district: DistrictId): StoreState {
  const name = nextStoreName(state, district) ?? `Точка ${state.stores.length + 1}`
  const store = addStore(state, name, 'shop', district)
  store.acquired = true
  store.queue = []
  starterStock(state, store)
  return store
}

export function nextStoreName(state: GameState, district: DistrictId = 'yard'): string | null {
  if (state.stores.length >= maxStores(state)) return null
  const place = DISTRICTS[district].place
  if (!place) return `Магазин «${STORE_NAMES[(state.stores.length - 1) % STORE_NAMES.length]}»`
  const same = state.stores.filter((s) => s.name.startsWith(`Магазин «${place}`)).length
  return `Магазин «${place}${same ? ` ${same + 1}` : ''}»`
}

/** Три участка для следующей точки: двор и два района на выбор (зависят от зерна и номера точки) */
export function storeSites(state: GameState): DistrictId[] {
  const special: DistrictId[] = ['station', 'sleep', 'uni', 'office']
  const n = state.stores.length
  const a = Math.floor(hrand(state.seed, 1000 + n, 41) * 4)
  const b = (a + 1 + Math.floor(hrand(state.seed, 1000 + n, 42) * 3)) % 4
  const sites: DistrictId[] = ['yard', special[a], special[b]]
  // улучшение «Разведка участков»: четвёртый на выбор, в конце списка
  if (has(state, 'g_sites')) sites.push(special.find((d) => !sites.includes(d))!)
  return sites
}

export function openStoreChecks(state: GameState): Check[] {
  // новую точку можно открыть, когда последняя открытая проработала несколько дней:
  // иначе условия выполнены сразу после открытия и «можно расти» висит по кругу
  const lastOpen = state.stage === 'chain' ? Math.max(...state.stores.map((s) => s.openedDay)) : (state.stageDays.shop ?? state.day)
  const shopDays = state.stage === 'stall' ? 0 : state.day - lastOpen
  return [
    { label: 'Есть магазин', ok: state.stage !== 'stall', current: state.stage === 'stall' ? 'ларёк' : 'да', target: 'магазин' },
    {
      label: state.stage === 'chain' ? 'Дней работы последней точки' : 'Дней после открытия магазина',
      ok: shopDays >= OPEN_STORE.minShopDays,
      current: String(shopDays),
      target: String(OPEN_STORE.minShopDays),
    },
    { label: 'Валовая прибыль за всё время', ok: grossProfit(state) >= OPEN_STORE.minGrossProfit, current: `${fmt(grossProfit(state))} ₽`, target: `${fmt(OPEN_STORE.minGrossProfit)} ₽` },
    { label: 'Деньги на открытие и запас на расходы', ok: availableCash(state) >= openStoreNeed(state), current: `${fmt(availableCash(state))} ₽`, target: `${fmt(openStoreNeed(state))} ₽` },
    { label: 'Точек в сети', ok: state.stores.length < maxStores(state), current: String(state.stores.length), target: `до ${maxStores(state)}` },
  ]
}

/** Стартовый завоз новой точки на 2 дня по прогнозу: иначе она открывается с пустыми полками */
function starterStock(state: GameState, store: StoreState): number {
  const fee = deliveryFeeFor(state, store, KIND_CONFIG[store.kind].deliveryFee)
  const budget = availableCash(state) - fee - RESERVE_DAYS * fixedCosts(state)
  const want = availableProducts(state).map((p) => ({
    productId: p.id,
    qty: Math.min(capacity(store), Math.ceil(forecastOf(state, store.id, p.id).value * (has(state, 'c_manager') ? 4 : 2))),
    uc: unitCost(state, p.id),
  }))
  const total = want.reduce((s, w) => s + w.qty * w.uc, 0)
  if (budget <= 0 || total <= 0) return 0
  // если денег не хватает на всё, урезаем все товары поровну, а не набираем по порядку каталога
  const k = Math.min(1, budget / total)
  const lines: BasketItem[] = want.map((w) => ({ productId: w.productId, qty: Math.floor(w.qty * k) })).filter((l) => l.qty > 0)
  if (!lines.length) return 0
  const r = placeOrder(state, store.id, lines, { source: 'system', arriveDay: state.day, note: 'Стартовый завоз новой точки на 2 дня по прогнозу' })
  if (!r.ok) return 0
  acceptDelivery(state, r.deliveryId!, 'system')
  return lines.reduce((s, l) => s + l.qty, 0)
}

export function openStore(state: GameState, district: DistrictId = 'yard'): ActionResult & { storeId?: string } {
  const failed = openStoreChecks(state).filter((c) => !c.ok)
  if (failed.length) return { ok: false, error: `Не выполнено: ${failed.map((c) => c.label.toLowerCase()).join(', ')}` }
  if (!storeSites(state).includes(district)) return { ok: false, error: 'Этот участок сейчас не сдаётся' }
  if (extraDistrictSlot(state) && state.stores.length + 1 >= maxStores(state) && state.stores.some((s) => (s.district ?? 'yard') === district))
    return { ok: false, error: 'Последнее место в этой главе — только в новом районе: выберите участок не там, где уже есть ваши точки' }
  const name = nextStoreName(state, district)!
  recordOp(state, { type: 'investment', storeId: null, source: 'player', lines: [], amount: -storeCost(state), category: 'open_store', note: `Открытие точки: ${name}` })
  // этап сети ставим до завоза: в него входят товары сети и скидка поставщика
  const first = state.stage !== 'chain'
  state.stage = 'chain'
  state.stageDays.chain ??= state.day
  const store = addStore(state, name, 'shop', district)
  store.queue = generateQueue(state, store)
  const starter = starterStock(state, store)
  campaignCheck(state)
  pushMessage(state, 'good', `${name} открыт. ${first ? 'Теперь это сеть: поставщик даёт скидку 8%, доступны правила на всю сеть. ' : ''}${starter ? `Стартовый завоз ${starter} шт. уже на полках.` : 'Склад новой точки пуст: на завоз не хватило денег.'}`)
  return { ok: true, storeId: store.id, message: `${name} открыт${starter ? `, стартовый завоз ${starter} шт. уже на полках` : ''}` }
}

// ───────────────────────── автоматизация ─────────────────────────

export function addRule(state: GameState, rule: Omit<Rule, 'id' | 'createdDay'>): ActionResult & { ruleId?: string } {
  if (state.mods?.noRobots) return { ok: false, error: 'В этом прохождении без роботов: заказывайте товар сами' }
  if (state.rules.length >= RULE_LIMIT[state.stage]) return { ok: false, error: `На этапе «${stageTitle(state)}» можно не больше ${RULE_LIMIT[state.stage]} правил` }
  const err = validateRule(state, rule)
  if (err) return { ok: false, error: err }
  const r: Rule = { ...rule, id: `r${newId(state)}`, createdDay: state.day }
  state.rules.push(r)
  return { ok: true, ruleId: r.id, message: `Правило «${r.name}» сработает в конце дня` }
}

export function updateRule(state: GameState, id: string, patch: Partial<Omit<Rule, 'id' | 'createdDay'>>): ActionResult {
  const r = state.rules.find((x) => x.id === id)
  if (!r) return { ok: false, error: 'Правило не найдено' }
  const next = { ...r, ...patch }
  const err = validateRule(state, next)
  if (err) return { ok: false, error: err }
  Object.assign(r, patch)
  return { ok: true }
}

export function deleteRule(state: GameState, id: string): ActionResult {
  state.rules = state.rules.filter((r) => r.id !== id)
  return { ok: true }
}

function validateRule(state: GameState, r: Omit<Rule, 'id' | 'createdDay'>): string | null {
  if (!r.name.trim()) return 'Дайте правилу название'
  if (r.storeId === '*' && state.stage !== 'chain') return 'Правило на всю сеть доступно после открытия второй точки'
  if (r.storeId !== '*' && !state.stores.some((s) => s.id === r.storeId)) return 'Нет такого магазина'
  if (r.productId !== '*' && !PRODUCT_BY_ID[r.productId]) return 'Нет такого товара'
  const t = r.trigger
  if (t.kind === 'stock_below' && !(t.units >= 1 && t.units <= 500)) return 'Порог остатка — от 1 до 500 шт.'
  if (t.kind === 'cover_below' && !(t.days > 0 && t.days <= 30)) return 'Порог запаса — от 0,1 до 30 дней'
  const a = r.action
  if (a.kind === 'fixed' && !(Number.isInteger(a.qty) && a.qty >= 1 && a.qty <= 500)) return 'Количество — целое от 1 до 500'
  if (a.kind === 'up_to' && !(Number.isInteger(a.level) && a.level >= 1 && a.level <= 500)) return 'Уровень — целое от 1 до 500'
  if (a.kind === 'cover' && !(a.days > 0 && a.days <= 30)) return 'Запас — от 0,1 до 30 дней'
  return null
}

export function stageTitle(state: GameState): string {
  return { stall: 'Ларёк', shop: 'Магазин', chain: 'Сеть' }[state.stage]
}

interface PlannedLine {
  rule: Rule
  productId: ProductId
  qty: number
  forecast: number
  stockBefore: number
}

/** Вызывается в конце дня после обновления прогноза. Создаёт заказы с доставкой на следующее утро. */
export function runAutomation(state: GameState): void {
  if (state.mods?.noRobots || !state.rules.some((r) => r.enabled)) return
  // товар, который уже заказало правило выше: ключ «точка|товар» → имя правила.
  // Отмечаем только реальный заказ: если верхнее правило ничего не заказало, нижнее может сработать.
  const ordered = new Map<string, string>()
  const plan = new Map<string, PlannedLine[]>()
  // роботы не трогают резерв на аренду и зарплату: иначе любой слабый день уводит кассу в минус
  const reserve = RESERVE_DAYS * fixedCosts(state)
  let budget = availableCash(state) - reserve
  const log = (r: Rule, storeId: string, productId: ProductId, result: 'ordered' | 'skipped', qty: number, cost: number, forecast: number, stockBefore: number, reason: string) => {
    state.autoLog.push({ day: state.day, ruleId: r.id, ruleName: r.name, storeId, productId, result, qty, cost, forecast, stockBefore, reason })
  }
  for (const rule of state.rules) {
    if (!rule.enabled) continue
    const stores = rule.storeId === '*' ? state.stores : state.stores.filter((s) => s.id === rule.storeId)
    const products = rule.productId === '*' ? availableProducts(state) : availableProducts(state).filter((p) => p.id === rule.productId)
    for (const store of stores) {
      for (const p of products) {
        const key = `${store.id}|${p.id}`
        const stock = store.stock[p.id]
        const transit = inTransit(state, store.id, p.id)
        const have = stock + transit
        const f = forecastOf(state, store.id, p.id).value
        const fSafe = Math.max(f, 0.1)
        const triggered = rule.trigger.kind === 'stock_below' ? have < rule.trigger.units : have / fSafe < rule.trigger.days
        if (!triggered) continue
        const by = ordered.get(key)
        if (by !== undefined) {
          log(rule, store.id, p.id, 'skipped', 0, 0, f, stock, `Заказ уже создан другим правилом: «${by}» — второй заказ того же товара не делаю`)
          continue
        }
        const a = rule.action
        let reason = describeTrigger(rule, have, f)
        // улучшение «Роботы знают выходные»: в пятницу и субботу запас на четверть больше
        const wk = has(state, 'c_robot') && [4, 5].includes(weekdayIndex(state.day)) ? 1.25 : 1
        let qty = a.kind === 'fixed' ? a.qty : a.kind === 'up_to' ? a.level - have : Math.ceil(f * a.days * wk) - have
        if (qty <= 0) {
          const target = a.kind === 'up_to' ? `${a.level} шт.` : `${Math.ceil(f * (a.kind === 'cover' ? a.days : 0))} шт. (${a.kind === 'cover' ? a.days : 0} дн. по прогнозу)`
          log(rule, store.id, p.id, 'skipped', 0, 0, f, stock, `${reason}; целевой запас уже набран: на складе и в пути ${have} шт., цель ${target}`)
          continue
        }
        const room = capacity(store) - have
        if (room <= 0) {
          log(rule, store.id, p.id, 'skipped', 0, 0, f, stock, `${reason}; нет места на складе: занято ${have} из ${capacity(store)} шт. с учётом пути`)
          continue
        }
        if (qty > room) {
          qty = room
          reason += `; урезано до места на складе (${room} шт.)`
        }
        const uc = unitCost(state, p.id)
        const isFirst = !plan.has(store.id)
        const fee = isFirst ? deliveryFeeFor(state, store, KIND_CONFIG[store.kind].deliveryFee) : 0
        if (qty * uc + fee > budget) {
          const can = Math.floor((budget - fee) / uc)
          if (can <= 0) {
            log(rule, store.id, p.id, 'skipped', 0, 0, f, stock, `${reason}; не хватает денег: нужно ${fmt(qty * uc + fee)} ₽, можно потратить ${fmt(Math.max(0, budget))} ₽ (резерв ${fmt(reserve)} ₽ на ${RESERVE_DAYS} дн. аренды и зарплаты не трогаю)`)
            continue
          }
          reason += `; денег хватило на ${can} из ${qty} шт.`
          qty = can
        }
        // отдельная доставка ради пары штук дороже, чем они принесут
        if (isFirst && qty * Math.max(0, store.prices[p.id] - uc) < fee) {
          log(rule, store.id, p.id, 'skipped', 0, 0, f, stock, `${reason}; партия ${qty} шт. принесёт меньше, чем стоит доставка ${fmt(fee)} ₽ — жду, пока наберётся больше`)
          continue
        }
        ordered.set(key, rule.name)
        budget -= qty * uc + fee
        if (isFirst) plan.set(store.id, [])
        plan.get(store.id)!.push({ rule, productId: p.id, qty, forecast: f, stockBefore: stock })
        log(rule, store.id, p.id, 'ordered', qty, qty * uc, f, stock, reason)
      }
    }
  }
  for (const [storeId, lines] of plan) {
    const res = placeOrder(state, storeId, lines.map((l) => ({ productId: l.productId, qty: l.qty })), {
      source: 'auto',
      ruleIds: [...new Set(lines.map((l) => l.rule.id))],
      arriveDay: state.day + 1 + supplierLead(state),
    })
    if (!res.ok) pushMessage(state, 'warn', `Автозаказ для ${getStore(state, storeId).name} не прошёл: ${res.error}`)
  }
  if (state.autoLog.length > AUTOLOG_CAP) state.autoLog.splice(0, state.autoLog.length - AUTOLOG_CAP)
}

function describeTrigger(rule: Rule, have: number, f: number): string {
  if (rule.trigger.kind === 'stock_below') return `остаток с учётом пути ${have} < ${rule.trigger.units}`
  const ru = (n: number) => String(round2(n)).replace('.', ',')
  return `запаса на ${ru(have / Math.max(f, 0.1))} дн. — меньше ${ru(rule.trigger.days)} (прогноз ${ru(f)} шт. в день)`
}

// ───────────────────────── адаптация ─────────────────────────

/**
 * Экспоненциальное сглаживание спроса: новый = старый + α·(наблюдение − старый).
 * Наблюдение — сколько штук спросили за день (продано + не хватило), поэтому
 * дефицит не занижает прогноз. Прошлые операции не меняются: прогноз влияет
 * только на будущие автозаказы и подсказки.
 */
export function updateForecasts(state: GameState): void {
  const a = state.adaptation
  for (const store of state.stores) {
    for (const p of availableProducts(state)) {
      const c = a.forecast[store.id][p.id]
      const observed = store.todayRequested[p.id] ?? 0
      const before = c.value
      const raw = before + a.alpha * (observed - before)
      const after = round2(Math.min(c.initial * FORECAST_MAX_RATIO, Math.max(c.initial * FORECAST_MIN_RATIO, raw)))
      c.value = after
      c.samples++
      c.lastObserved = observed
      c.lastDay = state.day
      a.history.push({ day: state.day, storeId: store.id, productId: p.id, before, observed, after })
    }
  }
  if (a.history.length > HISTORY_CAP) a.history.splice(0, a.history.length - HISTORY_CAP)
}

export function setAlpha(state: GameState, alpha: number): ActionResult {
  if (!(alpha >= ALPHA_MIN && alpha <= ALPHA_MAX)) return { ok: false, error: `α от ${ALPHA_MIN} до ${ALPHA_MAX}` }
  state.adaptation.alpha = round2(alpha)
  return { ok: true }
}

export function resetAdaptation(state: GameState): ActionResult {
  const a = state.adaptation
  for (const storeId of Object.keys(a.forecast)) {
    for (const c of Object.values(a.forecast[storeId])) {
      c.value = c.initial
      c.samples = 0
      c.lastObserved = null
      c.lastDay = null
    }
  }
  a.history = []
  a.alpha = DEFAULT_ALPHA
  a.resets++
  a.lastResetDay = state.day
  pushMessage(state, 'info', 'Адаптация сброшена: прогнозы вернулись к оценкам из справочника, α = 0,3. Журнал операций не изменился.')
  return { ok: true, message: 'Прогнозы сброшены к справочным' }
}

// ───────────────────────── формат ─────────────────────────

export function fmt(n: number): string {
  // неразрывный пробел: «1 000 ₽» не переносится посередине на узком экране
  return Math.round(n).toLocaleString('ru-RU').replace(/[\s\u202f]/g, '\u00a0')
}
