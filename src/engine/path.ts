// Глава 6 «Свой путь»: развилка, которую выбирают один раз за прохождение.
// Своя марка — дешёвая закупка, но покупатели сначала не доверяют; качество поднимается вложениями.
// Доставка на дом — больше покупателей в подключённых точках, курьеры каждый день и рейтинг,
// который падает, когда полки пустые. Премиум — ремонт точек: покупатели меньше смотрят на цену,
// поэтому цены можно поднять, но сам ремонт дорогой и поток чуть меньше.

import { PRODUCTS } from './catalog'
import { grant, type Task, weekResult } from './campaign'
import { availableCash, expense, fmt, getStore, priceIndex, pushMessage, recordOp } from './engine'
import { q } from './rival'
import type { ActionResult, GameState, PathId, ProductId, StoreState } from './types'

export const PATH_CHAPTER = 6
export const PATH_PROFIT = 600_000

export const PATHS: Record<PathId, { title: string; text: string; how: string }> = {
  brand: {
    title: 'Своя марка',
    text: 'Товары под вашим названием: закупка на 10% дешевле. Сначала покупатели берут их на 10% реже — качество поднимают вложения. Студенты и жилой квартал берут марку охотнее, бизнес-центр — неохотно.',
    how: 'Запустить марку в 3 категориях и довести качество до второго уровня',
  },
  delivery: {
    title: 'Доставка на дом',
    text: 'Заказы из приложения: подключённая точка получает +25% покупателей, в жилом квартале и у бизнес-центра +45%. Курьеры стоят 1 500 ₽ в день на точку. Пустые полки роняют рейтинг, а с ним и заказы.',
    how: 'Подключить 5 точек и держать рейтинг от 4,5',
  },
  premium: {
    title: 'Премиум',
    text: 'Ремонт и выкладка: в такой точке покупатели в два раза меньше смотрят на цену, но поток на 3% меньше. Выигрывает тот, кто поднимет цены.',
    how: 'Сделать ремонт в 4 точках и держать там цены от 120% рекомендованных',
  },
}

export const BRAND_COST = 60000
export const BRAND_DISCOUNT = 0.9
export const BRAND_QUALITY_COST = 60000
/** Спрос на товары марки по уровню качества 0, 1, 2 */
export const BRAND_DEMAND = [0.9, 0.96, 1]
/** Своя марка по районам: студенты и жилой квартал её берут охотнее, бизнес-центр — неохотно */
export const BRAND_DISTRICT: Record<string, number> = { yard: 1, station: 1, sleep: 1.04, uni: 1.08, office: 0.88 }
export const DELIVERY_COST = 30000
export const COURIER_DAILY = 1500
export const PREMIUM_COST = 70000
export const PREMIUM_ELASTIC = 0.5
export const PREMIUM_TRAFFIC = 0.97

const catOf = (productId: ProductId) => PRODUCTS.find((p) => p.id === productId)!.category

