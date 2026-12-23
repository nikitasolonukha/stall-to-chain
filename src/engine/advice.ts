// Понятные последствия: что помогло и что помешало за день, и что делать, если игрок застрял.
// Всё считается из журнала операций и состояния — никаких выдуманных причин.

import { PRODUCT_BY_ID } from './catalog'
import { chapterTasks } from './campaign'
import { fixedCosts, fmt, priceIndex } from './engine'
import type { GameState, ProductId } from './types'

export interface DayVerdict {
  helped: string
  hurt: string
  tomorrow: string
}

/** Одна фраза об итогах дня day: лучший товар по прибыли, главная потеря, совет на завтра */
export function dayVerdict(state: GameState, day: number): DayVerdict | null {
  const ops = state.ops.filter((o) => o.day === day)
  if (!ops.length) return null
  const profit: Partial<Record<ProductId, number>> = {}
  const missed: Partial<Record<ProductId, number>> = {}
  let revenue = 0
  let costs = 0
  for (const o of ops) {
    if (o.type === 'sale') {
      revenue += o.amount
      for (const l of o.lines) profit[l.productId] = (profit[l.productId] ?? 0) + Math.abs(l.qty) * (l.unitPrice - (l.unitCost ?? 0)) // в продаже qty со знаком минус: товар ушёл с полки
    }
    for (const m of o.missed ?? []) missed[m.productId] = (missed[m.productId] ?? 0) + m.qty
    if (o.type === 'expense') costs -= o.amount
  }
  const top = (Object.entries(profit) as [ProductId, number][]).sort((a, b) => b[1] - a[1])[0]
  const lost = (Object.entries(missed) as [ProductId, number][]).map(([id, q]) => [id, q * (state.stores[0].prices[id] ?? PRODUCT_BY_ID[id].basePrice)] as [ProductId, number]).sort((a, b) => b[1] - a[1])[0]
  const name = (id: ProductId) => PRODUCT_BY_ID[id].name.toLowerCase()
  const helped = top && top[1] > 0 ? `Больше всего заработали на товаре «${name(top[0])}»: ${fmt(Math.round(top[1]))} ₽ наценки.` : 'Продаж почти не было.'
  const idx = Math.max(...state.stores.map((s) => priceIndex(state, s)))
  let hurt: string
  let tomorrow: string
  if (lost && lost[1] > revenue * 0.05) {
    hurt = `Помешали пустые полки: «${name(lost[0])}» не хватило примерно на ${fmt(Math.round(lost[1]))} ₽.`
    tomorrow = state.rules.some((r) => r.enabled) ? 'Завтра: дайте роботам запас побольше или закажите этот товар сами.' : 'Завтра: закажите этот товар с запасом или поставьте робота в «Роботах».'
  } else if (idx > 1.25) {
    hurt = `Помешали цены: в среднем ${Math.round(idx * 100)}% от рекомендованных, часть людей прошла мимо.`
    tomorrow = 'Завтра: попробуйте цены ближе к 100% — покупателей станет заметно больше.'
  } else if (costs > revenue * 0.5 && revenue > 0) {
    hurt = `Помешали расходы: ${fmt(Math.round(costs))} ₽ — это больше половины выручки.`
    tomorrow = 'Завтра: проверьте, какие точки или услуги не окупаются, в «Отчёте».'
  } else {
    hurt = lost && lost[1] > 0 ? `Почти ничего не помешало: «${name(lost[0])}» не хватило совсем немного.` : 'Ничего серьёзно не помешало.'
    tomorrow = top ? `Завтра: держите «${name(top[0])}» на полке — на нём держится день.` : 'Завтра: закажите товар и откройтесь пораньше.'
  }
  return { helped, hurt, tomorrow }
}

export interface StuckAdvice {
  reason: string
  /** два разных выхода; id обрабатывает интерфейс */
  exits: { id: 'prices100' | 'robots' | 'stock' | 'loan' | 'growth' | 'rival'; label: string }[]
}

