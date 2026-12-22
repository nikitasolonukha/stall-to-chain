// Глава 4: конкурент-дискаунтер рядом с лучшей точкой.
// Он забирает долю покупателей по своим товарам, реагирует на ваши цены раз в неделю
// и закрывается, когда ценовая война съела его бюджет. Ответы игрока: цена точки,
// карта лояльности и товары, которых у дискаунтера нет.

import { PRODUCT_BY_ID } from './catalog'
import { addEffect, grant, recentSummaryFor, type Task, weekResult } from './campaign'
import { addAcquiredStore, availableCash, availableProducts, expense, fmt, getStore, pushMessage, recordOp, priceBounds, setPrice, weekdayIndex } from './engine'
import type { ActionResult, GameState, ProductId, Rival, StoreState } from './types'

/** Название в кавычках, если их ещё нет: «Ларёк», но Магазин «На Садовой» */
export const q = (name: string) => (name.includes('«') ? name : `«${name}»`)

/** Чего у дискаунтера нет: свежий сыр и фрукты, заморозка, хозтовары */
export const RIVAL_SKIPS: ProductId[] = ['cheese', 'apples', 'pizza', 'soap']
export const RIVAL_BUDGET = 120000
/** Больше этого он не копит: выкуп не дороже 800 000 ₽ */
export const RIVAL_BUDGET_MAX = 300000
export const RIVAL_NAME = 'Копейка'
/** Хозяин «Копейки»: громкий, обидчивый, всё делает по воскресеньям и всегда предупреждает */
export const RIVAL_OWNER = 'Аркадий Копейкин'

/** Его следующий ход — тот же расчёт, что в воскресенье: игрок видит его заранее */
export function rivalNextMove(state: GameState): { day: number; priceIdx: number; mood: 'calm' | 'angry' | 'broke' } | null {
  const r = rivalActive(state)
  if (!r) return null
  const store = getStore(state, r.storeId)
  // доля считается заново из текущих цен: если игрок их поменяет, поменяется и ход
  const share = Math.round(rivalShare(state, store, r) * 1000) / 1000
  const target = Math.min(1.05, Math.max(0.75, myIndex(state, store) * (share <= WIN_SHARE ? 0.85 : 0.92)))
  const next = Math.round((r.priceIdx + Math.max(-0.05, Math.min(0.05, target - r.priceIdx))) * 100) / 100
  const left = (6 - weekdayIndex(state.day) + 7) % 7
  return { day: state.day + left, priceIdx: next, mood: r.budget < 40000 ? 'broke' : share <= WIN_SHARE ? 'angry' : 'calm' }
}

/** Реплика Аркадия накануне хода: по ней ход можно угадать */
export function rivalLine(mood: 'calm' | 'angry' | 'broke', down: boolean, pct: number): string {
  if (mood === 'broke') return `${RIVAL_OWNER} в чате района: «Временные трудности! Цены… ну, ${pct}%. Пока что».`
  if (mood === 'angry') return `${RIVAL_OWNER} в чате района: «Ах так? В воскресенье — ${pct}%! Посмотрим, кто кого».`
  return down ? `${RIVAL_OWNER} в чате района: «С воскресенья у нас ${pct}%. Вы только не плачьте».` : `${RIVAL_OWNER} в чате района: «С воскресенья ${pct}%. Качество, знаете ли, стоит денег».`
}
export const LOYALTY_COST = 40000
export const LOYALTY_FEE = 0.015
/** Доля конкурента: 0,4 × (ваш индекс цен / его)², с картой лояльности ×0,7; от 5% до 70% */
const LOYALTY_SHARE = 0.6
/** Выкуп его точки: база плюс то, что у него осталось */
export const BUYOUT_BASE = 200000
/** Ценовая война выиграна: поток точки рядом +5% навсегда */
export const WAR_BONUS = 1.05
/** Покупатели выкупленной точки переходят к вам: поток вашей точки рядом +4% навсегда */
export const BUYOUT_BONUS = 1.04
const SHARE_BASE = 0.4
const SHARE_MAX = 0.7
const SHARE_MIN = 0.05
export const WIN_SHARE = 0.35
export const WIN_STREAK = 10

