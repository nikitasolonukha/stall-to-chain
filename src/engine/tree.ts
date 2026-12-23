// Дерево улучшений: Торговля, Команда, Город — по 7. Очки дают уровни владельца, на всё не хватит.
// Улучшения меняют решения или открывают новые действия; «+N%» — не больше трети.
// Без купленного улучшения каждый его множитель ровно 1: путь рилса (без улучшений) не меняется.

import { effectMult } from './campaign'
import { availableProducts, expense, fmt, getStore, pushMessage, availableCash, storeTraffic, trueDemand } from './engine'
import { levelInfo, treePoints, unlocked } from './progress'
import type { ActionResult, GameState, ProductId } from './types'

export type Branch = 'trade' | 'team' | 'city'

export interface Upgrade {
  id: string
  branch: Branch
  cost: number
  title: string
  /** что меняется в игре — видно до покупки */
  text: string
  /** «скучное» +N% */
  plain?: boolean
  needs?: string
}

export const BRANCHES: Record<Branch, string> = { trade: 'Торговля', team: 'Команда', city: 'Город' }

export const UPGRADES: Upgrade[] = [
  { id: 't_hint', branch: 'trade', cost: 1, title: 'Подсказка на завтра', text: 'в итоге дня — сколько завтра купят трёх главных товаров' },
  { id: 't_promo', branch: 'trade', cost: 1, title: 'Акция дня', text: 'раз в день: листовки на один товар за 300 ₽ — завтра его берут в полтора раза чаще' },
  { id: 't_feature', branch: 'trade', cost: 1, title: 'Витрина хитов', text: 'товар дня у входа продаётся не ×1,4, а ×1,6, и держится 5 дней вместо 3' },
  { id: 't_haggle', branch: 'trade', cost: 2, title: 'Торг с поставщиком', text: 'раз в неделю: поторговаться — все заказы этого дня на 8% дешевле' },
  { id: 't_night', branch: 'trade', cost: 2, title: 'Ночная смена', text: 'точку можно оставить работать до полуночи: поток +15%, но ночной продавец 900 ₽ в день' },
  { id: 't_regulars', branch: 'trade', cost: 1, title: 'Знаю своих', text: 'просьбы постоянных покупателей действуют на две трети сильнее: молоко Бабы Вали ×1,5 вместо ×1,3' },
  { id: 't_second', branch: 'trade', cost: 1, title: 'Вторая касса', text: 'в магазинах поток +5%: очередь не отпугивает', plain: true },
  { id: 'c_manager', branch: 'team', cost: 2, title: 'Управляющий новой точки', text: 'новая точка открывается с запасом на 4 дня вместо 2: первые дни без пустых полок' },
  { id: 'c_robot', branch: 'team', cost: 1, title: 'Роботы знают выходные', text: 'в пятницу и субботу роботы заказывают на четверть больше' },
  { id: 'c_bonus', branch: 'team', cost: 1, title: 'Премия за план', text: 'цель дня даёт на звезду больше' },
  { id: 'c_shift', branch: 'team', cost: 1, title: 'Сменщик', text: 'ночной продавец обходится вдвое дешевле', needs: 't_night' },
  { id: 'c_lead', branch: 'team', cost: 2, title: 'Ночной завоз', text: 'с оптовой базы без склада товар приезжает без лишнего дня ожидания' },
  { id: 'c_trained', branch: 'team', cost: 1, title: 'Обученные продавцы', text: 'поток во всех точках +4%', plain: true },
  { id: 'c_courier', branch: 'team', cost: 1, title: 'Свой водитель', text: 'доставка товара в точки вдвое дешевле', plain: true },
  { id: 'g_sites', branch: 'city', cost: 2, title: 'Разведка участков', text: 'для новой точки — четвёртый участок на выбор' },
  { id: 'g_official', branch: 'city', cost: 2, title: 'Знакомый в управе', text: 'внезапных проверок больше не бывает' },
  { id: 'g_fair', branch: 'city', cost: 1, title: 'Своё место на ярмарке', text: 'ярмарка зовёт и когда у вас уже сеть' },
  { id: 'g_paper', branch: 'city', cost: 1, title: 'Газета района', text: 'реклама в газете работает 10 дней вместо 5' },
  { id: 'g_rent', branch: 'city', cost: 1, title: 'Аренда на год', text: 'аренда всех точек на 10% ниже', plain: true },
  { id: 'g_realtor', branch: 'city', cost: 1, title: 'Знакомый риелтор', text: 'новая точка на 15% дешевле', plain: true },
  { id: 'g_weekend', branch: 'city', cost: 1, title: 'Субботник', text: 'по выходным поток во всех точках +8%', plain: true },
]

export const UPG_BY_ID: Record<string, Upgrade> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]))
export const RESPEC_COST = 25000
export const NIGHT_SALARY = 900
export const PROMO_COST = 300

export function has(state: GameState, id: string): boolean {
  return !!state.campaign.tree?.includes(id)
}

export function pointsLeft(state: GameState): number {
  const spent = (state.campaign.tree ?? []).reduce((s, id) => s + (UPG_BY_ID[id]?.cost ?? 0), 0)
  return treePoints(levelInfo(state).level) - spent
}

