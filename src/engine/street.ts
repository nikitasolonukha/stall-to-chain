// Улица главы 1–3: короткие решения раз в день-два. Каждое срабатывает со следующего утра
// (очередь дня уже набрана) и только если игрок выбрал действие: вариант по умолчанию ничего не меняет,
// поэтому путь из рилса (зерно 2026, один робот) не сдвигается.
// Постоянные покупатели — люди с именами; их просьбы — это выбор между ценой и потоком или деньгами сейчас и потом.

import { has } from './tree'
import { PRODUCT_BY_ID } from './catalog'
import { addEffect, hrand, pick } from './campaign'
import { availableProducts, expense, fmt, priceBounds, setPrice } from './engine'
import type { ActionResult, GameEvent, GameState, ProductId } from './types'

export const STREET_KINDS = ['feature', 'rush', 'regular'] as const

export interface Regular {
  id: string
  name: string
  /** кто это, одной строкой */
  who: string
  /** лицо на улице: цвет куртки и причёска */
  look: { coat: string; hair: string; hat?: boolean }
}

export const REGULARS: Regular[] = [
  {
    id: 'valya',
    name: 'Баба Валя',
    who: 'пенсионерка из дома напротив, считает каждый рубль',
    look: { coat: '#8e5ea2', hair: '#d9d4cc', hat: true },
  },
  {
    id: 'tyoma',
    name: 'Тёма',
    who: 'студент, живёт на чипсах и жвачке',
    look: { coat: '#2f8f6b', hair: '#3b2a20' },
  },
  {
    id: 'sanych',
    name: 'Саныч',
    who: 'водитель маршрутки, стоит у остановки по 5 минут на каждом круге',
    look: { coat: '#3d6fb4', hair: '#6b6b6b' },
  },
]

const REG = Object.fromEntries(REGULARS.map((r) => [r.id, r])) as Record<string, Regular>

interface Ask {
  /** товар, о котором просят */
  product: ProductId
  title: string
  text: (g: GameState, price: number, newPrice: number) => string
  /** новая цена: доля от нынешней; без неё — просьба стоит денег */
  priceK?: number
  cost?: number
  yes: string
  yesHint: (newPrice: number) => string
  no: string
  /** что меняется, если согласиться */
  mult: number
  days: number
}

const ASKS: Record<string, Ask> = {
  valya: {
    product: 'milk',
    title: 'Баба Валя торгуется',
    text: (_g, p, np) => `«Молоко у вас по ${fmt(p)}, а у вокзала по ${fmt(np)}. Сбавишь — буду брать каждый день и соседок приведу». Соседок у неё много, а скидка — с каждого литра.`,
    priceK: 0.92,
    yes: 'Сбавить цену',
    yesHint: (np) => `молоко ${fmt(np)} ₽; покупателей молока +30% на 2 недели, пока цена не выше`,
    no: 'Цена остаётся',
    mult: 1.3,
    days: 14,
  },
  tyoma: {
    product: 'chips',
    title: 'Тёма просит скидку',
    text: (_g, p, np) => `«Чипсы по ${fmt(p)} — это половина моей стипендии в день. Сделайте по ${fmt(np)}, и вся группа будет ходить к вам, честно!» Наценка станет меньше, а пачек уйдёт больше.`,
    priceK: 0.85,
    yes: 'Скидка студентам',
    yesHint: (np) => `чипсы ${fmt(np)} ₽; покупателей чипсов +35% на 2 недели, пока цена не выше`,
    no: 'Без скидки',
    mult: 1.35,
    days: 14,
  },
  sanych: {
    product: 'water',
    title: 'Саныч предлагает дело',
    text: () => 'Водитель маршрутки: «Поставь у окна холодильник с водой — водители будут брать на каждом круге. Холодильник списанный, отдам за 1 500». Окупится, если воды хватает на полке.',
    cost: 1500,
    yes: 'Купить холодильник за 1 500 ₽',
    yesHint: () => 'вода +20% на 3 недели, расход сегодня',
    no: 'Не надо',
    mult: 1.2,
    days: 21,
  },
}

