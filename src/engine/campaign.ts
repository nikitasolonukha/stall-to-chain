// Кампания версии 2: главы, цели дня и недели, достижения, события с выбором.
// Правила те же, что у движка: никаких Math.random и Date. Случайность событий и целей берётся
// из хеша «зерно + день», а не из генератора покупателей, поэтому путь игрока, который
// не трогает события, остаётся тем же, что в версии 1 (это держит reel.test.ts).

import { makeStreetEvent, priceOk, resolveStreet, STREET_KINDS, streetKinds } from './street'
import { KIND_CONFIG, PRODUCTS, PRODUCT_BY_ID } from './catalog'
import {
  acceptDelivery,
  availableCash,
  availableProducts,
  capacity,
  expense,
  fmt,
  forecastOf,
  inTransit,
  placeOrder,
  pushMessage,
  unitCost,
  weekdayIndex,
  WEEKDAYS,
} from './engine'
import { cityEvening, cityTasks } from './city'
import { pathEvening, pathMult, pathTasks } from './path'
import { CITIES, regionsEvening, regionsRecords, regionTasks } from './regions'
import { INCIDENTS, incidentsEvening, makeIncident, resolveIncident } from './incidents'
import { q, rivalEvening, rivalMult, rivalTasks, startRival } from './rival'
import { summarize } from './reports'
import type { ActionResult, Campaign, Effect, GameEvent, GameState, Goal, ProductId, StoreState } from './types'

