// Глава 5 «Город»: сеть растёт до 8 точек, точки в городе дороже, и закупка становится отдельным решением.
// Поставщик: обычный (привозит в день заказа) или оптовая база (на 10% дешевле, но везёт на день дольше —
// роботам нужен запас побольше). Распределительный центр (РЦ): большое вложение и расход каждый день,
// зато доставка бесплатная, закупка ещё на 4% дешевле, а оптовая база через РЦ приходит без задержки.
// Окупается только на большой сети — это и есть решение.

import { has } from './tree'
import { PRODUCTS } from './catalog'
import { grant, type Task, weekResult } from './campaign'
import { availableCash, expense, fmt, pushMessage, recordOp } from './engine'
import { brandCostMult } from './path'
import type { ActionResult, GameState, ProductId, StoreState, SupplierId } from './types'

export const CITY_CHAPTER = 5
export const DISTRICT_STORES = 4
export const CITY_STORES = 8
/** Открытие точки в городе (5-я и дальше) */
export const CITY_STORE_COST = 90000
export const BULK_DISCOUNT = 0.9
export const DC_COST = 250000
export const DC_DAILY = 5000
export const DC_DISCOUNT = 0.96

export const SUPPLIERS: Record<SupplierId, { title: string; text: string }> = {
  base: { title: 'Обычный поставщик', text: 'Привозит как сейчас: заказ игрока — сразу, заказ робота — утром. Цены как в каталоге.' },
  bulk: { title: 'Оптовая база', text: 'Закупка на 10% дешевле, но поставка приходит на день позже. Роботам нужен запас на день больше.' },
}

export function maxStores(state: GameState): number {
  const acquired = state.stores.filter((s) => s.acquired).length
  return (state.campaign.chapter >= CITY_CHAPTER ? CITY_STORES : DISTRICT_STORES) + acquired + (extraDistrictSlot(state) ? 1 : 0)
}

/** Все точки в одном районе, а глава просит второй: ещё одно место, но только в новом районе — иначе тупик */
export function extraDistrictSlot(state: GameState): boolean {
  if (state.campaign.chapter !== 3 || state.stores.length < 2) return false
  return new Set(state.stores.map((s) => s.district ?? 'yard')).size < 2
}

/** Цена открытия следующей точки: первые четыре — как в версии 1, дальше — городские участки */
export function storeCost(state: GameState): number {
  const base = state.stores.length >= DISTRICT_STORES ? CITY_STORE_COST : 45000
  return has(state, 'g_realtor') ? Math.round(base * 0.85) : base
}

/** Множитель закупочной цены: договор на категорию, оптовая база, РЦ. Без них ровно 1. */
export function procurementMult(state: GameState, productId: ProductId): number {
  const c = state.campaign
  let m = 1
  if (c.discounts.length) {
    const cat = PRODUCTS.find((p) => p.id === productId)?.category
    for (const x of c.discounts) if (x.category === cat && x.to >= state.day) m *= x.mult
  }
  if (c.supplier === 'bulk') m *= BULK_DISCOUNT
  if (c.dc) m *= DC_DISCOUNT
  // улучшение «Торг с поставщиком»: в день торга заказы на 8% дешевле
  if (c.haggle === state.day && has(state, 't_haggle')) m *= 0.92
  return m * brandCostMult(state, productId)
}

/** На сколько дней дольше идёт обычная поставка: оптовая база без РЦ — +1 день */
export function supplierLead(state: GameState): number {
  return state.campaign.supplier === 'bulk' && !state.campaign.dc && !has(state, 'c_lead') ? 1 : 0
}

/** Доставка в точку: с РЦ бесплатно */
export function deliveryFeeFor(state: GameState, _store: StoreState, base: number): number {
  return state.campaign.dc ? 0 : has(state, 'c_courier') ? Math.round(base / 2) : base
}

export function setSupplier(state: GameState, id: SupplierId): ActionResult {
  if (state.campaign.chapter < CITY_CHAPTER) return { ok: false, error: 'Выбор поставщика откроется в главе 5' }
  if (state.campaign.supplier === id) return { ok: true, message: 'Уже работаете с ним' }
  if (state.mods?.oneSupplier && id !== 'base') return { ok: false, error: 'В этом прохождении один поставщик' }
  state.campaign.supplier = id
  if (id === 'bulk') grant(state, 'bulk')
  return { ok: true, message: `${SUPPLIERS[id].title}: новые заказы — по его условиям${id === 'bulk' && !state.campaign.dc ? '. Поставки идут на день дольше — добавьте роботам запас на день («Развитие» → «Закупка сети»)' : ''}` }
}