function pay(state: GameState, storeId: string | null, cost: number, note: string): ActionResult | null {
  if (availableCash(state) < cost) return { ok: false, error: `Не хватает денег: нужно ${fmt(cost)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  recordOp(state, { type: 'investment', storeId, source: 'player', lines: [], amount: -cost, category: 'equipment', note })
  return null
}

export function choosePath(state: GameState, id: PathId): ActionResult {
  const c = state.campaign
  if (c.chapter < PATH_CHAPTER) return { ok: false, error: 'Развилка откроется в главе 6' }
  if (c.path) return { ok: false, error: `Путь уже выбран: ${PATHS[c.path].title}` }
  c.path = id
  pushMessage(state, 'good', `Выбран путь «${PATHS[id].title}». ${PATHS[id].how}.`)
  return { ok: true, message: `Путь «${PATHS[id].title}»` }
}

// ───────── своя марка ─────────

export function launchBrand(state: GameState, category: string): ActionResult {
  const c = state.campaign
  if (c.path !== 'brand') return { ok: false, error: 'Своя марка — это путь «Своя марка»' }
  if (c.brands.includes(category)) return { ok: false, error: 'Марка в этой категории уже есть' }
  if (!PRODUCTS.some((p) => p.category === category)) return { ok: false, error: 'Нет такой категории' }
  const err = pay(state, null, BRAND_COST, `Своя марка: «${category}»`)
  if (err) return err
  c.brands.push(category)
  if (c.brands.length >= 3) grant(state, 'brand')
  return { ok: true, message: `Марка в категории «${category.toLowerCase()}» на полках со следующей закупки` }
}

export function raiseQuality(state: GameState, level?: number): ActionResult {
  const c = state.campaign
  if (level !== undefined && c.quality + 1 !== level) return { ok: false, error: 'Этот уровень уже куплен' }
  if (c.path !== 'brand' || !c.brands.length) return { ok: false, error: 'Сначала запустите свою марку' }
  if (c.quality >= BRAND_DEMAND.length - 1) return { ok: false, error: 'Качество уже лучшее' }
  const err = pay(state, null, BRAND_QUALITY_COST, `Контроль качества своей марки, уровень ${c.quality + 1}`)
  if (err) return err
  c.quality++
  return { ok: true, message: `Качество марки: уровень ${c.quality}` }
}

// ───────── доставка ─────────

export function connectDelivery(state: GameState, storeId: string): ActionResult {
  const c = state.campaign
  if (c.path !== 'delivery') return { ok: false, error: 'Доставка — это путь «Доставка на дом»' }
  if (c.pathStores.includes(storeId)) return { ok: false, error: 'Точка уже подключена' }
  const st = getStore(state, storeId)
  const err = pay(state, storeId, DELIVERY_COST, `Доставка на дом: подключение ${st.name}`)
  if (err) return err
  c.pathStores.push(storeId)
  if (c.pathStores.length >= 5) grant(state, 'delivery')
  return { ok: true, message: `${q(st.name)} принимает заказы на дом со следующего дня` }
}

/** Множитель заказов доставки: рейтинг 3 — ничего, 5 — полностью */
export function deliveryBoost(state: GameState, store: StoreState): number {
  const busy = store.district === 'sleep' || store.district === 'office'
  const full = busy ? 0.45 : 0.25
  return 1 + full * Math.max(0, Math.min(1, (state.campaign.rating - 3) / 2))
}

// ───────── премиум ─────────

export function renovate(state: GameState, storeId: string): ActionResult {
  const c = state.campaign
  if (c.path !== 'premium') return { ok: false, error: 'Ремонт под премиум — это путь «Премиум»' }
  const st = getStore(state, storeId)
  if (st.premium) return { ok: false, error: 'В этой точке ремонт уже сделан' }
  const err = pay(state, storeId, PREMIUM_COST, `Премиум-ремонт: ${st.name}`)
  if (err) return err
  st.premium = true
  c.pathStores.push(storeId)
  if (c.pathStores.length >= 4) grant(state, 'premium')
  return { ok: true, message: `${q(st.name)}: ремонт готов. Самое время пересмотреть цены` }
}

// ───────── хуки в движок ─────────

/** Множитель спроса от пути. Пути нет — ровно 1. */
export function pathMult(state: GameState, storeId: string, productId: ProductId): number {
  const c = state.campaign
  if (!c.path) return 1
  if (c.path === 'brand') return c.brands.includes(catOf(productId)) ? BRAND_DEMAND[c.quality] * BRAND_DISTRICT[getStore(state, storeId).district ?? 'yard'] : 1
  if (c.path === 'delivery') return c.pathStores.includes(storeId) ? deliveryBoost(state, getStore(state, storeId)) : 1
  return getStore(state, storeId).premium ? PREMIUM_TRAFFIC : 1
}

/** Скидка своей марки на закупку */
export function brandCostMult(state: GameState, productId: ProductId): number {
  const c = state.campaign
  return c.path === 'brand' && c.brands.includes(catOf(productId)) ? BRAND_DISCOUNT : 1
}

/** Вечер: курьеры и рейтинг доставки (по доле ушедших ни с чем в подключённых точках) */
export function pathEvening(state: GameState): void {
  const c = state.campaign
  if (c.path !== 'delivery' || !c.pathStores.length) return
  let served = 0
  let missed = 0
  for (let i = state.ops.length - 1; i >= 0; i--) {
    const o = state.ops[i]
    if (o.day !== state.day) break
    if (!o.storeId || !c.pathStores.includes(o.storeId)) continue
    if (o.type === 'sale') served += o.lines.reduce((s, l) => s - l.qty, 0)
    if (o.missed) missed += o.missed.reduce((s, l) => s + l.qty, 0)
  }
  const share = served + missed ? missed / (served + missed) : 0
  const before = c.rating
  c.rating = Math.round(Math.max(3, Math.min(5, c.rating + (share < 0.08 ? 0.05 : share < 0.12 ? 0 : -0.1))) * 100) / 100
  if (before >= 4.5 && c.rating < 4.5) pushMessage(state, 'warn', `Рейтинг доставки упал до ${c.rating.toFixed(1).replace('.', ',')}: клиенты не получили часть заказов. Держите полки полными: добавьте роботам запас на день в окне «Развитие».`)
  for (const id of c.pathStores) expense(state, id, 'service', COURIER_DAILY, 'Курьеры доставки на дом')
}

export function premiumIndex(state: GameState): number {
  const ps = state.stores.filter((s) => s.premium)
  if (!ps.length) return 0
  return ps.reduce((s, st) => s + priceIndex(state, st), 0) / ps.length
}

export function pathTasks(state: GameState, quick = false): Task[] {
  const c = state.campaign
  const head: Task[] = [{ label: 'Выбрать свой путь', ok: !!c.path, current: c.path ? 1 : 0, target: 1 }]
  let own: Task[] = []
  if (c.path === 'brand')
    own = [
      { label: 'Своя марка в категориях', ok: c.brands.length >= 3, current: c.brands.length, target: 3 },
      { label: 'Качество марки', ok: c.quality >= 2, current: c.quality, target: 2 },
    ]
  else if (c.path === 'delivery')
    own = [
      { label: 'Точек с доставкой', ok: c.pathStores.length >= 5, current: c.pathStores.length, target: 5 },
      { label: 'Рейтинг доставки ×10', ok: c.rating >= 4.5, current: Math.round(c.rating * 10), target: 45 },
    ]
  else if (c.path === 'premium') {
    const idx = Math.round(premiumIndex(state) * 100)
    own = [
      { label: 'Точек с премиум-ремонтом', ok: c.pathStores.length >= 4, current: c.pathStores.length, target: 4 },
      { label: 'Цены в них, % от рекомендованных', ok: c.pathStores.length >= 4 && idx >= 120, current: idx, target: 120 },
    ]
  }
  const ready = own.length > 0 && own.every((t) => t.ok)
  const week = quick && !ready ? 0 : state.day > 1 ? weekResult(state) : 0
  return [...head, ...own, { label: 'Прибыль сети за последние 7 дней', ok: week >= PATH_PROFIT, current: Math.round(week), target: PATH_PROFIT, unit: '₽' }]
}