export function rivalCarries(productId: ProductId): boolean {
  return !RIVAL_SKIPS.includes(productId)
}

/** Конкурент уже открыт и работает */
export function rivalActive(state: GameState, day = state.day): Rival | null {
  const r = state.campaign.rival
  return r && !r.closed && day >= r.opens ? r : null
}

/** Ваш уровень цен в точке по товарам, которые есть и у конкурента */
export function myIndex(state: GameState, store: StoreState): number {
  const ps = availableProducts(state).filter((p) => rivalCarries(p.id))
  if (!ps.length) return 1
  return ps.reduce((s, p) => s + store.prices[p.id] / p.basePrice, 0) / ps.length
}

export function rivalShare(state: GameState, store: StoreState, r: Rival): number {
  const ratio = myIndex(state, store) / r.priceIdx
  return Math.min(SHARE_MAX, Math.max(SHARE_MIN, SHARE_BASE * ratio * ratio * (r.loyalty ? LOYALTY_SHARE : 1)))
}

/** Множитель спроса в точке рядом с конкурентом. Нет конкурента — ровно 1. */
export function rivalMult(state: GameState, storeId: string, productId: ProductId, day: number): number {
  const r = state.campaign.rival
  if (!r || r.closed || day < r.opens || r.storeId !== storeId || !rivalCarries(productId)) return 1
  return 1 - rivalShare(state, getStore(state, storeId), r)
}

/** Начало главы 4: конкурент объявляет открытие рядом с точкой, у которой выручка за неделю больше всех */
export function startRival(state: GameState): void {
  if (state.campaign.rival) return
  let best = state.stores[0]
  let bestRev = -1
  for (const s of state.stores) {
    const rev = recentSummaryFor(state, s.id, state.day - 6, state.day).revenue
    if (rev > bestRev) {
      best = s
      bestRev = rev
    }
  }
  state.campaign.rival = {
    name: RIVAL_NAME,
    storeId: best.id,
    announced: state.day,
    opens: state.day + 3,
    priceIdx: 0.92,
    budget: RIVAL_BUDGET,
    closed: null,
    loyalty: false,
    share: 0,
    streak: 0,
  }
  pushMessage(state, 'warn', `Через 3 дня рядом с ${q(best.name)} откроется дискаунтер «${RIVAL_NAME}»: цены на 8% ниже рекомендованных. Сыра, яблок, пиццы и хозтоваров у него нет.`)
}

function closeRival(state: GameState, text: string): void {
  const r = state.campaign.rival!
  r.closed = state.day
  r.share = 0
  if (r.loyalty) {
    r.loyalty = false
    text += ' Карта лояльности отключена: процент с выручки больше не списывается.'
  }
  pushMessage(state, 'good', text)
  state.campaign.stop = 'Конкурент закрылся'
}