/** Игрок застрял на два дня: причина и два разных выхода. null — всё идёт */
export function stuckAdvice(state: GameState): StuckAdvice | null {
  const days = state.campaign.days.slice(-2)
  if (days.length < 2 || state.day < 4) return null
  const loss = days.every((d) => d.result < 0)
  const manyMissed = days.every((d) => d.missed > Math.max(5, (d.sales + d.missed) * 0.2))
  const idx = Math.max(...state.stores.map((s) => priceIndex(state, s)))
  if (idx > 1.3 && days.every((d) => d.sales < 40 * state.stores.length)) {
    return {
      reason: `Два дня мало покупателей: цены ${Math.round(idx * 100)}% от рекомендованных отпугивают людей от всей точки, не только от дорогого товара.`,
      exits: [
        { id: 'prices100', label: 'Вернуть цены к 100%' },
        { id: state.campaign.rival && !state.campaign.rival.closed ? 'rival' : 'growth', label: state.campaign.rival && !state.campaign.rival.closed ? 'Ответить конкуренту по-другому' : 'Посмотреть цель главы' },
      ],
    }
  }
  if (manyMissed) {
    return {
      reason: 'Два дня подряд люди уходят ни с чем: товар кончается раньше, чем приезжает новый.',
      exits: [
        { id: 'robots', label: state.rules.some((r) => r.enabled) ? 'Роботам запас +1 день' : 'Поставить робота-закупщика' },
        { id: 'stock', label: 'Заказать товар сейчас' },
      ],
    }
  }
  if (loss) {
    const fixed = fixedCosts(state)
    return {
      reason: `Два дня в минус: аренда, зарплата и проценты — ${fmt(fixed)} ₽ в день, а наценки не хватает их покрыть.`,
      exits: [
        { id: 'stock', label: 'Проверить, чего не хватает на полках' },
        { id: state.loan > 0 ? 'growth' : 'loan', label: state.loan > 0 ? 'Посмотреть цель главы' : 'Взять кредит и переждать' },
      ],
    }
  }
  // доставка: рейтинг не растёт неделю — назвать товар и точку, где теряются покупатели
  const c = state.campaign
  const pathStart = c.chapterStart[c.chapter] ?? 1
  if (c.path === 'delivery' && c.rating < 4.5 && c.pathStores.length && state.day - pathStart >= 14) {
    const miss = new Map<string, number>()
    for (let i = state.ops.length - 1; i >= 0 && state.ops[i].day >= state.day - 6; i--) {
      const o = state.ops[i]
      if (!o.missed || !o.storeId || !c.pathStores.includes(o.storeId)) continue
      for (const l of o.missed) miss.set(`${o.storeId}|${l.productId}`, (miss.get(`${o.storeId}|${l.productId}`) ?? 0) + l.qty)
    }
    const top = [...miss].sort((a, b) => b[1] - a[1])[0]
    if (top && top[1] >= 20) {
      const [sid, pid] = top[0].split('|')
      const store = state.stores.find((x) => x.id === sid)
      return {
        reason: `Рейтинг доставки ${c.rating.toFixed(1).replace('.', ',')} не растёт: за неделю ${top[1]} заказов «${PRODUCT_BY_ID[pid as ProductId]?.name ?? pid}» в ${store?.name ?? 'точке'} не доехали — товар кончается.`,
        exits: [
          { id: 'robots', label: 'Роботам запас +1 день' },
          { id: 'stock', label: 'Заказать этот товар сейчас' },
        ],
      }
    }
  }
  // цель главы с прибылью не растёт неделю
  const tasks = chapterTasks(state, state.campaign.chapter, true)
  const start = state.campaign.chapterStart[state.campaign.chapter] ?? 1
  const money = tasks.find((t) => t.unit === '₽' && !t.ok && t.current > 0)
  if (money && state.day - start >= 14 && money.current < money.target * 0.6) {
    return {
      reason: `Цель главы «${money.label.toLowerCase()}» далеко: ${fmt(money.current)} из ${fmt(money.target)} ₽. Сеть зарабатывает меньше, чем нужно.`,
      exits: [
        { id: idx > 1.1 ? 'prices100' : 'stock', label: idx > 1.1 ? 'Цены ближе к 100%: больше покупателей' : 'Проверить пустые полки' },
        { id: 'growth', label: 'Что ещё даёт прибыль — в «Развитии»' },
      ],
    }
  }
  return null
}