export function buyUpgrade(state: GameState, id: string): ActionResult {
  if (!unlocked(state, 'tree')) return { ok: false, error: 'Дерево откроется на 8-м уровне владельца' }
  const u = UPG_BY_ID[id]
  if (!u) return { ok: false, error: 'Нет такого улучшения' }
  if (has(state, id)) return { ok: false, error: 'Уже есть' }
  if (u.needs && !has(state, u.needs)) return { ok: false, error: `Сначала «${UPG_BY_ID[u.needs].title}»` }
  if (pointsLeft(state) < u.cost) return { ok: false, error: `Нужно очков: ${u.cost}, есть ${pointsLeft(state)}` }
  ;(state.campaign.tree ??= []).push(id)
  pushMessage(state, 'good', `Улучшение «${u.title}»: ${u.text}.`)
  return { ok: true, message: `«${u.title}» — готово` }
}

/** Сбросить дерево: очки вернутся, плата — деньгами игры через журнал */
export function respec(state: GameState): ActionResult {
  if (!state.campaign.tree?.length) return { ok: false, error: 'Сбрасывать нечего' }
  if (availableCash(state) < RESPEC_COST) return { ok: false, error: `Сброс стоит ${fmt(RESPEC_COST)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  expense(state, null, 'service', RESPEC_COST, 'Сброс улучшений: переобучение команды')
  state.campaign.tree = []
  state.campaign.night = []
  return { ok: true, message: 'Очки улучшений вернулись' }
}

// ───────────────────────── действия, которые открывают улучшения ─────────────────────────

export function haggleReady(state: GameState): boolean {
  const h = state.campaign.haggle ?? -99
  return has(state, 't_haggle') && state.day - h >= 7
}

export function haggle(state: GameState): ActionResult {
  if (!has(state, 't_haggle')) return { ok: false, error: 'Нужно улучшение «Торг с поставщиком»' }
  if (!haggleReady(state)) return { ok: false, error: `Поставщик уже уступил на этой неделе: снова — с ${(state.campaign.haggle ?? 0) + 7}-го дня` }
  state.campaign.haggle = state.day
  return { ok: true, message: 'Поставщик уступил: сегодня все заказы на 8% дешевле' }
}

export function startPromo(state: GameState, storeId: string, productId: ProductId): ActionResult {
  if (!has(state, 't_promo')) return { ok: false, error: 'Нужно улучшение «Акция дня»' }
  const st = getStore(state, storeId)
  if (!availableProducts(state).some((p) => p.id === productId)) return { ok: false, error: 'Этого товара нет в ассортименте' }
  if ((state.campaign.promos ?? []).some((p) => p.storeId === storeId && p.day === state.day + 1)) return { ok: false, error: 'Акция на завтра в этой точке уже есть' }
  expense(state, storeId, 'marketing', PROMO_COST, `Листовки: акция на завтра, ${st.name}`)
  const list = (state.campaign.promos ??= [])
  list.push({ storeId, productId, day: state.day + 1 })
  if (list.length > 20) list.splice(0, list.length - 20)
  return { ok: true, message: 'Акция завтра: этот товар возьмут в полтора раза чаще' }
}

export function toggleNight(state: GameState, storeId: string): ActionResult {
  if (!has(state, 't_night')) return { ok: false, error: 'Нужно улучшение «Ночная смена»' }
  getStore(state, storeId)
  const n = (state.campaign.night ??= [])
  const i = n.indexOf(storeId)
  if (i >= 0) n.splice(i, 1)
  else n.push(storeId)
  return { ok: true, message: i >= 0 ? 'Точка снова закрывается в 22:00' : 'С завтрашнего дня точка работает до полуночи' }
}

/** Ночная смена: зарплата ночного продавца за день */
export function nightSalary(state: GameState, storeId: string): number {
  if (!has(state, 't_night') || !state.campaign.night?.includes(storeId)) return 0
  return has(state, 'c_shift') ? NIGHT_SALARY / 2 : NIGHT_SALARY
}

/** Множитель спроса от дерева и его действий. Без улучшений — ровно 1. */
export function treeMult(state: GameState, storeId: string, productId: ProductId, day: number, weekday: number): number {
  const t = state.campaign.tree
  if (!t?.length) return 1
  let m = 1
  if (t.includes('t_night') && state.campaign.night?.includes(storeId)) m *= 1.15
  if (t.includes('t_second') && state.stores.find((s) => s.id === storeId)?.kind === 'shop') m *= 1.05
  if (t.includes('c_trained')) m *= 1.04
  if (t.includes('g_weekend') && weekday >= 5) m *= 1.08
  if (t.includes('t_promo') && state.campaign.promos?.some((p) => p.storeId === storeId && p.productId === productId && p.day === day)) m *= 1.5
  return m
}

/** «Подсказка на завтра»: сколько завтра спросят трёх главных товаров точки (ожидание, без случайности) */
export function hintTomorrow(state: GameState, storeId: string): { productId: ProductId; qty: number }[] {
  if (!has(state, 't_hint') && !state.mods?.plus) return []
  const st = getStore(state, storeId)
  const traffic = storeTraffic(state, st)
  return availableProducts(state)
    .map((p) => ({ productId: p.id, qty: Math.round(trueDemand(st, p, state.day + 1, traffic * effectMult(state, st.id, p.id, state.day + 1))) }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 3)
}