/** Какие решения улицы могут выпасть сегодня */
export function streetKinds(state: GameState): GameEvent['kind'][] {
  if (state.campaign.chapter > 3 || state.stage === 'chain') return []
  // «Что выставить у входа?» — не чаще раза в 4 дня: иначе перемотка встаёт на одном и том же
  const recent = state.campaign.decisions.some((x) => x.kind === 'feature' && state.day - x.day < 4)
  const kinds: GameEvent['kind'][] = recent ? [] : ['feature']
  if (state.day >= 2) kinds.push('rush')
  if (state.day >= 2 && nextRegular(state)) kinds.push('regular', 'regular')
  return kinds
}

function nextRegular(state: GameState): string | null {
  const met = state.campaign.regulars
  return REGULARS.map((r) => r.id).find((id) => !met[id] && availableProducts(state).some((p) => p.id === ASKS[id].product)) ?? null
}

export function makeStreetEvent(state: GameState, kind: GameEvent['kind']): GameEvent | null {
  const d = state.day
  const store = state.stores[0]
  const uid = () => state.nextId++
  if (kind === 'feature') {
    // три товара на выбор; витрина у входа работает 3 дня
    const pool = availableProducts(state).map((p) => p.id)
    const opts: ProductId[] = []
    for (let i = 0; opts.length < 3 && i < 20; i++) {
      const p = pick(pool, hrand(state.seed, d, 71 + i))
      if (!opts.includes(p)) opts.push(p)
    }
    return {
      uid: uid(),
      kind,
      day: d,
      storeId: store.id,
      title: 'Что выставить у входа?',
      text: 'Ящик у входа видят все, кто идёт мимо. С завтрашнего утра 3 дня выставленный товар будут брать на 40% чаще. Выбирайте то, чего хватит на полке и на чём больше наценка.',
      choices: [
        ...opts.map((p) => {
          const pr = PRODUCT_BY_ID[p]
          const price = store.prices[p]
          return {
            id: p,
            label: pr.name,
            hint: `на полке ${store.stock[p]} шт., наценка ${fmt(price - pr.buyPrice)} ₽ со штуки`,
          }
        }),
        {
          id: 'skip',
          label: 'Ничего не выставлять',
          hint: 'ничего не изменится',
        },
      ],
      fallback: 'skip',
    }
  }
  if (kind === 'rush') {
    const why = pick(['футбольный матч на стадионе за остановкой', 'субботник во дворе', 'концерт в парке', 'ремонт дороги — пешеходов пустят мимо вас'], hrand(state.seed, d, 75))
    const goods = (['water', 'chips', 'gum', 'choco', 'energy'] as ProductId[]).filter((id) => availableProducts(state).some((p) => p.id === id))
    const cost = state.stage === 'stall' ? 500 : 1500
    return {
      uid: uid(),
      kind,
      day: d,
      storeId: store.id,
      target: d + 1,
      cost,
      productId: goods[0],
      title: 'Завтра у остановки людно',
      text: `Завтра ${why}. Если вынести столик, ${goods.map((g) => PRODUCT_BY_ID[g].name.toLowerCase()).join(', ')} будут брать в 1,7 раза чаще. Робот про толпу не знает: товар лучше докупить сегодня.`,
      choices: [
        {
          id: 'buy',
          label: `Вынести столик за ${fmt(cost)} ₽`,
          hint: 'расход сегодня, спрос ×1,7 завтра',
        },
        { id: 'skip', label: 'Обойдёмся', hint: 'ничего не изменится' },
      ],
      fallback: 'skip',
    }
  }
  const id = nextRegular(state)
  if (!id) return null
  const ask = ASKS[id]
  const r = REG[id]
  const price = store.prices[ask.product]
  const [lo] = priceBounds(ask.product)
  const newPrice = ask.priceK ? Math.max(lo, Math.round(price * ask.priceK)) : price
  return {
    uid: uid(),
    kind: 'regular',
    day: d,
    storeId: store.id,
    productId: ask.product,
    qty: newPrice,
    cost: ask.cost,
    who: id,
    title: ask.title,
    text: `${r.name} — ${r.who}. ${ask.text(state, price, newPrice)}`,
    choices: [
      {
        id: 'yes',
        label: ask.yes,
        hint: ask.yesHint(newPrice),
        cost: ask.cost ?? 0,
      },
      { id: 'skip', label: ask.no, hint: `${r.name} запомнит` },
    ],
    fallback: 'skip',
  }
}

