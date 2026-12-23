// Глава 7 «Новые города» и финал. Новый город — это филиал из нескольких магазинов под управлением
// управляющего: игрок не раскладывает там товар руками, а решает, куда и когда входить, кого ставить
// управляющим и когда расширять филиал. Доход филиала каждый вечер приходит в кассу операцией
// журнала (продажа без товарных строк, точка не указана), поэтому сверка по-прежнему сходится.
// После главы 7 — финал с итогами и бесконечный режим.

import { DC_COST } from './city'
import { addEffect, grant, hrand, type Task, weekResult } from './campaign'
import { availableCash, fmt, pushMessage, recordOp, weekdayIndex } from './engine'
import type { ActionResult, CityId, GameState } from './types'

export const REGION_CHAPTER = 7
export const FINAL_VALUE = 20_000_000

export const CITIES: Record<CityId, { title: string; text: string; cost: number; base: number; weekday: number; weekend: number }> = {
  industrial: { title: 'Заводской', text: 'Рабочий город: доход ровный каждый день, вход дешевле всех.', cost: 900_000, base: 30_000, weekday: 1, weekend: 1 },
  resort: { title: 'Приморск', text: 'Курорт: в выходные доход в 1,6 раза больше, в будни меньше.', cost: 1_200_000, base: 42_000, weekday: 0.8, weekend: 1.6 },
  capital: { title: 'Столица', text: 'Самый большой доход, но и вход самый дорогой; местные сети не дремлют.', cost: 2_000_000, base: 70_000, weekday: 1, weekend: 1 },
}
export const CITY_ORDER: CityId[] = ['industrial', 'resort', 'capital']

export const MANAGERS = {
  local: { title: 'Местный управляющий', text: 'Знает город, но работает по-своему: доход ×0,9.', eff: 0.9 },
  team: { title: 'Своя команда', text: 'Переносит ваши правила: доход ×1,15, но дома две недели поток −5% — лучшие люди уехали.', eff: 1.15 },
} as const
export type ManagerId = keyof typeof MANAGERS

/** Уровень филиала: каждый — ещё +35% дохода за половину цены входа */
export const LEVEL_MULT = [1, 1.35, 1.7]

export function cityIncome(state: GameState, id: CityId, day = state.day): number {
  const c = state.campaign.cities.find((x) => x.id === id)
  if (!c) return 0
  const def = CITIES[id]
  const wd = weekdayIndex(day) >= 5 ? def.weekend : def.weekday
  const boost = c.boostTo >= day ? 1.2 : 1
  // ±10% от дня ко дню: у филиала тоже бывают хорошие и плохие дни
  const noise = 0.9 + 0.2 * hrand(state.seed, day, 80 + CITY_ORDER.indexOf(id))
  return Math.round(def.base * wd * LEVEL_MULT[c.level] * MANAGERS[c.manager].eff * boost * noise)
}

export function openCity(state: GameState, id: CityId, manager: ManagerId): ActionResult {
  const camp = state.campaign
  if (camp.chapter < REGION_CHAPTER) return { ok: false, error: 'Новые города откроются в главе 7' }
  if (camp.cities.some((x) => x.id === id)) return { ok: false, error: 'В этом городе вы уже есть' }
  const def = CITIES[id]
  if (availableCash(state) < def.cost) return { ok: false, error: `Не хватает денег: нужно ${fmt(def.cost)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  recordOp(state, { type: 'investment', storeId: null, source: 'player', lines: [], amount: -def.cost, category: 'city', note: `Филиал в городе ${def.title}: магазины, склад, управляющий` })
  camp.cities.push({ id, level: 0, manager, opened: state.day, boostTo: 0 })
  if (manager === 'team') addEffect(state, { storeId: '*', products: '*', mult: 0.95, from: state.day + 1, to: state.day + 14, label: 'Команда уехала открывать город: поток −5%' })
  grant(state, camp.cities.length >= 3 ? 'three_cities' : 'city')
  pushMessage(state, 'good', `Открыт филиал в городе ${def.title}. Доход филиала приходит в кассу каждый вечер.`)
  return { ok: true, message: `Филиал в городе ${def.title} открыт` }
}

export function upgradeCity(state: GameState, id: CityId, level?: number): ActionResult {
  const c = state.campaign.cities.find((x) => x.id === id)
  if (!c) return { ok: false, error: 'Сначала откройте филиал' }
  if (level !== undefined && c.level + 1 !== level) return { ok: false, error: 'Этот уровень уже куплен' }
  if (c.level >= LEVEL_MULT.length - 1) return { ok: false, error: 'Филиал уже самый большой' }
  const cost = upgradeCost(id)
  if (availableCash(state) < cost) return { ok: false, error: `Не хватает денег: нужно ${fmt(cost)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  recordOp(state, { type: 'investment', storeId: null, source: 'player', lines: [], amount: -cost, category: 'city', note: `Расширение филиала ${CITIES[id].title}, уровень ${c.level + 1}` })
  c.level++
  return { ok: true, message: `Филиал ${CITIES[id].title}: уровень ${c.level}, доход ×${String(LEVEL_MULT[c.level]).replace('.', ',')}` }
}

export const upgradeCost = (id: CityId) => Math.round(CITIES[id].cost / 2)

/** Вечер: доход филиалов — операцией журнала */
export function regionsEvening(state: GameState): void {
  for (const c of state.campaign.cities) {
    if (c.opened >= state.day) continue
    const amount = cityIncome(state, c.id)
    if (amount <= 0) continue
    state.totals.revenue += amount
    recordOp(state, { type: 'sale', storeId: null, source: 'system', lines: [], amount, note: `Прибыль филиала ${CITIES[c.id].title} за день` })
  }
}

/** Рекорды — после того как итог дня записан */
export function regionsRecords(state: GameState): void {
  const camp = state.campaign
  if (camp.chapter < REGION_CHAPTER) return
  const v = networkValue(state)
  if (v > camp.records.value) camp.records.value = v
  // рекорд недели — для свободной игры после финала
  if (weekdayIndex(state.day) === 6) {
    const week = weekResult(state, state.day)
    if (week > camp.records.week) {
      if (camp.chapter > REGION_CHAPTER && camp.records.week > 0) pushMessage(state, 'good', `Рекорд недели: прибыль ${fmt(Math.round(week))} ₽.`)
      camp.records.week = Math.round(week)
    }
  }
}

/** Стоимость сети: касса минус долг, точки, РЦ, филиалы с расширениями */
export function networkValue(state: GameState): number {
  const camp = state.campaign
  let v = state.cash - state.loan + state.stores.length * 60_000 + (camp.dc ? DC_COST : 0)
  for (const c of camp.cities) v += CITIES[c.id].cost * (1 + 0.5 * c.level)
  return Math.round(v)
}

export function regionTasks(state: GameState): Task[] {
  const camp = state.campaign
  const v = networkValue(state)
  return [
    { label: 'Филиалы в новых городах', ok: camp.cities.length >= 3, current: camp.cities.length, target: 3 },
    { label: 'Стоимость сети', ok: v >= FINAL_VALUE, current: v, target: FINAL_VALUE, unit: '₽' },
  ]
}

/** Итоги для финала */
export function finaleStats(state: GameState) {
  const camp = state.campaign
  return {
    days: state.day,
    revenue: state.totals.revenue,
    value: networkValue(state),
    stores: state.stores.length,
    cities: camp.cities.length,
    stars: camp.stars,
    achievements: Object.keys(camp.achievements).length,
    decisions: camp.decisions.length,
    path: camp.path,
  }
}