export function buildDC(state: GameState): ActionResult {
  if (state.mods?.oneSupplier) return { ok: false, error: 'В этом прохождении один поставщик: своего склада нет' }
  if (state.campaign.chapter < CITY_CHAPTER) return { ok: false, error: 'Распределительный центр откроется в главе 5' }
  if (state.campaign.dc) return { ok: false, error: 'РЦ уже работает' }
  if (availableCash(state) < DC_COST) return { ok: false, error: `Не хватает денег: нужно ${fmt(DC_COST)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  recordOp(state, { type: 'investment', storeId: null, source: 'player', lines: [], amount: -DC_COST, category: 'dc', note: 'Распределительный центр: склад, погрузчики, машины' })
  state.campaign.dc = { day: state.day }
  grant(state, 'dc')
  pushMessage(state, 'good', `Распределительный центр работает: доставка в точки бесплатная, закупка на 4% дешевле. Содержание ${fmt(DC_DAILY)} ₽ в день.`)
  return { ok: true, message: 'РЦ построен' }
}

/** Вечер: содержание РЦ */
export function cityEvening(state: GameState): void {
  if (state.campaign.dc) expense(state, null, 'dc', DC_DAILY, 'Содержание распределительного центра')
}

/** Оценка для игрока: сколько РЦ сэкономил бы в день по последней неделе (до вычета содержания) */
export function dcSavingsEstimate(state: GameState): { savings: number; fees: number; cogs: number } {
  let fees = 0
  let cogs = 0
  const from = state.day - 7
  for (let i = state.ops.length - 1; i >= 0; i--) {
    const o = state.ops[i]
    if (o.day < from) break
    if (o.day >= state.day) continue
    if (o.type === 'purchase') cogs += -o.amount
    else if (o.category === 'delivery') fees += -o.amount
  }
  const days = Math.max(1, Math.min(7, state.day - 1))
  const savings = Math.round((fees + cogs * (1 - DC_DISCOUNT)) / days)
  return { savings, fees: Math.round(fees / days), cogs: Math.round(cogs / days) }
}

export function cityTasks(state: GameState, quick = false): Task[] {
  const c = state.campaign
  const n = state.stores.length
  // с условием «один поставщик» дешевле закупать нельзя — пункт засчитан сразу
  const cheaper = c.supplier === 'bulk' || !!c.dc || !!state.mods?.oneSupplier
  const week = quick && n < CITY_STORES ? 0 : state.day > 1 ? weekResult(state) : 0
  return [
    { label: 'Точек в городе', ok: n >= CITY_STORES, current: n, target: CITY_STORES },
    { label: 'Закупка дешевле: оптовая база или свой РЦ', ok: cheaper, current: cheaper ? 1 : 0, target: 1 },
    { label: 'Прибыль сети за последние 7 дней', ok: week >= 450000, current: Math.round(week), target: 450000, unit: '₽' },
  ]
}

/** Роботам «под прогноз» запас на день больше: порог и цель заказа +1 день (до 6 дней) */
export function robotsExtraDay(state: GameState): ActionResult {
  let n = 0
  for (const r of state.rules) {
    // включённые роботы, и не больше 6 дней запаса
    if (r.enabled && r.trigger.kind === 'cover_below' && r.action.kind === 'cover' && r.action.days + 1 <= 6) {
      r.trigger = { kind: 'cover_below', days: r.trigger.days + 1 }
      r.action = { kind: 'cover', days: r.action.days + 1 }
      n++
    }
  }
  if (!n) return { ok: false, error: 'Нет роботов «под прогноз», которым можно добавить запас' }
  return { ok: true, message: `Запас +1 день у ${n} ${n === 1 ? 'робота' : 'роботов'}: заказывают раньше и больше` }
}

/** Самый короткий запас среди роботов «под прогноз» (для подсказки) */
export function robotsCover(state: GameState): number | null {
  const ds = state.rules.filter((r) => r.enabled && r.action.kind === 'cover').map((r) => (r.action as { days: number }).days)
  return ds.length ? Math.min(...ds) : null
}