/** Чей это запрос (id постоянного покупателя) */
export const regularOf = (ev: GameEvent): string => ev.who ?? ''

export function resolveStreet(state: GameState, ev: GameEvent, choiceId: string, cost: number): ActionResult {
  const d = state.day
  if (ev.kind === 'feature') {
    if (choiceId === 'skip') return { ok: true, message: 'У входа пусто' }
    const p = choiceId as ProductId
    // одна витрина: новый выбор заменяет прошлый
    state.campaign.effects = state.campaign.effects.filter((e) => !e.label.startsWith('У входа:'))
    addEffect(state, {
      storeId: ev.storeId,
      products: [p],
      mult: has(state, 't_feature') ? 1.6 : 1.4,
      from: d + 1,
      to: d + (has(state, 't_feature') ? 5 : 3),
      label: `У входа: ${PRODUCT_BY_ID[p].name}`,
    })
    state.campaign.feature = { storeId: ev.storeId, productId: p, to: d + (has(state, 't_feature') ? 5 : 3) }
    return {
      ok: true,
      message: `${PRODUCT_BY_ID[p].name} у входа: с утра 3 дня берут на 40% чаще`,
    }
  }
  if (ev.kind === 'rush') {
    if (choiceId !== 'buy') return { ok: true, message: 'Без столика' }
    expense(state, ev.storeId, 'marketing', cost, `Столик у остановки, день ${ev.target}`)
    const goods = (['water', 'chips', 'gum', 'choco', 'energy'] as ProductId[]).filter((id) => availableProducts(state).some((p) => p.id === id))
    addEffect(state, {
      storeId: ev.storeId,
      products: goods,
      mult: 1.7,
      from: ev.target!,
      to: ev.target!,
      label: 'Толпа у остановки',
    })
    state.campaign.rush = { storeId: ev.storeId, day: ev.target! }
    return {
      ok: true,
      message: 'Столик будет стоять завтра. Докупите воды и снеков',
    }
  }
  // постоянный покупатель
  const id = regularOf(ev)
  const ask = ASKS[id]
  const reg = (state.campaign.regulars[id] = {
    met: d,
    yes: choiceId === 'yes',
  })
  if (!reg.yes)
    return {
      ok: true,
      message: `${REG[id].name} ушла недовольной`.replace('ушла', id === 'valya' ? 'ушла' : 'ушёл'),
    }
  if (ask.priceK) {
    const r = setPrice(state, ev.storeId, ask.product, ev.qty!)
    if (!r.ok) return r
    addEffect(state, {
      storeId: ev.storeId,
      products: [ask.product],
      mult: has(state, 't_regulars') ? 1 + (ask.mult - 1) * 1.67 : ask.mult,
      from: d + 1,
      to: d + ask.days,
      label: `${REG[id].name}: ${PRODUCT_BY_ID[ask.product].name.toLowerCase()}`,
      maxPrice: ev.qty,
    })
  } else {
    expense(state, ev.storeId, 'equipment', cost, `${REG[id].name}: холодильник у окна`)
    addEffect(state, {
      storeId: ev.storeId,
      products: [ask.product],
      mult: has(state, 't_regulars') ? 1 + (ask.mult - 1) * 1.67 : ask.mult,
      from: d + 1,
      to: d + ask.days,
      label: `${REG[id].name}: холодильник с водой`,
    })
  }
  return {
    ok: true,
    message: `${REG[id].name} довольна`.replace('довольна', id === 'valya' ? 'довольна' : 'доволен') + `: с завтра ${PRODUCT_BY_ID[ask.product].name.toLowerCase()} берут чаще`,
  }
}

/** Дешёвая проверка магазина для эффекта с потолком цены */
export function priceOk(state: GameState, storeId: string, productId: ProductId, maxPrice: number | undefined): boolean {
  if (maxPrice === undefined) return true
  const st = state.stores.find((s) => s.id === storeId)
  return !st || st.prices[productId] <= maxPrice
}

/** Знакомый в очереди: часть покупателей — постоянные, которых игрок уже встретил (только вид, на продажи не влияет) */
export function regularInQueue(state: GameState, customerId: number): Regular | null {
  const met = REGULARS.filter((r) => state.campaign.regulars[r.id])
  if (!met.length) return null
  const k = customerId % 13
  return k < met.length ? met[k] : null
}