/** Вечер: доля, бюджет конкурента, плата за карту лояльности, реакция на цены по воскресеньям */
export function rivalEvening(state: GameState): void {
  const r = state.campaign.rival
  if (!r) return
  if (r.loyalty) {
    const rev = recentSummaryFor(state, null, state.day, state.day).revenue
    const fee = Math.round(rev * LOYALTY_FEE)
    if (fee > 0) expense(state, null, 'service', fee, `Карта лояльности: ${LOYALTY_FEE * 100}% выручки дня`)
  }
  if (r.closed) return
  if (state.day === r.opens - 1) pushMessage(state, 'warn', `Завтра открывается ${q(r.name)} рядом с ${q(getStore(state, r.storeId).name)}.`)
  if (state.day < r.opens) return
  const store = getStore(state, r.storeId)
  r.share = Math.round(rivalShare(state, store, r) * 1000) / 1000
  r.streak = r.share <= WIN_SHARE ? r.streak + 1 : 0
  // его деньги: выручка по доле минус скидка (чем дешевле, тем больше теряет) и аренда
  r.budget = Math.min(RIVAL_BUDGET_MAX, Math.round(r.budget + r.share * 20000 - Math.max(0, 1 - r.priceIdx) * 80000 - 3000))
  if (r.streak >= WIN_STREAK) {
    // 10 дней без покупателей — он уходит; карта лояльности больше не нужна
    closeRival(state, `${q(r.name)} ушёл: 10 дней покупатели ${q(store.name)} выбирали вас. ${RIVAL_OWNER} напоследок: «Я ещё вернусь. В другом районе».`)
    grant(state, 'loyal')
    return
  }
  if (r.budget <= 0) {
    closeRival(state, `${q(r.name)} закрылся: ценовая война съела его бюджет. ${RIVAL_OWNER}: «Это был тактический манёвр». Покупатели запомнили ваши цены — поток ${q(store.name)} +${Math.round((WAR_BONUS - 1) * 100)}% навсегда.`)
    addEffect(state, { storeId: r.storeId, products: '*', mult: WAR_BONUS, from: state.day + 1, to: 1_000_000, label: 'Покупатели запомнили ваши цены' })
    grant(state, 'rival_out')
    return
  }
  // накануне хода он всегда предупреждает: ход можно предсказать и подготовиться
  if (weekdayIndex(state.day) === 5) {
    const m = rivalNextMove(state)
    if (m && m.priceIdx !== r.priceIdx) pushMessage(state, 'info', rivalLine(m.mood, m.priceIdx < r.priceIdx, Math.round(m.priceIdx * 100)))
  }
  if (weekdayIndex(state.day) === 6) {
    // раз в неделю он держится на 8% ниже вас, а когда теряет покупателей — на 15%; двигает цены не больше чем на 5%
    const target = Math.min(1.05, Math.max(0.75, myIndex(state, store) * (r.share <= WIN_SHARE ? 0.85 : 0.92)))
    const next = Math.round((r.priceIdx + Math.max(-0.05, Math.min(0.05, target - r.priceIdx))) * 100) / 100
    if (next !== r.priceIdx) {
      const slip = next > r.priceIdx && r.share <= WIN_SHARE ? ' Ошибка: покупатели и так уходили — теперь уйдут быстрее.' : ''
      if (slip) grant(state, 's_slip')
      pushMessage(state, next < r.priceIdx ? 'warn' : 'info', `${q(r.name)} ${next < r.priceIdx ? 'снизил' : 'поднял'} цены: теперь ${Math.round(next * 100)}% от рекомендованных.${slip}`)
      r.priceIdx = next
    }
  }
}

export function rivalTasks(state: GameState, quick = false): Task[] {
  const r = state.campaign.rival
  const won = !!r?.closed || (r?.streak ?? 0) >= WIN_STREAK
  const week = quick && !won ? 0 : state.day > 1 ? weekResult(state) : 0
  return [
    { label: `Конкурент закрылся, выкуплен или его доля не выше ${WIN_SHARE * 100}% ${WIN_STREAK} дней подряд`, ok: won, current: r?.closed ? WIN_STREAK : Math.min(WIN_STREAK, r?.streak ?? 0), target: WIN_STREAK },
    { label: 'Прибыль сети за последние 7 дней', ok: week >= 250000, current: Math.round(week), target: 250000, unit: '₽' },
  ]
}

