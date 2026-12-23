// Рост точки: 5 уровней — вывеска, витрина, касса, зал, фасад. У каждого свой эффект, видный до покупки.
// И внешний вид: имя точки, цвет навеса, наряд продавца, прозвище. Деньги — только через журнал.

import { grant } from './campaign'
import { availableCash, fmt, getStore, pushMessage, recordOp, weekdayIndex } from './engine'
import { ownedLooks, unlocked } from './progress'
import type { ActionResult, GameState, StoreState } from './types'

export interface GrowthLevel {
  n: number
  title: string
  /** что изменится в игре */
  effect: string
  /** что появится на улице */
  look: string
  cost: number
}

export const GROWTH: GrowthLevel[] = [
  { n: 1, title: 'Вывеска', effect: 'поток покупателей +4%: точку видно с остановки', look: 'светящаяся вывеска над входом', cost: 15000 },
  { n: 2, title: 'Витрина', effect: 'полки вмещают на 20% больше: реже пусто, заказы крупнее', look: 'стеклянная витрина с товаром', cost: 30000 },
  { n: 3, title: 'Касса самообслуживания', effect: 'зарплата продавца на 20% меньше каждый день', look: 'терминал у входа', cost: 45000 },
  { n: 4, title: 'Просторный зал', effect: 'в субботу и воскресенье поток +12%', look: 'зал шире, у входа скамейка', cost: 65000 },
  { n: 5, title: 'Фасад', effect: 'поток покупателей ещё +6%: точка стала приметой района', look: 'новый фасад с колоннами и подсветкой', cost: 90000 },
]

/** Множитель спроса от роста точки. Без роста — ровно 1. */
export function growthMult(store: StoreState, day: number): number {
  const g = store.growth ?? 0
  if (!g) return 1
  let m = 1.04
  if (g >= 4 && weekdayIndex(day) >= 5) m *= 1.12
  if (g >= 5) m *= 1.06
  return m
}

export function nextGrowth(store: StoreState): GrowthLevel | null {
  return GROWTH[store.growth ?? 0] ?? null
}

/** level — уровень, который игрок видел на кнопке: второй клик по той же кнопке не купит следующий */
export function growStore(state: GameState, storeId: string, level?: number): ActionResult {
  if (!unlocked(state, 'growth')) return { ok: false, error: 'Рост точки откроется на 5-м уровне владельца' }
  const store = getStore(state, storeId)
  const next = nextGrowth(store)
  if (!next) return { ok: false, error: 'Точка уже выросла до конца' }
  if (level !== undefined && next.n !== level) return { ok: false, error: 'Этот уровень уже куплен' }
  if (availableCash(state) < next.cost) return { ok: false, error: `Не хватает денег: нужно ${fmt(next.cost)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  recordOp(state, { type: 'investment', storeId, source: 'player', lines: [], amount: -next.cost, category: 'equipment', note: `Рост точки: ${next.title}` })
  store.growth = next.n
  pushMessage(state, 'good', `${store.name}: ${next.title.toLowerCase()}. Теперь ${next.effect}.`)
  if (next.n >= 5) grant(state, 'growth5')
  return { ok: true, message: `${next.title}: готово` }
}

// ───────────────────────── внешний вид ─────────────────────────

/** Имя точки от игрока — чужие данные: только буквы, цифры, пробел, дефис и кавычки-ёлочки, до 24 знаков */
export function cleanStoreName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw
    .normalize('NFC')
    .replace(/<[^>]*>?/g, '')
    .replace(/[^\p{L}\p{N} \-«»"]/gu, '')
    .replace(/"/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
  return t.length >= 2 ? t : null
}

export function renameStore(state: GameState, storeId: string, raw: unknown): ActionResult {
  const name = cleanStoreName(raw)
  if (!name) return { ok: false, error: 'Имя — от 2 до 24 букв и цифр' }
  const store = getStore(state, storeId)
  const full = /^(Магазин|Ларёк|Точка)(?=\s|$)/i.test(name) ? name : `Магазин «${name.replace(/[«»]/g, '')}»`
  if (state.stores.some((s) => s.id !== storeId && s.name === full)) return { ok: false, error: 'Такое имя уже есть в сети' }
  store.name = full
  grant(state, 'renamed')
  return { ok: true, message: `Теперь это ${full}` }
}

export function setStoreColor(state: GameState, storeId: string, color: string): ActionResult {
  if (!ownedLooks(state).colors.includes(color)) return { ok: false, error: 'Этот цвет ещё не открыт' }
  getStore(state, storeId)
  state.campaign.looks.colors[storeId] = color
  if (color !== 'base') grant(state, 'recolor')
  return { ok: true }
}

export function setOutfit(state: GameState, outfit: string): ActionResult {
  if (!ownedLooks(state).outfits.includes(outfit)) return { ok: false, error: 'Этот наряд ещё не открыт' }
  state.campaign.looks.outfit = outfit
  return { ok: true }
}

/** Прозвище: за уровень (id) или за достижение (a:id) */
export function setNick(state: GameState, nick: string | null): ActionResult {
  const achId = nick?.startsWith('a:') ? nick.slice(2) : null
  const hasAch = !!achId && !!(state.campaign.achievements[achId] || state.legacy?.achievements[achId])
  if (nick !== null && !ownedLooks(state).nicks.includes(nick) && !hasAch) return { ok: false, error: 'Это прозвище ещё не получено' }
  state.campaign.looks.nick = nick
  return { ok: true }
}