/** Детерминированное «случайное» число 0…1 из зерна, дня и номера броска. Состояние игры не меняет. */
export function hrand(seed: number, day: number, salt: number): number {
  let h = (seed | 0) ^ Math.imul(day + 0x9e37, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca77)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export function pick<T>(items: T[], r: number): T {
  return items[Math.min(items.length - 1, Math.floor(r * items.length))]
}

export function newCampaign(): Campaign {
  return {
    chapter: 1,
    chapterStart: { 1: 1 },
    justFinished: [],
    stars: 0,
    achievements: {},
    daily: null,
    weekly: null,
    goalLog: [],
    events: [],
    decisions: [],
    effects: [],
    // первое решение — в первый же день: что выставить у входа
    nextEventDay: 1,
    regulars: {},
    feature: null,
    rush: null,
    sold: {},
    days: [],
    rival: null,
    perks: [],
    discounts: [],
    delays: [],
    inspections: [],
    supplier: 'base',
    path: null,
    pathStores: [],
    brands: [],
    quality: 0,
    rating: 4,
    cities: [],
    records: { value: 0, week: 0 },
    dc: null,
    stop: null,
  }
}

// ───────────────────────── главы ─────────────────────────

export interface Task {
  label: string
  ok: boolean
  current: number
  target: number
  unit?: string
}

export interface ChapterDef {
  n: number
  title: string
  goal: string
  /** Что нового в главе: одна строка для экрана главы */
  news: string
}

export const CHAPTERS: ChapterDef[] = [
  { n: 1, title: 'Ларёк', goal: 'Перестроить ларёк в магазин', news: 'Закупка, цены, первый робот. Каждый день — своя цель, иногда заходит оптовик.' },
  { n: 2, title: 'Магазин', goal: 'Открыть вторую точку', news: 'Десять товаров, цели недели, реклама и ярмарка по желанию.' },
  { n: 3, title: 'Сеть района', goal: 'Собрать сеть из 4 точек в разных районах', news: 'Для каждой точки выбираете участок: вокзал, спальный район, университет или бизнес-центр. У каждого свой спрос, аренда и выходные.' },
  { n: 4, title: 'Конкурент', goal: 'Выдержать конкурента: закрыть, выкупить или держать его долю не выше 35% 10 дней', news: 'Рядом с вашей лучшей точкой открывается дискаунтер. Цена, карта лояльности или товары, которых у него нет. События теперь случаются сами.' },
  { n: 5, title: 'Город', goal: 'Сеть из 8 точек, закупка дешевле, прибыль 450 000 ₽ за неделю', news: 'Ещё четыре точки — уже в городе, по 90 000 ₽. Можно перейти на оптовую базу (дешевле, но дольше везёт) или построить распределительный центр.' },
  { n: 6, title: 'Свой путь', goal: 'Выбрать путь сети и довести его до конца, прибыль 600 000 ₽ за неделю', news: 'Развилка на всю игру: своя марка, доставка на дом или премиум. Каждый путь — свои вложения и своя цель; второе прохождение другим путём играется иначе.' },
  { n: 7, title: 'Новые города', goal: 'Филиалы в трёх городах и стоимость сети 20 млн ₽', news: 'Заводской, Приморск и Столица: у каждого свой доход и цена входа. Кого поставить управляющим и когда расширять филиал — решать вам. Дальше — финал и свободная игра.' },
]

/** Последняя глава, которая уже есть в игре. Дальше — «продолжение следует» */
export const LAST_CHAPTER = CHAPTERS.length

export function chapterDef(n: number): ChapterDef | null {
  return CHAPTERS.find((c) => c.n === n) ?? null
}

/** Итоги последних дней. Журнал упорядочен по дням, поэтому берём только его хвост, а архив — если период старше журнала */
export function recentSummary(state: GameState, from: number, to: number) {
  return recentSummaryFor(state, null, from, to)
}

/** То же по одной точке (null — вся компания) */
export function recentSummaryFor(state: GameState, storeId: string | null, from: number, to: number) {
  let i = state.ops.length
  while (i > 0 && state.ops[i - 1].day >= from) i--
  const oldest = state.ops[0]?.day ?? state.day
  return summarize(i === 0 ? state.ops : state.ops.slice(i), { fromDay: from, toDay: to, storeId: storeId ?? 'all' }, from < oldest ? state.archive : [])
}

/** Сумма результата за дни from…to: из накопленных итогов дней, а если их нет (старое сохранение) — по журналу */
function sumResult(state: GameState, from: number, to: number): number {
  const days = state.campaign.days
  const have = days.filter((x) => x.day >= from && x.day <= to)
  if (have.length === to - from + 1) return have.reduce((s, x) => s + x.result, 0)
  return recentSummary(state, from, to).result
}

export function weekResult(state: GameState, to = state.day - 1): number {
  return sumResult(state, Math.max(1, to - 6), to)
}

/** Вечером: итоги прошедшего дня в короткую историю */
function recordDay(state: GameState): void {
  const s = recentSummary(state, state.day, state.day)
  const days = state.campaign.days
  days.push({ day: state.day, revenue: s.revenue, result: s.result, sales: s.salesCount, missed: s.missedCount })
  if (days.length > 28) days.splice(0, days.length - 28)
}

/** Пункты главы. quick: дорогие пункты (сумма по журналу) не считаются, пока не выполнены дешёвые — так вечерняя проверка не тормозит перемотку */
export function chapterTasks(state: GameState, n = state.campaign.chapter, quick = false): Task[] {
  const shopProducts = PRODUCTS.filter((p) => p.unlock !== 'chain')
  switch (n) {
    case 4:
      return rivalTasks(state, quick)
    case 5:
      return cityTasks(state, quick)
    case 6:
      return pathTasks(state, quick)
    case 7:
      return regionTasks(state)
    case 1:
      return [
        { label: 'Первая продажа', ok: state.totals.revenue > 0, current: state.totals.revenue > 0 ? 1 : 0, target: 1 },
        { label: 'Выручка за всё время', ok: state.totals.revenue >= 30000, current: Math.round(state.totals.revenue), target: 30000, unit: '₽' },
        { label: 'Ларёк перестроен в магазин', ok: state.stage !== 'stall', current: state.stage !== 'stall' ? 1 : 0, target: 1 },
      ]
    case 2: {
      const kinds = shopProducts.filter((p) => (state.campaign.sold[p.id] ?? 0) > 0).length
      return [
        { label: 'Робот-закупщик работает', ok: state.rules.some((r) => r.enabled), current: state.rules.some((r) => r.enabled) ? 1 : 0, target: 1 },
        { label: 'Продан каждый из 10 товаров магазина', ok: kinds >= shopProducts.length, current: kinds, target: shopProducts.length },
        { label: 'Вторая точка открыта', ok: state.stores.length >= 2, current: Math.min(2, state.stores.length), target: 2 },
      ]
    }
    case 3: {
      const week = state.day > 1 && !(quick && state.stores.length < 4) ? weekResult(state) : 0
      const districts = new Set(state.stores.map((s) => s.district ?? 'yard')).size
      return [
        { label: 'Точек в сети', ok: state.stores.length >= 4, current: state.stores.length, target: 4 },
        { label: 'Районов, где есть ваши точки', ok: districts >= 2, current: districts, target: 2 },
        { label: 'Прибыль сети за последние 7 дней', ok: week >= 100000, current: Math.round(week), target: 100000, unit: '₽' },
      ]
    }
  }
  return []
}

/** Глава выполнена — открыть следующую. Вызывается вечером и после действий роста. */
export function campaignCheck(state: GameState): void {
  checkAchievements(state)
  checkChapter(state)
}

export function checkChapter(state: GameState): void {
  const c = state.campaign
  for (let guard = 0; guard < 10; guard++) {
    if (c.chapter > LAST_CHAPTER) return
    const tasks = chapterTasks(state, c.chapter, true)
    if (!tasks.length || !tasks.every((t) => t.ok)) return
    const done = c.chapter
    c.chapter++
    c.chapterStart[c.chapter] = state.day
    if (c.chapter === 4) startRival(state)
    c.justFinished.push(done)
    if (done === LAST_CHAPTER) grant(state, 'final')
    c.stars += 10
    const next = chapterDef(c.chapter)
    pushMessage(state, 'good', `Глава ${done} «${chapterDef(done)!.title}» пройдена: +10 звёзд.${next ? ` Глава ${next.n}: ${next.title}. ${next.goal}.` : ' Это всё, что есть в игре сейчас: дальше сеть работает в свободном режиме.'}`)
    c.stop = `Глава ${done} пройдена`
  }
}

// ───────────────────────── цели дня и недели ─────────────────────────

function roundUp(n: number, step: number): number {
  return Math.ceil(n / step) * step
}

function todaySold(state: GameState, productId: ProductId): number {
  return state.stores.reduce((s, st) => s + (st.todaySold[productId] ?? 0), 0)
}

export interface GoalProgress {
  current: number
  target: number
  ok: boolean
  /** для «без потерь»: сколько ушло ни с чем */
  note?: string
}

export function goalProgress(state: GameState, g: Goal): GoalProgress {
  switch (g.kind) {
    case 'sell': {
      const cur = todaySold(state, g.productId!)
      return { current: cur, target: g.target, ok: cur >= g.target }
    }
    case 'no_missed': {
      let sales = 0
      let missed = 0
      // журнал упорядочен по дням: идём с конца, пока не дошли до прошлых дней
      for (let i = state.ops.length - 1; i >= 0 && state.ops[i].day >= g.from; i--) {
        const op = state.ops[i]
        if (op.day !== g.from) continue
        if (op.type === 'sale') sales++
        if (op.type === 'missed') missed++
      }
      return { current: sales, target: g.target, ok: missed === 0 && sales >= g.target, note: missed ? `ушли ни с чем: ${missed}` : undefined }
    }
    case 'revenue': {
      let cur = 0
      for (let i = state.ops.length - 1; i >= 0 && state.ops[i].day >= g.from; i--) if (state.ops[i].day === g.from && state.ops[i].type === 'sale') cur += state.ops[i].amount
      return { current: Math.round(cur), target: g.target, ok: cur >= g.target }
    }
    case 'week_missed': {
      const s = recentSummary(state, g.from, Math.min(g.to, state.day))
      const total = s.salesCount + s.missedCount
      const share = total ? (s.missedCount / total) * 100 : 0
      // цель «меньше 5%»: показываем, сколько процентов ушло ни с чем
      return { current: Math.round(share * 10) / 10, target: g.target, ok: total >= 20 && share < g.target }
    }
    case 'week_profit': {
      // сегодняшний день ещё идёт: его считаем по журналу, прошлые — из итогов дней
      const last = Math.min(g.to, state.day)
      const r = (last > g.from ? sumResult(state, g.from, last - 1) : 0) + (state.campaign.days.at(-1)?.day === last ? state.campaign.days.at(-1)!.result : recentSummary(state, last, last).result)
      return { current: Math.round(r), target: g.target, ok: r >= g.target }
    }
    case 'week_offer': {
      const n = state.campaign.decisions.filter((d) => d.day >= g.from && d.day <= g.to && (d.active ?? d.choice !== 'skip')).length
      return { current: n, target: g.target, ok: n >= g.target }
    }
  }
}

function makeDaily(state: GameState): Goal | null {
  const d = state.day
  if (d < 2) return null
  const kinds: Goal['kind'][] = ['sell', 'sell', 'no_missed']
  if (d >= 4) kinds.push('revenue')
  const kind = pick(kinds, hrand(state.seed, d, 11))
  const base = { from: d, to: d, stars: 1, done: null }
  if (kind === 'sell') {
    const cands = availableProducts(state)
      .map((p) => ({ p, f: state.stores.reduce((s, st) => s + forecastOf(state, st.id, p.id).value, 0) }))
      .filter((x) => x.f >= 3)
    if (!cands.length) return null
    const { p, f } = pick(cands, hrand(state.seed, d, 12))
    const target = Math.max(5, Math.ceil(f * 1.1))
    return { ...base, kind, productId: p.id, target, title: `Продать ${target} шт.: ${p.name}` }
  }
  if (kind === 'no_missed') {
    const target = state.stage === 'stall' ? 10 : 30 * state.stores.length
    return { ...base, kind, target, title: `Ни одного покупателя без покупки (и не меньше ${target} продаж)` }
  }
  const recent = state.campaign.days.filter((x) => x.day >= d - 3)
  const avg = recent.length ? recent.reduce((a, x) => a + x.revenue, 0) / recent.length : recentSummary(state, Math.max(1, d - 3), d - 1).revenue / Math.min(3, d - 1)
  if (avg < 500) return null
  const target = roundUp(avg * 1.1, 100)
  return { ...base, kind: 'revenue', target, title: `Выручка за день от ${fmt(target)} ₽` }
}

function makeWeekly(state: GameState): Goal | null {
  const d = state.day
  if (d < 8 || weekdayIndex(d) !== 0) return null
  const kinds: Goal['kind'][] = ['week_missed', 'week_profit']
  if (state.campaign.decisions.length || state.day >= 10) kinds.push('week_offer')
  const kind = pick(kinds, hrand(state.seed, d, 21))
  const base = { from: d, to: d + 6, stars: 3, done: null }
  if (kind === 'week_missed') return { ...base, kind, target: 5, title: 'За неделю без покупки уходят меньше 5% покупателей' }
  if (kind === 'week_offer') return { ...base, kind, target: 1, title: 'Принять хотя бы одно предложение за неделю' }
  const last = weekResult(state)
  const target = Math.max(1000, roundUp(last * 1.1, 1000))
  return { ...base, kind: 'week_profit', target, title: `Прибыль недели от ${fmt(target)} ₽` }
}

function finishGoal(state: GameState, g: Goal, ok: boolean): void {
  g.done = ok
  const c = state.campaign
  if (ok) c.stars += g.stars
  c.goalLog.push({ day: state.day, title: g.title, done: ok, stars: ok ? g.stars : 0 })
  if (c.goalLog.length > 60) c.goalLog.splice(0, c.goalLog.length - 60)
  if (ok) pushMessage(state, 'good', `Цель выполнена: ${g.title}. +${g.stars} ${g.stars === 1 ? 'звезда' : 'звезды'}.`)
}

// ───────────────────────── достижения ─────────────────────────

export interface AchievementDef {
  id: string
  title: string
  text: string
  /** украшение улицы, которое открывает достижение */
  decor?: string
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_sale', title: 'Первая продажа', text: 'Продать что-нибудь первому покупателю', decor: 'flowers' },
  { id: 'robot', title: 'Первый робот', text: 'Настроить правило автозаказа' },
  { id: 'clean_day', title: 'Без потерь', text: 'День без ушедших ни с чем, от 20 продаж', decor: 'garland' },
  { id: 'shop', title: 'Магазин', text: 'Перестроить ларёк в магазин', decor: 'awning' },
  { id: 'chain', title: 'Сеть', text: 'Открыть вторую точку' },
  { id: 'four', title: 'Сеть района', text: 'Собрать 4 точки', decor: 'neon' },
  { id: 'rev100k', title: '100 тысяч', text: 'Выручка за всё время 100\u00a0000\u00a0₽' },
  { id: 'rev1m', title: 'Миллион', text: 'Выручка за всё время 1\u00a0000\u00a0000\u00a0₽', decor: 'flag' },
  { id: 'wholesale', title: 'Сделка', text: 'Купить партию у оптовика' },
  { id: 'ad', title: 'Реклама', text: 'Дать объявление в газету' },
  { id: 'fair', title: 'Ярмарка', text: 'Поставить лоток на ярмарке', decor: 'bench' },
  { id: 'week', title: 'Чистая неделя', text: 'Выполнить цель недели' },
  { id: 'stars25', title: '25 звёзд', text: 'Набрать 25 звёзд', decor: 'cat' },
  { id: 'rival_out', title: 'Улица наша', text: 'Конкурент закрылся после ценовой войны', decor: 'trophy' },
  { id: 'rival_buy', title: 'Поглощение', text: 'Выкупить точку конкурента' },
  { id: 'loyal', title: 'Свои покупатели', text: 'Удержать долю конкурента не выше 35% 10 дней' },
  { id: 'bulk', title: 'Опт', text: 'Перейти на оптовую базу' },
  { id: 'dc', title: 'Свой склад', text: 'Построить распределительный центр', decor: 'truck' },
  { id: 'eight', title: 'Сеть города', text: 'Собрать 8 точек', decor: 'balloons' },
  { id: 'brand', title: 'Своя марка', text: 'Своя марка в трёх категориях' },
  { id: 'delivery', title: 'Курьеры', text: 'Доставка на дом из пяти точек', decor: 'scooter' },
  { id: 'premium', title: 'Премиум', text: 'Премиум-ремонт в четырёх точках' },
  { id: 'city', title: 'Второй город', text: 'Открыть филиал в новом городе', decor: 'flag2' },
  { id: 'three_cities', title: 'Три города', text: 'Филиалы во всех трёх городах' },
  { id: 'final', title: 'От ларька до сети', text: 'Пройти все главы', decor: 'fireworks' },
  { id: 'showcase', title: 'Холодное', text: 'Поставить витрину с напитками или новый холодильник' },
]

export function grant(state: GameState, id: string): void {
  const c = state.campaign
  // решения по событиям без своего достижения (жара, проверка…) коллекцию не пополняют
  if (c.achievements[id] || !ACHIEVEMENTS.some((a) => a.id === id)) return
  c.achievements[id] = state.day
  const a = ACHIEVEMENTS.find((x) => x.id === id)
  if (a) pushMessage(state, 'good', `Достижение «${a.title}»${a.decor ? ': на улице появилось новое украшение' : ''}.`)
}

function checkAchievements(state: GameState): void {
  const c = state.campaign
  if (state.totals.revenue > 0) grant(state, 'first_sale')
  if (state.rules.length) grant(state, 'robot')
  if (state.stage !== 'stall') grant(state, 'shop')
  if (state.stores.length >= 2) grant(state, 'chain')
  if (state.stores.length >= 4) grant(state, 'four')
  if (state.stores.length >= 8) grant(state, 'eight')
  if (state.totals.revenue >= 100000) grant(state, 'rev100k')
  if (state.totals.revenue >= 1000000) grant(state, 'rev1m')
  if (c.stars >= 25) grant(state, 'stars25')
  for (const d of c.decisions) if (d.choice !== 'skip') grant(state, d.kind)
}

// ───────────────────────── события ─────────────────────────

function storeRoom(state: GameState, st: StoreState, productId: ProductId): number {
  return capacity(st) - st.stock[productId] - inTransit(state, st.id, productId)
}

function makeEvent(state: GameState): GameEvent | null {
  const d = state.day
  const kinds: GameEvent['kind'][] = [...streetKinds(state)]
  if (d >= 4 && !state.mods?.oneSupplier) kinds.push('wholesale')
  if (d >= 6) kinds.push('ad')
  if (d >= 8 && state.stage !== 'chain') kinds.push('fair')
  // с главы 4 — события, которые случаются сами, и выбор только в том, как ответить
  if (state.campaign.chapter >= 4) kinds.push(...INCIDENTS, ...INCIDENTS)
  if (state.campaign.cities.length) kinds.push('branch', 'branch')
  if (!kinds.length) return null
  const kind = pick(kinds, hrand(state.seed, d, 31))
  if (INCIDENTS.includes(kind)) return makeIncident(state, kind)
  if ((STREET_KINDS as readonly string[]).includes(kind)) return makeStreetEvent(state, kind)
  if (kind === 'branch') {
    const city = pick(state.campaign.cities, hrand(state.seed, d, 34))
    const def = CITIES[city.id]
    const cost = Math.round(def.base * 3)
    return {
      uid: state.nextId++,
      kind,
      day: d,
      storeId: '*',
      productId: city.id,
      cost,
      title: `Управляющий из города ${def.title}`,
      text: `Управляющий филиала просит ${fmt(cost)} ₽ на местную рекламу: 14 дней доход филиала будет на 20% больше. Окупается, если доход филиала за две недели больше ${fmt(Math.round(cost / 0.2 / 14))} ₽ в день.`,
      choices: [
        { id: 'buy', label: `Дать ${fmt(cost)} ₽`, hint: 'доход филиала +20% на 14 дней' },
        { id: 'skip', label: 'Отказать', hint: 'ничего не изменится' },
      ],
      fallback: 'skip',
    }
  }
  const uid = state.nextId++
  const store = pick(state.stores, hrand(state.seed, d, 32))
  if (kind === 'wholesale') {
    const cands = availableProducts(state).filter((p) => storeRoom(state, store, p.id) >= 20 && forecastOf(state, store.id, p.id).value >= 2)
    if (!cands.length) return null
    const p = pick(cands, hrand(state.seed, d, 33))
    const room = storeRoom(state, store, p.id)
    const qty = Math.min(room, Math.max(20, roundUp(forecastOf(state, store.id, p.id).value * 4, 10)))
    const price = Math.round(unitCost(state, p.id) * 0.65)
    const fee = KIND_CONFIG[store.kind].deliveryFee
    return {
      uid,
      kind,
      day: d,
      storeId: store.id,
      productId: p.id,
      qty,
      cost: qty * price + fee,
      title: 'Оптовик у ворот',
      text: `Оптовик распродаёт остатки: ${p.name}, ${qty} шт. по ${fmt(price)} ₽ вместо ${fmt(unitCost(state, p.id))} ₽ — на 35% дешевле. Только сегодня, привезёт в ${q(store.name)}. Прогноз спроса там ${forecastOf(state, store.id, p.id).value.toFixed(1).replace('.', ',')} шт. в день, место на складе ещё на ${room} шт.`,
      choices: [
        { id: 'take', label: `Взять за ${fmt(qty * price + fee)} ₽`, hint: `товар ${fmt(qty * price)} ₽ + доставка ${fmt(fee)} ₽; деньги и место на складе будут заняты` },
        { id: 'skip', label: 'Отказаться', hint: 'ничего не изменится' },
      ],
      fallback: 'skip',
    }
  }
  if (kind === 'ad') {
    const cost = state.stage === 'stall' ? 2000 : 6000 * state.stores.length
    return {
      uid,
      kind,
      day: d,
      storeId: '*',
      cost,
      title: 'Реклама в районной газете',
      text: `Газета предлагает объявление за ${fmt(cost)} ₽: со следующего дня 5 дней покупателей будет на 15% больше${state.stores.length > 1 ? ' во всех точках' : ''}. Окупится, только если на полках хватит товара.`,
      choices: [
        { id: 'buy', label: `Дать объявление за ${fmt(cost)} ₽`, hint: 'расход сегодня, поток +15% с завтра на 5 дней' },
        { id: 'skip', label: 'Не сейчас', hint: 'ничего не изменится' },
      ],
      fallback: 'skip',
    }
  }
  // ярмарка в ближайшую субботу, но не раньше чем через 2 дня — чтобы успеть запастись
  let target = d + 2
  while (weekdayIndex(target) !== 5) target++
  const fairStore = state.stores[0]
  const goods = ['water', 'chips', 'gum', 'choco'].filter((id) => availableProducts(state).some((p) => p.id === id))
  return {
    uid,
    kind: 'fair',
    day: d,
    storeId: fairStore.id,
    target,
    cost: 1500,
    title: `Ярмарка в субботу, день ${target}`,
    text: `В субботу у остановки ярмарка. Место для лотка — 1 500 ₽. В этот день ${goods.map((g) => PRODUCT_BY_ID[g].name.toLowerCase()).join(', ')} продаются в 1,8 раза лучше. Запаситесь заранее: робот видит только прогноз, про ярмарку он не знает.`,
    choices: [
      { id: 'buy', label: 'Занять место за 1 500 ₽', hint: `расход сегодня, спрос ×1,8 в ${WEEKDAYS[5].toLowerCase()} (день ${target})` },
      { id: 'skip', label: 'Пропустить', hint: 'ничего не изменится' },
    ],
    fallback: 'skip',
  }
}

/** Сколько стоит вариант события */
export function choiceCost(ev: GameEvent, choiceId: string): number {
  const ch = ev.choices.find((x) => x.id === choiceId)
  if (ch?.cost !== undefined) return ch.cost
  return choiceId === 'skip' ? 0 : (ev.cost ?? 0)
}

/**
 * Решение игрока по событию. Все деньги и товары — через обычные операции журнала.
 * force: вечером без решения срабатывает вариант по умолчанию, даже если денег на него не хватает
 * (как аренда: касса может уйти в минус, и игра это объяснит).
 */
export function resolveEvent(state: GameState, uid: number, choiceId: string, force = false): ActionResult {
  const c = state.campaign
  const ev = c.events.find((e) => e.uid === uid)
  if (!ev) return { ok: false, error: 'Это событие уже прошло' }
  const choice = ev.choices.find((x) => x.id === choiceId)
  if (!choice) return { ok: false, error: 'Нет такого варианта' }
  const cost = choiceCost(ev, choiceId)
  // бесплатный вариант (отказ) доступен всегда, даже когда касса в минусе
  if (!force && ev.kind !== 'wholesale' && cost > 0 && cost > availableCash(state)) {
    return { ok: false, error: `Не хватает денег: нужно ${fmt(cost)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  }
  let message = 'Решение принято'
  if ((STREET_KINDS as readonly string[]).includes(ev.kind)) {
    const r = resolveStreet(state, ev, choiceId, cost)
    if (!r.ok) return r
    message = r.message ?? message
  } else if (INCIDENTS.includes(ev.kind)) {
    const r = resolveIncident(state, ev, choiceId, cost)
    if (!r.ok) return r
    message = r.message ?? message
  } else if (ev.kind === 'wholesale' && choiceId === 'take') {
    const r = placeOrder(state, ev.storeId, [{ productId: ev.productId!, qty: ev.qty! }], { source: 'player', arriveDay: state.day, note: 'Оптовик: партия со скидкой 35%', unitCostMult: 0.65 })
    if (!r.ok) return r
    const a = acceptDelivery(state, r.deliveryId!, 'player')
    if (!a.ok) return a
    message = `Партия у вас на складе: ${PRODUCT_BY_ID[ev.productId!].name} ${ev.qty} шт.`
  } else if (ev.kind === 'ad' && choiceId === 'buy') {
    expense(state, null, 'marketing', cost, 'Реклама в районной газете')
    addEffect(state, { storeId: '*', products: '*', mult: 1.15, from: state.day + 1, to: state.day + 5, label: 'Реклама: поток +15%' })
    message = `Объявление выйдет завтра: 5 дней покупателей на 15% больше`
  } else if (ev.kind === 'fair' && choiceId === 'buy') {
    expense(state, ev.storeId, 'marketing', cost, `Место на ярмарке, день ${ev.target}`)
    const goods = ['water', 'chips', 'gum', 'choco'].filter((id) => availableProducts(state).some((p) => p.id === id))
    addEffect(state, { storeId: ev.storeId, products: goods, mult: 1.8, from: ev.target!, to: ev.target!, label: 'Ярмарка' })
    message = `Место на ярмарке за вами: день ${ev.target}. Запаситесь водой и снеками`
  } else if (ev.kind === 'branch' && choiceId === 'buy') {
    expense(state, null, 'marketing', cost, `Реклама филиала ${CITIES[ev.productId as keyof typeof CITIES].title}`)
    const city = c.cities.find((x) => x.id === ev.productId)
    if (city) city.boostTo = state.day + 13 // доход сегодняшнего вечера уже с рекламой: ровно 14 вечеров
    message = 'Филиал запускает рекламу'
  } else if (choiceId === 'skip') {
    message = 'Пропустили'
  }
  c.events = c.events.filter((e) => e.uid !== uid)
  // «принял предложение» — только сам выбранный вариант, а не вариант по умолчанию и не отказ
  c.decisions.push({ day: state.day, kind: ev.kind, title: ev.title, choice: choiceId, label: choice.label, active: !force && choiceId !== ev.fallback && choiceId !== 'skip' })
  if (c.decisions.length > 200) c.decisions.splice(0, c.decisions.length - 200)
  checkAchievements(state)
  return { ok: true, message }
}

export function addEffect(state: GameState, e: Effect): void {
  state.campaign.effects.push(e)
}

/** Множитель спроса от действующих эффектов. Без эффектов ровно 1 — расчёт спроса не меняется. */
export function effectMult(state: GameState, storeId: string, productId: ProductId, day: number): number {
  let m = rivalMult(state, storeId, productId, day) * pathMult(state, storeId, productId)
  for (const e of state.campaign.effects) {
    if (day < e.from || day > e.to) continue
    if (e.storeId !== '*' && e.storeId !== storeId) continue
    if (e.products !== '*' && !e.products.includes(productId)) continue
    if (!priceOk(state, storeId, productId, e.maxPrice)) continue
    m *= e.mult
  }
  return m
}

// ───────────────────────── утро и вечер ─────────────────────────

/** Утро: новая цель дня, в понедельник — цель недели, иногда событие */
export function campaignMorning(state: GameState): void {
  const c = state.campaign
  c.effects = c.effects.filter((e) => e.to >= state.day)
  c.daily = makeDaily(state)
  if (weekdayIndex(state.day) === 0) c.weekly = makeWeekly(state)
  if (state.day >= c.nextEventDay && !c.events.length) {
    const ev = makeEvent(state)
    // глава 1 — первую неделю решение каждый день, потом раз в день-два; главы 2–3 — раз в 3–4 дня, дальше раз в 5–7
    const gap = c.chapter === 1 ? (state.day < 7 ? [1, 1] : [1, 2]) : c.chapter <= 3 ? [3, 4] : [5, 7]
    c.nextEventDay = state.day + gap[0] + Math.floor(hrand(state.seed, state.day, 34) * (gap[1] - gap[0] + 1))
    if (ev) {
      c.events.push(ev)
      // в свободной игре перемотка не встаёт на каждом событии: нерешённое закроется вариантом по умолчанию
      if (c.chapter <= LAST_CHAPTER) c.stop = `Событие: ${ev.title}`
    }
  }
}

/** Вечер (до сворачивания журнала): итоги целей, просроченные события, достижения, глава */
export function campaignEvening(state: GameState): void {
  const c = state.campaign
  rivalEvening(state)
  incidentsEvening(state)
  cityEvening(state)
  pathEvening(state)
  regionsEvening(state)
  // событие без решения: срабатывает вариант по умолчанию (для предложений — «отказаться»)
  for (const ev of [...c.events]) if (ev.day <= state.day) resolveEvent(state, ev.uid, ev.fallback, true)
  // итог дня — после всех вечерних денег: карта, РЦ, курьеры, филиалы, штрафы
  recordDay(state)
  regionsRecords(state)
  if (c.daily && c.daily.done === null) {
    const p = goalProgress(state, c.daily)
    finishGoal(state, c.daily, p.ok)
    if (p.ok && c.daily.kind === 'no_missed' && p.current >= 20) grant(state, 'clean_day')
  }
  if (c.weekly && c.weekly.done === null && state.day >= c.weekly.to) {
    const ok = goalProgress(state, c.weekly).ok
    finishGoal(state, c.weekly, ok)
    if (ok) grant(state, 'week')
  }
  checkAchievements(state)
  checkChapter(state)
}

/** Ближайшая цель для экрана возвращения и шапки: первый невыполненный пункт главы */
export function nearestTask(state: GameState): Task | null {
  return chapterTasks(state).find((t) => !t.ok) ?? null
}

/** Интерфейс показал окно «Глава пройдена» (по одному на главу) */
export function ackChapters(state: GameState): ActionResult {
  state.campaign.justFinished.shift()
  return { ok: true }
}