/** Карта лояльности: вложение сейчас и процент с выручки каждый вечер, доля конкурента ×0,6 */
export function buyLoyalty(state: GameState): ActionResult {
  const r = state.campaign.rival
  if (!r || r.closed) return { ok: false, error: 'Карта лояльности нужна, когда рядом есть конкурент' }
  if (state.day < r.opens) return { ok: false, error: 'Он ещё не открылся' }
  if (r.loyalty) return { ok: false, error: 'Карта уже работает' }
  if (availableCash(state) < LOYALTY_COST) return { ok: false, error: `Не хватает денег: нужно ${fmt(LOYALTY_COST)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  recordOp(state, { type: 'investment', storeId: null, source: 'player', lines: [], amount: -LOYALTY_COST, category: 'equipment', note: 'Карта лояльности: карты, касса, приложение' })
  r.loyalty = true
  pushMessage(state, 'good', `Карта лояльности запущена: доля ${q(r.name)} станет меньше на 40%. Каждый вечер ${LOYALTY_FEE * 100}% выручки уходит на скидки по карте.`)
  return { ok: true, message: 'Карта лояльности запущена' }
}

export function buyoutCost(state: GameState): number {
  return BUYOUT_BASE + 2 * Math.max(0, state.campaign.rival?.budget ?? 0)
}

/** Выкупить точку конкурента: дорого, зато сразу и навсегда, а его покупатели переходят к вам */
export function buyoutRival(state: GameState): ActionResult {
  const r = state.campaign.rival
  if (!r || r.closed) return { ok: false, error: 'Выкупать некого' }
  if (state.day < r.opens) return { ok: false, error: 'Он ещё не открылся' }
  const cost = buyoutCost(state)
  if (availableCash(state) < cost) return { ok: false, error: `Не хватает денег: нужно ${fmt(cost)} ₽, свободно ${fmt(Math.max(0, availableCash(state)))} ₽` }
  recordOp(state, { type: 'investment', storeId: r.storeId, source: 'player', lines: [], amount: -cost, category: 'equipment', note: `Выкуп точки ${q(r.name)}` })
  r.closed = state.day
  r.share = 0
  // его покупатели теперь ваши — карта лояльности больше не нужна
  const hadCard = r.loyalty
  r.loyalty = false
  addEffect(state, { storeId: r.storeId, products: '*', mult: BUYOUT_BONUS, from: state.day + 1, to: 1_000_000, label: `Покупатели ${q(r.name)}: поток +4%` })
  // его помещение становится вашей точкой: в главе 5 это одна из восьми, без платы за открытие
  const home = getStore(state, r.storeId)
  const got = addAcquiredStore(state, home.district ?? 'yard')
  grant(state, 'rival_buy')
  pushMessage(state, 'good', `Точка ${q(r.name)} ваша: теперь это ${q(got.name)} рядом с ${q(home.name)}, а его покупатели ходят к вам — поток там +4%.${hadCard ? ' Карта лояльности отключена: процент с выручки больше не списывается.' : ''}`)
  return { ok: true, message: `Выкупили ${q(r.name)} за ${fmt(cost)} ₽: у вас новая точка` }
}

export function dropLoyalty(state: GameState): ActionResult {
  const r = state.campaign.rival
  if (!r?.loyalty) return { ok: false, error: 'Карты нет' }
  r.loyalty = false
  return { ok: true, message: 'Карта лояльности отключена: вложение не вернётся, процент больше не списывается' }
}

/** Все цены точки на уровень от рекомендованных (×0,8 … ×1,3) — одним действием */
export function setStorePriceLevel(state: GameState, storeId: string, k: number): ActionResult {
  if (!(k >= 0.5 && k <= 2)) return { ok: false, error: 'Уровень цен от 50% до 200%' }
  const store = getStore(state, storeId)
  for (const p of availableProducts(state)) {
    const [lo, hi] = priceBounds(p.id)
    setPrice(state, storeId, p.id, Math.min(hi, Math.max(lo, Math.round(PRODUCT_BY_ID[p.id].basePrice * k))))
  }
  return { ok: true, message: `Цены в ${q(store.name)}: ${Math.round(k * 100)}% от рекомендованных, со следующего дня` }
}
